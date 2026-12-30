'use strict';

/* Remembers the project as it was before each turn, using git's own storage but never its history or your staging area. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WAIT } = require('./config.js');
const { run } = require('./programs.js');
const git = (root, args, options) =>
  run(
    'git',
    [
      '-c',
      'core.fsmonitor=false',
      '-c',
      'core.quotepath=off',
      '-c',
      'core.safecrlf=false',
      '-C',
      root,
      ...args,
    ],
    options,
  );

/* Plans (.pl0t) are left out of what a turn changed, so undoing code never undoes a plan. */
/* A picture of every file git would track right now -> tree id, or null outside a git project */
async function snap(root) {
  const where = await git(root, ['rev-parse', '--git-path', 'index']);
  if (where.code !== 0) return null;
  const index = path.resolve(root, where.out.trim());
  const tmp = path.join(
    os.tmpdir(),
    `pl0t-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  const env = { GIT_INDEX_FILE: tmp };
  try {
    if (fs.existsSync(index)) fs.copyFileSync(index, tmp);
    const add = await git(root, ['add', '-A', '--', '.'], { env, timeout: WAIT.snapshot });
    if (add.code !== 0) return null;
    const t = await git(root, ['write-tree'], { env });
    return t.code === 0 ? t.out.trim() : null;
  } finally {
    fs.rmSync(tmp, { force: true });
    fs.rmSync(tmp + '.lock', { force: true });
  }
}

async function changes(root, before, after) {
  if (!before || !after) return [];
  const d = await git(root, ['diff', '--name-status', '--no-renames', '-z', '--relative', before, after]);
  const p = d.out.split('\0').filter(Boolean);
  const out = [];
  for (let i = 0; i + 1 < p.length; i += 2)
    if (!p[i + 1].startsWith('.pl0t/'))
      out.push({ path: p[i + 1], how: { A: 'new', D: 'gone' }[p[i][0]] || 'changed' });
  return out;
}

const blobIn = async (root, tree, file) => {
  const r = await git(root, ['ls-tree', tree, '--', './' + file]);
  const m = /^\d+ blob ([0-9a-f]+)\t/.exec(r.out);
  return m ? m[1] : null;
};

/* Puts a turn's files back. A file edited since then is left alone and reported. */
async function undo(root, before, after) {
  const done = [];
  const kept = [];
  for (const { path: file } of await changes(root, before, after)) {
    const full = path.join(root, file);
    if (path.relative(root, full).startsWith('..')) continue;
    const want = await blobIn(root, after, file);
    const now = fs.existsSync(full) ? (await git(root, ['hash-object', '--', './' + file])).out.trim() : null;
    if (now !== want) {
      kept.push(file);
      continue;
    }
    const old = await blobIn(root, before, file);
    if (!old) fs.rmSync(full, { force: true });
    else {
      const b = await git(root, ['cat-file', '--filters', '--path=' + file, old], { encoding: 'buffer' });
      if (b.code !== 0) {
        kept.push(file);
        continue;
      }
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, b.out);
    }
    done.push(file);
  }
  return { done, kept };
}

module.exports = { snap, changes, undo };
