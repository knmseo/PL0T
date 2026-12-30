'use strict';

/* The window: Chrome, Edge or Brave showing only PL0T, without tabs or an address bar. It gets a profile of its own, apart from your normal browsing. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFileSync } = require('child_process');
const desk = require('../core/desk.js');
const { openOut } = require('../core/programs.js');

function candidates() {
  const e = process.env;
  const h = os.homedir();
  if (e.PL0T_BROWSER) return [e.PL0T_BROWSER];
  if (process.platform === 'win32')
    return [
      'Google\\Chrome\\Application\\chrome.exe',
      'Microsoft\\Edge\\Application\\msedge.exe',
      'BraveSoftware\\Brave-Browser\\Application\\brave.exe',
    ].flatMap((x) =>
      [e.ProgramFiles, e['ProgramFiles(x86)'], e.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, x)),
    );
  if (process.platform === 'darwin')
    return ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium'].flatMap((n) =>
      ['/Applications', path.join(h, 'Applications')].map((d) => `${d}/${n}.app/Contents/MacOS/${n}`),
    );
  return [
    'google-chrome',
    'google-chrome-stable',
    'chromium',
    'chromium-browser',
    'microsoft-edge',
    'brave-browser',
  ].flatMap((n) =>
    (e.PATH || '')
      .split(':')
      .filter(Boolean)
      .map((d) => path.join(d, n)),
  );
}

const isFile = (p) => {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
};

/* -> the window's process number, or 0 when it opened as a normal browser tab.
   When that browser was already running, the new process hands over to it and ends at once: then handed() is called, because its number says nothing. */
function showWindow(url, handed = () => {}) {
  const file = candidates().find(isFile);
  const dir = path.join(desk.home(), 'window');
  if (!file) {
    openOut(url);
    return 0;
  }
  const first = !fs.existsSync(dir);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const c = spawn(
    file,
    [
      '--app=' + url,
      '--user-data-dir=' + dir,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-mode',
      '--hide-crash-restore-bubble',
      ...(process.platform === 'darwin' ? ['--use-mock-keychain'] : []),
      ...(first ? ['--window-size=1440,900'] : []),
    ],
    { stdio: 'ignore', detached: true },
  );
  const t = Date.now();
  c.on('error', () => openOut(url));
  c.on('exit', () => {
    if (Date.now() - t < 10000) handed();
  });
  c.unref();
  return c.pid || 0;
}

/* On Mac and Linux the browser notes its real process number in its profile folder */
const lockPid = () => {
  try {
    return +/-(\d+)$/.exec(fs.readlinkSync(path.join(desk.home(), 'window', 'SingletonLock')))[1];
  } catch {
    return 0;
  }
};

/* true only when it's certain the window's browser is no longer running */
function windowGone(pid) {
  const p = (process.platform !== 'win32' && lockPid()) || pid;
  if (!p) return false;
  try {
    process.kill(p, 0);
    return false;
  } catch (e) {
    return e.code !== 'EPERM';
  }
}

/* On a Mac, a browser stays in the Dock after its last window closes. This ends PL0T's own one, and only that: it goes by the profile folder. */
function endWindow() {
  if (process.platform === 'win32') return;
  const dir = path.join(desk.home(), 'window');
  try {
    const pid = lockPid();
    if (
      pid &&
      execFileSync('ps', ['-ww', '-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).includes(
        '--user-data-dir=' + dir,
      )
    )
      process.kill(pid);
  } catch {
    /* it already ended */
  }
}

module.exports = { showWindow, windowGone, endWindow };
