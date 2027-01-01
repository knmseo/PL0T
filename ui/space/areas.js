/* Areas of the open space: boxes around some lines. Making, moving, sizing and dropping them. */
import { planeLines, planeMark } from './draw.js';
import { PLANE, placeOf, planeNudge, rounded, toBox } from './layout.js';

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

/** The boxes that are picked together */
export const planeMany = (plane) => [...(plane.on.chosen?.() || [])].filter((id) => plane.box.has(id));

const hangs = (plane, b) => !!b.up && plane.box.has(b.up);

/* A box moves with everything that hangs on it; alone, the rest stays where it is */
export function planeShift(plane, id, dx, dy, alone, into) {
  planeShiftGroup(plane, alone ? [id] : planeTree(plane, id), dx, dy, into);
}

/* Finds free ground for a group. For a big one that takes too long, and then the others make room instead. */
function settle(plane, group, zoneOf) {
  const zones = new Set(group.map((r) => zoneOf(r.id)));
  if (zones.size > 1 || group.length > 24) return [0, 0];
  const [zone] = zones;
  const mine = new Set(group.map((r) => r.id));
  const was = new Set([...mine].map((id) => planeZoneOf(plane, id)));
  const [dx, dy] = planeNudge(
    group,
    planeOthers(plane, zone, mine, was.size > 1 || !was.has(zone) ? null : zone),
  );
  return [dx, dy];
}

/* Moves these boxes and no others. Only the first box of a line can go into an area or out of it, and the rest of its line goes with it: into says which area, or leave it out to go by where each ends up. */
export function planeShiftGroup(plane, ids, dx, dy, into) {
  const mine = new Set(ids);
  const zones = new Map();
  const goesTo = (id) => {
    if (into !== undefined) return into;
    const r = plane.box.get(id);
    return planeAreaAt(plane, r.x + dx + r.w / 2, r.y + dy + 20);
  };
  for (const id of ids) if (!hangs(plane, plane.get(id))) zones.set(id, goesTo(id));
  const zoneOf = (id) => {
    const root = planeRootOf(plane, id);
    return zones.has(root) ? zones.get(root) : planeZoneOf(plane, root);
  };
  const moved = ids.map((id) => {
    const r = plane.box.get(id);
    return { ...r, id, x: r.x + dx, y: r.y + dy };
  });
  const [nx, ny] = settle(plane, moved, zoneOf);
  const now = new Map(moved.map((r) => [r.id, { ...r, x: r.x + nx, y: r.y + ny }]));
  const at = (id) => now.get(id) || plane.box.get(id);
  const spots = {};
  const places = {};
  for (const id of ids) {
    const b = plane.get(id);
    const r = at(id);
    if (!hangs(plane, b)) {
      spots[id] = rootSpot(plane, zones.get(id), r);
      if (zones.get(id) !== planeZoneOf(plane, id)) places[id] = zones.get(id);
    } else if (!mine.has(b.up)) spots[id] = toBox(at(b.up), r.x, r.y);
    /* What hangs on it and doesn't go along stays where it is */
    for (const k of plane.kids.get(id) || [])
      if (!mine.has(k.id)) spots[k.id] = toBox(r, at(k.id).x, at(k.id).y);
  }
  plane.remember({ spots, ...(Object.keys(places).length ? { into: places } : {}) });
}

/* Counted from the corner of its area, and not over the area's name */
function rootSpot(plane, zone, r) {
  if (!zone) return rounded(r.x, r.y);
  const o = plane.org.get(zone);
  const a = plane.area.get(zone);
  return rounded(Math.max(r.x - o[0], a.x - o[0] + 14), Math.max(r.y - o[1], a.y - o[1] + PLANE.top - 10));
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
