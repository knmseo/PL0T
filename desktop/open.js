'use strict';

/* What the desktop icon runs. It starts PL0T in the background and shows its window; if PL0T is already running, it only shows the window.
   PL0T ends by itself once its window is closed, but first lets Claude finish what it is doing. */
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const desk = require('../core/desk.js');
const { showWindow, windowGone, endWindow } = require('./browser.js');
const file = (n) => path.join(desk.home(), n);
const note = () => {
  try {
    return JSON.parse(fs.readFileSync(file('running.json'), 'utf8'));
  } catch {
    return null;
  }
};
const alive = async (url) => {
  try {
    const u = new URL(url);
    u.pathname = '/api/home';
    return (await fetch(u, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
};

/* A copy of this program without a terminal. What it prints goes to log.txt; the one before is kept as log-before.txt. */
function background(env = {}) {
  try {
    fs.renameSync(file('log.txt'), file('log-before.txt'));
  } catch {
    /* the first time, or still in use */
  }
  const log = fs.openSync(file('log.txt'), 'w', 0o600);
  spawn(process.execPath, [__filename], {
    detached: true,
    windowsHide: true,
    stdio: ['ignore', log, log],
    cwd: require('os').homedir(),
    env: { ...process.env, PL0T_RUN: '1', ...env },
  }).unref();
}

function alertBox(text) {
  if (process.platform === 'win32')
    spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        "Add-Type -AssemblyName PresentationFramework; [void][System.Windows.MessageBox]::Show($env:PL0T_SAY, 'PL0T')",
      ],
      { windowsHide: true, env: { ...process.env, PL0T_SAY: text } },
    );
  else if (process.platform === 'darwin')
    spawnSync('osascript', [
      '-e',
      'on run a',
      '-e',
      'display alert "PL0T" message (item 1 of a)',
      '-e',
      'end run',
      text,
    ]);
}

async function serve() {
  const { start } = require('../core/server.js');
  const again = process.env.PL0T_AGAIN ? JSON.parse(process.env.PL0T_AGAIN) : null;
  delete process.env.PL0T_AGAIN;
  delete process.env.PL0T_RUN;
  const reuse = process.env.PL0T_REUSE ? JSON.parse(process.env.PL0T_REUSE) : null;
  delete process.env.PL0T_REUSE;
  const tell = (x) => console.log(new Date().toISOString() + ' ' + x);
  let on;
  let pid = again?.pid || 0;
  const end = (why) => {
    tell('Ended: ' + why);
    on.stop();
    if (note()?.me === process.pid) fs.rmSync(file('running.json'), { force: true });
    setTimeout(() => process.exit(0), 300);
  };
  /* After an update the new version takes over the same address, so the open window only has to reload */
  const restart = () => {
    tell('Restarting for an update');
    const s = on.status();
    on.stop();
    background({ PL0T_AGAIN: JSON.stringify({ port: s.port, key: s.key, dir: s.dir, pid }) });
    setTimeout(() => process.exit(0), 300);
  };
  for (let i = 0; ; i++)
    try {
      on = await start(again?.dir && desk.isDir(again.dir) ? again.dir : undefined, {
        ...(again || (!i && reuse) ? { port: (again || reuse).port, key: (again || reuse).key } : {}),
        window: true,
        restart,
      });
      break;
    } catch (e) {
      if (reuse && !i) continue;
      if (e.code !== 'EADDRINUSE' || i > 40) throw e;
      await new Promise((r) => setTimeout(r, 150));
    }
  fs.mkdirSync(desk.home(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file('running.json'), JSON.stringify({ url: on.url, me: process.pid }), { mode: 0o600 });
  fs.rmSync(file('starting'), { force: true });
  tell(`Started ${require('../package.json').version}`);
  /* A mistake in one action shouldn't take the whole app down: it goes in the log */
  for (const s of ['uncaughtException', 'unhandledRejection'])
    process.on(s, (e) => tell('Problem: ' + (e?.stack || e)));
  if (!again)
    pid = showWindow(on.url, () => {
      pid = 0;
    });
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => end(s));
  const t = setInterval(() => {
    const s = on.status();
    if (s.watched || s.loading || s.busy) return;
    const closed = !s.pages && s.quiet > 6000;
    const lost = s.quiet > 20000 && windowGone(pid);
    if (closed || lost) {
      clearInterval(t);
      endWindow();
      end(closed ? 'the window was closed' : 'the window is gone');
    }
  }, 1500);
}

async function main() {
  if (process.env.PL0T_RUN) return serve();
  fs.mkdirSync(desk.home(), { recursive: true, mode: 0o700 });
  const up = note();
  if (up?.url && (await alive(up.url))) {
    showWindow(up.url);
    return;
  }
  /* If it stopped unexpectedly, it comes back at the same address, so a window that was left open finds it again */
  let reuse = {};
  try {
    const u = new URL(up.url);
    reuse = { PL0T_REUSE: JSON.stringify({ port: +u.port, key: u.searchParams.get('key') }) };
  } catch {
    /* a normal start */
  }
  /* Two quick double-clicks shouldn't start it twice */
  const lock = file('starting');
  try {
    if (Date.now() - fs.statSync(lock).mtimeMs > 8000) fs.rmSync(lock);
  } catch {
    /* there is none */
  }
  try {
    fs.closeSync(fs.openSync(lock, 'wx'));
  } catch {
    return;
  }
  background(reuse);
}

main().catch((e) => {
  console.error(e.stack);
  fs.rmSync(file('starting'), { force: true });
  alertBox(`PL0T couldn't start.\n\n${e.message}`);
  process.exit(1);
});
