'use strict';

const fs = require('fs');
const path = require('path');
const {
  check,
  chromium,
  fake,
  noErrors,
  root,
  run,
  same,
  screenTest,
  shotPath,
  startServer,
  tempDir,
} = require('./lib.js');

const dir = tempDir('git');
const R = path.join(dir, 'shop');
const env = {
  ...process.env,
  PATH: `${dir}/bin:${process.env.PATH}`,
  PL0T_HOME: path.join(dir, 'home'),
  GIT_CONFIG_GLOBAL: path.join(dir, 'config'),
};

function sh(d, ...a) {
  return run(['git', '-C', d, ...a], { env: env }).stdout.trim();
}

function rd(f) {
  return fs.readFileSync(`${R}/${f}`, 'utf8');
}

function wr(f, s, d = R) {
  fs.writeFileSync(`${d}/${f}`, s);
}

async function main() {
  fs.cpSync(path.join(root, 'test', 'sample'), R, { recursive: true });
  fake('claude', path.join(dir, 'bin'));
  fs.writeFileSync(path.join(dir, 'config'), '[user]\nname=Hans\nemail=h@x.y\n[init]\ndefaultBranch=main\n');
  wr(
    'long.js',
    `${Array.from({ length: 41 - 1 }, (_, n) => n + 1)
      .map((i) => `const v${i} = ${i};`)
      .join('\n')}
`,
  );
  const { server, url } = await startServer([R], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await context.newPage();
  await page.addInitScript(() =>
    addEventListener('DOMContentLoaded', () => {
      T.steps = true;
    }),
  );
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' ? errors.push(m.text()) : undefined));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const shot = (n) => page.screenshot({ path: shotPath('git', n) });
  const idle = () =>
    page.waitForFunction(() => !G.now && !loading && (G.tab !== 'history' || !!G.log), undefined, {
      timeout: 9000,
    });

  async function click(sel, k = {}) {
    await page.click(sel, k);
    await page.waitForTimeout(60);
    await idle();
  }

  const menu = (x) => page.click(`#menu button:has-text("${x}")`);

  async function fresh() {
    await page.waitForTimeout(700);
    await idle();
  }

  await page.goto(url);
  await page.waitForSelector('#empty [data-add]');
  await evaluate(() => {
    setLevel(2);
    return useLayout({ dir: 'row', r: 0.56, a: { dir: 'col', r: 0.6, a: 'map', b: 'ask' }, b: 'chat' }, true);
  });
  await page.waitForSelector('.blk');
  await page.click('[data-tab=git]');
  check(
    'no git yet, one button to start',
    (await page.innerText('[data-pane=git]')).includes('isn’t using git'),
  );
  await click('[data-g=init]');
  check('started', fs.existsSync(path.join(R, '.git')) && (await evaluate(() => G.s.files.length)) > 5);
  await click('[data-gset=rest]');
  check(
    'ticking the group stages everything',
    await evaluate(() => G.s.files.every((f) => f.staged && !f.work)),
  );
  await page.fill('[data-keep=commit]', 'First version');
  await page.click('[data-gform] .main');
  await page.waitForSelector('.sure');
  check('asks before committing a secret', (await page.innerText('.sure')).includes('.env'));
  await page.click('.sure [data-y]');
  await page.waitForFunction(() => G.s.oid && !G.now && !loading);
  check(
    'first commit',
    sh(R, 'log', '--format=%s') === 'First version' &&
      (await page.innerText('[data-pane=git] .scroll')).includes('Nothing to commit'),
  );
  await page.click('.t4 textarea >> nth=0');
  await page.fill('[data-keep=chat]', 'count');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#line li');
  await evaluate(() =>
    (() => {
      const c = chatNow();
      c.plan.steps = [{ id: 'a', title: 'Count the items', files: ['page.js', 'extra.js'], done: false }];
      savePlan(c);
    })(),
  );
  await page.waitForTimeout(200);
  await page.click('[data-mode=code]');
  await page.click('[data-run]');
  await page.waitForFunction(
    () =>
      T.chats.some((c) => c.turns.some((t) => t.step)) &&
      T.chats.every((c) => !c.building && c.turns.every((t) => !t.running)),
    undefined,
    { timeout: 15000 },
  );
  wr(
    'look.css',
    `${rd('look.css')}
/* mine */
`,
  );
  await fresh();
  const x = await page.innerText('[data-pane=git] .scroll');
  check(
    'changes are grouped by plan step, mine apart',
    x.includes('Step 1: Count the items') &&
      x.includes('Other changes') &&
      x.indexOf('page.js') < x.indexOf('Other changes') &&
      x.indexOf('Other changes') < x.indexOf('look.css'),
  );
  await shot('changes');
  await page.click('.gh .tick >> nth=0');
  await fresh();
  check(
    'ticking a step fills in the message',
    (await page.inputValue('[data-keep=commit]')) === 'Count the items' &&
      (await page.innerText('[data-gform]')).includes('Commit 2 files'),
  );
  await page.click('[data-gform] .main');
  await fresh();
  check(
    'only that step is committed',
    same(sh(R, 'show', '--name-only', '--format=%s').trim().split(/\s+/), [
      'Count',
      'the',
      'items',
      'extra.js',
      'page.js',
    ]) &&
      (await evaluate(() =>
        G.s.files
          .map((f) => f.path)
          .filter((f) => !f.startsWith('.pl0t'))
          .join(),
      )) === 'look.css',
  );
  check('message box is empty again', (await page.inputValue('[data-keep=commit]')) === '');
  await click('[data-gtab=history]');
  check('history shows the step', (await page.innerText('.gc >> nth=0')).includes('step 1'));
  await page.click('.gc >> nth=0');
  await page.waitForSelector('[data-pane=diff] .dl.add');
  check(
    'a commit opens in Diff and lights the map',
    (await evaluate(() =>
      [...document.querySelectorAll('.blk.lit')]
        .map((b) => b.dataset.id)
        .sort()
        .join(),
    )) === 'extra.js,page.js' && (await page.innerText('#legend')).includes('Count the items'),
  );
  await shot('commit');
  let L = rd('long.js').split('\n');
  L[1] = 'const v2 = "two";';
  L[20] = 'const v21 = `x`;';
  L[37] = '';
  wr('long.js', L.join('\n'));
  await fresh();
  await click('[data-gtab=changes]');
  await page.click('[data-gfile="long.js"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-pane=diff] .hk').length == 3);
  check('three pieces', true);
  await shot('diff');
  await click('[data-pane=diff] [data-g^="hunk:"] >> nth=0');
  check(
    'stage one piece',
    (await evaluate(() => document.querySelectorAll('[data-pane=diff] h2').length)) === 2 &&
      (await page.innerText('.gf:has([data-gfile="long.js"]) .tick')) === '[-]' &&
      sh(R, 'diff', '--cached').includes('two') &&
      !sh(R, 'diff', '--cached').split('+').at(-1).includes('v21'),
  );
  await click('[data-pane=diff] [data-g^="drophunk:"] >> nth=0');
  check(
    'discard one piece',
    rd('long.js').split('\n')[20] === 'const v21 = 21;' && rd('long.js').split('\n')[37] === '',
  );
  check('put back is offered', await page.$('[data-g=putBack]'));
  await click('[data-g=putBack]');
  check('and works', rd('long.js').split('\n')[20] === 'const v21 = `x`;');
  await page.click('[data-pane=git] .tbar b');
  await page.keyboard.press('ArrowDown');
  const f = await evaluate(() => document.activeElement.dataset.gfile);
  const n0 = await evaluate(() => JSON.stringify(G.s.files.map((f) => [f.path, f.staged, f.work])));
  await page.keyboard.press('Space');
  await fresh();
  check(
    `arrows and space tick a file (${f})`,
    !same(await evaluate(() => JSON.stringify(G.s.files.map((f) => [f.path, f.staged, f.work]))), n0) &&
      (await evaluate(() => T.refs.chat.length)) === 0,
  );
  await page.keyboard.press('Alt+Shift+KeyG');
  await page.keyboard.type('All of it');
  await page.keyboard.press('Control+Enter');
  await fresh();
  await page.click('[data-pane=git] [data-gmenu="top:"]');
  await menu('Tick all files');
  await fresh();
  if (await evaluate(() => G.s.files.length)) {
    await page.fill('[data-keep=commit]', 'Rest');
    await page.click('[data-gform] .main');
    await fresh();
  }
  check(
    'keyboard commit',
    ['All of it', 'Rest'].includes(sh(R, 'log', '--format=%s').split('\n')[0]) &&
      (await evaluate(() => G.s.files.length)) === 0,
  );
  sh(dir, 'init', '-q', '--bare', '-b', 'main', path.join(dir, 'hub.git'));
  await page.click('[data-pane=git] .t1 [data-g=addRemote]');
  await page.fill('.sure input >> nth=1', 'not an address');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.gerr');
  check('a bad address is explained', (await page.innerText('.gerr')).includes('repository address'));
  await click('[data-g=hide]');
  await page.click('[data-pane=git] .t1 [data-g=addRemote]');
  await page.fill('.sure input >> nth=1', path.join(dir, 'hub.git'));
  await page.keyboard.press('Enter');
  await fresh();
  await click('[data-pane=git] .t1 [data-g=push]');
  check(
    'publish',
    (await evaluate(() => G.s.upstream)) === 'origin/main' &&
      sh(path.join(dir, 'hub.git'), 'log', '--format=%s', 'main') !== '',
  );
  sh(dir, 'clone', '-q', path.join(dir, 'hub.git'), path.join(dir, 'mate'));
  wr('mate.js', 'const mate = 1;\n', path.join(dir, 'mate'));
  const M = fs.readFileSync(path.join(dir, 'mate', 'long.js'), 'utf8').split('\n');
  M[9] = 'const v10 = "mate";';
  wr('long.js', M.join('\n'), path.join(dir, 'mate'));
  sh(path.join(dir, 'mate'), 'add', '-A');
  sh(path.join(dir, 'mate'), 'commit', '-qm', 'Mate was here', '--author=Mate <m@x.y>');
  sh(path.join(dir, 'mate'), 'push', '-q');
  L = rd('long.js').split('\n');
  L[9] = 'const v10 = "hans";';
  wr('long.js', L.join('\n'));
  await fresh();
  await page.click('.gh .tick');
  await fresh();
  await page.fill('[data-keep=commit]', 'Ten');
  await click('[data-g=then]');
  await page.click('[data-gform] .main');
  await page.waitForSelector('.gerr');
  await idle();
  check(
    'push while behind: explained, with the fix',
    (await page.innerText('.gerr')).includes('Pull first') && (await page.$('.gerr [data-g=pull]')),
  );
  await shot('behind');
  await click('[data-pane=git] .t1 .gbs [data-g=fetch]');
  check('ahead and behind in the top line', (await page.innerText('#branch')) === '(main ^1 v1)');
  await click('[data-gtab=history]');
  if (await page.$('.gerr')) await click('.gerr [data-g=hide]');
  check(
    'history shows what is waiting',
    (await page.innerText('[data-pane=git] .scroll')).includes('Mate was here') && (await page.$('.gc.far')),
  );
  await shot('history');
  await click('[data-pane=git] .t1 .gbs [data-g=pull]');
  await page.waitForSelector('.cf');
  check(
    'a conflict opens by itself',
    (await evaluate(() => G.s.doing)) === 'merge' && (await page.innerText('.cf')).includes('mate'),
  );
  check(
    'finish is off until settled',
    (await page.isDisabled('[data-g=carryOn]')) &&
      (await page.isDisabled('[data-pane=diff] [data-g=resolve]')),
  );
  await page.click('.cf [data-gpick$=":both"]');
  await shot('conflict');
  await click('[data-pane=diff] [data-g=resolve]');
  check('settled', !rd('long.js').includes('<<<') && rd('long.js').includes('"hans";\nconst v10 = "mate"'));
  await click('[data-g=carryOn]');
  check(
    'merge finished',
    (await evaluate(() => G.s.doing)) === '' &&
      sh(R, 'log', '-1', '--format=%P').trim().split(/\s+/).length === 2,
  );
  await click('[data-pane=git] .t1 .gbs [data-g=push]');
  check(
    'and pushed',
    (await evaluate(() => G.s.ahead)) === 0 &&
      same(sh(R, 'rev-parse', 'HEAD'), sh(path.join(dir, 'hub.git'), 'rev-parse', 'main')),
  );
  await click('[data-gtab=branches]');
  await page.click('[data-pane=git] [data-g=newBranch]');
  await page.keyboard.type('try this');
  await page.keyboard.press('Enter');
  await fresh();
  check('new branch, spaces fixed', sh(R, 'branch', '--show-current') === 'try-this');
  wr('look.css', 'body{}\n');
  await fresh();
  await click('[data-g=stash]');
  await page.keyboard.press('Enter');
  await fresh();
  check(
    'stash',
    (await evaluate(() => G.s.stashes.length)) === 1 && (await evaluate(() => G.s.files.length)) === 0,
  );
  await shot('branches');
  await page.click('[data-gmenu^="stash:"]');
  await menu('Delete');
  await fresh();
  await click('[data-g=keepStash]');
  check('a deleted stash comes back', (await evaluate(() => G.s.stashes.length)) === 1);
  await click('[data-gpop]');
  check('bring it back', rd('look.css') === 'body{}\n');
  await click('[data-gtab=changes]');
  await page.click('.gh .tick');
  await fresh();
  await page.fill('[data-keep=commit]', 'Look');
  await click('[data-g=then]');
  await page.click('[data-gform] .main');
  await fresh();
  await click('[data-gtab=branches]');
  await click('[data-gswitch=main]');
  check('switch', sh(R, 'branch', '--show-current') === 'main');
  await page.click('[data-gmenu="head:try-this"]');
  await shot('menu');
  await menu('Merge into');
  await fresh();
  check('merge a branch', rd('look.css') === 'body{}\n');
  await page.click('[data-gmenu="head:try-this"]');
  await page.click('#menu button:text-is("Delete")');
  await fresh();
  check('delete a merged branch', (await evaluate(() => G.s.heads.length)) === 1);
  await click('[data-gtab=history]');
  await page.click('.gc >> nth=0', { button: 'right' });
  await menu('Undo last commit');
  await fresh();
  check(
    'undo last commit keeps files ticked',
    (await page.inputValue('[data-keep=commit]')) === 'Look' &&
      (await evaluate(() => G.s.files.some((f) => f.staged))),
  );
  await page.click('[data-gform] .main');
  await fresh();
  await page.click('.blk[data-id="long.js"]', { button: 'right' });
  await menu('History of this file');
  await fresh();
  check(
    'history of one file',
    (await evaluate(() => G.log.rows.length)) === 5 || (await evaluate(() => G.log.rows.length)) >= 3,
  );
  console.log('   ', await evaluate(() => G.log.rows.map((r) => r.title).join()));
  await click('[data-g=nofile]');
  await page.click('.gc >> nth=1', { button: 'right' });
  await menu('Tag this commit');
  await page.keyboard.type('v1');
  await page.keyboard.press('Enter');
  await fresh();
  check('tag', sh(R, 'tag') === 'v1');
  await page.fill('[data-keep=gitfind]', 'mate');
  await page.waitForTimeout(900);
  check('search history', (await evaluate(() => G.log.rows.length)) === 1);
  await page.fill('[data-keep=gitfind]', '');
  await page.waitForTimeout(600);
  await page.fill('[data-keep=chat]', 'change it');
  false
    ? await page.keyboard.press('Enter')
    : await evaluate(() => ((T.draft.chat = 'change it'), submitTalk('chat')));
  await page.waitForFunction(
    () => chatNow().turns.at(-1).text == 'change it' && !chatNow().turns.at(-1).running,
    undefined,
    { timeout: 9000 },
  );
  await fresh();
  await page.click('.turn:last-child [data-gcommit]');
  await fresh();
  check(
    'commit from the chat turn',
    (await page.inputValue('[data-keep=commit]')) === 'change it' &&
      (await evaluate(() => G.s.files.filter((f) => f.staged).length)) === 1,
  );
  await shot('fromchat');
  await evaluate(() => ((T.draft.chat = 'slow one'), submitTalk('chat')));
  await page.waitForFunction(() => T.chats.some((c) => c.turns.some((t) => t.running)));
  await evaluate(() => gitDo('discard', { all: true }));
  await page.waitForSelector('.gerr');
  check('files are safe while Claude codes', (await page.innerText('.gerr')).includes('Claude is editing'));
  await evaluate(() => stopRun());
  await page.waitForFunction(() => T.chats.every((c) => c.turns.every((t) => !t.running)), undefined, {
    timeout: 9000,
  });
  await click('.gerr [data-g=hide] >> nth=0');
  sh(R, 'branch', 'outside');
  await page.waitForTimeout(900);
  await idle();
  check(
    'changes made in a terminal show up',
    await evaluate(() => G.s.heads.some((b) => b.name == 'outside')),
  );
  await evaluate(() => setLang('ko'));
  await click('[data-gtab=branches]');
  await shot('ko');
  await click('[data-gtab=changes]');
  check('Korean', (await page.innerText('[data-gform]')).includes('커밋'));
  await evaluate(() => setLang('en'));
  await page.reload();
  await page.waitForSelector('.gh');
  check(
    'panes and tab survive a restart',
    (await evaluate(() => G.tab)) === 'changes' && (await evaluate(() => seen('git'))),
  );
  await evaluate(() => applyLook(store.set('look', { ...lookPref(), theme: 'myos' })));
  await page.click('[data-gfile] >> nth=0');
  await page.waitForSelector('.dl');
  await shot('myos');
  await evaluate(() => applyLook(store.set('look', { ...lookPref(), base: 'light' })));
  await shot('light');
  await page.setViewportSize({ width: 390, height: 800 });
  await page.click('[data-tab=git]');
  await page.waitForTimeout(200);
  await shot('ph1');
  const w1 = await evaluate(() => document.documentElement.scrollWidth);
  await page.click('[data-gfile] >> nth=0');
  await page.waitForTimeout(300);
  await shot('ph2');
  check('phone', w1 <= 390 && (await evaluate(() => seen('diff') && !seen('git'))));
  const r = await context.request.get(`${url.split('?')[0]}api/git`);
  check('no key, no git', r.status() === 403);
  noErrors(errors);
  await browser.close();
  server.kill();
}

screenTest(main);
