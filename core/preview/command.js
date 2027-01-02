/* The project's own command: finding it, starting it, waiting for its address, and ending it for good. */
import { spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import { MINUTE, MOST, WAIT, WINDOWS } from '../config.js';
import { SKIP } from '../project/files.js';
import { places } from '../shared/programs.js';

const plain = (s) =>
  s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '').replace(/\r(?!\n)/g, '\n');

// ---------- what there is to show ----------
/* Commands that start the project: in its own folder first, then one folder down */
export function commandsOf(preview) {
  const out = [];
  const look = (rel) => {
    const dir = path.join(preview.root, rel);
    const has = (f) => fs.existsSync(path.join(dir, f));
    try {
      const p = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
      const pm = has('pnpm-lock.yaml')
        ? 'pnpm'
        : has('yarn.lock')
          ? 'yarn'
          : has('bun.lockb') || has('bun.lock')
            ? 'bun'
            : 'npm';
      const needs = Object.keys({ ...p.dependencies, ...p.devDependencies }).length > 0;
      for (const s of ['dev', 'start', 'serve'])
        if (typeof p.scripts?.[s] === 'string')
          out.push({
            cmd: `${pm} run ${s}`,
            dir: rel,
            does: p.scripts[s].slice(0, 200),
            pm,
            bare: needs && !has('node_modules') && !fs.existsSync(path.join(preview.root, 'node_modules')),
          });
    } catch {
      /* not a Node project */
    }
    if (has('manage.py'))
      out.push({
        cmd: `${WINDOWS ? 'python' : 'python3'} manage.py runserver`,
        dir: rel,
        does: 'Django',
        pm: '',
        bare: false,
      });
  };
  look('');
  if (!out.length)
    try {
      for (const e of fs.readdirSync(preview.root, { withFileTypes: true }))
        if (e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name)) look(e.name);
    } catch {
      /* unreadable */
    }
  return out.slice(0, 12);
}

export function startPage(preview, install = false) {
  if (preview.child) return;
  const s = preview.state();
  if (s.kind !== 'run' && !install) return;
  const cmd = install ? `${s.pm || 'npm'} install` : s.cmd;
  const dir = path.join(preview.root, s.dir);
  preview.log = ['$ ' + cmd];
  preview.seen = [];
  preview.target = null;
  preview.hot = false;
  preview.code = null;
  preview.status = install ? 'installing' : 'starting';
  let rest = '';
  /* The same shell you would type it in, so Windows finds npm too. On Mac and Linux it leads its own group, so everything it starts can be stopped with it. */
  const c = (preview.child = spawn(cmd, {
    shell: true,
    cwd: dir,
    detached: !WINDOWS,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PATH: [...new Set([...places(), path.dirname(process.execPath)])].join(path.delimiter),
      BROWSER: 'none',
      FORCE_COLOR: '0',
      NO_UPDATE_NOTIFIER: '1',
    },
  }));
  const read = (d) => {
    if (preview.child !== c) return;
    rest += plain(String(d));
    const l = rest.split('\n');
    rest = l.pop().slice(-2000);
    for (const x of l) if (x.trim()) preview.log.push(x.trimEnd().slice(0, 500));
    if (preview.log.length > MOST.previewLines)
      preview.log.splice(0, preview.log.length - MOST.previewLines * 0.8);
    if (!install) findPort(preview, l.join('\n') + '\n' + rest, c);
    preview.tell();
  };
  c.stdout.on('data', read);
  c.stderr.on('data', read);
  const over = (code) => {
    if (preview.child !== c) return;
    preview.child = null;
    if (rest.trim()) preview.log.push(rest.trim().slice(0, 500));
    preview.code = code;
    preview.target = null;
    preview.status = install && code === 0 ? 'off' : 'failed';
    preview.tell();
  };
  c.on('error', (e) => {
    preview.log.push(e.message);
    over(1);
  });
  c.on('close', over);
}

/* The command says where its page is. Some only mention a port. */
function findPort(preview, text, c) {
  const got = [...text.matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(?::\d+)?/g)].map(
    (m) => m[0],
  );
  if (!got.length && !preview.seen.length) {
    const m = /(?:\bport\b|listening(?: on)?)\D{0,12}(\d{4,5})\b/i.exec(text);
    if (m) got.push('http://localhost:' + m[1]);
  }
  for (const u of got) {
    const a = preview.address(u);
    if (a && !preview.seen.includes(a)) {
      preview.seen.push(a);
      if (preview.seen.length === 1) waitFor(preview, a, c);
    }
  }
}

function waitFor(preview, a, c, n = 0) {
  if (preview.child !== c || n > 300) return;
  const u = new URL(a);
  const q = (u.protocol === 'https:' ? https : http).get(
    { hostname: u.hostname, port: u.port, path: '/', timeout: MINUTE, rejectUnauthorized: false },
    (r) => {
      r.destroy();
      if (preview.child !== c || preview.target) return;
      preview.target = a;
      preview.status = 'running';
      preview.tell();
    },
  );
  q.on('error', () => setTimeout(() => waitFor(preview, a, c, n + 1), WAIT.previewTry));
}

export function stopPage(preview) {
  const c = preview.child;
  preview.child = null;
  preview.target = preview.set.kind === 'address' ? preview.target : null;
  preview.seen = [];
  preview.status = 'off';
  if (c && c.exitCode == null) endPage(c);
}

/** Ends a program and everything it started */
export function endPage(c) {
  if (WINDOWS)
    spawn('taskkill', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true }).on('error', () => {});
  else {
    const hit = (s) => {
      try {
        process.kill(-c.pid, s);
      } catch {
        /* it ended */
      }
    };
    hit('SIGTERM');
    setTimeout(() => hit('SIGKILL'), WAIT.previewKill).unref();
  }
}
