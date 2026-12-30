/* Checks the desktop icon's program with a stand-in for the browser: starting, reusing, ending and updating. macOS and Linux only. */
import { install } from '../fakes/install.js';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFileSync, spawnSync } from 'child_process';
import { spawn } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';

const testDir = fileURLToPath(new URL('..', import.meta.url));
if (process.platform === 'win32') {
  console.log('skipped on Windows');
  process.exit(0);
}
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pw-')));
const app = path.join(tmp, "it's here");
const far = path.join(tmp, 'far.git');
const home = path.join(tmp, 'home');
const shop = path.join(tmp, 'shop');
const opened = path.join(tmp, 'opened');
const bin = path.join(tmp, 'bin');
const sh = (dir, ...a) =>
  execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const src = path.join(tmp, 'src');
fs.cpSync(path.join(testDir, '..'), src, { recursive: true, filter: (f) => path.basename(f) !== '.git' });
sh(src, 'init', '-q', '-b', 'main');
sh(src, 'add', '-A');
sh(src, 'commit', '-qm', 'one');
execFileSync('git', ['clone', '-q', '--bare', src, far]);
execFileSync('git', ['clone', '-q', far, app]);
sh(src, 'remote', 'add', 'origin', far);
fs.cpSync(path.join(testDir, 'sample'), shop, { recursive: true });
fs.mkdirSync(bin);
/* The stand-in: loads the page, listens like the page does, and leaves when it is told to */
fs.writeFileSync(
  path.join(bin, 'browser.js'),
  `const fs=require('fs'),u=new URL(process.argv.find((x)=>x.startsWith('--app=')).slice(6));fs.appendFileSync(${JSON.stringify(opened)},process.pid+' '+u.href+'\\n');let stop;const me='w'+process.pid,go=async()=>{for(;;){try{const r=await fetch(new URL('/api/events'+u.search+'&me='+me,u));for await(const x of r.body);}catch{}if(stop)return;await new Promise(r=>setTimeout(r,200));}};process.on('SIGTERM',()=>{stop=true;fetch(new URL('/api/do/bye'+u.search,u),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({me})}).catch(()=>{}).finally(()=>process.exit(0))});go();`,
);
fs.writeFileSync(
  path.join(bin, 'browser'),
  `#!/bin/sh\nexec '${process.execPath}' '${bin}/browser.js' "$@"\n`,
  { mode: 0o755 },
);
install('claude', bin);
const env = {
  ...process.env,
  PL0T_HOME: home,
  PL0T_BROWSER: path.join(bin, 'browser'),
  PATH: bin + path.delimiter + process.env.PATH,
  FAKE_LOG: path.join(tmp, 'log'),
};
const icon = () => {
  const t = Date.now();
  const r = spawnSync(process.execPath, [path.join(app, 'desktop', 'open.js')], { env, encoding: 'utf8' });
  return { took: Date.now() - t, ...r };
};
const wins = () => {
  try {
    return fs
      .readFileSync(opened, 'utf8')
      .trim()
      .split('\n')
      .map((l) => {
        const [pid, url] = l.split(' ');
        return { pid: +pid, url };
      });
  } catch {
    return [];
  }
};
const note = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(home, 'running.json'), 'utf8'));
  } catch {
    return null;
  }
};
const lives = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const until = async (f, ms = 20000) => {
  const t = Date.now();
  const yes = async () => {
    try {
      return await f();
    } catch {
      return false;
    }
  };
  while (!(await yes())) {
    if (Date.now() - t > ms) throw Error('took too long: ' + f);
    await nap(60);
  }
};
const ask = async (what, body) => {
  const u = new URL(note().url);
  u.pathname = '/api/' + what;
  const r = await fetch(
    u,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  );
  return r.json();
};
const tests = {
  async 'the icon starts it in the background and shows a window'() {
    const r = icon();
    assert.equal(r.status, 0);
    assert(r.took < 3000);
    await until(() => wins().length === 1);
    assert.equal(wins()[0].url, note().url);
    assert.equal(fs.statSync(path.join(home, 'running.json')).mode & 0o77, 0);
    assert.match(
      await (await fetch(note().url)).text(),
      /window\.WINDOW = true; window\.VERSION = "\d+\.\d+\.\d+"/,
    );
  },
  async 'the icon again: same program, another window'() {
    const me = note().me;
    icon();
    await until(() => wins().length === 2);
    assert.equal(note().me, me);
    assert.equal(wins()[1].url, wins()[0].url);
    process.kill(wins()[1].pid);
  },
  async 'only web pages can be opened outside the window'() {
    for (const url of ['file:///etc/passwd', 'javascript:alert(1)', 'calc.exe', ''])
      assert.equal((await ask('do/link', { url })).ok, false);
  },
  async 'an update shows what is new, then the same address comes back with the new version and the same project'() {
    assert.deepEqual((await ask('do/check', {})).news, []);
    fs.appendFileSync(path.join(src, 'ui', 'styles', 'base.css'), '/* newer */\n');
    sh(src, 'commit', '-qam', 'Newer look');
    sh(src, 'push', '-q', 'origin', 'main');
    assert.deepEqual((await ask('do/check', {})).news, ['Newer look']);
    assert.equal((await ask('do/check', {})).latest, undefined);
    const pk = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8'));
    const had = pk.version;
    pk.version = '9.1.0';
    fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify(pk));
    const log = path.join(src, 'CHANGELOG.md');
    fs.writeFileSync(
      log,
      fs
        .readFileSync(log, 'utf8')
        .replace(
          '\n## ',
          '\n## 9.1.0, 1 May 2027\n- **Bold** new thing\n- Second\n\n## 9.0.0\n- Older new thing\n\n## ',
        ),
    );
    sh(src, 'commit', '-qam', 'Nine');
    sh(src, 'push', '-q', 'origin', 'main');
    const got = await ask('do/check', {});
    assert.equal(got.latest, '9.1.0');
    assert.deepEqual(got.notes, [
      { v: '9.1.0', date: '1 May 2027', items: ['**Bold** new thing', 'Second'] },
      { v: '9.0.0', date: '', items: ['Older new thing'] },
    ]);
    assert.equal((await ask('do/notes', {})).notes[0].v, had);
    await ask('do/open', { path: shop });
    const was = note();
    assert.deepEqual(await ask('do/update', {}), { ok: true, restarts: true });
    await until(() => note() && note().me !== was.me);
    assert.equal(note().url, was.url);
    assert.equal((await ask('home')).open, shop);
    assert.match(await (await fetch(new URL('/ui/styles/base.css', was.url))).text(), /newer/);
    await until(() => !lives(was.me));
    assert.equal(wins().length, 2);
  },
  async 'your own changes are never overwritten by an update'() {
    fs.appendFileSync(path.join(app, 'ui', 'styles', 'base.css'), '/* mine */\n');
    fs.appendFileSync(path.join(src, 'ui', 'styles', 'base.css'), '/* newest */\n');
    sh(src, 'commit', '-qam', 'Newest');
    sh(src, 'push', '-q', 'origin', 'main');
    await ask('do/check', {});
    const r = await ask('do/update', {});
    assert.equal(r.why, 'noupdate');
    assert.match(r.said, /base\.css/);
    assert.match(fs.readFileSync(path.join(app, 'ui', 'styles', 'base.css'), 'utf8'), /mine/);
  },
  async 'no update while Claude is working'() {
    await ask('do/say', { mode: 'code', text: 'slow one' });
    assert.equal((await ask('do/update', {})).why, 'busy');
  },
  async 'closing the window lets Claude finish, then it ends'() {
    const { me } = note();
    const url = note().url;
    process.kill(wins()[0].pid);
    await nap(1000);
    const talk = async () => {
      const u = new URL(url);
      u.pathname = '/api/talk';
      return (await fetch(u)).json();
    };
    assert((await talk()).chats[0].turns[0].running);
    await ask('do/stop', {});
    await until(() => !lives(me), 25000);
    assert.equal(note(), null);
  },
  async 'a lost connection or a slow project is not a closed window'() {
    const { start } = await import(pathToFileURL(path.join(app, 'core', 'server.js')).href);
    const s = await start(shop, { window: true });
    const call = (p, b) => {
      const u = new URL(s.url);
      const [name, me] = p.split('?me=');
      u.pathname = name;
      if (me) u.searchParams.set('me', me);
      const c = new AbortController();
      return {
        cut: () => c.abort(),
        got: fetch(u, {
          signal: c.signal,
          ...(b
            ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }
            : {}),
        }),
      };
    };
    assert.equal(s.status().loading, true);
    const a = call('/api/events?me=one');
    await a.got;
    assert.deepEqual([s.status().loading, s.status().pages, s.status().watched], [false, 1, 1]);
    a.cut();
    await nap(150);
    assert.deepEqual([s.status().pages, s.status().watched], [1, 0]);
    await call('/api/do/bye', { me: 'one' }).got;
    await nap(50);
    assert.deepEqual([s.status().pages, s.status().loading], [0, false]);
    await (await call('/').got).text();
    await nap(50);
    assert.equal(s.status().loading, true);
    s.stop();
  },
  async 'a panel’s window that crashed does not keep it running once the main one is closed'() {
    const { start } = await import(pathToFileURL(path.join(app, 'core', 'server.js')).href);
    const s = await start(shop, { window: true });
    const at = (p) => {
      const u = new URL(s.url);
      u.pathname = p;
      return u;
    };
    const post = (what, b) =>
      fetch(at('/api/do/' + what), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(b),
      });
    const open = async (me) => {
      const c = new AbortController();
      const u = at('/api/events');
      u.searchParams.set('me', me);
      await fetch(u, { signal: c.signal });
      return c;
    };
    await post('onlyMe', { me: '100main' });
    const main = await open('100main');
    const panel = await open('200panel');
    assert.equal(s.status().pages, 2);
    panel.abort();
    await nap(100);
    assert.equal(s.status().pages, 2);
    main.abort();
    await post('bye', { me: '100main' });
    await nap(50);
    assert.equal(s.status().pages, 0);
    s.stop();
  },
  async 'after a crash it comes back at the same address, and keeps the old log'() {
    const before = wins().length;
    icon();
    await until(() => note() && wins().length === before + 1);
    const was = note();
    const n = wins().length;
    await until(async () => (await ask('home')).list);
    process.kill(was.me, 'SIGKILL');
    await until(() => !lives(was.me));
    icon();
    await until(() => note().me !== was.me);
    assert.equal(note().url, was.url);
    assert.match(fs.readFileSync(path.join(home, 'log-before.txt'), 'utf8'), /Started \d/);
    await until(() => wins().length === n + 1);
    await nap(3000);
    /* both windows have found it */ for (const w of wins().slice(-2)) if (lives(w.pid)) process.kill(w.pid);
    await until(() => !note(), 60000);
    assert.match(fs.readFileSync(path.join(home, 'log.txt'), 'utf8'), /Ended: the window was closed/);
  },
  async 'and the icon starts it fresh'() {
    const n = wins().length;
    icon();
    await until(() => wins().length === n + 1 && note());
    process.kill(note().me);
    await until(() => !note());
    process.kill(wins().at(-1).pid);
  },
  async 'what stays in a Mac’s Dock is ended, and nothing else'() {
    const browserFile = pathToFileURL(path.join(app, 'desktop', 'browser.js')).href;
    const dir = path.join(home, 'window');
    const lock = path.join(dir, 'SingletonLock');
    const hold = (...x) =>
      spawn(process.execPath, ['-e', 'setInterval(()=>{},9e8)', '--', ...x], { stdio: 'ignore' });
    const mine = hold('--user-data-dir=' + dir);
    const other = hold('--user-data-dir=/else');
    const end = (p) => {
      fs.rmSync(lock, { force: true });
      fs.symlinkSync('my-mac-' + p.pid, lock);
      execFileSync(
        process.execPath,
        ['--input-type=module', '-e', `(await import(${JSON.stringify(browserFile)})).endWindow()`],
        { env },
      );
    };
    await nap(200);
    end(other);
    end(mine);
    await nap(300);
    assert(other.exitCode === null && other.signalCode === null);
    assert.equal(mine.signalCode, 'SIGTERM');
    other.kill();
    fs.rmSync(lock);
  },
  async 'a Homebrew update of Node does not break the Mac app'() {
    const { mac, steady } = await import(pathToFileURL(path.join(app, 'desktop', 'shortcut.js')).href);
    const old = '/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node';
    assert.equal(
      steady(old, () => true),
      '/opt/homebrew/opt/node@22/bin/node',
    );
    assert.equal(
      steady(old, () => false),
      old,
    );
    assert.equal(
      steady('/usr/local/bin/node', () => true),
      '/usr/local/bin/node',
    );
    const d = path.join(tmp, 'Desk2');
    const run = path.join(d, 'PL0T.app', 'Contents', 'MacOS', 'PL0T');
    const said = path.join(tmp, 'said');
    const few = path.join(tmp, 'few');
    fs.mkdirSync(d);
    fs.mkdirSync(few);
    mac(d);
    fs.writeFileSync(path.join(few, 'osascript'), `#!/bin/sh\necho "$2" > '${said}'\n`, { mode: 0o755 });
    fs.writeFileSync(
      run,
      fs
        .readFileSync(run, 'utf8')
        .replace(/^N=.*$/m, "N='/gone/node'")
        .replace(/^export PATH=.*$/m, `export PATH='${few}'`),
    );
    const n = wins().length;
    execFileSync('/bin/sh', [run], { env });
    assert.match(fs.readFileSync(said, 'utf8'), /missing or broken/);
    assert.equal(wins().length, n);
    fs.symlinkSync(process.execPath, path.join(few, 'node'));
    fs.writeFileSync(
      run,
      fs.readFileSync(run, 'utf8').replace(/^export PATH=.*$/m, `export PATH='${few}:/usr/bin:/bin'`),
    );
    execFileSync('/bin/sh', [run], { env });
    await until(() => wins().length === n + 1 && note());
    process.kill(note().me);
    process.kill(wins().at(-1).pid);
    await until(() => !note());
  },
  async 'the Mac app runs the same program, whatever the folder is called'() {
    const { mac } = await import(pathToFileURL(path.join(app, 'desktop', 'shortcut.js')).href);
    const d = path.join(tmp, 'Desk');
    fs.mkdirSync(d);
    mac(d);
    mac(d);
    const n = wins().length;
    execFileSync(path.join(d, 'PL0T.app', 'Contents', 'MacOS', 'PL0T'), {
      env: { ...env, PATH: '/usr/bin:/bin' },
    });
    await until(() => wins().length === n + 1 && note());
    process.kill(note().me);
    process.kill(wins().at(-1).pid);
    await until(() => !note());
  },
};
(async () => {
  for (const [name, fn] of Object.entries(tests)) {
    try {
      await fn();
      console.log('ok   ' + name);
    } catch (e) {
      console.log('FAIL ' + name + '\n' + e.stack);
      process.exitCode = 1;
      break;
    }
  }
  for (const x of [...wins().map((x) => x.pid), note()?.me]) if (x && lives(x)) process.kill(x);
  await nap(500);
  fs.rmSync(tmp, { recursive: true, force: true });
})();
