/* Mouse, touch and keys on the open space. */
import {
  planeAreaAt,
  planeChooseArea,
  planeRootOf,
  planeShift,
  planeShiftArea,
  planeSizeArea,
  planeTree,
  planeZoneOf,
} from './areas.js';
import { planeAsk, planeChosen, planeHideAsk, planeShowAsk, planeSource } from './ask.js';
import { planeLay, planeLines } from './draw.js';
import { PLANE, planeLine } from './layout.js';
import { ARROWS, aimAt, moveAround, nearestBox, putAt, zoomKey } from './zoom.js';

// ---------- keys ----------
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

/* true when handled. For keys that aren't typed into something. combo: 'Shift+ArrowUp', 'KeyN' and so on */
export function planePress(plane, e, combo) {
  const go = ARROWS[combo];
  const push = ARROWS[combo.replace('Shift+', '')];
  const p = plane.pick;
  const from = p && planeSource(plane, p);
  const all = plane.on;
  if (go) planeGo(plane, ...go);
  else if (push && plane.zone && combo.startsWith('Shift+')) {
    planeShiftArea(plane, plane.zone, push[0] * 40, push[1] * 40);
    plane.show(plane.zone);
  } else if (push && combo.startsWith('Shift+')) {
    if (p) {
      planeShift(plane, p, push[0] * 40, push[1] * 40);
      plane.show(p);
    }
  } else if (combo === 'Enter') {
    if (from) planeAsk(plane, { from });
    else if (!p) planeAsk(plane);
  } else if (combo === 'KeyN') planeAsk(plane);
  else if (combo === 'KeyG') all.newArea(p);
  else if (combo === 'Space') {
    if (p) plane.more(p);
  } else if (combo === 'Delete' || combo === 'Backspace') {
    if (!p && !plane.zone) return false;
    plane.zone ? all.dropArea(plane.zone) : all.drop(p);
  } else if (combo === 'Mod+KeyZ') plane.takeBack();
  else if (combo === 'Escape') {
    if (plane.sketching) planeSketch(plane, false);
    else if (plane.zone) planeChooseArea(plane, null);
    else if (p) plane.choose(null);
    else return false;
  } else if (!zoomKey(plane, combo)) return false;
  e.preventDefault();
  return true;
}

// ---------- mouse and touch ----------
export function planeListen(plane) {
  const p = plane.pane;
  const idOf = (x) => x?.closest?.('.pb')?.dataset.box || null;
  const zoneAt = (x) => x?.closest?.('.parea')?.dataset.area || null;
  plane.hand = moveAround(p, {
    view: () => plane.view,
    look: () => plane.look(),
    zoom: (...by) => plane.zoom(...by),
    wheel: () => plane.on.wheel(),
    keepWheel: (e) => planeScrollsItself(plane, e),
    down: (e) => planeGrab(plane, e, idOf(e.target), zoneAt(e.target)),
    lift: (d) => planeLiftUp(plane, d),
    drag: (d, e, dx, dy) => DRAG[d.what](plane, d, e, dx, dy),
    up: (d, e, stopped) => planeLetGo(plane, d, e, stopped),
  });
  p.addEventListener('mousedown', (e) => {
    if (plane.hold) {
      e.preventDefault();
      p.focus({ preventScroll: true });
    }
  });
  p.addEventListener('dragstart', (e) => e.preventDefault());
  p.addEventListener('scroll', () => {
    p.scrollLeft = p.scrollTop = 0;
  }); // the browser may try, to show what has the focus
  addEventListener('keyup', (e) => {
    if (e.shiftKey || e.key === 'Shift') planeShowAsk(plane);
  });
  plane.all.addEventListener('click', (e) => {
    const m = e.target.closest('.pbm');
    if (m) plane.more(idOf(m));
  });
  plane.askBtn.addEventListener('click', () => {
    const c = planeChosen(plane);
    if (c) planeAsk(plane, { from: c.id, words: c.words });
  });
  p.addEventListener('contextmenu', (e) => {
    const id = idOf(e.target);
    const zone = !id && zoneAt(e.target);
    if (zone) {
      e.preventDefault();
      planeChooseArea(plane, zone);
      return plane.on.areaMenu(zone, e.clientX, e.clientY);
    }
    if (!id || planeChosen(plane) || e.target.closest('textarea,input')) return;
    e.preventDefault();
    plane.choose(id);
    plane.on.menu(id, e.clientX, e.clientY);
  });
}

/* Whether the pointer is on the words you selected */
function planeOnWords(plane, e) {
  const c = planeChosen(plane);
  const on = (r) =>
    e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  return c && [...c.range.getClientRects()].some(on) ? c : null;
}

/* The box you picked scrolls by itself */
function planeScrollsItself(plane, e) {
  const b = e.target.closest('.pbb,textarea');
  if (!b || e.ctrlKey || e.metaKey || b.scrollHeight <= b.clientHeight + 4) return false;
  return b.matches('textarea') || b.closest('.pb')?.dataset.box === plane.pick;
}

/* What you'd drag from here: the view, a box, an area or its corner, a line to a new question, or nothing */
function planeWhatFrom(plane, e, id, zone, words, edge) {
  const live = e.target.closest('button,a,input,textarea,select,label,summary');
  if (e.button === 0) {
    if (plane.sketching) return 'sketch';
    if (!live && zone && e.target.closest('.pas')) return 'size';
    if (!live && zone && e.target.closest('.pah')) return 'area';
  }
  if (live && !id) return null;
  if (e.button === 1 || !id) return 'view';
  if (words || edge) return 'pull';
  if (live) return null;
  if (e.target.closest('.pbh')) return 'box';
  return e.pointerType === 'touch' ? 'view' : 'read';
}

function planeGrab(plane, e, id, zoneHere) {
  if (e.target === plane.askBtn) return false;
  const words = e.button === 0 && planeOnWords(plane, e);
  const edge = e.target.closest('.pbe');
  const zone = !id && zoneHere;
  const dropped = plane.on.leave(id);
  if (!words) planeHideAsk(plane);
  const what = planeWhatFrom(plane, e, id, zone, words, edge);
  plane.hold = /^(pull|box|area|size|sketch)$/.test(what) || e.button === 1;
  if (what === 'view') getSelection()?.removeAllRanges();
  return (
    what && {
      what,
      id,
      from: plane.spotOf(e),
      words: words?.words || '',
      dropped,
      side: edge?.classList[1],
      alone: e.shiftKey,
      zone,
    }
  );
}

function planeLiftUp(plane, d) {
  if (d.what === 'read') return false; // you're selecting words
  if (d.what !== 'view') plane.pane.classList.add(d.what === 'pull' ? 'pulling' : 'moving');
  if (d.what === 'box') d.group = d.alone ? [d.id] : planeTree(plane, d.id);
  if (d.what === 'area') {
    d.group = plane.boxes.filter((b) => planeZoneOf(plane, b.id) === d.zone).map((b) => b.id);
    plane.ael.get(d.zone).classList.add('lifted');
  }
  for (const id of d.group || []) plane.el.get(id).classList.add('lifted');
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
  planeLines(plane);
  plane.box = was;
}

function planeLetGo(plane, d, e, stopped) {
  plane.hold = false;
  plane.pane.classList.remove('moving', 'pulling');
  plane.ghost.hidden = true;
  plane.svg.querySelector('.pull')?.setAttribute('hidden', '');
  for (const x of plane.world.querySelectorAll('.lifted,.over,.aim'))
    x.classList.remove('lifted', 'over', 'aim');
  if (!stopped) setTimeout(() => planeShowAsk(plane));
  if (!d) return;
  if (stopped) return planeLay(plane);
  if (d.on) return DROP[d.what]?.(plane, d, e);
  if (e.type === 'pointerup' && !(d.what === 'read' && planeChosen(plane))) planeTap(plane, d);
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

/* The next drag draws an area */
export function planeSketch(plane, on = !plane.sketching) {
  plane.sketching = on;
  plane.pane.classList.toggle('sketch', on);
  plane.on.sketch?.(on);
}

/* A click: beside an answer, on an area's name, or on open ground. After a blank box went away, that was what the click was for. */
function planeTap(plane, g) {
  plane.pane.focus({ preventScroll: true });
  if (g.what === 'sketch') {
    planeSketch(plane, false);
    return;
  }
  if (g.what === 'area' || g.what === 'size') return planeChooseArea(plane, g.zone);
  if (!g.id) {
    if (plane.zone) planeChooseArea(plane, null);
    plane.choose(null);
    if (!g.dropped) planeAsk(plane, { at: [g.from[0], g.from[1] - 18] });
    return;
  }
  plane.choose(g.id);
  if (plane.get(g.id)?.grab)
    planeAsk(plane, {
      from: g.id,
      at: null,
      words: g.what === 'pull' ? g.words : '',
      soft: g.what === 'read',
    });
}

/* While you drag, for each thing you can drag */
const DRAG = {
  size(plane, d, e, dx, dy) {
    const a = plane.area.get(d.zone);
    const { style } = plane.ael.get(d.zone);
    d.w = a.w + dx / plane.view.z;
    d.h = a.h + dy / plane.view.z;
    style.width = Math.max(240, d.w) + 'px';
    style.height = Math.max(PLANE.top + 60, d.h) + 'px';
  },

  sketch(plane, d, e) {
    const [x, y] = plane.spotOf(e);
    const [x0, y0] = d.from;
    d.r = { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) };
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

  box(plane, d, e, dx, dy) {
    d.dx = dx / plane.view.z;
    d.dy = dy / plane.view.z;
    if (!plane.get(d.id).up) {
      d.into = planeAreaAt(plane, ...plane.spotOf(e));
      for (const [id, q] of plane.ael)
        q.classList.toggle('over', id === d.into && id !== planeZoneOf(plane, d.id));
    }
    planeCarry(plane, d.group, d.dx, d.dy);
  },

  pull(plane, d, e) {
    const a = plane.box.get(d.id);
    const line = plane.svg.querySelector('.pull');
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
    planeShift(plane, d.id, d.dx, d.dy, d.alone, d.into);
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

  pull(plane, d, e) {
    if (d.to) return plane.on.link(d.id, d.to.dataset.box);
    const a = plane.box.get(d.id);
    if (!a) return;
    const [x, y] = plane.spotOf(e);
    const r = planeSpotFor(plane, a, x, y);
    const onItself = x > a.x && x < a.x + a.w && y > a.y && y < a.y + a.h;
    planeAsk(plane, { from: d.id, words: d.words, at: onItself ? null : [r.x, r.y] });
  },
};
