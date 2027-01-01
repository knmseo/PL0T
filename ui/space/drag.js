/* Dragging on the open space: boxes, areas, a frame around what you pick, a line to a new question, or a part out of a box. What a press without a drag does is in hand.js. */
import {
  planeAreaAt,
  planeMany,
  planeRootOf,
  planeShiftArea,
  planeShiftGroup,
  planeSizeArea,
  planeTree,
  planeZoneOf,
} from './areas.js';
import { planeAsk, planeChosen, planeShowAsk } from './ask.js';
import { planeLay, planeLines } from './draw.js';
import { planeTap } from './hand.js';
import { planeSketch } from './keys.js';
import { PLANE, planeHit, planeLine, toBox } from './layout.js';
import { aimAt, putAt } from './zoom.js';

/* The boxes that go along: all that are picked when this is one of them, or else what hangs on this one */
function groupOf(plane, d) {
  const many = planeMany(plane);
  if (many.length > 1 && many.includes(d.id)) return many;
  return d.alone ? [d.id] : planeTree(plane, d.id);
}

export function planeLiftUp(plane, d) {
  if (d.what === 'read') return false; // you're selecting words
  if (d.what === 'view') plane.walked = true;
  else if (d.what !== 'mark') plane.pane.classList.add(d.what === 'pull' ? 'pulling' : 'moving');
  if (d.what === 'part') d.size = partSize(plane, d);
  if (d.what === 'box') d.group = groupOf(plane, d);
  if (d.what === 'area') {
    d.group = plane.boxes.filter((b) => planeZoneOf(plane, b.id) === d.zone).map((b) => b.id);
    plane.ael.get(d.zone).classList.add('lifted');
  }
  for (const id of d.group || []) plane.el.get(id).classList.add('lifted');
}

/* As big as the part is in its box */
function partSize(plane, d) {
  const e = plane.el.get(d.id).querySelector(`[data-part="${CSS.escape(d.part)}"]`);
  return { w: e.offsetWidth, h: e.offsetHeight };
}

/* From where you pressed to where you are */
function frameTo(plane, d, e) {
  const [x, y] = plane.spotOf(e);
  const [x0, y0] = d.from;
  return { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) };
}

/* Shows a box that isn't there yet */
function planeGhostAt(plane, r) {
  plane.ghost.hidden = false;
  putAt(plane.ghost, r);
}

/* What is dragged along is drawn where it would land. Where things really are doesn't change before you let go. */
function planeCarry(plane, group, dx, dy) {
  const was = plane.box;
  plane.box = new Map(was);
  for (const id of group) {
    const r = was.get(id);
    const n = { ...r, x: r.x + dx, y: r.y + dy };
    plane.box.set(id, n);
    plane.set(id, n.x, n.y);
  }
  planeLines(plane, new Set(group));
  plane.box = was;
}

export function planeLetGo(plane, d, e, stopped) {
  plane.hold = false;
  if (plane.rightAt) plane.rightAt = performance.now();
  plane.pane.classList.remove('moving', 'pulling');
  plane.ghost.hidden = true;
  plane.pulled.setAttribute('hidden', '');
  for (const x of plane.world.querySelectorAll('.lifted,.over,.aim,.caught'))
    x.classList.remove('lifted', 'over', 'aim', 'caught');
  if (!stopped) setTimeout(() => planeShowAsk(plane));
  if (!d) return;
  if (stopped) return planeLay(plane);
  if (d.on) return DROP[d.what]?.(plane, d, e);
  if (e.type === 'pointerup' && !(d.what === 'read' && planeChosen(plane))) planeTap(plane, d, e);
}

/* The blank box you'd get by letting go here: on the far side of the pointer, seen from where the line comes from */
function planeSpotFor(plane, a, x, y) {
  const h = 90;
  return {
    w: PLANE.w,
    h,
    x: x >= a.x + a.w ? x : x <= a.x ? x - PLANE.w : x - 24,
    y: x < a.x + a.w && x > a.x ? (y > a.y ? y : y - h) : y - 18,
  };
}

/* A line may join two boxes of different lines. Within one line they already know each other. */
function planeCanLink(plane, a, b) {
  return a !== b && planeRootOf(plane, a) !== planeRootOf(plane, b);
}

/* While you drag, for each thing you can drag */
export const DRAG = {
  size(plane, d, e, dx, dy) {
    const a = plane.area.get(d.zone);
    const { style } = plane.ael.get(d.zone);
    d.w = a.w + dx / plane.view.z;
    d.h = a.h + dy / plane.view.z;
    style.width = Math.max(240, d.w) + 'px';
    style.height = Math.max(PLANE.top + 60, d.h) + 'px';
  },

  sketch(plane, d, e) {
    d.r = frameTo(plane, d, e);
    planeGhostAt(plane, d.r);
  },

  area(plane, d, e, dx, dy) {
    const a = plane.area.get(d.zone);
    const { style } = plane.ael.get(d.zone);
    d.dx = dx / plane.view.z;
    d.dy = dy / plane.view.z;
    style.left = a.x + d.dx + 'px';
    style.top = a.y + d.dy + 'px';
    planeCarry(plane, d.group, d.dx, d.dy);
  },

  /* A frame around what you want to pick */
  mark(plane, d, e) {
    d.r = frameTo(plane, d, e);
    planeGhostAt(plane, d.r);
    for (const [id, b] of plane.box) plane.el.get(id).classList.toggle('caught', planeHit(d.r, b, 0));
  },

  box(plane, d, e, dx, dy) {
    d.dx = dx / plane.view.z;
    d.dy = dy / plane.view.z;
    if (d.group.some((id) => !plane.get(id).up)) {
      d.into = planeAreaAt(plane, ...plane.spotOf(e));
      for (const [id, q] of plane.ael)
        q.classList.toggle('over', id === d.into && id !== planeZoneOf(plane, d.id));
    }
    planeCarry(plane, d.group, d.dx, d.dy);
  },

  part(plane, d, e) {
    const [x, y] = plane.spotOf(e);
    d.spot = { x: x - 24, y: y - 14, ...d.size };
    planeGhostAt(plane, d.spot);
  },

  pull(plane, d, e) {
    const a = plane.box.get(d.id);
    const line = plane.pulled;
    const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.pb');
    line.removeAttribute('hidden');
    aimAt(d, t && plane.all.contains(t) && planeCanLink(plane, d.id, t.dataset.box) ? t : null);
    const spot = d.to ? plane.box.get(d.to.dataset.box) : planeSpotFor(plane, a, ...plane.spotOf(e));
    line.setAttribute('d', planeLine(a, spot));
    if (d.to) plane.ghost.hidden = true;
    else planeGhostAt(plane, spot);
  },
};

/* When you let go */
const DROP = {
  box(plane, d) {
    planeShiftGroup(plane, d.group, d.dx, d.dy, d.into);
  },

  mark(plane, d) {
    const ids = [...plane.box]
      .filter(([id, b]) => planeHit(d.r, b, 0) && !plane.get(id).fresh)
      .map(([id]) => id);
    plane.on.many(ids, d.many);
  },

  area(plane, d) {
    planeShiftArea(plane, d.zone, d.dx, d.dy);
  },

  size(plane, d) {
    planeSizeArea(plane, d.zone, d.w, d.h);
  },

  sketch(plane, d) {
    planeSketch(plane, false);
    if (d.r.w > 60 && d.r.h > 40) plane.on.newArea(null, d.r);
  },

  /* Let go over its own box, it stays in */
  part(plane, d, e) {
    const a = plane.box.get(d.id);
    const [x, y] = plane.spotOf(e);
    const inside = x > a.x && x < a.x + a.w && y > a.y && y < a.y + a.h;
    if (!inside) plane.on.pullOut(d.part, d.id, toBox(a, d.spot.x, d.spot.y));
  },

  pull(plane, d, e) {
    if (d.to) return plane.on.link(d.id, d.to.dataset.box);
    const a = plane.box.get(d.id);
    if (!a) return;
    const [x, y] = plane.spotOf(e);
    const r = planeSpotFor(plane, a, x, y);
    const onItself = x > a.x && x < a.x + a.w && y > a.y && y < a.y + a.h;
    planeAsk(plane, { from: d.id, words: d.words, part: d.part, at: onItself ? null : [r.x, r.y] });
  },
};
