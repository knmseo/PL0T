/* Areas of the open space: boxes around some lines. Making, moving, sizing and dropping them. */
import { planeLines, planeMark } from './draw.js';
import { PLANE, placeOf, planeNudge, rounded } from './layout.js';

export function planeZoneOf(plane, id) {
  const r = planeRootOf(plane, id);
  const a = r && plane.get(r)?.area;
  return a && plane.area.has(a) ? a : null;
}

export function planeRootOf(plane, id) {
  let b = plane.get(id);
  for (let n = 0; b?.up && plane.get(b.up) && n < 999; n++) b = plane.get(b.up);
  return b?.id || null;
}

export function planeAreaAt(plane, x, y) {
  for (const [id, a] of plane.area) if (x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) return id;
  return null;
}

/* What a box in this area, or on open ground, may not touch */
export function planeOthers(plane, area, but = new Set(), butArea = null) {
  return [
    ...[...plane.box].filter(([id]) => !but.has(id) && planeZoneOf(plane, id) === area).map(([, r]) => r),
    ...(area ? [] : [...plane.area].filter(([id]) => id !== butArea).map(([, r]) => r)),
  ];
}

export function planeChooseArea(plane, id) {
  plane.zone = id;
  if (id) plane.pick = null;
  planeMark(plane);
  planeLines(plane);
  plane.on.area(id);
}

// ---------- moving ----------
export function planeTree(plane, id) {
  const out = [id];
  for (const x of out) for (const k of plane.kids.get(x) || []) out.push(k.id);
  return out;
}

/* A box moves with everything that hangs on it; alone, the rest stays where it is. The first box of a line can move into an area, or out of it: into says which, or leave it out to go by where it ends up. */
export function planeShift(plane, id, dx, dy, alone, into) {
  const b = plane.get(id);
  const p = b.up && plane.box.get(b.up);
  const ids = new Set(alone ? [id] : planeTree(plane, id));
  const me = plane.box.get(id);
  const was = planeZoneOf(plane, id);
  const zone = p ? was : into === undefined ? planeAreaAt(plane, me.x + dx + me.w / 2, me.y + dy + 20) : into;
  const group = [...ids].map((x) => {
    const r = plane.box.get(x);
    return { ...r, x: r.x + dx, y: r.y + dy };
  });
  const [nx, ny] = planeNudge(group, planeOthers(plane, zone, ids, zone !== was ? null : was));
  const o = (!p && zone && plane.org.get(zone)) || [0, 0];
  const to = [me.x + dx + nx, me.y + dy + ny];
  const spots = { [id]: [Math.round(to[0] - (p?.x || o[0])), Math.round(to[1] - (p?.y || o[1]))] };
  if (!p && zone) {
    const a = plane.area.get(zone);
    spots[id] = [
      Math.max(spots[id][0], a.x - o[0] + 14),
      Math.max(spots[id][1], a.y - o[1] + PLANE.top - 10),
    ];
  }
  if (alone)
    for (const k of plane.kids.get(id) || []) {
      const r = plane.box.get(k.id);
      spots[k.id] = [Math.round(r.x - to[0]), Math.round(r.y - to[1])];
    }
  plane.remember({ spots, ...(!p && zone !== was ? { into: { [id]: zone } } : {}) });
}

/* An area moves with all that is in it. It stops where another one is. */
export function planeShiftArea(plane, id, dx, dy) {
  const a = plane.area.get(id);
  const o = plane.org.get(id);
  const [nx, ny] = planeNudge([{ ...a, x: a.x + dx, y: a.y + dy }], planeOthers(plane, null, new Set(), id));
  plane.remember({ areas: { [id]: { at: [Math.round(o[0] + dx + nx), Math.round(o[1] + dy + ny)] } } });
}

export function planeSizeArea(plane, id, w, h) {
  const a = plane.area.get(id);
  const o = plane.org.get(id);
  plane.remember({
    areas: {
      [id]: {
        size: [
          Math.max(240, Math.round(w - (o[0] - a.x))),
          Math.max(PLANE.top + 60, Math.round(h - (o[1] - a.y))),
        ],
      },
    },
  });
}

/* A new area here. The lines that start inside it are in it from now on. A box dragged across another area keeps to its own side. */
export function planeAddArea(plane, id, r) {
  const mine = plane.boxes
    .filter((b) => (!b.up || !plane.get(b.up)) && !planeZoneOf(plane, b.id))
    .filter((b) => {
      const x = plane.box.get(b.id);
      return x.x + x.w / 2 >= r.x && x.x + x.w / 2 <= r.x + r.w && x.y + 20 >= r.y && x.y + 20 <= r.y + r.h;
    });
  const ids = new Set(mine.flatMap((b) => planeTree(plane, b.id)));
  if (!mine.length) {
    const [dx, dy] = planeNudge([r], planeOthers(plane, null));
    r = { ...r, x: r.x + dx, y: r.y + dy };
  }
  plane.remember({
    areas: { [id]: placeOf(r) },
    into: Object.fromEntries(mine.map((b) => [b.id, id])),
    spots: Object.fromEntries(
      mine.map((b) => {
        const x = plane.box.get(b.id);
        return [b.id, rounded(x.x - r.x, x.y - r.y)];
      }),
    ),
  });
  return ids.size;
}

/* Around one line, or in the middle of what you see */
export function planeAreaAround(plane, id, box) {
  const root = box && planeRootOf(plane, box);
  if (root && !planeZoneOf(plane, root)) {
    const l = planeTree(plane, root).map((x) => plane.box.get(x));
    const x0 = Math.min(...l.map((r) => r.x)) - PLANE.side;
    const y0 = Math.min(...l.map((r) => r.y)) - PLANE.top;
    const me = plane.box.get(root);
    planeAddAreaFor(
      plane,
      id,
      {
        x: Math.min(x0, me.x - PLANE.side),
        y: Math.min(y0, me.y - PLANE.top),
        w: Math.max(...l.map((r) => r.x + r.w)) + PLANE.side - x0,
        h: Math.max(...l.map((r) => r.y + r.h)) + PLANE.side - y0,
      },
      root,
    );
  } else {
    const [x, y] = plane.middle();
    planeAddArea(plane, id, { x: x - 60, y: y - 40, w: PLANE.w * 1.6, h: 380 });
  }
}

function planeAddAreaFor(plane, id, r, root) {
  const x = plane.box.get(root);
  plane.remember({
    areas: { [id]: placeOf(r) },
    into: { [root]: id },
    spots: { [root]: rounded(x.x - r.x, x.y - r.y) },
  });
}

/* Takes an area away. What was in it stays where it is. */
export function planeDropArea(plane, id) {
  const mine = plane.boxes.filter((b) => b.area === id && (!b.up || !plane.get(b.up)));
  plane.remember({
    areas: { [id]: null },
    into: Object.fromEntries(mine.map((b) => [b.id, null])),
    spots: Object.fromEntries(
      mine.map((b) => {
        const r = plane.box.get(b.id);
        return [b.id, rounded(r.x, r.y)];
      }),
    ),
  });
}
