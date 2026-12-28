'use strict';
/* Updating PL0T itself: it is a git clone, so a new version is a fast-forward of its own folder. Only looks when you press the button. */
const path = require('path'), { run } = require('./programs.js');
const HERE = path.join(__dirname, '..'), git = (...a) => run('git', ['-C', HERE, ...a], { timeout: 90000 });
async function version() { const r = await git('log', '-1', '--format=%h%n%cI'); if (r.code !== 0) return { why: r.code === null ? 'nogit' : 'noclone' }; const [id, at] = r.out.trim().split('\n'); return { id, at: Date.parse(at) }; }
async function check() {
  const v = await version(); if (v.why) return v; const f = await git('fetch', '--quiet'); if (f.code !== 0) return { ...v, why: 'nofetch', said: f.err.trim().slice(-600) };
  const l = await git('log', '--format=%s', 'HEAD..@{upstream}'); if (l.code !== 0) return { ...v, why: 'nofetch', said: l.err.trim().slice(-600) }; return { ...v, news: l.out.split('\n').filter(Boolean) };
}
/* Never overwrites: if you changed PL0T's own files in the same places, git refuses and says which */
async function update() { const r = await git('merge', '--ff-only', '--quiet', '@{upstream}'); return r.code === 0 ? { ok: true } : { why: 'noupdate', said: (r.err || r.out).trim().slice(-600) }; }
module.exports = { version, check, update };
