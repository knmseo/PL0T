/* Mouse and touch on the open space. The left button picks and moves boxes. The right one opens a ring of what you can do there.
   You walk around with the wheel or a trackpad, with the right or middle button, or with Space held down. A finger walks, as it can't do anything else first. */
import { planeChooseArea, planeMany } from './areas.js';
import { partOf, planeAsk, planeChosen, planeHideAsk, planeShowAsk } from './ask.js';
import { DRAG, planeLetGo, planeLiftUp } from './drag.js';
import { planeSketch, planeWalk } from './keys.js';
import { moveAround } from './zoom.js';

export function planeListen(plane) {
  const p = plane.pane;
  const idOf = (x) => x?.closest?.('.pb')?.dataset.box || null;
  const zoneAt = (x) => x?.closest?.('.parea')?.dataset.area || null;
  plane.hand = moveAround(p, {
    view: () => plane.view,
    look: () => plane.look(),
    zoom: (...by) => plane.zoom(...by),
    wheel: () => plane.on.wheel(),
    right: true,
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
    if (e.code === 'Space' && plane.walk) planeWalk(plane, false);
  });
  addEventListener('blur', () => plane.walk && ((plane.walked = true), planeWalk(plane, false)));
  plane.all.addEventListener('click', (e) => {
    const m = e.target.closest('.pbm');
    if (m) plane.more(idOf(m));
  });
  plane.askBtn.addEventListener('click', () => {
    const c = planeChosen(plane);
    if (c) planeAsk(plane, { from: c.id, words: c.words, part: c.part });
  });
  p.addEventListener('contextmenu', (e) => {
    if (e.target.closest('textarea,input') || planeOnWords(plane, e)) return; // the browser's own, to copy or correct
    e.preventDefault();
    /* With the right button it opens when you let go, as you may be walking. This is for Ctrl and a click, a key, or a long press. */
    if (plane.rightAt && performance.now() - plane.rightAt < 800) return;
    plane.skip = true;
    const at = e.target === p ? atPicked(plane, e) : e;
    openRing(plane, at, idOf(at.target), zoneAt(at.target));
  });
  p.addEventListener('dblclick', (e) => {
    if (e.button || e.target.closest('button,a,input,textarea,select,label,summary,.pbe')) return;
    planeTwice(plane, e, idOf(e.target));
  });
}

/* The menu key has no place of its own, so it is about the box you picked */
function atPicked(plane, e) {
  const target = e.button !== 2 && !e.ctrlKey && plane.el.get(plane.pick || planeMany(plane)[0]);
  if (!target) return e;
  const r = target.getBoundingClientRect();
  return {
    target,
    clientX: r.left + Math.min(r.width / 2, 200),
    clientY: r.top + Math.min(r.height / 2, 100),
  };
}

/* What you can do here. On one of several picked boxes it is about all of them. */
function openRing(plane, e, id, zone) {
  const many = planeMany(plane);
  const all = id && many.length > 1 && many.includes(id);
  if (!all) {
    plane.on.many([]);
    plane.choose(id);
    planeChooseArea(plane, id ? null : zone);
  }
  plane.on.ring({
    x: e.clientX,
    y: e.clientY,
    at: plane.spotOf(e),
    id: id || null,
    zone: id ? null : zone,
    part: id ? partOf(e.target) : null,
    many: all ? many : null,
    onName: !!e.target.closest?.('.pah'),
  });
}

/* A double click: a question on open ground, or into a box */
function planeTwice(plane, e, id) {
  if (!id) return planeAsk(plane, { at: [plane.spotOf(e)[0], plane.spotOf(e)[1] - 18] });
  if (plane.isFar()) return plane.show(id);
  plane.on.open?.(id, e.target.closest('.pbh') ? 'box' : 'read');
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

/* What you'd drag from here: the view, a frame to pick with, a box, an area or its corner, a line to a new question, or nothing */
function planeWhatFrom(plane, e, id, zone, words, edge) {
  const live = e.target.closest('button,a,input,textarea,select,label,summary');
  const finger = e.pointerType === 'touch';
  if (e.button || plane.walk) return 'view';
  if (plane.sketching) return 'sketch';
  if (!live && zone && e.target.closest('.pas')) return 'size';
  if (!live && zone && e.target.closest('.pah')) return 'area';
  if (id && live?.matches('[data-pull]')) return 'part';
  if (live) return null;
  if (!id) return finger ? 'view' : 'mark';
  if (plane.isFar()) return finger ? 'view' : 'box'; // from here its title is as good as all of it
  if (words || edge) return 'pull';
  if (e.target.closest('.pbh')) return 'box';
  if (finger) return 'view';
  /* In an answer you can select words. Anything else is moved by all of it, and so is what you picked. */
  return plane.get(id)?.grab && !planeMany(plane).includes(id) ? 'read' : 'box';
}

function planeGrab(plane, e, id, zoneHere) {
  if (e.target === plane.askBtn) return false;
  plane.skip = false;
  plane.rightAt = e.button === 2 ? Infinity : 0;
  const words = e.button === 0 && planeOnWords(plane, e);
  const edge = e.target.closest('.pbe');
  const zone = !id && zoneHere;
  const dropped = plane.on.leave(id);
  if (!words) planeHideAsk(plane);
  const what = planeWhatFrom(plane, e, id, zone, words, edge);
  plane.hold = /^(pull|box|part|area|size|sketch|mark)$/.test(what) || e.button > 0 || plane.walk;
  if (what === 'view' || what === 'mark') getSelection()?.removeAllRanges();
  return (
    what && {
      what,
      id,
      from: plane.spotOf(e),
      words: words?.words || '',
      part: words ? words.part : partOf(e.target),
      dropped,
      side: edge?.classList[1],
      alone: e.shiftKey,
      many: e.shiftKey || e.ctrlKey || e.metaKey,
      zone: zoneHere,
      right: e.button === 2,
      finger: e.pointerType === 'touch',
      target: e.target,
    }
  );
}

/* A press that didn't move: it picks. After a blank box went away, that was what it was for. */
export function planeTap(plane, g, e) {
  if (g.what === 'part' || plane.skip) return; // its button, or the ring, does the rest
  plane.pane.focus({ preventScroll: true });
  if (g.right) {
    plane.rightAt = performance.now();
    return openRing(plane, { target: g.target, clientX: e.clientX, clientY: e.clientY }, g.id, g.zone);
  }
  if (g.what === 'sketch') return planeSketch(plane, false);
  if (g.what === 'area' || g.what === 'size') return planeChooseArea(plane, g.zone);
  if (g.many && g.id) return plane.on.many([g.id], 'flip');
  if (g.what === 'view' && !g.finger) return;
  plane.on.many([]);
  if (!g.id) {
    if (plane.zone) planeChooseArea(plane, null);
    return plane.choose(null);
  }
  plane.choose(g.id);
  if (g.side && plane.get(g.id)?.grab) planeAsk(plane, { from: g.id });
}
