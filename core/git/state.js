/* What the Git panel shows: changed files grouped by the turn that made them, branches, stashes and the history. */
import fs from 'fs';
import path from 'path';
import { MOST } from '../config.js';
import { SECRET } from '../project/files.js';
import { mark } from '../shared/values.js';

export const sum = (text) => mark(text, 16);
export const HASH = /^[0-9a-f]{7,64}$/;

export const F = '\x1f';

// ---------- reading ----------
export async function readStatus(git) {
  const r = await git.git(['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all']);
  const p = r.out.split('\0');
  const s = { files: [], ahead: 0, behind: 0, upstream: '', head: '', oid: '' };
  for (let i = 0; i < p.length; i++) {
    const l = p[i];
    if (!l) continue;
    if (l[0] === '#') {
      const [, k, ...v] = l.split(' ');
      if (k === 'branch.head') s.head = v.join(' ');
      if (k === 'branch.oid') s.oid = v[0] === '(initial)' ? '' : v[0];
      if (k === 'branch.upstream') s.upstream = v.join(' ');
      if (k === 'branch.ab') {
        s.tracked = true;
        s.ahead = +v[0];
        s.behind = -v[1];
      }
      continue;
    }
    if (l[0] === '?') {
      s.files.push({ path: l.slice(2), staged: '', work: '?' });
      continue;
    }
    const n = { 1: 8, 2: 9, u: 10 }[l[0]];
    const a = l.split(' ');
    const file = a.slice(n).join(' ');
    const [x, y] = a[1];
    if (l[0] === 'u') s.files.push({ path: file, staged: '', work: '', conflict: a[1] });
    else
      s.files.push({
        path: file,
        staged: x === '.' ? '' : x,
        work: y === '.' ? '' : y,
        ...(l[0] === '2' ? { from: p[++i] } : {}),
      });
  }
  if (s.head === '(detached)') {
    s.detached = true;
    s.head = s.oid.slice(0, 7);
  }
  for (const f of s.files) if (SECRET.test(f.path)) f.secret = true;
  return s;
}

/* Which Claude turn or plan step last touched each changed file, so changes can be committed step by step */
export async function groupsOf(git, files) {
  const code = git.agent.data.chats
    .flatMap((c) =>
      c.turns
        .filter((t) => t.mode === 'code' && t.files?.length && !(t.undone && !t.undo) && !t.running)
        .map((t) => ({ c, t, end: t.at + (t.took || 0) })),
    )
    .sort((a, b) => a.end - b.end);
  const want = new Set(files.map((f) => f.path));
  const mine = code.filter((x) => x.t.files.some((f) => want.has(git.prefix + f.path)));
  if (!mine.length) return [];
  const saved = new Map();
  let ct = 0;
  for (const l of await git.lines([
    'log',
    '--name-only',
    '--format=%x1e%ct',
    '--since=' + Math.floor(mine[0].end / 1000 - 5),
    'HEAD',
  ])) {
    if (l[0] === '\x1e') ct = +l.slice(1);
    else if (!saved.has(l)) saved.set(l, ct);
  }
  const of = new Map();
  const also = new Map();
  for (const { c, t, end } of mine)
    for (const f of t.files) {
      const p = git.prefix + f.path;
      if (!want.has(p) || (saved.get(p) || 0) > end / 1000) continue;
      if (of.has(p) && of.get(p).t !== t) also.set(p, (also.get(p) || 0) + 1);
      of.set(p, { c, t });
    }
  const by = new Map();
  for (const [p, { c, t }] of of) {
    if (!by.has(t))
      by.set(t, {
        id: t.id,
        chat: c.id,
        n: t.step?.n || 0,
        title: t.step ? t.text.replace(/^Build step \d+: /, '') : t.text.split('\n')[0].slice(0, 120),
        at: t.at,
        files: [],
        shared: [],
      });
    const g = by.get(t);
    g.files.push(p);
    if (also.has(p)) g.shared.push(p);
  }
  return [...by.values()].sort((a, b) => a.at - b.at);
}

export async function readState(git) {
  const off = await git.open();
  if (off) return off;
  const fmt = [
    'refname',
    'objectname:short',
    'upstream:short',
    'upstream:track,nobracket',
    'creatordate:unix',
    'contents:subject',
    'symref',
    '*objectname:short',
  ]
    .map((x) => `%(${x})`)
    .join('%1f');
  const [s, refs, stash, remote, name, email, main] = await Promise.all([
    readStatus(git),
    git.lines([
      'for-each-ref',
      '--sort=-creatordate',
      '--format=' + fmt,
      'refs/heads',
      'refs/remotes',
      'refs/tags',
    ]),
    git.lines(['stash', 'list', '--format=%gd%x1f%H%x1f%ct%x1f%gs']),
    git.lines(['remote', '-v']),
    git.git(['config', 'user.name']),
    git.git(['config', 'user.email']),
    git.git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']),
  ]);
  const heads = [];
  const away = [];
  const tags = [];
  const remotes = new Map();
  for (const l of refs) {
    const [ref, hash, up, track, at, subject, sym, real] = l.split(F);
    const one = {
      name: ref.replace(/^refs\/(heads|remotes|tags)\//, ''),
      hash: real || hash,
      at: +at * 1000,
      subject,
    };
    if (ref.startsWith('refs/heads/'))
      heads.push({
        ...one,
        up,
        gone: track === 'gone',
        ahead: +(/ahead (\d+)/.exec(track) || [0, 0])[1],
        behind: +(/behind (\d+)/.exec(track) || [0, 0])[1],
      });
    else if (ref.startsWith('refs/remotes/')) {
      if (!sym) away.push(one);
    } else tags.push(one);
  }
  for (const l of remote) {
    const m = /^(\S+)\t(.+) \((fetch|push)\)$/.exec(l);
    if (m) remotes.set(m[1], { name: m[1], url: m[2].replace(/\/\/[^/@]*@/, '//') });
  }
  const upHas = s.oid && s.upstream && away.some((b) => b.name === s.upstream);
  const n = ['-n', '300'];
  const [unpushed, incoming] = s.oid
    ? await Promise.all([
        git.lines(['rev-list', ...n, ...(upHas ? [s.upstream + '..HEAD'] : ['HEAD', '--not', '--remotes'])]),
        upHas ? git.lines(['rev-list', ...n, 'HEAD..' + s.upstream]) : [],
      ])
    : [[], []];
  let fetched = 0;
  try {
    fetched = fs.statSync(path.join(git.dir, 'FETCH_HEAD')).mtimeMs;
  } catch {
    /* never fetched */
  }
  const op = git.doing();
  return {
    ...s,
    prefix: git.prefix,
    total: s.files.length,
    files: s.files.slice(0, MOST.gitFiles),
    groups: await groupsOf(git, s.files),
    doing: op,
    message: op ? git.pending() : '',
    heads,
    away,
    tags,
    stashes: stash.map((l) => {
      const [ref, hash, at, title] = l.split(F);
      return { ref, hash, at: +at * 1000, title };
    }),
    remotes: [...remotes.values()],
    main: main.code === 0 ? main.out.trim().replace(/^origin\//, '') : '',
    unpushed,
    incoming,
    fetched,
    who: { name: name.out.trim(), email: email.out.trim() },
    safety: git.safety && { n: git.safety.n },
    busy: git.busy,
  };
}

export async function readLog(git, { all, q, file, n = 200 }) {
  const off = await git.open();
  if (off) return { rows: [] };
  n = Math.min(5000, Math.max(1, +n || 200));
  const s = await readStatus(git);
  if (!s.oid) return { rows: [] };
  const args = [
    'log',
    '-n',
    String(n + 1),
    '--format=%x1f' + ['%H', '%P', '%an', '%ct', '%D', '%s'].join('%x1f'),
  ];
  const plain = q || file;
  if (!plain) args.push('--graph', '--topo-order');
  if (q) args.push('--fixed-strings', '-i', '--grep=' + q);
  if (file) args.push('--follow');
  if (all) args.push('--branches', '--remotes', '--tags', 'HEAD');
  else {
    args.push('HEAD');
    if (s.tracked) args.push(s.upstream);
  }
  args.push('--', ...(file ? [file] : []));
  const r = await git.git(args);
  const rows = [];
  let count = 0;
  for (const l of r.out.split('\n')) {
    if (!l) continue;
    const [g, h, par, who, at, refs, title] = l.split(F);
    if (!h) {
      rows.push({ g });
      continue;
    }
    if (++count > n) break;
    rows.push({
      g: g || '',
      h,
      p: par ? par.split(' ') : [],
      who,
      at: +at * 1000,
      refs: refs ? refs.split(', ') : [],
      title,
      from: git.agent.data.commits?.[h] || null,
    });
  }
  return { rows, more: count > n, error: r.code ? r.err.trim() : '' };
}
