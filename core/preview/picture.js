/* Takes a picture of the window of a running program, and of nothing else on the screen. Windows and Mac bring what it takes. */
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { MAC, MOST, WAIT, WINDOWS } from '../config.js';

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const run = (program, args) =>
  new Promise((ok) =>
    execFile(program, args, { timeout: WAIT.picture, windowsHide: true }, (e, out, err) =>
      ok({ code: e ? (e.code ?? 1) : 0, out: String(out).trim(), err: String(err).trim() }),
    ),
  );

/* A program and everything it started: a command line starts the real one a step further down */
async function family(pid) {
  const { out } = await run('/bin/ps', ['-axo', 'pid=,ppid=']);
  const all = out.split('\n').map((l) => l.trim().split(/\s+/).map(Number));
  const mine = [pid];
  for (const p of mine) mine.push(...all.filter(([x, up]) => up === p && !mine.includes(x)).map(([x]) => x));
  return mine;
}

async function onMac(pid, file) {
  const found = await run('/usr/bin/osascript', [
    '-l',
    'JavaScript',
    here('window-mac.js'),
    ...(await family(pid)).map(String),
  ]);
  if (!/^\d+$/.test(found.out)) return { why: found.code ? 'failed' : 'none', said: found.err };
  const taken = await run('/usr/sbin/screencapture', ['-x', '-o', `-l${found.out}`, file]);
  if (taken.code || !fs.existsSync(file)) return { why: 'notAllowed', said: taken.err };
  await run('/usr/bin/sips', ['-Z', String(MOST.pictureWide), file]);
  return {};
}

async function onWindows(pid, file) {
  const shell = path.join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  const args = [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    here('window-windows.ps1'),
  ];
  const { out, err } = await run(shell, [...args, String(pid), file, String(MOST.pictureWide)]);
  if (/^(ok|flat)$/.test(out)) return { flat: out === 'flat' };
  return { why: /^(none|small)$/.test(out) ? out : 'failed', said: err };
}

/** -> { png, flat }, or { why }: none (no window), small (minimised), notAllowed, failed or system */
export async function pictureOf(pid, file) {
  if (!MAC && !WINDOWS) return { why: 'system' };
  fs.rmSync(file, { force: true });
  const r = await (MAC ? onMac : onWindows)(pid, file);
  if (r.why) return r;
  const png = fs.readFileSync(file);
  fs.rmSync(file, { force: true });
  return { png, flat: r.flat };
}
