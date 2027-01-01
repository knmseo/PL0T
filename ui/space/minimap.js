/* A small overview in the corner, shown when not everything fits on screen. A click or a drag goes there. */

const ROOM = 60; // around everything, so a box at the edge can still be reached

function edges(plane) {
  const l = [...plane.box.values(), ...plane.area.values()];
  const x0 = Math.min(...l.map((b) => b.x)) - ROOM;
  const y0 = Math.min(...l.map((b) => b.y)) - ROOM;
  return {
    x: x0,
    y: y0,
    w: Math.max(...l.map((b) => b.x + b.w)) + ROOM - x0,
    h: Math.max(...l.map((b) => b.y + b.h)) + ROOM - y0,
  };
}

/* What you see now, in the same measure as the boxes */
const seen = ({ view: v, pane }) => ({
  x: -v.x / v.z,
  y: -v.y / v.z,
  w: pane.clientWidth / v.z,
  h: pane.clientHeight / v.z,
});
const holds = (a, b) =>
  a.x <= b.x + ROOM && a.y <= b.y + ROOM && a.x + a.w >= b.x + b.w - ROOM && a.y + a.h >= b.y + b.h - ROOM;

const rect = (r, cls) =>
  `<rect class="${cls}" x="${Math.round(r.x)}" y="${Math.round(r.y)}" width="${Math.round(r.w)}" height="${Math.round(r.h)}"/>`;

const SIZE = { w: 168, h: 112, far: 24 };

/* It never lies over the box you picked or are typing in */
function covers({ pane, view: v, box, boxes, pick }) {
  const left = pane.clientWidth - SIZE.w - SIZE.far;
  const top = pane.clientHeight - SIZE.h - SIZE.far;
  const mine = boxes.filter((b) => b.fresh || b.keepOpen || b.id === pick).map((b) => box.get(b.id));
  return mine.some(
    (b) =>
      b &&
      (b.x + b.w) * v.z + v.x > left &&
      (b.y + b.h) * v.z + v.y > top &&
      b.y * v.z + v.y < pane.clientHeight,
  );
}

/* The boxes, and how far they reach. Both stay the same while you only walk around. */
function drawing(plane) {
  const { mini, box, pick } = plane;
  if (mini.box === box && mini.pick === pick) return mini.edges;
  const e = edges(plane);
  const kind = (id) => (id === pick ? 'on' : id[0] === 'q' ? 'q' : id[0] === 'm' ? 'memo' : 'a');
  const boxes = [...box].map(([id, r]) => rect(r, kind(id)));
  const areas = [...plane.area.values()].map((r) => rect(r, 'area'));
  mini.innerHTML = `<svg viewBox="${e.x} ${e.y} ${e.w} ${e.h}">${areas.join('')}${boxes.join('')}<g></g></svg>`;
  Object.assign(mini, { box, pick, edges: e });
  return e;
}

export function drawMini(plane) {
  const { mini, pane } = plane;
  const small = pane.clientWidth < 620 || pane.clientHeight < 380;
  const none = small || !plane.view || plane.box.size < 5;
  mini.hidden = none || holds(seen(plane), drawing(plane)) || covers(plane);
  if (!mini.hidden) mini.querySelector('g').innerHTML = rect(seen(plane), 'see');
}

/* Puts what is under the pointer in the middle of the screen */
function goThere(plane, e) {
  const svg = plane.mini.firstChild;
  const m = svg?.getScreenCTM?.();
  if (!m) return;
  const at = new window.DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
  const { view, pane } = plane;
  view.x = pane.clientWidth / 2 - at.x * view.z;
  view.y = pane.clientHeight / 2 - at.y * view.z;
  plane.look();
}

export function listenToMini(plane) {
  const { mini } = plane;
  mini.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    mini.setPointerCapture(e.pointerId);
    goThere(plane, e);
  });
  mini.addEventListener('pointermove', (e) => {
    if (mini.hasPointerCapture(e.pointerId)) goThere(plane, e);
  });
}
