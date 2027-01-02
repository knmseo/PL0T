/* Finds and runs the command-line programs this app sits on top of: claude, codex, git and gh. */
import { execFile, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { MAC, MOST, WAIT, WINDOWS } from '../config.js';

/* New installs are often missing from PATH until a restart, so the usual places are checked too */
export function places() {
  const h = os.homedir();
  const list = (process.env.PATH || '').split(path.delimiter);
  list.push(
    path.join(h, '.local', 'bin'),
    path.join(h, '.claude', 'local'),
    path.join(h, '.cargo', 'bin'),
    path.dirname(process.execPath),
  ); // the last one is where npm puts programs when Node came from a version manager
  if (WINDOWS)
    list.push(
      path.join(process.env.APPDATA || '', 'npm'),
      'C:\\Program Files\\Git\\cmd',
      'C:\\Program Files\\GitHub CLI',
      'C:\\Program Files\\CMake\\bin',
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Git', 'cmd'),
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'OpenAI', 'Codex', 'bin'),
    );
  else list.push('/opt/homebrew/bin', '/usr/local/bin');
  return [...new Set(list.filter(Boolean))];
}

/* -> { file, pre } : what to start, and any arguments that must come first. null when it isn't installed */
export function find(name) {
  for (const dir of places())
    for (const ext of WINDOWS ? ['.exe', '.cmd'] : ['']) {
      const file = path.join(dir, name + ext);
      try {
        if (!fs.statSync(file).isFile()) continue;
      } catch {
        continue;
      }
      if (ext !== '.cmd') return { file, pre: [] };
      /* npm's .cmd files only point at a real program. Starting that directly avoids Windows' quoting rules. */
      const m = /"%(?:~dp0|dp0%)\\?([^"]+\.(?:js|cjs|mjs|exe))"/i.exec(fs.readFileSync(file, 'utf8'));
      if (!m) continue;
      const real = path.join(dir, m[1]);
      if (fs.existsSync(real))
        return /\.exe$/i.test(real) ? { file: real, pre: [] } : { file: process.execPath, pre: [real] };
    }
  return null;
}

export function start(name, args, options = {}) {
  const p = find(name);
  if (!p) return null;
  return spawn(p.file, [...p.pre, ...args], {
    windowsHide: true,
    ...options,
    env: { ...process.env, PATH: places().join(path.delimiter), ...options.env },
  });
}

/* Runs to the end. Never throws: { code, out, err, late }, with code null when the program is missing. input is sent to it. */
export const run = (name, args, { input, ...options } = {}) =>
  new Promise((ok) => {
    const p = find(name);
    if (!p) return ok({ code: null, out: '', err: '' });
    const c = execFile(
      p.file,
      [...p.pre, ...args],
      {
        windowsHide: true,
        timeout: WAIT.program,
        maxBuffer: MOST.output,
        ...options,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...options.env },
      },
      (e, out, err) =>
        ok({ code: e ? (typeof e.code === 'number' ? e.code : 1) : 0, out, err, late: !!e?.killed }),
    );
    c.stdin?.on('error', () => {});
    c.stdin?.end(input ?? '');
  });

export function kill(child) {
  if (!child || child.exitCode != null) return;
  if (WINDOWS)
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }).on('error', () => {});
  else {
    child.kill('SIGINT');
    setTimeout(() => {
      if (child.exitCode == null) child.kill('SIGTERM');
    }, WAIT.kill).unref();
  }
}

/* Opens a web page in your own browser */
export function openOut(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(u.protocol)) return false;
  const [cmd, ...a] = MAC
    ? ['open', u.href]
    : WINDOWS
      ? ['rundll32', 'url.dll,FileProtocolHandler', u.href]
      : ['xdg-open', u.href];
  spawn(cmd, a, { stdio: 'ignore', detached: true })
    .on('error', () => {})
    .unref();
  return true;
}
