/* Where boxes and regions sit, and which line a question belongs to. */
import { str } from '../shared/values.js';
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
export const spot = (x) =>
  Array.isArray(x) && x.length === 2 && x.every((n) => Number.isFinite(n) && Math.abs(n) < 1e6)
    ? x.map(Math.round)
    : null;

/* Where boxes and regions sit. spots: q and the id for a question, a and the id for an answer. A question counts from the answer it hangs on, from the corner of its region, or from the middle of the space; an answer from its question.
   into: the first question of a line -> the region it's in now, or null. regions: id -> { pos, size, name }, new ones too, or null to take one away. Without a spot a box goes in the usual place. */
export function placeAll(preps, { prep, spots, into, regions }) {
  const p = preps.get(prep);
  const all = (x) => (x && typeof x === 'object' ? Object.entries(x) : []);
  if (!p) return;
  for (const [k, v] of all(regions)) {
    let r = p.regions.find((x) => x.id === k);
    if (!v) {
      if (r) {
        preps.spaces?.drop(r);
        p.regions = p.regions.filter((x) => x !== r);
        for (const t of p.turns) if (t.region === k) delete t.region;
        for (const n of p.notes)
          if (n.region === k) {
            delete n.region;
            n.at = Date.now();
          }
      }
      continue;
    }
    if (!r) {
      if (!/^[a-z0-9]{6,16}$/.test(k) || p.regions.length > 60) continue;
      r = { id: k, name: '', pos: null, size: [0, 0] };
      p.regions.push(r);
    }
    if ('pos' in v) r.pos = spot(v.pos);
    if (spot(v.size)) r.size = spot(v.size).map((n) => Math.max(0, Math.min(20000, n)));
    if (typeof v.name === 'string') r.name = str(v.name, 80).trim();
    if (!r.name) r.name = `Region ${p.regions.indexOf(r) + 1}`;
  }
  for (const [k, v] of all(into)) {
    const t = p.turns.find((x) => x.id === k && !x.from);
    if (!t) continue;
    if (v && p.regions.some((r) => r.id === v)) t.region = v;
    else delete t.region;
  }
  for (const [k, v] of all(spots)) {
    const t = p.turns.find((x) => x.id === k.slice(1));
    const at = spot(v);
    const what = k[0] === 'a' ? 'apos' : 'pos';
    if (!t) continue;
    if (at) t[what] = at;
    else delete t[what];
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

/* A question goes with its answer and everything asked from there. What it did to the plan stays; what a whole line had noted goes with it. */
export function cutTurn(preps, { prep, turn }) {
  const p = preps.get(prep);
  if (!p?.turns.some((t) => t.id === turn)) return;
  const gone = below(p, turn);
  for (const t of p.turns) if (gone.has(t.id)) preps.stop(t);
  p.turns = p.turns.filter((t) => !gone.has(t.id));
  p.links = p.links.filter((l) => !gone.has(l.from) && !gone.has(l.to));
  p.notes = p.notes.filter((n) => !gone.has(n.line));
  preps.tell(p);
  return { gone: gone.size };
}
