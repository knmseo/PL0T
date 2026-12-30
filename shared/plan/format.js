/* The plan file. One thing per line, so PL0T can draw it, git can merge it, and Claude or Codex can change one line without writing the rest again.

     pl0t 1 | goal                                      the first line. 1 is the version of this format
     part p1 | title
     step s1 done | title                               "done" once it is built
     about | what to build and how                      belongs to the step above it, like the next three
     check | what shows that it works
     touch | page.js, +new.js                           files without an action of their own
     fn a2 lib/count.js#countItems(cart) > number | role | why
     wire a1 > a4                                       only where the order isn't simply top to bottom
     pass a2.number > a5.count                          what one action hands to another
     note n1 decision | text

   A change starts with the word "change" and holds only the lines that differ (change.js). Nothing in this folder touches a disk. */
export const VERSION = 1;
export const KINDS = { new: 1, fn: 1, edit: 1, del: 1, test: 0, pick: 0, get: 0, ask: 0 }; // 1: it is about a file
export const list = (x) => (Array.isArray(x) ? x : []);
export const str = (x, n = 600) =>
  typeof x === 'string' ? x.slice(0, n) : x == null || typeof x === 'object' ? '' : String(x).slice(0, n);
export const EMPTY = () => ({ goal: '', parts: [], wires: [], passes: [] });
export const stepsOf = (doc) => doc.parts.flatMap((p) => p.steps);
export const actsOf = (doc) => stepsOf(doc).flatMap((s) => list(s.blocks));
/* How long each text can be, in characters */
export const LIMIT = {
  goal: 400,
  part: 160,
  title: 200,
  detail: 3000,
  check: 600,
  target: 300,
  fn: 200,
  out: 200,
  role: 400,
  why: 600,
  note: 600,
};
export const path1 = (f) =>
  str(f, LIMIT.target)
    .trim()
    .replace(/\\/g, '/')
    .replace(/^(\+?)\s*(?:\.\/)?/, '$1');

// ---------- one action ----------
/* lib/count.js#countItems(cart) > number  ->  file, function and what it gives back */
export function aim(kind, text) {
  let t = text.trim();
  let out = '';
  if (kind === 'fn' || kind === 'edit') {
    const m = /^(.*?\S)\s+(?:>|->)\s+(\S.*)$/.exec(t);
    if (m) [, t, out] = m;
  }
  if (!KINDS[kind]) return { target: str(t, LIMIT.target) };
  const m = /^(.*?\.\w+)#(.+)$/.exec(t) || /^([^#]+)#(.+)$/.exec(t);
  return {
    target: path1(m ? m[1] : t),
    ...(m ? { fn: str(m[2].trim(), LIMIT.fn) } : {}),
    ...(out ? { out: str(out, LIMIT.out) } : {}),
  };
}

export const aimText = (b) => b.target + (b.fn ? '#' + b.fn : '') + (b.out ? ' > ' + b.out : '');

/* Files of a step: what its actions touch, and what it names without an action. + is a file that isn't there yet */
export function sum(s) {
  s.blocks = list(s.blocks);
  s.touch = list(s.touch || (s.blocks.length ? [] : s.files))
    .map(path1)
    .filter(Boolean)
    .slice(0, 30);
  const has = new Map();
  const bare = (f) => f.replace(/^\+/, '');
  for (const b of s.blocks)
    if (KINDS[b.kind] && b.target) {
      const k = b.target;
      if (b.kind === 'new') has.set(k, '+' + k);
      else if (!has.has(k)) has.set(k, k);
    }
  s.touch = s.touch.filter((f) => !has.has(bare(f)));
  for (const f of s.touch) has.set(bare(f), f);
  s.files = [...has.values()].slice(0, 60);
  return s;
}

/* A plan from before there were actions, in today's shape */
export const whole = (doc) => {
  doc.wires = list(doc.wires);
  doc.passes = list(doc.passes);
  for (const s of stepsOf(doc)) sum(s);
  return doc;
};

// ---------- lines ----------
const put = (x) =>
  String(x ?? '')
    .replace(/\r/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, '\\n')
    .trim();
const got = (x) => x.replace(/\\([\\|n])/g, (_, c) => (c === 'n' ? '\n' : c)).trim();
const putAim = (x) =>
  String(x ?? '')
    .replace(/\s*[\r\n]+\s*/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
const cut = (line) => {
  const out = [];
  let now = '';
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\' && i + 1 < line.length) now += line[i] + line[++i];
    else if (line[i] === '|') {
      out.push(now);
      now = '';
    } else now += line[i];
  }
  out.push(now);
  return out;
};
const ID = /^[A-Za-z0-9][\w-]{0,19}$/;
const ACT = /^[a-z]{1,3}\d{1,5}$/;

/* How each kind of line is read. x: { k, a: what follows the kind, f: the fields after the first |, piped: whether there are any }. Nothing back: it can't be placed. */
const headed = ({ k, a, f, piped }) => {
  if (!piped && !ID.test(a)) return;
  const m = /^(\S*)(?:\s+(done))?$/.exec(a);
  if (m && (!m[1] || ID.test(m[1])))
    return { k, id: m[1] === 'done' && !m[2] ? '' : m[1], done: !!m[2] || m[1] === 'done', f, bare: !piped };
};
const words = ({ k, a, f, piped }) => {
  if (!a && piped) return { k, f: [f.join(' | ')] };
};
const wired = ({ k, a, piped }) => {
  const p = a.split(/\s*->?\s*|\s*>\s*/).filter(Boolean);
  if (!piped && p.length > 1 && p.every((x) => ID.test(x))) return { k, p };
};
const passed = ({ k, a, piped }) => {
  const m = !piped && /^(\w+)(?:\.([^\s>]+))?\s*-?>\s*(\w+)(?:\.([^\s>]+))?$/.exec(a);
  if (m) return { k, p: [m[1], m[2] || '', m[3], m[4] || m[2] || ''] };
};
const READ = {
  part: headed,
  step: headed,
  about: words,
  check: words,
  touch: words,
  wire: wired,
  unwire: wired,
  pass: passed,
  unpass: passed,
  drop: ({ k, a, piped }) => (!piped && ID.test(a) ? { k, id: a } : null),
  move: ({ k, a, piped }) => {
    const m = !piped && /^(\S+)\s*-?>\s*(\S+)$/.exec(a);
    if (m) return { k, id: m[1], to: m[2] };
  },
  note: ({ k, a, f, piped }) => {
    const m = piped && /^(\S*)(?:\s+(fact|decision|rejected|open))?$/.exec(a);
    if (m) return { k, id: ID.test(m[1]) ? m[1] : '', kind: m[2] || 'fact', f: [f.join(' | ')] };
  },
};

function readAction({ k, a, f, piped }) {
  const m = /^(\S+)(?:\s+([\s\S]*))?$/.exec(a);
  const id = m && ACT.test(m[1]) ? m[1] : '';
  if (id && !m[2] && !piped) return { k, id, bare: true, act: true };
  if (piped && a) return { k, id, act: true, aim: (id ? m[2] || '' : a).replace(/\\\|/g, '|'), f };
}

/* Text -> what each line says. Lines it can't place are kept, so nothing written by hand gets lost. */
export function read(text) {
  const out = { lines: [], odd: [], change: false, version: null, conflict: /^(<{7}|>{7})( |$)/m.test(text) };
  for (const raw of String(text)
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^```/.test(line)) continue;
    if (line === 'change') {
      out.change = true;
      continue;
    }
    const [head, ...rest] = cut(line);
    const h = head.trim();
    const k = /^[a-z0-9]+/.exec(h)?.[0] || '';
    const x = { k, a: h.slice(k.length).trim(), f: rest.map(got), piped: rest.length > 0 };
    let r = null;
    if (k === 'pl0t' && /^\d+$/.test(x.a) && x.piped) {
      out.version = +x.a;
      r = { k: 'goal', f: x.f };
    } else if (Object.hasOwn(KINDS, k)) r = readAction(x);
    else if (Object.hasOwn(READ, k)) r = READ[k](x);
    const last = out.lines.at(-1);
    if (r) out.lines.push(r);
    else if (last?.k === 'about' && !out.odd.length) last.f[0] += '\n' + got(line);
    else out.odd.push(line.slice(0, 2000)); // text that ran on over several lines
  }
  return out;
}

export const stepText = (s, done = false) =>
  [
    `step ${s.id}${done && s.done ? ' done' : ''} | ${put(s.title)}`,
    ...(s.detail ? ['about | ' + put(s.detail)] : []),
    ...(s.check ? ['check | ' + put(s.check)] : []),
    ...(s.touch?.length ? ['touch | ' + put(s.touch.join(', '))] : []),
    ...list(s.blocks).map((b) => `${b.kind} ${b.id} ${putAim(aimText(b))} | ${put(b.role)} | ${put(b.why)}`),
  ].join('\n');

/* The plan as text. In the file: everything. For Claude and Codex: without the ticks, the notes and lines that make no sense */
export function write(doc, { done = false, notes = [], odd = [] } = {}) {
  const l = [`pl0t ${VERSION} | ${put(doc.goal)}`];
  for (const p of doc.parts) {
    if (p.id) l.push(`part ${p.id} | ${put(p.title)}`);
    for (const s of p.steps) l.push(stepText(s, done));
  }
  for (const [a, b] of list(doc.wires)) l.push(`wire ${a} > ${b}`);
  for (const [a, x, b, y] of list(doc.passes))
    l.push(`pass ${a}${x ? '.' + x : ''} > ${b}${y ? '.' + y : ''}`);
  for (const n of notes)
    l.push(
      `note ${n.id} ${['decision', 'rejected', 'open'].includes(n.kind) ? n.kind : 'fact'} | ${put(n.text)}`,
    );
  return [...l, ...odd].join('\n') + '\n';
}

/* The last ```plan block in an answer, and the answer without it */
export function planIn(text) {
  const all = [...text.matchAll(/```plan[^\n]*\n([\s\S]*?)(?:\n\s*```|$(?![\s\S]))/g)];
  const m = all.at(-1);
  if (!m || !read(m[1]).lines.length) return { text, plan: null };
  return { text: (text.slice(0, m.index) + text.slice(m.index + m[0].length)).trim(), plan: m[1] };
}

export const flat = (doc) => ({
  goal: doc.goal,
  steps: doc.parts.flatMap((p) =>
    p.steps.map((s) => {
      const o = {
        id: s.id,
        title: s.title,
        files: s.files,
        touch: s.touch,
        blocks: s.blocks,
        done: !!s.done,
      };
      if (s.detail) o.detail = s.detail;
      if (s.check) o.check = s.check;
      if (p.title) Object.assign(o, { part: p.title, partId: p.id });
      return o;
    }),
  ),
  wires: doc.wires,
  passes: doc.passes,
});
