/* Where boxes go on the open space. Nothing here touches the screen, so test/unit/plane.js can check it. */
export const PLANE = { w: 460, gx: 76, gy: 28, under: 22, near: 10, low: 30, side: 26, top: 56 }; // side, top: the room an area keeps around its boxes, and for its name

/* Do two boxes touch, give or take a little air? */
export const planeHit = (a, b, air = PLANE.near) =>
  a.x < b.x + b.w + air && b.x < a.x + a.w + air && a.y < b.y + b.h + air && b.y < a.y + a.h + air;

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
export function planeLayout(boxes, areas = []) {
  const by = new Map(boxes.map((b) => [b.id, b]));
  const kids = new Map();
  const out = new Map();
  const loose = {};
  const looseAreas = {};
  const rects = new Map();
  const org = new Map();
  const known = new Set(areas.map((a) => a.id));
  const rootOf = (b) => !b.up || !by.has(b.up);
  for (const b of boxes) if (!rootOf(b)) kids.set(b.up, [...(kids.get(b.up) || []), b]);
  const sticks = (b) => (kids.get(b.id) || []).filter((k) => k.side === 'under' && !k.at); // these go along as one block
  const block = (b) => {
    const l = [[b, 0]];
    let h = b.h;
    for (const k of sticks(b)) {
      const x = block(k);
      for (const [y, d] of x.l) l.push([y, h + PLANE.under + d]);
      h += PLANE.under + x.h;
    }
    return { l, h, w: Math.max(...l.map(([y]) => y.w)) };
  };
  const run = (todo, taken, put) => {
    while (todo.length) {
      let i = 0;
      todo.forEach((t, k) => {
        if (t.y < todo[i].y || (t.y === todo[i].y && t.x < todo[i].x)) i = k;
      });
      const [t] = todo.splice(i, 1);
      if (t.solid) {
        const r = planeAway({ x: t.x, y: t.y, w: t.w, h: t.h }, taken);
        taken.push(r);
        t.solid(r);
        continue;
      }
      const k = block(t.b);
      const r = (t.root ? planeAway : planeDown)({ x: t.x, y: t.y, w: k.w, h: k.h }, taken);
      taken.push(r);
      for (const [b, d] of k.l) {
        const p = { x: r.x, y: r.y + d, w: b.w, h: b.h };
        put.set(b.id, p);
        for (const c of kids.get(b.id) || [])
          if (c.side !== 'under' || c.at)
            todo.push({ b: c, x: p.x + (c.at ? c.at[0] : b.w + PLANE.gx), y: p.y + (c.at ? c.at[1] : 0) });
      }
    }
  };
  const low = (taken) => Math.max(...taken.map((t) => t.y + t.h));
  const left = (taken) => Math.min(...taken.map((t) => t.x));
  const start = (l) => l.map((b) => ({ b, root: true, x: b.at[0], y: b.at[1] }));
  const all = boxes.filter(rootOf);
  const inside = (b) => b.area && known.has(b.area);
  const solids = areas.map((a) => {
    const mine = all.filter((b) => b.area === a.id);
    const taken = [];
    const at = new Map();
    run(start(mine.filter((b) => b.at)), taken, at);
    for (const b of mine.filter((x) => !x.at)) {
      run(
        [
          {
            b,
            root: true,
            x: taken.length ? left(taken) : PLANE.side,
            y: taken.length ? low(taken) + PLANE.gy * 3 : PLANE.top,
          },
        ],
        taken,
        at,
      );
      const p = at.get(b.id);
      loose[b.id] = [Math.round(p.x), Math.round(p.y)];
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
        rects.set(a.id, r);
        org.set(a.id, [r.x - x0, r.y - y0]);
        for (const [id, p] of at) out.set(id, { ...p, x: p.x + r.x - x0, y: p.y + r.y - y0 });
      },
    };
  });
  const taken = [];
  const free = all.filter((b) => !inside(b));
  run(
    [
      ...start(free.filter((b) => b.at)),
      ...solids.filter((s) => s.a.at).map((s) => ({ ...s, x: s.a.at[0] + s.x0, y: s.a.at[1] + s.y0 })),
    ],
    taken,
    out,
  );
  for (const s of solids.filter((x) => !x.a.at)) {
    run(
      [{ ...s, x: taken.length ? left(taken) : 0, y: taken.length ? low(taken) + PLANE.gy * 3 : 0 }],
      taken,
      out,
    );
    looseAreas[s.a.id] = org.get(s.a.id).map(Math.round);
  }
  for (const b of free.filter((x) => !x.at)) {
    run(
      [{ b, root: true, x: taken.length ? left(taken) : 0, y: taken.length ? low(taken) + PLANE.gy * 3 : 0 }],
      taken,
      out,
    );
    const p = out.get(b.id);
    loose[b.id] = [Math.round(p.x), Math.round(p.y)];
  }
  return { box: out, area: rects, org, loose, looseAreas, kids };
}

/* The line from a box to one that hangs on it: out of the side that faces it */
export function planeLine(a, b) {
  const pin = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
  const curve = (x1, y1, x2, y2, flat) => {
    const k = Math.max(18, (flat ? Math.abs(x2 - x1) : Math.abs(y2 - y1)) / 2);
    const s = flat ? Math.sign(x2 - x1) || 1 : Math.sign(y2 - y1) || 1;
    return flat
      ? `M${x1} ${y1}C${x1 + k * s} ${y1} ${x2 - k * s} ${y2} ${x2} ${y2}`
      : `M${x1} ${y1}C${x1} ${y1 + k * s} ${x2} ${y2 - k * s} ${x2} ${y2}`;
  };
  const by = b.y + Math.min(18, b.h / 2);
  if (b.x >= a.x + a.w - 4) return curve(a.x + a.w, pin(by, a.y + 18, a.y + a.h - 12), b.x, by, true);
  if (b.x + b.w <= a.x + 4) return curve(a.x, pin(by, a.y + 18, a.y + a.h - 12), b.x + b.w, by, true);
  const x = b.x + 24;
  return b.y >= a.y + a.h - 4
    ? curve(pin(x, a.x + 24, a.x + a.w - 24), a.y + a.h, x, b.y, false)
    : curve(pin(x, a.x + 24, a.x + a.w - 24), a.y, x, b.y + b.h, false);
}

export const rounded = (x, y) => [Math.round(x), Math.round(y)];
/* An area as it is remembered */
export const placeOf = (r) => ({ at: rounded(r.x, r.y), size: rounded(r.w, r.h) });
