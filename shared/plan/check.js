/* Finds what is wrong with a plan: missing roles, circles, files that aren't there. */
import { KINDS, actsOf, aimText, list, stepsOf } from './format.js';

// ---------- checking by rules, without asking anyone ----------
/* What comes after what: the action above, unless a wire says otherwise */
export function orderOf(doc) {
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

/* What is wrong with one action. made: files that an earlier action makes. there: whether a file exists, or null when that says nothing (no project yet, or the step was worked on). */
function checkAction(b, there, made, say) {
  if (!b.role) say(b.id, 'role');
  if (!b.why) say(b.id, 'why');
  if (!b.target) say(b.id, 'target');
  if (!KINDS[b.kind] || !b.target) return;
  if (there && !made.has(b.target)) {
    const exists = there(b.target);
    if (b.kind === 'new' && exists) say(b.id, 'there', b.target);
    if ((b.kind === 'edit' || b.kind === 'del') && !exists) say(b.id, 'nofile', b.target);
    if (b.kind === 'fn' && !exists) say(b.id, 'nonew', b.target);
  }
  made.add(b.target);
}

/* Passes and wires that lead nowhere */
function checkLinks(doc, acts, say) {
  for (const [a, x, b] of list(doc.passes)) {
    if (!acts.has(b)) say(a, 'nouser', x || b);
    else if (!acts.get(a)?.out) say(b, 'nomaker', x || a);
  }
  for (const [a, b] of list(doc.wires))
    if (!acts.has(a) || !acts.has(b)) say(acts.has(a) ? a : b, 'loose', acts.has(a) ? b : a);
}

/* An order that goes in a circle */
function checkLoops(doc, acts, say) {
  const next = new Map();
  for (const [a, b] of orderOf(doc)) next.set(a, [...(next.get(a) || []), b]);
  const seen = new Map(); // 1: on the way we are following now, 2: done
  const go = (id) => {
    seen.set(id, 1);
    for (const n of next.get(id) || []) {
      if (seen.get(n) === 1) say(n, 'loop');
      else if (!seen.has(n)) go(n);
    }
    seen.set(id, 2);
  };
  for (const id of acts.keys()) if (!seen.has(id)) go(id);
}

/* is(path): whether a file exists; left out in Prep, where there is no project yet. tried: steps that were already worked on. */
export function check(doc, { is = null, tried = new Set(), odd = [] } = {}) {
  const out = [];
  const say = (id, code, t = '') => out.push({ id, code, ...(t ? { t } : {}) });
  const acts = new Map(actsOf(doc).map((b) => [b.id, b]));
  const made = new Set();
  for (const s of stepsOf(doc)) {
    const there = is && !s.done && !tried.has(s.id) ? is : null;
    for (const b of s.blocks) checkAction(b, there, made, say);
  }
  checkLinks(doc, acts, say);
  checkLoops(doc, acts, say);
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
export const problems = (doc, flags) => {
  const by = new Map(actsOf(doc).map((b) => [b.id, aimText(b)]));
  return list(flags)
    .filter((f) => f.id && WRONG[f.code])
    .map((f) => `- ${f.id} (${by.get(f.id) || ''}) ${WRONG[f.code]}${f.t ? ': ' + f.t : ''}`);
};

/* What the check found goes along once, and again when it's something else. Not when the message is about just that. */
export function found(doc, flags, was, text) {
  const l = problems(doc, flags);
  const now = l.join('\n');
  return !l.length || now === was || l.every((x) => text.includes(x))
    ? { now, say: '' }
    : {
        now,
        say: `Problems the app's check found in the plan. The user sees them too. Mend them when you change those lines anyway, or when asked:\n${l.slice(0, 30).join('\n')}\n\n`,
      };
}
