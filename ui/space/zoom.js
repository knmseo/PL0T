/* A wide space you walk around in: the map, the blueprint and Prep all move, zoom and drag the same way, and this is where they learn it.
   A space has a view { x, y, z }: where its top left corner is drawn, and how big. Nothing here knows what is in the space. */
/** Puts an element where a box is, and makes it as big. */
export function putAt(element, { x, y, w, h }) {
  Object.assign(element.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
}

/** Zooms k times, around a point of the pane that stays where it is. */
export function zoomView(view, k, cx, cy, least, most) {
  const z = Math.max(least, Math.min(most, view.z * k));
  view.x = cx - ((cx - view.x) * z) / view.z;
  view.y = cy - ((cy - view.y) * z) / view.z;
  view.z = z;
}

/** The spot in the space that is under the pointer. */
export function spotUnder(e, pane, view) {
  const box = pane.getBoundingClientRect();
  return [(e.clientX - box.left - view.x) / view.z, (e.clientY - box.top - view.y) / view.z];
}

/** How far to move the view so a box comes into sight. Of a box taller than the pane, the top. low: what the pane covers at the bottom. */
export function stepInto(box, view, pane, side, low) {
  const x = box.x * view.z + view.x;
  const y = box.y * view.z + view.y;
  const wide = box.w * view.z;
  const tall = Math.min(box.h * view.z, pane.clientHeight - low - 16);
  const right = pane.clientWidth - side;
  const bottom = pane.clientHeight - low;
  return [
    x < side ? side - x : x + wide > right ? Math.max(side - x, right - x - wide) : 0,
    y < side ? side - y : y + tall > bottom ? bottom - y - tall : 0,
  ];
}

/** The nearest box in a direction: [1, 0] is to the right. aside: how much a box out of line counts against it. */
export function nearestBox(boxes, me, [dx, dy], { aside = 2.5, reach = Infinity } = {}) {
  let best = null;
  let score = Infinity;
  for (const [id, box] of boxes) {
    if (box === me) continue;
    const x = box.x + box.w / 2 - me.x - me.w / 2;
    const y = box.y - me.y;
    const along = x * dx + y * dy;
    const off = Math.abs(x * dy) + Math.abs(y * dx);
    const far = along + off * aside;
    if (along > 4 && off <= reach && far < score) {
      score = far;
      best = id;
    }
  }
  return best;
}

export const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** + - and 0. True when it was one of them. */
export function zoomKey(space, combo) {
  if (/^(Shift\+)?Equal$/.test(combo)) space.zoom(1.25);
  else if (combo === 'Minus') space.zoom(1 / 1.25);
  else if (combo === 'Digit0') space.fit();
  else return false;
  return true;
}

/** While you pull a line: marks the box it would end at. */
export function aimAt(drag, to) {
  if (to === drag.to) return;
  drag.to?.classList.remove('aim');
  to?.classList.add('aim');
  drag.to = to;
}

/* A trackpad scrolls in small steps and sideways, a mouse wheel in big ones. how: your own choice in Settings, or 'auto'. */
const scrolls = (e, how) =>
  !e.ctrlKey &&
  (how === 'scroll' || (how === 'auto' && e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 40)));

/**
 * Moving with a mouse, a trackpad or fingers. One finger drags, two zoom, the wheel does either, Escape lets go.
 *   on.view()             the view, which is changed in place
 *   on.look(byHand)       draws it
 *   on.zoom(k, x, y)
 *   on.wheel()            'auto', 'scroll' or 'zoom'
 *   on.keepWheel(e)       true: leave this one to the browser
 *   on.right              true: the right button too
 *   on.down(e)            what is dragged from here: { what: 'view' } or something of your own. null: nothing. false: not ours at all
 *   on.lift(drag, e)      it really moves now. Return false to let go
 *   on.drag(drag, e, dx, dy)   something other than the view moved
 *   on.up(drag, e, stopped)    let go. drag is null when there was none, drag.on is false for a click
 * Returns { dragged }: whether the last press moved, so the click that follows can be left alone.
 */
export function moveAround(pane, on) {
  const fingers = new Map();
  const state = { dragged: false };
  let drag = null;

  const between = () => {
    const [a, b] = [...fingers.values()];
    return {
      apart: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
    };
  };

  const pinch = (e) => {
    const was = between();
    fingers.set(e.pointerId, e);
    const now = between();
    const box = pane.getBoundingClientRect();
    on.view().x += now.x - was.x;
    on.view().y += now.y - was.y;
    on.zoom(now.apart / was.apart, now.x - box.left, now.y - box.top);
    drag = null;
    state.dragged = true;
  };

  const lift = (e) => {
    drag.on = state.dragged = true;
    if (on.lift?.(drag, e) === false) {
      drag = null;
      return false;
    }
    if (drag.what === 'view') pane.classList.add('drag');
    return true;
  };

  const letGo = (e, stopped) => {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    const last = drag;
    drag = null;
    pane.classList.remove('drag');
    on.up?.(last, e, stopped);
    setTimeout(() => {
      state.dragged = false;
    }); // after the click that follows
  };

  pane.addEventListener('pointerdown', (e) => {
    state.dragged = false;
    if (e.button > (on.right ? 2 : 1)) return;
    const what = on.down(e);
    if (what === false) return;
    fingers.set(e.pointerId, e);
    const { x, y } = on.view();
    drag = what && { ...what, x: e.clientX, y: e.clientY, vx: x, vy: y, on: false };
  });

  addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    if (fingers.size === 2) return pinch(e);
    fingers.set(e.pointerId, e);
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.on && (Math.hypot(dx, dy) < 5 || !lift(e))) return;
    if (drag.what !== 'view') return on.drag(drag, e, dx, dy);
    on.view().x = drag.vx + dx;
    on.view().y = drag.vy + dy;
    on.look(true);
  });

  addEventListener('pointerup', (e) => letGo(e, false));
  addEventListener('pointercancel', (e) => letGo(e, true));
  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !drag?.on || drag.what === 'view') return;
      e.stopPropagation();
      e.preventDefault();
      letGo([...fingers.values()].at(-1), true);
    },
    true,
  );

  pane.addEventListener(
    'wheel',
    (e) => {
      if (on.keepWheel?.(e)) return;
      e.preventDefault();
      if (scrolls(e, on.wheel())) {
        on.view().x -= e.deltaX;
        on.view().y -= e.deltaY;
        return on.look(true);
      }
      const box = pane.getBoundingClientRect();
      const step = e.ctrlKey ? 0.01 : e.deltaMode ? 0.05 : 0.0016;
      on.zoom(Math.exp(-e.deltaY * step), e.clientX - box.left, e.clientY - box.top);
    },
    { passive: false },
  );

  state.dragging = () => !!drag?.on;
  return state;
}
