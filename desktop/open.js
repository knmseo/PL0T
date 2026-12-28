'use strict';
/* What the desktop icon runs. It starts PL0T in the background and shows its window; if PL0T is already running, it only shows the window.
   PL0T ends by itself once its window is closed, but first lets Claude finish what it is doing. */
const fs = require('fs'), path = require('path'), { spawn, spawnSync } = require('child_process'), desk = require('../core/desk.js'), { showWindow, endWindow } = require('./browser.js');
const file = (n) => path.join(desk.home(), n), note = () => { try { return JSON.parse(fs.readFileSync(file('running.json'), 'utf8')); } catch { return null; } };
const alive = async (url) => { try { const u = new URL(url); u.pathname = '/api/home'; return (await fetch(u, { signal: AbortSignal.timeout(2000) })).ok; } catch { return false; } };
/* A copy of this program without a terminal. What it prints goes to log.txt. */
function background(env = {}) { const log = fs.openSync(file('log.txt'), 'w', 0o600); spawn(process.execPath, [__filename], { detached: true, windowsHide: true, stdio: ['ignore', log, log], cwd: require('os').homedir(), env: { ...process.env, PL0T_RUN: '1', ...env } }).unref(); }
function alertBox(text) {
  if (process.platform === 'win32') spawnSync('powershell.exe', ['-NoProfile', '-Command', "Add-Type -AssemblyName PresentationFramework; [void][System.Windows.MessageBox]::Show($env:PL0T_SAY, 'PL0T')"], { windowsHide: true, env: { ...process.env, PL0T_SAY: text } });
  else if (process.platform === 'darwin') spawnSync('osascript', ['-e', 'on run a', '-e', 'display alert "PL0T" message (item 1 of a)', '-e', 'end run', text]);
}
async function serve() {
  const { start } = require('../core/server.js'), again = process.env.PL0T_AGAIN ? JSON.parse(process.env.PL0T_AGAIN) : null; delete process.env.PL0T_AGAIN; delete process.env.PL0T_RUN;
  let on, pid = again?.pid || 0; const end = () => { on.stop(); if (note()?.me === process.pid) fs.rmSync(file('running.json'), { force: true }); setTimeout(() => process.exit(0), 300); };
  /* After an update the new version takes over the same address, so the open window only has to reload */
  const restart = () => { const s = on.status(); on.stop(); background({ PL0T_AGAIN: JSON.stringify({ port: s.port, key: s.key, dir: s.dir, pid }) }); setTimeout(() => process.exit(0), 300); };
  for (let i = 0; ; i++) try { on = await start(again?.dir && desk.isDir(again.dir) ? again.dir : undefined, { ...(again ? { port: again.port, key: again.key } : {}), window: true, restart }); break; } catch (e) { if (e.code !== 'EADDRINUSE' || i > 40) throw e; await new Promise((r) => setTimeout(r, 150)); }
  fs.mkdirSync(desk.home(), { recursive: true, mode: 0o700 }); fs.writeFileSync(file('running.json'), JSON.stringify({ url: on.url, me: process.pid }), { mode: 0o600 }); fs.rmSync(file('starting'), { force: true });
  if (!again) pid = showWindow(on.url); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, end);
  const gone = () => { if (!pid) return false; try { process.kill(pid, 0); return false; } catch (e) { return e.code !== 'EPERM'; } };
  const t = setInterval(() => { const s = on.status(); if (!s.watched && (s.left || gone()) && s.quiet > 6000 && !s.busy) { clearInterval(t); endWindow(); end(); } }, 1500);
}
async function main() {
  if (process.env.PL0T_RUN) return serve(); fs.mkdirSync(desk.home(), { recursive: true, mode: 0o700 });
  const up = note(); if (up?.url && await alive(up.url)) { showWindow(up.url); return; }
  /* Two quick double-clicks shouldn't start it twice */
  const lock = file('starting'); try { if (Date.now() - fs.statSync(lock).mtimeMs > 8000) fs.rmSync(lock); } catch { /* there is none */ } try { fs.closeSync(fs.openSync(lock, 'wx')); } catch { return; } background();
}
main().catch((e) => { console.error(e.stack); fs.rmSync(file('starting'), { force: true }); alertBox(`PL0T couldn't start.\n\n${e.message}`); process.exit(1); });
