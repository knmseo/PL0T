/* The keys of the open space. */
import { planeChooseArea, planeMany, planeShift, planeShiftArea, planeShiftGroup } from './areas.js';
import { planeAsk, planeSource } from './ask.js';
import { ARROWS, nearestBox, zoomKey } from './zoom.js';

/* The next drag draws an area */
export function planeSketch(plane, on = !plane.sketching) {
  plane.sketching = on;
  plane.pane.classList.toggle('sketch', on);
  plane.on.sketch?.(on);
}

/* While Space is down every drag walks around */
export function planeWalk(plane, on) {
  if (!on && plane.walk && !plane.walked && plane.pick) plane.more(plane.pick);
  if (on !== !!plane.walk) plane.walked = false;
  plane.walk = on;
  plane.pane.classList.toggle('walk', on);
}

function planeGo(plane, dx, dy) {
  // to the nearest box that way
  const l = [...plane.box];
  if (!l.length) return;
  const me = plane.box.get(plane.pick);
  if (!me) {
    const [x, y] = plane.middle();
    const near = l
      .map(([id, b]) => [Math.abs(b.x - x) + Math.abs(b.y - y), id])
      .sort((a, b) => a[0] - b[0])[0][1];
    plane.choose(near);
    return plane.show(near);
  }
  const best = nearestBox(l, me, [dx, dy], { aside: 2.2 });
  if (best) {
    plane.choose(best);
    plane.show(best);
  }
}

/* What a key does on the space. false: it wasn't for the space. */
const PRESSED = {
  Enter(plane) {
    const from = plane.pick && planeSource(plane, plane.pick);
    if (from) planeAsk(plane, { from });
    else if (!plane.pick) planeAsk(plane);
  },
  KeyN: (plane) => planeAsk(plane),
  KeyG: (plane) => plane.on.newArea(plane.pick),
  /* Held, it's for walking around: what a short press does waits until you let go */
  Space: (plane) => planeWalk(plane, true),
  Delete(plane) {
    if (!plane.pick && !plane.zone) return false;
    plane.zone ? plane.on.dropArea(plane.zone) : plane.on.drop(plane.pick);
  },
  'Mod+KeyZ': (plane) => plane.takeBack(),
  Escape(plane) {
    if (plane.sketching) planeSketch(plane, false);
    else if (plane.zone) planeChooseArea(plane, null);
    else if (plane.pick) plane.choose(null);
    else return false;
  },
};
PRESSED.Backspace = PRESSED.Delete;

/* Shift and an arrow move what is picked */
function pushPicked(plane, [x, y]) {
  const many = planeMany(plane);
  if (many.length > 1) return planeShiftGroup(plane, many, x * 40, y * 40);
  if (plane.zone) planeShiftArea(plane, plane.zone, x * 40, y * 40);
  else if (plane.pick) planeShift(plane, plane.pick, x * 40, y * 40);
  if (plane.zone || plane.pick) plane.show(plane.zone || plane.pick);
}

/* true when handled. For keys that aren't typed into something. combo: 'Shift+ArrowUp', 'KeyN' and so on */
export function planePress(plane, e, combo) {
  const push = combo.startsWith('Shift+') && ARROWS[combo.slice(6)];
  if (ARROWS[combo]) planeGo(plane, ...ARROWS[combo]);
  else if (push) pushPicked(plane, push);
  else if (plane.on.press?.(combo, plane)) return (e.preventDefault(), true);
  else if (Object.hasOwn(PRESSED, combo)) {
    if (PRESSED[combo](plane) === false) return false;
  } else if (!zoomKey(plane, combo)) return false;
  e.preventDefault();
  return true;
}
