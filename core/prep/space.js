/* Where boxes and regions sit, and which line a question belongs to. */
import { ideaIn } from '../../shared/ideas.js';
import { list, str } from '../shared/values.js';
import { id } from './prep.js';

/* From the first question of a line down to this one */
export const lineTo = (p, t) => {
  const out = [];
  const met = new Set();
  for (let x = t; x && !met.has(x.id); x = x.from && p.turns.find((y) => y.id === x.from)) {
    met.add(x.id);
    out.unshift(x);
  }
  return out;
};
const below = (p, id) => {
  const out = new Set([id]);
  for (let n = 0; n !== out.size;) {
    n = out.size;
    for (const t of p.turns) if (out.has(t.from)) out.add(t.id);
  }
  return out;
};
/* [x, y] from the corner of what it hangs on, or [x, y, 1] from its right edge */
export const spot = (x) =>
  Array.isArray(x) &&
  (x.length === 2 || (x.length === 3 && x[2] === 1)) &&
  x.every((n) => Number.isFinite(n) && Math.abs(n) < 1e6)
    ? x.map(Math.round)
    : null;

/* Before 1.16 every box had the same width, and places were counted from its corner only. What stood beside one on the right now counts from its edge, as boxes are as broad as what is in them. */
const WAS_WIDE = { q: 460, a: 460, i: 380, f: 340 };
export function fromTheEdge(p) {
  const edge = (at, up) =>
    at?.length === 2 && up && at[0] >= WAS_WIDE[up[0]] - 4 ? [at[0] - WAS_WIDE[up[0]], at[1], 1] : at;
  const fix = (x, key, up) => {
    if (x[key]) x[key] = edge(x[key], up);
  };
  for (const t of p.turns) {
    fix(t, 'pos', t.from ? kindOf(p, t.from, t.idea) : t.on ? 'f' : null);
    fix(t, 'apos', 'q');
    for (const k of Object.keys(t.ipos || {})) fix(t.ipos, k, 'a');
  }
  for (const m of p.memos) {
    const [, kind, turn, idea] = /^(.)([^.]*)\.?(.*)$/.exec(m.up || '') || [];
    fix(m, 'pos', kind === 'i' ? kindOf(p, turn, idea) : kind);
  }
  p.edges = true;
}
/* An idea has a box only when you took it out. Else it is a row in its answer. */
const kindOf = (p, turn, idea) =>
  idea && p.turns.find((t) => t.id === turn)?.out?.includes(idea.split('.')[0]) ? 'i' : 'a';

/* Its lines and its own notes stay */
function dropRegion(preps, p, k) {
  const r = p.regions.find((x) => x.id === k);
  if (!r) return;
  preps.spaces?.drop(r);
  p.regions = p.regions.filter((x) => x !== r);
  for (const t of [...p.turns, ...p.memos, ...p.files]) if (t.region === k) delete t.region;
  for (const n of p.notes)
    if (n.region === k) {
      delete n.region;
      n.at = Date.now();
    }
}

function placeRegion(p, k, v) {
  let r = p.regions.find((x) => x.id === k);
  if (!r) {
    if (!/^[a-z0-9]{6,16}$/.test(k) || p.regions.length > 60) return;
    r = { id: k, name: '', pos: null, size: [0, 0] };
    p.regions.push(r);
  }
  if ('pos' in v) r.pos = spot(v.pos);
  if (spot(v.size)) r.size = spot(v.size).map((n) => Math.max(0, Math.min(20000, n)));
  if (typeof v.name === 'string') r.name = str(v.name, 80).trim();
  if (!r.name) r.name = `Region ${p.regions.indexOf(r) + 1}`;
}

/* A question, an answer, or one of its ideas */
function placeBox(p, key, at) {
  const [, letter, tid, idea] = /^([qai])(\w+?)(?:\.([\d.]{1,20}))?$/.exec(key) || [];
  const t = p.turns.find((x) => x.id === tid);
  if (!t) return;
  if (letter === 'i') {
    const spots = { ...t.ipos };
    delete spots[idea];
    if (at && idea) spots[idea] = at;
    if (Object.keys(spots).length) t.ipos = spots;
    else delete t.ipos;
    return;
  }
  const what = letter === 'a' ? 'apos' : 'pos';
  if (at) t[what] = at;
  else delete t[what];
}

/* Which ideas of an answer are boxes of their own. Only whole ideas: what belongs to one goes along. */
function takeOut(t, ideas) {
  const l = [...new Set(list(ideas))].filter((x) => /^\d{1,3}$/.test(x) && ideaIn(t, x));
  if (l.length) t.out = l;
  else delete t.out;
  for (const k of Object.keys(t.ipos || {})) if (!l.includes(k)) placeBox({ turns: [t] }, `i${t.id}.${k}`);
}

/* A memo or a file, which stand on their own */
export function placeOwn(p, m, v) {
  if (!m || !v) return;
  if ('pos' in v) {
    if (spot(v.pos)) m.pos = spot(v.pos);
    else delete m.pos;
  }
  if (!('region' in v) || m.up) return;
  /* What was asked from a file goes where the file goes */
  for (const x of [m, ...p.turns.filter((t) => t.on === m.id)])
    if (p.regions.some((r) => r.id === v.region)) x.region = v.region;
    else delete x.region;
}

/* Where boxes and regions sit. spots: q and the id for a question, a and the id for an answer. A question counts from the answer it hangs on, from the corner of its region, or from the middle of the space; an answer from its question.
   into: the first question of a line -> the region it's in now, or null. regions: id -> { pos, size, name }, new ones too, or null to take one away. Without a spot a box goes in the usual place.
   memos, files: id -> { pos, region }. show: an answer -> true for a list of ideas, false for one text. out: an answer -> the ideas that are boxes of their own */
export function placeAll(preps, { prep, spots, into, regions, memos, files, show, out }) {
  const p = preps.get(prep);
  const all = (x) => (x && typeof x === 'object' ? Object.entries(x) : []);
  if (!p) return;
  for (const [k, v] of all(regions))
    if (v) placeRegion(p, k, v);
    else dropRegion(preps, p, k);
  for (const [k, v] of all(into)) {
    const t = p.turns.find((x) => x.id === k && !x.from);
    if (!t) continue;
    if (v && p.regions.some((r) => r.id === v)) t.region = v;
    else delete t.region;
  }
  for (const [k, v] of all(spots)) placeBox(p, k, spot(v));
  for (const [l, places] of [
    [p.memos, memos],
    [p.files, files],
  ])
    for (const [k, v] of all(places))
      placeOwn(
        p,
        l.find((x) => x.id === k),
        v,
      );
  for (const [k, v] of all(show)) {
    const t = p.turns.find((x) => x.id === k);
    if (!t) continue;
    if (v) t.split = true;
    else delete t.split;
  }
  for (const [k, v] of all(out)) {
    const t = p.turns.find((x) => x.id === k);
    if (t) takeOut(t, v);
  }
  preps.spaces?.sync(p, () => id(2));
  preps.send({ type: 'prep', prep: preps.view(p) });
  preps.save();
}

/* Makes one line know one answer of another. from: that answer. to: from this question on. */
export function linkTurns(preps, { prep, from, to, off }) {
  const p = preps.get(prep);
  const a = p?.turns.find((t) => t.id === from);
  const b = p?.turns.find((t) => t.id === to);
  if (!p || (!off && (!a || !b || lineTo(p, b).includes(a) || lineTo(p, a).includes(b)))) return;
  p.links = p.links.filter((l) => l.from !== from || l.to !== to);
  if (!off) p.links.push({ from, to });
  preps.tell(p);
}

/* Memos on a box that goes: your own words stay */
export function letGo(p, gone) {
  for (const m of p.memos)
    if (gone.has(/^[qaif](\w+)/.exec(m.up)?.[1])) {
      delete m.up;
      delete m.pos;
    }
}

/* A question goes with its answer and everything asked from there. What it did to the plan stays; what a whole line had noted goes with it. */
export function cutTurn(preps, { prep, turn }) {
  const p = preps.get(prep);
  if (!p?.turns.some((t) => t.id === turn)) return;
  const gone = below(p, turn);
  for (const t of p.turns) if (gone.has(t.id)) preps.stop(t);
  p.turns = p.turns.filter((t) => !gone.has(t.id));
  p.links = p.links.filter((l) => !gone.has(l.from) && !gone.has(l.to));
  p.notes = p.notes.filter((n) => !gone.has(n.line) && !(n.idea && gone.has(n.turn)));
  for (const t of p.turns) {
    if (t.about) t.about = t.about.filter((x) => !gone.has(x.turn));
    if (!t.about?.length) delete t.about;
  }
  letGo(p, gone);
  preps.tell(p);
  return { gone: gone.size };
}
