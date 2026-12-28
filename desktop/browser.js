'use strict';
/* The window: Chrome, Edge or Brave showing only PL0T, without tabs or an address bar. It gets a profile of its own, apart from your normal browsing. */
const fs = require('fs'), path = require('path'), os = require('os'), { spawn, execFileSync } = require('child_process'), desk = require('../core/desk.js'), { openOut } = require('../core/programs.js');
function candidates() {
  const e = process.env, h = os.homedir(); if (e.PL0T_BROWSER) return [e.PL0T_BROWSER];
  if (process.platform === 'win32') return ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'].flatMap((x) => [e.ProgramFiles, e['ProgramFiles(x86)'], e.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, x)));
  if (process.platform === 'darwin') return ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium'].flatMap((n) => ['/Applications', path.join(h, 'Applications')].map((d) => `${d}/${n}.app/Contents/MacOS/${n}`));
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser'].flatMap((n) => (e.PATH || '').split(':').filter(Boolean).map((d) => path.join(d, n)));
}
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
/* -> the window's process number, or 0 when it opened as a normal browser tab */
function showWindow(url) {
  const file = candidates().find(isFile), dir = path.join(desk.home(), 'window'); if (!file) { openOut(url); return 0; } const first = !fs.existsSync(dir); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const c = spawn(file, ['--app=' + url, '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check', '--disable-background-mode', '--hide-crash-restore-bubble', ...(process.platform === 'darwin' ? ['--use-mock-keychain'] : []), ...(first ? ['--window-size=1440,900'] : [])], { stdio: 'ignore', detached: true }); c.on('error', () => openOut(url)); c.unref(); return c.pid || 0;
}
/* On a Mac, a browser stays in the Dock after its last window closes. This ends PL0T's own one, and only that: it goes by the profile folder. */
function endWindow() {
  if (process.platform === 'win32') return; const dir = path.join(desk.home(), 'window');
  try { const pid = +/-(\d+)$/.exec(fs.readlinkSync(path.join(dir, 'SingletonLock')))[1]; if (execFileSync('ps', ['-ww', '-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).includes('--user-data-dir=' + dir)) process.kill(pid); } catch { /* it already ended */ }
}
module.exports = { showWindow, endWindow };
