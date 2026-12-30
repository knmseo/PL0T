/* What changed inside a file, piece by piece, and both sides of a conflict. */
import fs from 'fs';
import path from 'path';
import { MOST } from '../config.js';
import { SECRET } from '../project/files.js';
import { F, HASH, readStatus, sum } from './state.js';

/* A patch, cut into files and hunks. names come from git's own list, because file names inside a patch can be ambiguous. */
export function cutDiff(git, text, names) {
  const files = [];
  let f = null;
  let h = null;
  let size = 0;
  for (const l of text.split('\n')) {
    if (l.startsWith('diff --git ') || l.startsWith('diff --cc ')) {
      f = { ...(names[files.length] || { path: '' }), hunks: [], add: 0, del: 0, head: [l] };
      files.push(f);
      h = null;
      continue;
    }
    if (!f) continue;
    if (l.startsWith('@@')) {
      const m = /^@@+ -(\d+)(?:,\d+)? .*?\+(\d+)(?:,\d+)? @@+(.*)$/.exec(l) || [0, 1, 1, ''];
      h = { at: l, a: +m[1], b: +m[2], in: m[3].trim(), lines: [] };
      f.hunks.push(h);
      continue;
    }
    if (!h) {
      f.head.push(l);
      if (/^(Binary files|GIT binary patch)/.test(l)) f.binary = true;
      continue;
    }
    if (!/^[ +\-\\]/.test(l)) continue;
    size += l.length;
    if (size > MOST.diffFile) {
      f.cutoff = true;
      continue;
    }
    h.lines.push(l);
    if (l[0] === '+') f.add++;
    if (l[0] === '-') f.del++;
  }
  for (const x of files) for (const k of x.hunks) k.id = sum(k.at + '\n' + k.lines.join('\n'));
  return files;
}

export async function partsOf(git, args, file) {
  const r = await git.git([
    'diff',
    '--no-ext-diff',
    '--no-textconv',
    '--no-color',
    '--no-renames',
    ...args,
    '--',
    file,
  ]);
  return cutDiff(git, r.out, [{ path: file }])[0] || null;
}

export async function readDiff(git, file) {
  if (await git.open()) return {};
  const s = await readStatus(git);
  const f = s.files.find((x) => x.path === file);
  if (!f) return { path: file, clean: true };
  if (f.secret) return { ...f, hidden: true };
  if (f.conflict) return { ...f, ...readConflict(git, f) };
  if (f.work === '?') {
    let b;
    try {
      b = fs.readFileSync(path.join(git.top, file));
    } catch {
      return { ...f, clean: true };
    }
    if (b.subarray(0, 8000).includes(0))
      return { ...f, unstaged: { path: file, binary: true, hunks: [], add: 0, del: 0 } };
    const t = b.toString('utf8').slice(0, MOST.diffText).split(/\r?\n/);
    if (t[t.length - 1] === '') t.pop();
    return {
      ...f,
      unstaged: {
        path: file,
        add: t.length,
        del: 0,
        whole: true,
        hunks: t.length ? [{ a: 0, b: 1, in: '', lines: t.map((l) => '+' + l) }] : [],
      },
    };
  }
  const [unstaged, staged] = await Promise.all([
    f.work ? partsOf(git, [], file) : null,
    f.staged ? partsOf(git, ['--cached'], file) : null,
  ]);
  if (staged && /[AD]/.test(f.staged)) staged.whole = true;
  if (unstaged && f.work === 'D') unstaged.whole = true;
  return { ...f, unstaged, staged };
}

export async function readCommit(git, hash) {
  if (!HASH.test(hash) || (await git.open())) return null;
  const stash = (await git.lines(['stash', 'list', '--format=%H'])).includes(hash);
  const [m, names, patch] = await Promise.all([
    git.git(['show', '-s', '--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%B', hash]),
    ...[['--name-status', '-z'], ['--patch']].map((x) =>
      git.git([
        stash ? 'diff' : 'show',
        ...(stash ? [] : ['--format=', '-m', '--first-parent']),
        '-M',
        '--no-ext-diff',
        '--no-textconv',
        '--no-color',
        ...x,
        ...(stash ? [hash + '^1', hash] : [hash]),
      ]),
    ),
  ]);
  if (m.code !== 0) return null;
  const [h, p, who, mail, at, refs, body] = m.out.split(F);
  const t = names.out.split('\0').filter((x) => x.trim());
  const list = [];
  for (let i = 0; i < t.length; i++) {
    const how = t[i].trim()[0];
    if (/[RC]/.test(how)) {
      list.push({ how, from: t[i + 1], path: t[i + 2] });
      i += 2;
    } else {
      list.push({ how, path: t[i + 1] });
      i++;
    }
  }
  const files = cutDiff(git, patch.out, list);
  for (const f of files)
    if (SECRET.test(f.path)) {
      f.hidden = true;
      f.hunks = [];
    }
  return {
    h,
    p: p ? p.split(' ') : [],
    who,
    mail,
    at: +at * 1000,
    refs: refs ? refs.split(', ') : [],
    title: body.split('\n')[0],
    body: body.split('\n').slice(1).join('\n').trim(),
    files,
    from: git.agent.data.commits?.[h] || null,
    stash,
  };
}

// ---------- conflicts ----------
export function readConflict(git, f) {
  const gone = { DU: 'ours', UD: 'theirs' }[f.conflict] || '';
  const full = path.join(git.top, f.path);
  let text = '';
  try {
    const b = fs.readFileSync(full);
    if (b.subarray(0, 8000).includes(0)) return { whole: true, gone, parts: [] };
    text = b.toString('utf8');
  } catch {
    return { whole: true, gone, parts: [] };
  }
  const parts = piecesOf(git, text);
  const n = parts.filter((p) => p.ours).length;
  return {
    parts,
    whole: !!gone || (!n && f.conflict !== 'UU' && f.conflict !== 'AA'),
    gone,
    sum: sum(text),
    left: n,
  };
}

function piecesOf(git, text) {
  const parts = [];
  let same = [];
  let c = null;
  let side = '';
  for (const l of text.split(/(?<=\n)/)) {
    if (!c && l.startsWith('<<<<<<< ')) {
      if (same.length) parts.push({ same });
      same = [];
      c = { ours: [], base: [], theirs: [], ourName: l.slice(8).trim() };
      side = 'ours';
      continue;
    }
    if (c && side === 'ours' && /^\|{7}( |\r?\n|$)/.test(l)) {
      side = 'base';
      continue;
    }
    if (c && side !== 'theirs' && /^={7}\r?\n?$/.test(l)) {
      side = 'theirs';
      continue;
    }
    if (c && side === 'theirs' && /^>{7}( |\r?\n|$)/.test(l)) {
      c.theirName = l.slice(8).trim();
      parts.push(c);
      c = null;
      continue;
    }
    (c ? c[side] : same).push(l);
  }
  if (c) return [{ same: [text] }];
  if (same.length) parts.push({ same });
  return parts;
}

export const patchOf = (f, hunks) =>
  [
    f.head[0],
    ...f.head.filter((l) => /^(--- |\+\+\+ )/.test(l)),
    ...hunks.flatMap((h) => [h.at, ...h.lines]),
    '',
  ].join('\n');
