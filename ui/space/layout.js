/* Where boxes go on the open space. Nothing here touches the screen, so test/unit/plane.js can check it. */
export const PLANE = { w: 460, gx: 76, gy: 28, under: 22, near: 10, low: 30, side: 26, top: 56 }; // side, top: the room an area keeps around its boxes, and for its name

/* Do two boxes touch, give or take a little air? */
export const planeHit = (a, b, air = PLANE.near) =>
  a.x < b.x + b.w + air && b.x < a.x + a.w + air && a.y < b.y + b.h + air && b.y < a.y + a.h + air;

/* Where something hangs on a box: from its left top corner, or, when it's beside it on the right, from its right edge ([x, y, 1]). So it stays as far away when the box gets wider. */
export const fromBox = (p, [x, y, right]) => [p.x + x + (right ? p.w : 0), p.y + y];
export const toBox = (p, x, y) =>
  x >= p.x + p.w - 4
    ? [Math.round(x - p.x - p.w), Math.round(y - p.y), 1]
    : [Math.round(x - p.x), Math.round(y - p.y)];

/* The first place from here down that's free */
export function planeDown(r, taken) {
  const x = { ...r };
  for (;;) {
    const low = taken.filter((t) => planeHit(x, t));
    if (!low.length) return x;
    x.y = Math.max(...low.map((t) => t.y + t.h)) + PLANE.gy;
  }
}

/* The same, but to the right when it stands at the right side of what grew, and that is less far. For what stands on its own. */
export function planeAway(r, taken) {
  const x = { ...r };
  for (;;) {
    const hit = taken.filter((t) => planeHit(x, t));
    if (!hit.length) return x;
    const down = Math.max(...hit.map((t) => t.y + t.h)) + PLANE.gy - x.y;
    const right = Math.max(...hit.map((t) => t.x + t.w)) + PLANE.gy - x.x;
    const beside = hit.every((t) => x.x >= t.x + t.w / 2);
    if (beside && right < down) x.x += right;
    else x.y += down;
  }
}

/* The nearest shift, any way, that puts this group on free ground */
export function planeNudge(group, taken) {
  const free = (dx, dy) =>
    group.every((g) => {
      const r = { ...g, x: g.x + dx, y: g.y + dy };
      return !taken.some((t) => planeHit(r, t));
    });
  if (free(0, 0)) return [0, 0];
  const go = new Map();
  for (const g of group)
    for (const t of taken)
      for (const [k, v] of [
        ['y', t.y + t.h + PLANE.gy - g.y],
        ['y', t.y - g.h - PLANE.gy - g.y],
        ['x', t.x + t.w + PLANE.gy - g.x],
        ['x', t.x - g.w - PLANE.gy - g.x],
      ])
        go.set(k + Math.round(v), [k, v]);
  const l = [...go.values()];
  const ys = [0, ...l.filter((x) => x[0] === 'y').map((x) => x[1])];
  const xs = [0, ...l.filter((x) => x[0] === 'x').map((x) => x[1])];
  const all = [];
  for (const v of ys) all.push([0, v]);
  for (const v of xs) all.push([v, 0]);
  all.sort((a, b) => Math.abs(a[0]) + Math.abs(a[1]) - Math.abs(b[0]) - Math.abs(b[1]));
  return (
    all.find(([a, b]) => free(a, b)) || [
      0,
      Math.max(...taken.map((t) => t.y + t.h)) + PLANE.gy - Math.min(...group.map((g) => g.y)),
    ]
  );
}

/* Boxes with their size (w, h), and areas -> where each goes. Nothing ever covers anything: a box that grew pushes what is below it down, and gives the room back when it shrinks. An area grows with what is in it, and pushes in the same way.
   box, area: id -> where. org: the corner that boxes in an area count from.
   loose, looseAreas: lines and areas that have no place yet. They're stacked below the rest, and the caller should keep where they went. */
const lowest = (taken) => Math.max(...taken.map((t) => t.y + t.h));
const leftmost = (taken) => Math.min(...taken.map((t) => t.x));
const roundAt = (p) => [Math.round(p.x), Math.round(p.y)];

/* A box with everything that hangs right under it, which goes along as one block */
function blockOf(b, kids) {
  const l = [[b, 0]];
  let h = b.h;
  for (const k of kids.get(b.id) || []) {
    if (k.side !== 'under' || k.at) continue;
    const x = blockOf(k, kids);
    for (const [y, d] of x.l) l.push([y, h + PLANE.under + d]);
    h += PLANE.under + x.h;
  }
  return { l, h, w: Math.max(...l.map(([y]) => y.w)) };
}

/* Puts things down from top to bottom, each on the first free ground. todo: boxes (b) and whole areas (solid). */
function putDown(todo, taken, put, kids) {
  while (todo.length) {
    let i = 0;
    todo.forEach((t, k) => {
      if (t.y < todo[i].y || (t.y === todo[i].y && t.x < todo[i].x)) i = k;
    });
    const [t] = todo.splice(i, 1);
    const k = t.solid ? t : blockOf(t.b, kids);
    const r = (t.solid || t.root ? planeAway : planeDown)({ x: t.x, y: t.y, w: k.w, h: k.h }, taken);
    taken.push(r);
    if (t.solid) {
      t.solid(r);
      continue;
    }
    for (const [b, d] of k.l) {
      const p = { x: r.x, y: r.y + d, w: b.w, h: b.h };
      put.set(b.id, p);
      for (const c of kids.get(b.id) || [])
        if (c.side !== 'under' || c.at) {
          const [x, y] = fromBox(p, c.at || [PLANE.gx, 0, 1]);
          todo.push({ b: c, x, y });
        }
    }
  }
}

/* What has no place yet goes below the rest */
const below = (taken, x = 0, y = 0) => ({
  x: taken.length ? leftmost(taken) : x,
  y: taken.length ? lowest(taken) + PLANE.gy * 3 : y,
});
const startAt = (b) => ({ b, root: true, x: b.at[0], y: b.at[1] });

/* An area as one solid thing: its boxes are laid out inside it first, and it is as big as they need */
function solidArea(a, mine, L) {
  const taken = [];
  const at = new Map();
  putDown(mine.filter((b) => b.at).map(startAt), taken, at, L.kids);
  for (const b of mine.filter((x) => !x.at)) {
    putDown([{ b, root: true, ...below(taken, PLANE.side, PLANE.top) }], taken, at, L.kids);
    L.loose[b.id] = roundAt(at.get(b.id));
  }
  const x0 = Math.min(0, ...taken.map((t) => t.x - PLANE.side));
  const y0 = Math.min(0, ...taken.map((t) => t.y - PLANE.top));
  const x1 = Math.max(a.w || 0, 240, ...taken.map((t) => t.x + t.w + PLANE.side));
  const y1 = Math.max(a.h || 0, PLANE.top + 60, ...taken.map((t) => t.y + t.h + PLANE.side));
  return {
    a,
    x0,
    y0,
    w: x1 - x0,
    h: y1 - y0,
    solid(r) {
      L.area.set(a.id, r);
      L.org.set(a.id, [r.x - x0, r.y - y0]);
      for (const [id, p] of at) L.box.set(id, { ...p, x: p.x + r.x - x0, y: p.y + r.y - y0 });
    },
  };
}

/* Boxes with their size (w, h), and areas -> where each goes. Nothing ever covers anything: a box that grew pushes what is below it down, and gives the room back when it shrinks. An area grows with what is in it, and pushes in the same way.
   box, area: id -> where. org: the corner that boxes in an area count from.
   loose, looseAreas: lines and areas that have no place yet. They're stacked below the rest, and the caller should keep where they went. */
export function planeLayout(boxes, areas = []) {
  const ids = new Set(boxes.map((b) => b.id));
  const known = new Set(areas.map((a) => a.id));
  const L = { box: new Map(), area: new Map(), org: new Map(), loose: {}, looseAreas: {}, kids: new Map() };
  const roots = [];
  for (const b of boxes)
    if (b.up && ids.has(b.up)) L.kids.set(b.up, [...(L.kids.get(b.up) || []), b]);
    else roots.push(b);
  const solids = areas.map((a) =>
    solidArea(
      a,
      roots.filter((b) => b.area === a.id),
      L,
    ),
  );
  const free = roots.filter((b) => !(b.area && known.has(b.area)));
  const taken = [];
  const fixed = solids.filter((s) => s.a.at).map((s) => ({ ...s, x: s.a.at[0] + s.x0, y: s.a.at[1] + s.y0 }));
  putDown([...free.filter((b) => b.at).map(startAt), ...fixed], taken, L.box, L.kids);
  for (const s of solids.filter((x) => !x.a.at)) {
    putDown([{ ...s, ...below(taken) }], taken, L.box, L.kids);
    L.looseAreas[s.a.id] = L.org.get(s.a.id).map(Math.round);
  }
  for (const b of free.filter((x) => !x.at)) {
    putDown([{ b, root: true, ...below(taken) }], taken, L.box, L.kids);
    L.loose[b.id] = roundAt(L.box.get(b.id));
  }
  return L;
}

/* The line from a box to one that hangs on it: out of the side that faces it. out: how far down it leaves, when it's about one part of the box */
export function planeLine(a, b, out = null) {
  const pin = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
  const curve = (x1, y1, x2, y2, flat) => {
    const k = Math.max(18, (flat ? Math.abs(x2 - x1) : Math.abs(y2 - y1)) / 2);
    const s = flat ? Math.sign(x2 - x1) || 1 : Math.sign(y2 - y1) || 1;
    return flat
      ? `M${x1} ${y1}C${x1 + k * s} ${y1} ${x2 - k * s} ${y2} ${x2} ${y2}`
      : `M${x1} ${y1}C${x1} ${y1 + k * s} ${x2} ${y2 - k * s} ${x2} ${y2}`;
  };
  const by = b.y + Math.min(18, b.h / 2);
  const ay = pin(out === null ? by : a.y + out, a.y + Math.min(18, a.h / 2), a.y + a.h - 12);
  if (b.x >= a.x + a.w - 4) return curve(a.x + a.w, ay, b.x, by, true);
  if (b.x + b.w <= a.x + 4) return curve(a.x, ay, b.x + b.w, by, true);
  const x = b.x + 24;
  return b.y >= a.y + a.h - 4
    ? curve(pin(x, a.x + 24, a.x + a.w - 24), a.y + a.h, x, b.y, false)
    : curve(pin(x, a.x + 24, a.x + a.w - 24), a.y, x, b.y + b.h, false);
}

export const rounded = (x, y) => [Math.round(x), Math.round(y)];
/* An area as it is remembered */
export const placeOf = (r) => ({ at: rounded(r.x, r.y), size: rounded(r.w, r.h) });
