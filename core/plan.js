'use strict';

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

   A change starts with the word "change" and holds only the lines that differ (see apply). Nothing here touches a disk. */
const VERSION = 1;
const KINDS = { new: 1, fn: 1, edit: 1, del: 1, test: 0, pick: 0, get: 0, ask: 0 }; // 1: it is about a file
const list = (x) => (Array.isArray(x) ? x : []);
const str = (x, n = 600) =>
  typeof x === 'string' ? x.slice(0, n) : x == null || typeof x === 'object' ? '' : String(x).slice(0, n);
const EMPTY = () => ({ goal: '', parts: [], wires: [], passes: [] });
const stepsOf = (doc) => doc.parts.flatMap((p) => p.steps);
const actsOf = (doc) => stepsOf(doc).flatMap((s) => list(s.blocks));
/* How long each text can be, in characters */
const LIMIT = {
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
const path1 = (f) =>
  str(f, LIMIT.target)
    .trim()
    .replace(/\\/g, '/')
    .replace(/^(\+?)\s*(?:\.\/)?/, '$1');

// ---------- one action ----------
/* lib/count.js#countItems(cart) > number  ->  file, function and what it gives back */
function aim(kind, text) {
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

const aimText = (b) => b.target + (b.fn ? '#' + b.fn : '') + (b.out ? ' > ' + b.out : '');

/* Files of a step: what its actions touch, and what it names without an action. + is a file that isn't there yet */
function sum(s) {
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
const whole = (doc) => {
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

/* Text -> what each line says. Lines it can't place are kept, so nothing written by hand gets lost. */
function read(text) {
  const out = { lines: [], odd: [], change: false, version: null, conflict: /^(<{7}|>{7})( |$)/m.test(text) };
  for (const raw of String(text)
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^```/.test(line)) continue;
    const [head, ...rest] = cut(line);
    const h = head.trim();
    const k = /^[a-z0-9]+/.exec(h)?.[0] || '';
    const a = h.slice(k.length).trim();
    const f = rest.map(got);
    const piped = rest.length > 0;
    let r = null;
    if (k === 'pl0t' && /^\d+$/.test(a) && piped) {
      out.version = +a;
      r = { k: 'goal', f };
    } else if (line === 'change') {
      out.change = true;
      continue;
    } else if ((k === 'part' || k === 'step') && (piped || ID.test(a))) {
      const m = /^(\S*)(?:\s+(done))?$/.exec(a);
      if (m && (!m[1] || ID.test(m[1])))
        r = { k, id: m[1] === 'done' && !m[2] ? '' : m[1], done: !!m[2] || m[1] === 'done', f, bare: !piped };
    } else if (/^(about|check|touch)$/.test(k) && !a && piped) r = { k, f: [f.join(' | ')] };
    else if (Object.hasOwn(KINDS, k)) {
      const m = /^(\S+)(?:\s+([\s\S]*))?$/.exec(a);
      const id = m && ACT.test(m[1]) ? m[1] : '';
      if (id && !m[2] && !piped) r = { k, id, bare: true, act: true };
      else if (piped && a) r = { k, id, act: true, aim: (id ? m[2] || '' : a).replace(/\\\|/g, '|'), f };
    } else if ((k === 'wire' || k === 'unwire') && !piped) {
      const p = a.split(/\s*->?\s*|\s*>\s*/).filter(Boolean);
      if (p.length > 1 && p.every((x) => ID.test(x))) r = { k, p };
    } else if ((k === 'pass' || k === 'unpass') && !piped) {
      const m = /^(\w+)(?:\.([^\s>]+))?\s*-?>\s*(\w+)(?:\.([^\s>]+))?$/.exec(a);
      if (m) r = { k, p: [m[1], m[2] || '', m[3], m[4] || m[2] || ''] };
    } else if (k === 'drop' && !piped && ID.test(a)) r = { k, id: a };
    else if (k === 'move' && !piped) {
      const m = /^(\S+)\s*-?>\s*(\S+)$/.exec(a);
      if (m) r = { k, id: m[1], to: m[2] };
    } else if (k === 'note' && piped) {
      const m = /^(\S*)(?:\s+(fact|decision|rejected|open))?$/.exec(a);
      if (m) r = { k, id: ID.test(m[1]) ? m[1] : '', kind: m[2] || 'fact', f: [f.join(' | ')] };
    }
    const last = out.lines.at(-1);
    if (r) out.lines.push(r);
    else if (last?.k === 'about' && !out.odd.length) last.f[0] += '\n' + got(line);
    else out.odd.push(line.slice(0, 2000)); // text that ran on over several lines
  }
  return out;
}

/* The numbers go on from the highest one there is */
function nextId(used, letter) {
  let n = 0;
  for (const x of used) {
    const m = /^([a-z]+)(\d{1,5})$/.exec(x);
    if (m && m[1] === letter) n = Math.max(n, +m[2]);
  }
  return letter + (n + 1);
}

const idsOf = (doc) =>
  new Set(
    [...doc.parts.map((p) => p.id), ...stepsOf(doc).map((s) => s.id), ...actsOf(doc).map((b) => b.id)].filter(
      Boolean,
    ),
  );

/* Puts lines into a plan. A whole plan goes into an empty one. In a change:
     a known id with new text replaces it      a new id goes after the line above it      a known id alone says where
     drop s3 / drop a4      move s3 > s5 (after it)      unwire a1 > a2, unpass a1.x > a2.x
   known: the ids the writer was told about. An id that is in the plan but not in there was made by someone else meanwhile, so the new thing gets another one. */
function apply(doc, r, known = null) {
  const out = structuredClone(doc);
  const as = new Map();
  const used = idsOf(out);
  const odd = [...r.odd];
  const at = { part: null, step: null, act: null };
  let renamed = false;
  out.wires ||= [];
  out.passes ||= [];
  const notes = [];
  const is = (id) => as.get(id) || id;
  const theirs = (id) => used.has(is(id)) && (as.has(id) || !known || known.has(id));
  const part = (id) => out.parts.find((p) => p.id === is(id));
  const home = (id) => {
    for (const p of out.parts) {
      const s = p.steps.find((x) => x.id === is(id));
      if (s) return [p, s];
    }
    return [];
  };
  const act = (id) => {
    for (const s of stepsOf(out)) {
      const b = s.blocks.find((x) => x.id === is(id));
      if (b) return [s, b];
    }
    return [];
  };
  const make = (id, letter) => {
    let n = id;
    if (!n || used.has(n)) {
      n = nextId([...used, ...r.lines.map((x) => x.id || '')], letter);
      if (id) as.set(id, n);
      renamed = true;
    }
    used.add(n);
    return n;
  };
  const after = (l, x, y) => l.splice(x ? l.indexOf(x) + 1 : l.length, 0, y);
  const forget = (gone) => {
    out.wires = out.wires.filter((x) => !gone.has(x[0]) && !gone.has(x[1]));
    out.passes = out.passes.filter((x) => !gone.has(x[0]) && !gone.has(x[2]));
  };
  const here = () => {
    if (!at.part) {
      at.part = out.parts.at(-1);
      if (!at.part) {
        at.part = { id: '', title: '', steps: [] };
        out.parts.push(at.part);
      }
    }
    return at.part;
  };
  for (const x of r.lines) {
    if (x.k === 'goal') {
      if (x.f[0]) out.goal = str(x.f[0], LIMIT.goal);
    } else if (x.k === 'part') {
      let p = r.change && theirs(x.id) ? part(x.id) : null;
      if (!p) {
        if (x.bare) {
          odd.push('part ' + x.id);
          continue;
        }
        p = { id: make(x.id, 'p'), title: '', steps: [] };
        after(out.parts, at.part, p);
      }
      if (!x.bare) p.title = str(x.f[0], LIMIT.part);
      Object.assign(at, { part: p, step: null, act: null });
    } else if (x.k === 'step') {
      let [p, s] = r.change && theirs(x.id) ? home(x.id) : [];
      if (!s) {
        if (x.bare) {
          odd.push('step ' + x.id);
          continue;
        }
        p = here();
        s = sum({ id: make(x.id, 's'), title: '', detail: '', check: '', touch: [], blocks: [] });
        if (x.done && !r.change) s.done = true;
        after(p.steps, at.step, s);
      }
      if (!x.bare) s.title = str(x.f[0], LIMIT.title);
      Object.assign(at, { part: p, step: s, act: null });
    } else if (/^(about|check|touch)$/.test(x.k)) {
      if (!at.step) {
        odd.push(x.k + ' | ' + x.f[0]);
        continue;
      }
      if (x.k === 'about') at.step.detail = str(x.f[0], LIMIT.detail);
      else if (x.k === 'check') at.step.check = str(x.f[0], LIMIT.check);
      else at.step.touch = x.f[0].split(',').map(path1).filter(Boolean);
    } else if (x.act) {
      let [s, b] = r.change && theirs(x.id) ? act(x.id) : [];
      if (!b) {
        s = at.step;
        if (x.bare || !s) {
          odd.push(`${x.k} ${x.id} ${x.aim || ''}`.trim());
          continue;
        }
        b = { id: make(x.id, 'a') };
        after(s.blocks, at.act, b);
      }
      if (!x.bare) {
        const id = b.id;
        for (const k of Object.keys(b)) delete b[k];
        Object.assign(b, {
          id,
          kind: x.k,
          ...aim(x.k, x.aim),
          role: str(x.f[0], LIMIT.role),
          why: str(x.f.slice(1).join(' | '), LIMIT.why),
        });
      }
      Object.assign(at, { part: out.parts.find((p) => p.steps.includes(s)), step: s, act: b });
    } else if (x.k === 'wire')
      x.p.slice(1).forEach((to, i) => {
        const w = [is(x.p[i]), is(to)];
        if (!out.wires.some((y) => y[0] === w[0] && y[1] === w[1])) out.wires.push(w);
      });
    else if (x.k === 'unwire') {
      for (let i = 1; i < x.p.length; i++)
        out.wires = out.wires.filter((y) => !(y[0] === is(x.p[i - 1]) && y[1] === is(x.p[i])));
    } else if (x.k === 'pass' || x.k === 'unpass') {
      const w = [is(x.p[0]), str(x.p[1], 80), is(x.p[2]), str(x.p[3], 80)];
      const same = (y) => w.every((v, i) => v === y[i]);
      if (x.k === 'unpass') out.passes = out.passes.filter((y) => !same(y));
      else if (!out.passes.some(same)) out.passes.push(w);
    } else if (x.k === 'drop') {
      const id = is(x.id);
      const p = theirs(x.id) && part(x.id);
      const [ps, s] = theirs(x.id) ? home(x.id) : [];
      const [bs, b] = theirs(x.id) ? act(x.id) : [];
      if (p) {
        out.parts = out.parts.filter((y) => y !== p);
        forget(new Set(p.steps.flatMap((y) => y.blocks.map((z) => z.id))));
      } else if (s) {
        ps.steps = ps.steps.filter((y) => y !== s);
        forget(new Set(s.blocks.map((y) => y.id)));
      } else if (b) {
        bs.blocks = bs.blocks.filter((y) => y !== b);
        forget(new Set([id]));
      } else {
        odd.push('drop ' + x.id);
        continue;
      }
      if (at.part === p) at.part = null;
      if (at.step === s || p) at.step = null;
      at.act = null;
    } else if (x.k === 'move') {
      const [ps, s] = home(x.id);
      const [bs, b] = act(x.id);
      const [pt, st] = home(x.to);
      const [bt, to] = act(x.to);
      const pp = part(x.to);
      if (s && (st || pp) && s !== st) {
        ps.steps = ps.steps.filter((y) => y !== s);
        if (pp) pp.steps.push(s);
        else after(pt.steps, st, s);
      } else if (b && (to || st) && b !== to) {
        bs.blocks = bs.blocks.filter((y) => y !== b);
        if (st) st.blocks.push(b);
        else after(bt.blocks, to, b);
      } else odd.push(`move ${x.id} > ${x.to}`);
    } else if (x.k === 'note') notes.push({ id: x.id, kind: x.kind, text: str(x.f[0], LIMIT.note) });
  }
  for (const s of stepsOf(out)) sum(s);
  out.parts = out.parts.slice(0, 60);
  return { doc: out, notes, odd, renamed };
}

/* A whole file or a whole plan -> { doc, notes, odd } */
const parse = (text) => {
  const r = read(text);
  return { ...apply(EMPTY(), { ...r, change: false }), version: r.version, conflict: r.conflict };
};
const stepText = (s, done = false) =>
  [
    `step ${s.id}${done && s.done ? ' done' : ''} | ${put(s.title)}`,
    ...(s.detail ? ['about | ' + put(s.detail)] : []),
    ...(s.check ? ['check | ' + put(s.check)] : []),
    ...(s.touch?.length ? ['touch | ' + put(s.touch.join(', '))] : []),
    ...list(s.blocks).map((b) => `${b.kind} ${b.id} ${putAim(aimText(b))} | ${put(b.role)} | ${put(b.why)}`),
  ].join('\n');

/* The plan as text. In the file: everything. For Claude and Codex: without the ticks, the notes and lines that make no sense */
function write(doc, { done = false, notes = [], odd = [] } = {}) {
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
function planIn(text) {
  const all = [...text.matchAll(/```plan[^\n]*\n([\s\S]*?)(?:\n\s*```|$(?![\s\S]))/g)];
  const m = all.at(-1);
  if (!m || !read(m[1]).lines.length) return { text, plan: null };
  return { text: (text.slice(0, m.index) + text.slice(m.index + m[0].length)).trim(), plan: m[1] };
}

// ---------- checking by rules, without asking anyone ----------
/* What comes after what: the action above, unless a wire says otherwise */
function orderOf(doc) {
  const into = new Set(list(doc.wires).map((x) => x[1]));
  const out = list(doc.wires).map((x) => [x[0], x[1]]);
  let last = null;
  for (const s of stepsOf(doc))
    for (const b of s.blocks) {
      if (last && !into.has(b.id)) out.push([last, b.id]);
      last = b.id;
    }
  return out;
}

/* is(path): whether a file exists; left out in Prep, where there is no project yet. tried: steps that were already worked on. */
function check(doc, { is = null, tried = new Set(), odd = [] } = {}) {
  const out = [];
  const say = (id, code, t = '') => out.push({ id, code, ...(t ? { t } : {}) });
  const acts = new Map(actsOf(doc).map((b) => [b.id, b]));
  const made = new Set();
  for (const s of stepsOf(doc))
    for (const b of s.blocks) {
      if (!b.role) say(b.id, 'role');
      if (!b.why) say(b.id, 'why');
      if (!b.target) say(b.id, 'target');
      if (!KINDS[b.kind] || !b.target) continue;
      if (is && !s.done && !tried.has(s.id)) {
        if (b.kind === 'new' ? is(b.target) && !made.has(b.target) : false) say(b.id, 'there', b.target);
        if ((b.kind === 'edit' || b.kind === 'del') && !is(b.target) && !made.has(b.target))
          say(b.id, 'nofile', b.target);
        if (b.kind === 'fn' && !is(b.target) && !made.has(b.target)) say(b.id, 'nonew', b.target);
      }
      made.add(b.target);
    }
  for (const [a, x, b] of list(doc.passes)) {
    if (!acts.has(b)) say(a, 'nouser', x || b);
    else if (!acts.get(a)?.out) say(b, 'nomaker', x || a);
  }
  for (const [a, b] of list(doc.wires))
    if (!acts.has(a) || !acts.has(b)) say(acts.has(a) ? a : b, 'loose', acts.has(a) ? b : a);
  const next = new Map();
  for (const [a, b] of orderOf(doc)) next.set(a, [...(next.get(a) || []), b]);
  const seen = new Map();
  const go = (id) => {
    seen.set(id, 1);
    for (const n of next.get(id) || []) {
      if (seen.get(n) === 1) say(n, 'loop');
      else if (!seen.has(n)) go(n);
    }
    seen.set(id, 2);
  };
  for (const id of acts.keys()) if (!seen.has(id)) go(id);
  if (odd.length) say('', 'odd', String(odd.length));
  return out;
}

/* The same, in words for Claude and Codex */
const WRONG = {
  role: 'has no role',
  why: 'has no why',
  target: 'names nothing',
  there: 'is a new file, but it already exists',
  nofile: "changes a file that doesn't exist",
  nonew: 'is in a file that nothing creates',
  nouser: "hands something to an action that isn't there",
  nomaker: 'gets something from an action that gives nothing back',
  loose: "is wired to an action that isn't there",
  loop: 'makes the order go round in a circle',
};
const problems = (doc, flags) => {
  const by = new Map(actsOf(doc).map((b) => [b.id, aimText(b)]));
  return list(flags)
    .filter((f) => f.id && WRONG[f.code])
    .map((f) => `- ${f.id} (${by.get(f.id) || ''}) ${WRONG[f.code]}${f.t ? ': ' + f.t : ''}`);
};

/* What the check found goes along once, and again when it's something else. Not when the message is about just that. */
function found(doc, flags, was, text) {
  const l = problems(doc, flags);
  const now = l.join('\n');
  return !l.length || now === was || l.every((x) => text.includes(x))
    ? { now, say: '' }
    : {
        now,
        say: `Problems the app's check found in the plan. The user sees them too. Mend them when you change those lines anyway, or when asked:\n${l.slice(0, 30).join('\n')}\n\n`,
      };
}

// ---------- comparing and joining ----------
const sameAct = (a, b) =>
  a.kind === b.kind &&
  a.target === b.target &&
  (a.fn || '') === (b.fn || '') &&
  (a.out || '') === (b.out || '') &&
  a.role === b.role &&
  a.why === b.why;
const sameStep = (a, b) =>
  a.title === b.title &&
  (a.detail || '') === (b.detail || '') &&
  (a.check || '') === (b.check || '') &&
  list(a.files).join('\n') === list(b.files).join('\n') &&
  list(a.blocks).length === list(b.blocks).length &&
  list(a.blocks).every((x, i) => x.id === b.blocks[i].id && sameAct(x, b.blocks[i]));

/* What differs between two plans, as lines for the history */
function diff(a, b) {
  const out = [];
  const A = new Map(stepsOf(a).map((s) => [s.id, s]));
  const B = new Map(stepsOf(b).map((s) => [s.id, s]));
  const PA = new Map(a.parts.map((p) => [p.id, p]));
  const PB = new Map(b.parts.map((p) => [p.id, p]));
  const of = (b1) => ({ act: b1.kind, t: b1.fn ? `${b1.target} ${b1.fn}` : b1.target });
  if (a.goal !== b.goal) out.push({ k: '~', t: b.goal, was: a.goal, goal: true });
  for (const p of b.parts) {
    if (!PA.has(p.id)) {
      if (p.id) out.push({ k: '+', t: p.title, part: true });
    } else if (PA.get(p.id).title !== p.title)
      out.push({ k: '~', t: p.title, was: PA.get(p.id).title, part: true });
    for (const s of p.steps) {
      const o = A.get(s.id);
      if (!o) {
        out.push({ k: '+', t: s.title });
        continue;
      }
      if (sameStep(o, s)) continue;
      out.push({ k: '~', t: s.title, was: o.title === s.title ? '' : o.title });
      const was = new Map(list(o.blocks).map((x) => [x.id, x]));
      const now = new Set(list(s.blocks).map((x) => x.id));
      for (const x of list(s.blocks)) {
        const y = was.get(x.id);
        if (!y) out.push({ k: '+', ...of(x) });
        else if (!sameAct(y, x)) out.push({ k: '~', ...of(x) });
      }
      for (const x of was.values()) if (!now.has(x.id)) out.push({ k: '-', ...of(x) });
    }
  }
  for (const p of a.parts) {
    if (!PB.has(p.id) && p.id) out.push({ k: '-', t: p.title, part: true });
    for (const s of p.steps) if (!B.has(s.id)) out.push({ k: '-', t: s.title });
  }
  if (!out.length && write(a) !== write(b)) out.push({ k: '~', order: true, t: '' });
  return out;
}

/* Two can change the plan at the same time: two chats, or you in an editor. What one of them changed (base -> theirs) goes into the plan as it is now. */
function merge(base, now, theirs) {
  if (write(base, { done: true }) === write(now, { done: true })) return theirs;
  const out = structuredClone(now);
  const B = new Map(stepsOf(base).map((s) => [s.id, s]));
  const T = new Map(stepsOf(theirs).map((s) => [s.id, s]));
  const BP = new Map(base.parts.map((p) => [p.id, p]));
  const TP = new Map(theirs.parts.map((p) => [p.id, p]));
  if (theirs.goal !== base.goal) out.goal = theirs.goal;
  for (const p of out.parts) {
    p.steps = p.steps.filter((s) => {
      const b = B.get(s.id);
      return !b || T.has(s.id) || !sameStep(b, s);
    });
    for (const s of p.steps) {
      const b = B.get(s.id);
      const t = T.get(s.id);
      if (!b || !t) continue;
      const done = !!t.done !== !!b.done ? t.done : s.done;
      if (!sameStep(b, t)) Object.assign(s, structuredClone(t));
      if (done) s.done = true;
      else delete s.done;
    }
    const b = BP.get(p.id);
    const t = TP.get(p.id);
    if (b && t && b.title !== t.title) p.title = t.title;
  }
  theirs.parts.forEach((p, i) => {
    let to = out.parts.find((x) => x.id === p.id);
    if (!to && !BP.has(p.id)) {
      to = { id: p.id, title: p.title, steps: [] };
      const prev = theirs.parts
        .slice(0, i)
        .reverse()
        .find((x) => out.parts.some((y) => y.id === x.id));
      out.parts.splice(prev ? out.parts.findIndex((x) => x.id === prev.id) + 1 : 0, 0, to);
    }
    if (!to) return;
    p.steps.forEach((s, j) => {
      if (B.has(s.id) || to.steps.some((x) => x.id === s.id)) return;
      const prev = p.steps
        .slice(0, j)
        .reverse()
        .find((x) => to.steps.some((y) => y.id === x.id));
      to.steps.splice(prev ? to.steps.findIndex((x) => x.id === prev.id) + 1 : 0, 0, structuredClone(s));
    });
  });
  out.parts = out.parts.filter((p) => p.steps.length || !BP.has(p.id) || TP.has(p.id));
  for (const k of ['wires', 'passes']) {
    const key = (x) => x.join(' ');
    const has = (l, x) => list(l).some((y) => key(y) === key(x));
    out[k] = [
      ...list(now[k]).filter((x) => !has(base[k], x) || has(theirs[k], x)),
      ...list(theirs[k]).filter((x) => !has(base[k], x) && !has(now[k], x)),
    ];
  }
  const ids = new Set(actsOf(out).map((b) => b.id));
  const before = new Set([...actsOf(base), ...actsOf(now), ...actsOf(theirs)].map((b) => b.id));
  const gone = (id) => before.has(id) && !ids.has(id);
  out.wires = out.wires.filter((x) => !gone(x[0]) && !gone(x[1]));
  out.passes = out.passes.filter((x) => !gone(x[0]) && !gone(x[2]));
  return out;
}

/* Ids that someone else took meanwhile are replaced by free ones */
function rename(doc, taken) {
  const mine = idsOf(doc);
  const clash = [...mine].filter((x) => taken.has(x));
  if (!clash.length) return { doc, renamed: false };
  const all = new Set([...mine, ...taken]);
  const as = new Map();
  const out = structuredClone(doc);
  const kind = (id) =>
    out.parts.some((p) => p.id === id) ? 'p' : stepsOf(out).some((s) => s.id === id) ? 's' : 'a';
  for (const id of clash) {
    const n = nextId(all, kind(id));
    all.add(n);
    as.set(id, n);
  }
  for (const p of out.parts) {
    p.id = as.get(p.id) || p.id;
    for (const s of p.steps) {
      s.id = as.get(s.id) || s.id;
      for (const b of s.blocks) b.id = as.get(b.id) || b.id;
    }
  }
  out.wires = out.wires.map((x) => x.map((y) => as.get(y) || y));
  out.passes = out.passes.map(([a, x, b, y]) => [as.get(a) || a, x, as.get(b) || b, y]);
  return { doc: out, renamed: true };
}

/* In Dev a plan is one list of steps, each with the name of its part. These two go back and forth. */
function full(plan) {
  const parts = [];
  const used = new Set();
  let was = null;
  for (const s of plan.steps) {
    const key = s.partId || s.part || '';
    if (!parts.length || key !== was) {
      let id = s.part ? s.partId || '' : '';
      if (s.part && (!id || used.has(id)))
        id = nextId([...used, ...plan.steps.map((x) => x.partId || '')], 'p');
      used.add(id);
      parts.push({ id, title: s.part || '', steps: [] });
      was = key;
    }
    const { part, partId, design, ...rest } = s;
    parts.at(-1).steps.push(sum({ detail: '', check: '', ...rest, blocks: list(s.blocks) }));
  }
  return { goal: plan.goal, parts, wires: list(plan.wires), passes: list(plan.passes) };
}

const flat = (doc) => ({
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

/* How Claude and Codex are told to write one */
const HOW = `The app draws your plan as a blueprint the user reads and edits: each step is a frame, each action a block, and wires show the order and what one action hands to another. It also checks the plan and lists the problems for the user: an action without a role or why, a pass from an action that gives nothing back (only a line with > does), an order that goes in a circle, a change to a file that isn't there. Avoid those.
Write the plan in one fenced block that starts with \`\`\`plan. One thing per line, with | between the fields and \\n for a line break inside a field:
pl0t 1 | the goal in one sentence
part p1 | title of a part
step s1 | short, plain title
about | what to build, how, and why this way
check | what shows that the step works
Under each step come its actions, in the order they happen: kind, id, target | role | why
new a1 lib/count.js | holds the counting | the page and the header both need it
fn a2 lib/count.js#countItems(cart) > number | adds up quantities | one row can hold several items
edit a3 page.js#draw() | prints the count | the total is already printed there
The kinds: new = a new file, fn = a new function or class and what it gives back, edit = a change to something that exists, del = something removed, test = a check to run, pick = a decision (put what you rejected in the why), get = a package to install, ask = something only the user can settle.
Role is the job it has, in a few words. Why is the reason for it, in one short sentence. Every action needs both, and neither repeats the target or shows code. Use paths from the project root.
Actions run from top to bottom. Only where they don't, add a line: wire a1 > a4. Where one hands something to another, add: pass a2.number > a3.count
To change a plan that is already there, make the first line just the word change instead of pl0t, and give only the lines that differ. A line with a known id replaces that line. A new id is added after the line above it; a known id by itself, such as step s2, says where. drop a3 removes something, and move s3 > s5 puts s3 after s5. New ids go on from the highest number. Never give the whole plan again for a small change.`;
module.exports = {
  LIMIT,
  whole,
  VERSION,
  KINDS,
  EMPTY,
  HOW,
  stepsOf,
  actsOf,
  sum,
  aimText,
  read,
  apply,
  parse,
  write,
  stepText,
  planIn,
  check,
  problems,
  found,
  orderOf,
  diff,
  merge,
  rename,
  idsOf,
  nextId,
  full,
  flat,
  list,
  str,
};
