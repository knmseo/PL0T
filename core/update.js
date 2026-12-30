'use strict';

/* Updating PL0T itself: it is a git clone, so a new version is a fast-forward of its own folder.
   What's new is read from CHANGELOG.md, where every version has a heading with its number and a few lines about it. */
const fs = require('fs');
const path = require('path');
const { WAIT } = require('./config.js');
const { run } = require('./programs.js');
const HERE = path.join(__dirname, '..');
const git = (...a) => run('git', ['-C', HERE, ...a], { timeout: WAIT.update });
const mine = () => {
  try {
    return JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')).version;
  } catch {
    return '0.0.0';
  }
};
const newer = (a, b) => {
  const x = String(a).split('.').map(Number);
  const y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
/* "## 1.2.0, 28 December 2026" and the "- " lines below it */
const parse = (text) =>
  String(text)
    .split(/^## /m)
    .slice(1)
    .map((x) => {
      const [head, ...rows] = x.split(/\r?\n/);
      const m = /^v?(\d+\.\d+\.\d+)\W*(.*)$/.exec(head.trim());
      return (
        m && {
          v: m[1],
          date: m[2].slice(0, 40),
          items: rows
            .filter((r) => /^[-*] /.test(r))
            .map((r) => r.slice(2).trim().slice(0, 400))
            .slice(0, 30),
        }
      );
    })
    .filter(Boolean);
const notes = () => {
  try {
    return { notes: parse(fs.readFileSync(path.join(HERE, 'CHANGELOG.md'), 'utf8')).slice(0, 30) };
  } catch {
    return { notes: [] };
  }
};

async function version() {
  const r = await git('log', '-1', '--format=%h%n%cI');
  if (r.code !== 0) return { why: r.code === null ? 'nogit' : 'noclone' };
  const [id, at] = r.out.trim().split('\n');
  return { id, at: Date.parse(at) };
}

/* news: what was committed since. latest and notes: only when that comes with a higher version number. */
async function check() {
  const v = await version();
  if (v.why) return v;
  const f = await git('fetch', '--quiet');
  if (f.code !== 0) return { ...v, why: 'nofetch', said: f.err.trim().slice(-600) };
  const l = await git('log', '--format=%s', 'HEAD..@{upstream}');
  if (l.code !== 0) return { ...v, why: 'nofetch', said: l.err.trim().slice(-600) };
  const out = { ...v, news: l.out.split('\n').filter(Boolean) };
  if (!out.news.length) return out;
  const [pkg, log] = await Promise.all([
    git('show', '@{upstream}:package.json'),
    git('show', '@{upstream}:CHANGELOG.md'),
  ]);
  const now = mine();
  let next = '';
  try {
    next = JSON.parse(pkg.out).version;
  } catch {
    /* no number there */
  }
  return /^\d+\.\d+\.\d+$/.test(next) && newer(next, now)
    ? {
        ...out,
        latest: next,
        notes: log.code === 0 ? parse(log.out).filter((x) => newer(x.v, now) && !newer(x.v, next)) : [],
      }
    : out;
}

/* Never overwrites: if you changed PL0T's own files in the same places, git refuses and says which */
async function update() {
  const r = await git('merge', '--ff-only', '--quiet', '@{upstream}');
  return r.code === 0 ? { ok: true } : { why: 'noupdate', said: (r.err || r.out).trim().slice(-600) };
}

module.exports = { version, check, update, notes, parse };
