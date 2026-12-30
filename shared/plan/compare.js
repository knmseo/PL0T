/* What differs between two plans, and putting two changed copies together. */
import { idsOf, nextId } from './change.js';
import { actsOf, list, stepsOf, sum, write } from './format.js';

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

/* The same for one step: its title, then its actions */
function stepDiff(old, s) {
  const of = (b) => ({ act: b.kind, t: b.fn ? `${b.target} ${b.fn}` : b.target });
  const out = [{ k: '~', t: s.title, was: old.title === s.title ? '' : old.title }];
  const was = new Map(list(old.blocks).map((x) => [x.id, x]));
  const now = new Set(list(s.blocks).map((x) => x.id));
  for (const x of list(s.blocks)) {
    const y = was.get(x.id);
    if (!y) out.push({ k: '+', ...of(x) });
    else if (!sameAct(y, x)) out.push({ k: '~', ...of(x) });
  }
  for (const x of was.values()) if (!now.has(x.id)) out.push({ k: '-', ...of(x) });
  return out;
}

/* What differs between two plans, as lines for the history */
export function diff(a, b) {
  const out = [];
  const A = new Map(stepsOf(a).map((s) => [s.id, s]));
  const B = new Map(stepsOf(b).map((s) => [s.id, s]));
  const PA = new Map(a.parts.map((p) => [p.id, p]));
  const PB = new Map(b.parts.map((p) => [p.id, p]));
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
      if (!sameStep(o, s)) out.push(...stepDiff(o, s));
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
export function merge(base, now, theirs) {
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
export function rename(doc, taken) {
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
export function full(plan) {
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
