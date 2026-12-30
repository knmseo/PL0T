/* This one starts the app the way the desktop icon does, in a real Chrome on a pretend screen. */
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import {
  bigProject,
  check,
  chromium,
  noErrors,
  openNow,
  root,
  run,
  same,
  screenTest,
  shotPath,
  sleep,
  tempDir,
} from './lib.js';
for (const program of ['Xvfb', 'google-chrome']) {
  if (run(['which', program]).status !== 0) {
    console.log(`skipped: it needs ${program}`);
    process.exit(0);
  }
}

const dir = tempDir('window');
fs.mkdirSync(path.join(dir, 'hans', 'Desktop'), { recursive: true });
bigProject(path.join(dir, 'hans', 'Desktop', 'toys'));

function sh(...args) {
  const options = typeof args.at(-1) === 'object' ? args.pop() : {};
  return run(args, { ...options, check: true }).stdout;
}

fs.cpSync(root, path.join(dir, 'src'), {
  recursive: true,
  filter: (p) => !p.split(path.sep).includes('.git'),
});
const current = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const G = ['git', '-c', 'user.name=t', '-c', 'user.email=t@t'];
sh('git', 'init', '-q', '-b', 'main', { cwd: path.join(dir, 'src') });
sh('git', 'add', '-A', { cwd: path.join(dir, 'src') });
sh(...G, 'commit', '-qm', 'one', { cwd: path.join(dir, 'src') });
sh('git', 'clone', '-q', '--bare', path.join(dir, 'src'), path.join(dir, 'far.git'));
sh('git', 'clone', '-q', path.join(dir, 'far.git'), path.join(dir, 'PL0T'));
sh('git', 'remote', 'add', 'origin', path.join(dir, 'far.git'), { cwd: path.join(dir, 'src') });

function f(n, s) {
  fs.writeFileSync(`${dir}/bin/${n}`, s);
  fs.chmodSync(`${dir}/bin/${n}`, 0o755);
}

f(
  'chrome',
  `#!/bin/sh
exec google-chrome --no-sandbox --disable-gpu --remote-debugging-port=9333 "$@" 2>> ${dir}/chrome.txt
`,
);
f(
  'xdg-open',
  `#!/bin/sh
echo "$1" >> ${dir}/links
`,
);
const env = {
  ...process.env,
  DISPLAY: '', // filled in when the screen is ready
  HOME: path.join(dir, 'hans'),
  PL0T_HOME: path.join(dir, 'hans', '.pl0t'),
  PL0T_BROWSER: path.join(dir, 'bin', 'chrome'),
  PATH: `${dir}/bin:${process.env.PATH}`,
};
const x = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', '1500x960x24'], {
  stdio: ['ignore', 'ignore', fs.openSync(path.join(dir, 'screen.txt'), 'w'), 'pipe'],
});
/* The pretend screen takes a free number itself, and says which one once it is ready */
let screen = '';
x.stdio[3].on('data', (n) => (screen += n));
const icon = () => run(['node', path.join(dir, 'PL0T', 'desktop', 'open.js')], { env: env });
const note = () =>
  fs.existsSync(path.join(dir, 'hans', '.pl0t', 'running.json'))
    ? JSON.parse(fs.readFileSync(path.join(dir, 'hans', '.pl0t', 'running.json'), 'utf8'))
    : undefined;
const shot = (n) => run(['import', '-window', 'root', shotPath('window', n)], { env: env });

/** Whether a program still runs. One that has ended can stay in the list for a while, marked Z. */
function alive(pid) {
  try {
    return !/\) Z /.test(fs.readFileSync(`/proc/${pid}/stat`, 'utf8'));
  } catch {
    return false;
  }
}

/** Waits until something is true, for up to 12 seconds, and hands it back. */
async function until(fn, seconds = 12) {
  const end = Date.now() + seconds * 1000;
  let last;
  while (Date.now() < end) {
    try {
      const r = await fn();
      if (r) {
        return r;
      }
    } catch (e) {
      last = e;
    }
    await sleep(150);
  }
  throw last ?? new Error('it took too long');
}

/** What every program involved had to say, for when the window doesn't come up. */
function whatHappened(opened) {
  const read = (...p) => {
    try {
      return fs.readFileSync(path.join(dir, ...p), 'utf8').trim();
    } catch {
      return '(nothing)';
    }
  };
  console.log('icon:', opened.status, opened.stdout, opened.stderr);
  console.log('PL0T:', read('hans', '.pl0t', 'log.txt'));
  console.log('Chrome:', read('chrome.txt').slice(0, 3000));
  console.log('screen:', x.exitCode, read('screen.txt'));
}

async function main() {
  env.DISPLAY = ':' + (await until(() => screen.endsWith('\n') && screen.trim(), 30));
  const opened = icon();
  const browser = await until(() => chromium.connectOverCDP('http://localhost:9333'), 20).catch((e) => {
    whatHappened(opened);
    throw e;
  });
  const context = browser.contexts()[0];
  let page = await until(() => context.pages().filter((q) => q.url().includes('127.0.0.1'))[0]);
  await page.waitForSelector('#home .hin');
  await openNow(page);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  check('window mode', (await page.evaluate(() => window.WINDOW)) === true);
  await page.click('[data-hbrowse]');
  await page.click('.hrow:has-text("Desktop/")');
  await page.click('[data-hopen$="/toys"]');
  await page.waitForSelector('[data-add=map]');
  check('picking a project shows the panel page', (await page.evaluate(() => S.tree)) == null);
  await sleep(600);
  shot('1');
  await page.click('[data-add=map]');
  await page.click('[data-add=chat]');
  await page.click('[data-ar=open]');
  await page.fill('[data-keep=chat]', 'half a thought');
  await sleep(600);
  await page.reload();
  await page.waitForSelector('.blk');
  check('reload carries on', (await page.evaluate(() => Object.keys(placed.panes).join())) === 'map,chat');
  await page.fill('[data-keep=chat]', 'half a thought');
  await sleep(800);
  let me = note().me;
  icon();
  let h = await until(() => context.pages().filter((q) => q != page && q.url().includes('127.0.0.1'))[0]);
  await h.waitForLoadState();
  await openNow(h);
  await h.waitForSelector('.blk');
  await until(
    () => page.isClosed() || context.pages().filter((q) => q.url().includes('127.0.0.1')).length === 1,
  );
  await sleep(1000);
  check('icon again: the old window closes, one is left', page.isClosed() && context.pages().length === 1);
  check(
    'with the same panels and what was typed',
    (await h.evaluate(() => Object.keys(placed.panes).join())) === 'map,chat' &&
      (await h.inputValue('[data-keep=chat]')) === 'half a thought',
  );
  check('same program', same(note().me, me));
  shot('2');
  page = h;
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.evaluate(() =>
    document.body.insertAdjacentHTML(
      'beforeend',
      '<a id=zz target=_blank href="https://github.com/knmseo" style="position:fixed;top:50px;left:50px;z-index:99">zz</a>',
    ),
  );
  await page.click('#zz');
  await until(() => fs.existsSync(path.join(dir, 'links')));
  check(
    'links go to your own browser',
    fs.readFileSync(path.join(dir, 'links'), 'utf8').trim() === 'https://github.com/knmseo' &&
      context.pages().length === 1,
  );
  await page.evaluate(() => document.getElementById('zz').remove());
  fs.appendFileSync(path.join(dir, 'src', 'ui', 'styles', 'base.css'), '/* newer */\n');
  sh(...G, 'commit', '-qam', 'Newer look for the map', { cwd: path.join(dir, 'src') });
  sh('git', 'push', '-q', 'origin', 'main', { cwd: path.join(dir, 'src') });
  await page.keyboard.press('Control+,');
  await page.waitForSelector('[data-newer]');
  await sleep(400);
  await page.click('[data-newer]');
  await page.waitForSelector('[data-update]');
  check('update says what is new', (await page.innerText('.news')).includes('Newer look'));
  await page.screenshot({ path: shotPath('window', '3') });
  await page.click('[data-update]');
  await until(() => note() && !same(note().me, me), 15);
  await until(
    () =>
      page.evaluate(() => !document.getElementById('settings').innerHTML && !!document.querySelector('.blk')),
    15,
  );
  await sleep(1000);
  check(
    'same window, new version, same place, text kept',
    (await page.evaluate(() => fetch('ui/styles/base.css').then((r) => r.text()))).includes('newer') &&
      (await page.evaluate(() => Object.keys(placed.panes).join())) === 'map,chat' &&
      (await page.inputValue('[data-keep=chat]')) === 'half a thought',
  );
  check(
    'no leftover message',
    !(await page.evaluate(() => document.getElementById('note').classList.contains('on'))),
  );
  shot('4');
  await page.keyboard.press('Control+,');
  await page.click('[data-newer]');
  await page.waitForFunction(() => document.querySelector('.page').innerText.includes('newest version'));
  await page.evaluate(() => setLang('ko'));
  await sleep(300);
  await page.evaluate(() => drawSettings());
  await page.screenshot({ path: shotPath('window', '5') });
  await page.evaluate(() => setLang('en'));
  noErrors(errors);
  if (false)
    await page.evaluate(() => {
      setLang('en');
      return closeSettings?.();
    });
  await page.keyboard.press('Escape');
  await page.evaluate(() => setLang('en'));
  await sleep(400);
  await page.evaluate(() => {
    N.fresh = false;
    return drawNew();
  });
  check('no button when there is nothing new', !(await page.isVisible('#bNew')));
  const q = JSON.parse(fs.readFileSync(path.join(dir, 'src', 'package.json'), 'utf8'));
  q.version = '9.0.0';
  fs.writeFileSync(path.join(dir, 'src', 'package.json'), JSON.stringify(q, null, 2));
  const l = fs.readFileSync(path.join(dir, 'src', 'CHANGELOG.md'), 'utf8');
  fs.writeFileSync(
    path.join(dir, 'src', 'CHANGELOG.md'),
    l.replace(
      `## ${current}`,
      `## 9.0.0, 4 January 2027
- **Preview** shows the page you are building, and reloads it when a file changes.
- Faster map for large projects. <b>not html</b>

## ${current}`,
    ),
  );
  sh(...G, 'commit', '-qam', '9.0.0: preview', { cwd: path.join(dir, 'src') });
  sh('git', 'push', '-q', 'origin', 'main', { cwd: path.join(dir, 'src') });
  await page.reload();
  await page.waitForSelector('#bNew:not([hidden])', { timeout: 9000 });
  await until(async () => (await page.innerText('#bNew')).includes('9.0.0'));
  check('PL0T says so by itself', (await page.innerText('#bNew')).includes('9.0.0'));
  await page.screenshot({ path: shotPath('window', 'last') });
  await page.click('#bNew');
  await page.waitForSelector('.newsbox');
  const x = await page.innerText('.newsbox');
  check(
    'with the notes, as text',
    x.includes('Preview shows the page') &&
      x.includes('<b>not html</b>') &&
      x.includes(current) &&
      !x.includes('Several chats share'),
  );
  await page.screenshot({ path: shotPath('window', 'last') });
  await page.keyboard.press('Escape');
  check('Later: the button stays', (await page.isVisible('#bNew')) && !(await page.$('.newsbox')));
  const me0 = note().me;
  await page.click('#bNew');
  await page.click('.newsbox [data-y]');
  await sleep(150);
  await page.screenshot({ path: shotPath('window', 'last') });
  await until(() => note() && !same(note().me, me0), 20);
  await until(() => page.evaluate(() => window.VERSION == '9.0.0' && !!document.querySelector('.blk')), 20);
  await sleep(800);
  check('one press installs it and comes back to the same window', true);
  check("then it offers what's new", (await page.innerText('#bNew')).includes('new 9.0.0'));
  await page.screenshot({ path: shotPath('window', 'last') });
  await page.click('#bNew');
  await page.waitForSelector('.newsbox section');
  await page.screenshot({ path: shotPath('window', 'last') });
  await page.keyboard.press('Escape');
  check('and goes away once read', !(await page.isVisible('#bNew')));
  await page.reload();
  await page.waitForSelector('.blk');
  await sleep(1500);
  check('for good', !(await page.isVisible('#bNew')));
  await page.keyboard.press('Control+,');
  await page.waitForSelector('[data-notes]');
  await sleep(300);
  await page.screenshot({ path: shotPath('window', 'last') });
  await page.click('[data-notes]');
  await page.waitForSelector('.newsbox section');
  check('the notes stay in Settings', true);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  me = note().me;
  if (false) await context.setOffline(true);
  process.kill(me, 'SIGSTOP');
  await sleep(1000);
  process.kill(me, 'SIGCONT');
  await page.evaluate(() =>
    (() => {
      window.__f = EventSource.prototype.close;
    })(),
  );
  const s2 = await context.newCDPSession(page);
  await s2.send('Network.enable');
  await s2.send('Network.emulateNetworkConditions', {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0,
  });
  await sleep(28000);
  check('offline 28s: PL0T is still there', alive(me));
  await s2.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await sleep(5000);
  check(
    'and the page works again',
    (await page.evaluate(() => fetch('api/home' + location.search).then((r) => r.status))) === 200,
  );
  process.kill(me, 'SIGKILL');
  await sleep(4000);
  const a1 = await page.innerText('#note');
  await sleep(10000);
  const a2 = await page.innerText('#note');
  check(
    'crash: says reconnecting, then what to do',
    a1.includes('Reconnecting') && a2.includes('icon') && !a2.includes('terminal'),
  );
  await page.screenshot({ path: shotPath('window', '6') });
  icon();
  await until(() => note() && !same(note().me, me));
  h = await until(() => context.pages().filter((q) => q != page && q.url().includes('127.0.0.1'))[0]);
  await h.waitForLoadState();
  await openNow(h);
  await until(() => page.isClosed(), 12);
  check('icon after a crash: the old window goes, a new one works', await h.evaluate(() => !!window.WINDOW));
  page = h;
  await sleep(1000);
  await page.evaluate(() => P || void openProject(H.list[0].path));
  await until(() => page.evaluate(() => !!P && !!map));
  await sleep(500);
  await page.evaluate(() => showPane('map'));
  await page.evaluate(() => showPane('chat'));
  await page.evaluate(() => showPane('preview'));
  await sleep(500);
  const n0 = context.pages().length;
  await page.hover('.pane[data-pane=chat] .tbar');
  await page.click('.pane[data-pane=chat] [data-out]');
  h = await until(() => context.pages().filter((q) => q.url().includes('panel=chat'))[0]);
  await h.waitForLoadState();
  await openNow(h);
  await h.waitForSelector('.pane[data-pane=chat]:not([hidden])');
  await sleep(1000);
  check(
    'a panel in its own program window, and the main one stays',
    context.pages().length === n0 + 1 && !page.isClosed() && (await h.evaluate(() => innerWidth)) > 300,
  );
  await h.screenshot({ path: shotPath('window', 'pop') });
  await h.close();
  await until(() => page.evaluate(() => Tiles.has(S.tree, 'chat')));
  check('closing it brings the panel back, PL0T keeps running', alive(note().me));
  await page.hover('.pane[data-pane=preview] .tbar');
  await page.click('.pane[data-pane=preview] [data-out]');
  h = await until(() => context.pages().filter((q) => q.url().includes('panel=preview'))[0]);
  await h.waitForLoadState();
  await openNow(h);
  await sleep(1500);
  me = note().me;
  await sleep(2000);
  await page.close({ runBeforeUnload: true }); // the way a person closes it, so the page can say goodbye
  await until(() => !alive(me), 30).catch((error) => {
    const left = context.pages().map((open) => open.url().replace(/key=\w+/, 'key'));
    console.log(`still open: ${left.join(', ') || 'no window'}`);
    console.log(fs.readFileSync(path.join(dir, 'hans', '.pl0t', 'log.txt'), 'utf8').slice(-600));
    throw error;
  });
  check(`closing the window ends PL0T`, note() == null);
  icon();
  const n = await until(note);
  await sleep(3000);
  run(['pkill', '-9', '-f', `user-data-dir=${dir}`]);
  await until(() => !alive(n.me), 45);
  check('also when the window crashes', true);
}

async function withScreen() {
  try {
    await main();
  } finally {
    run(['pkill', '-f', `user-data-dir=${dir}`]);
    const left = note();
    if (left) run(['kill', String(left.me)]);
    x.kill('SIGKILL');
  }
}

screenTest(withScreen);
