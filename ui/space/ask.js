/* Asking on the open space: where a blank box goes, and asking about words you selected. */
import { planeAreaAt, planeOthers, planeZoneOf } from './areas.js';
import { planePartAt } from './draw.js';
import { PLANE, planeAway, planeDown, planeNudge } from './layout.js';

// ---------- asking ----------
/* A blank box: right beside a box, or at a spot. It keeps clear of what is there, with room for an answer. */
export function planeAsk(
  plane,
  { from = null, at = null, words = '', soft = false, area, part = null } = {},
) {
  if (!plane.view) return;
  planeHideAsk(plane);
  area = from
    ? null
    : area === undefined
      ? at
        ? planeAreaAt(plane, at[0] + 20, at[1] + 20)
        : plane.zone
      : area;
  plane.on.ask({ from, at: planeFreeSpot(plane, from, at, area, part), words, soft, area, part });
}

/* A question about one part starts level with it */
const partTop = (plane, id, part) => Math.max(0, ((part && planePartAt(plane, id, part)) || 0) - 18);

export function planeFreeSpot(plane, from = null, at = null, area = null, part = null) {
  const p = from && plane.box.get(from);
  const zone = from ? planeZoneOf(plane, from) : area;
  const o = (!from && zone && plane.org.get(zone)) || [0, 0];
  const size = { w: PLANE.w, h: 200 };
  const taken = planeOthers(plane, zone);
  const near = (r) => {
    const [dx, dy] = planeNudge([r], taken);
    return { ...r, x: r.x + dx, y: r.y + dy };
  };
  let r;
  if (at) r = near({ x: at[0], y: at[1], ...size, h: 110 });
  else if (p) r = planeDown({ x: p.x + p.w + PLANE.gx, y: p.y + partTop(plane, from, part), ...size }, taken);
  else if (zone) {
    const a = plane.area.get(zone);
    r = planeAway({ x: a.x + PLANE.side, y: a.y + PLANE.top, ...size }, taken);
  } else {
    const [x, y] = plane.middle();
    r = near({ x, y, ...size });
  }
  if (!from && zone) {
    const a = plane.area.get(zone);
    r.x = Math.max(r.x, a.x + 14);
    r.y = Math.max(r.y, a.y + PLANE.top - 10);
  }
  return [Math.round(r.x - (p?.x || o[0])), Math.round(r.y - (p?.y || o[1]))];
}

/* The box you'd ask from: this one, or the answer under it */
export function planeSource(plane, id) {
  const b = plane.get(id);
  return !b
    ? null
    : b.grab
      ? b.id
      : (plane.kids.get(id) || []).find((k) => k.side === 'under' && k.grab)?.id || null;
}

/* The part of a box that something is in */
export const partOf = (n) =>
  (n?.nodeType === 1 ? n : n?.parentElement)?.closest('[data-part]')?.dataset.part || null;

/* What is selected, when it's inside one box you can ask from */
export function planeChosen(plane) {
  const s = getSelection();
  if (!s || s.isCollapsed || !s.rangeCount) return null;
  const at = (n) => (n?.nodeType === 1 ? n : n?.parentElement)?.closest('.pbb');
  const a = at(s.anchorNode);
  if (!a || a !== at(s.focusNode) || !plane.all.contains(a)) return null;
  const id = a.parentElement.dataset.box;
  const words = s.toString().trim();
  return words && plane.get(id)?.grab
    ? { id, words, range: s.getRangeAt(0), part: partOf(s.anchorNode) }
    : null;
}

export function planeShowAsk(plane) {
  const c = planeChosen(plane);
  if (!c) return planeHideAsk(plane);
  const l = [...c.range.getClientRects()];
  const e = l.at(-1);
  const r = plane.pane.getBoundingClientRect();
  const b = plane.askBtn;
  if (!e) return;
  b.textContent = plane.on.words.ask;
  b.hidden = false;
  b.style.left =
    Math.max(6, Math.min(r.width - b.offsetWidth - 6, e.right - r.left - b.offsetWidth / 2)) + 'px';
  b.style.top = Math.max(6, Math.min(r.height - PLANE.low - b.offsetHeight, e.bottom - r.top + 6)) + 'px';
}

export function planeHideAsk(plane) {
  plane.askBtn.hidden = true;
}
