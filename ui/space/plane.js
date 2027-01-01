/* An open space of boxes joined by lines. You can walk around in it, move boxes, and ask from any of them: beside it, from its edge, or about words you selected in it.
   It knows nothing about PL0T, chats or plans, so it can be used elsewhere: it's given boxes and says what you did. Where a box goes is worked out in layout.js, which touches no screen, so test/unit/plane.js can check it.

   A box: { id, up, side, at, grab, fresh, cls, head, body, foot, far }
     up     the box it hangs on, if any
     side   where it goes by itself: 'beside' its parent (a new thought) or 'under' it (the answer to it)
     at     where you put it: from its parent (fromBox in layout.js), or on the space when it hangs on nothing. Leave it out for the usual place
     grab   true when you can ask from it
     fresh  a blank one you haven't sent yet: its line is dashed
     far    what it says when you're too far away to read the rest
     area   the area it sits in, for a box that hangs on nothing. What hangs on it goes along, and 'at' counts from the area's corner
     also   other boxes it's joined to, drawn as a thin line
     wide   how wide it is, as in a stylesheet, when it isn't as wide as the others
     part   which part of the box above it is about. A part is anything in a box with data-part; with data-pull on its title it can be dragged out
   An area: { id, at, w, h, head }. It's always big enough for what is in it, and w and h are the least it may be. Areas never touch, and nothing that isn't in one is ever drawn inside it. */
import {
  planeAddArea,
  planeAreaAt,
  planeAreaAround,
  planeChooseArea,
  planeDropArea,
  planeRootOf,
  planeShift,
  planeZoneOf,
} from './areas.js';
import { planeAsk, planeFreeSpot, planeHideAsk, planeShowAsk, planeSource } from './ask.js';
import { planeDraw, planeLay, planeLines, planeMark, planeSight } from './draw.js';
import { planeListen } from './hand.js';
import { planePress, planeSketch } from './keys.js';
import { PLANE } from './layout.js';
import { drawMini, listenToMini } from './minimap.js';
import { spotUnder, stepInto, zoomView } from './zoom.js';

export class Plane {
  /* on: what the owner does with it
       put(el, html)                 fills part of a box without losing what is being typed
       ask({ from, at, words, area, part }) make a blank box here
       leave(id)                     you pressed somewhere else (id: the box, or null): drop blank boxes with nothing in them. true when one went
       moved({ spots, into, areas }, quiet)   what to remember: { box: [x, y] or null }, { box: area or null }, { area: { at, size } or null }. An id that's new is a new area
       link(from, to)                a line was drawn from one box to another
       area(id)                      an area was picked, or none
       pick(id), drop(id), keep(state), kept(key)
       many(ids, how)                these boxes were picked together. how: true adds them, 'flip' adds or takes away, nothing starts over
       chosen()                      which boxes are picked together now
       ring({ x, y, at, id, zone, part, many, onName })   what can be done here? After a click with the right button
       open(id, where)               a double click on a box, in its text ('read') or on its title ('box')
       pullOut(part, id, at)         a part of a box was dragged out, to here
       press(combo, plane)           a key of your own. true: it was one
       wheel()                       'scroll', 'zoom' or 'auto'
       words                         { more, less, ask } for the few buttons it has itself */
  constructor(host, on) {
    Object.assign(this, {
      host,
      on,
      key: null,
      view: { x: 0, y: 0, z: 1 },
      el: new Map(),
      byId: new Map(),
      paths: new Map(),
      boxes: [],
      areas: [],
      box: new Map(),
      area: new Map(),
      org: new Map(),
      kids: new Map(),
      ael: new Map(),
      pick: null,
      zone: null,
      open: new Set(),
      undo: [],
    });
    host.classList.add('plane');
    host.innerHTML =
      '<div class="pview" tabindex="0"><div class="pworld"><div class="pareas"></div><svg class="plines"><path class="pull" hidden /></svg><div class="pall"></div><div class="pghost" hidden></div></div><button class="pask" tabindex="-1" hidden></button><div class="pmini" aria-hidden="true" hidden></div></div>';
    this.pane = host.firstChild;
    [this.world, this.askBtn, this.mini] = this.pane.children;
    [this.zones, this.svg, this.all, this.ghost] = this.world.children;
    this.pulled = this.svg.firstChild; // the line you are drawing
    this.sizes = new ResizeObserver(() => {
      cancelAnimationFrame(this.soon);
      this.soon = requestAnimationFrame(() => planeLay(this));
    });
    this.panes = new ResizeObserver(() => {
      const r = this.pane;
      const was = this.room;
      const now = r.clientWidth ? [r.clientWidth, r.clientHeight] : null;
      if (now) this.room = now;
      if (!this.shown) return planeLay(this);
      if (!now || !was || (was[0] === now[0] && was[1] === now[1])) return;
      this.view.x += (now[0] - was[0]) / 2; // not up or down: the tools below take one row or two, and that moves nothing
      this.look();
      if (this.pick) this.show(this.pick);
    });
    this.panes.observe(this.pane);
    planeListen(this);
    listenToMini(this);
  }

  get(id) {
    return this.byId.get(id) || null;
  }

  draw(boxes, more) {
    return planeDraw(this, boxes, more);
  }

  lay() {
    return planeLay(this);
  }

  set(id, x, y) {
    const e = this.el.get(id);
    if (e.x === x && e.y === y) return;
    Object.assign(e, { x, y });
    e.style.left = x + 'px';
    e.style.top = y + 'px';
  }

  /* Too far away to read more than titles */
  isFar() {
    return !!this.view && this.view.z < 0.5;
  }

  areaAt([x, y]) {
    return planeAreaAt(this, x, y);
  }

  zoneOf(id) {
    return planeZoneOf(this, id);
  }

  rootOf(id) {
    return planeRootOf(this, id);
  }

  chooseArea(id) {
    return planeChooseArea(this, id);
  }

  choose(id, tell = true) {
    if (id && this.zone) planeChooseArea(this, null);
    if (this.pick !== id) {
      this.pick = id;
      planeMark(this);
      planeLines(this);
    }
    if (tell) this.on.pick(id);
  }

  // ---------- walking around ----------
  look() {
    const { x, y, z } = this.view;
    this.world.style.transform = `translate(${x}px,${y}px) scale(${z})`;
    this.pane.classList.toggle('far', this.isFar());
    this.pane.style.backgroundPosition = `${x}px ${y}px`;
    const s = z < 0.5 ? 96 : z > 1.4 ? 24 : 48;
    this.pane.style.backgroundSize = `${s * z}px ${s * z}px`;
    planeHideAsk(this);
    this.overview();
    clearTimeout(this.later);
    this.later = setTimeout(() => {
      this.keep();
      planeShowAsk(this);
    }, 300);
  }

  /* Drawn once for everything that changed at the same time */
  overview() {
    cancelAnimationFrame(this.minis);
    this.minis = requestAnimationFrame(() => {
      planeSight(this);
      drawMini(this);
    });
  }

  keep() {
    if (this.key && this.view)
      this.on.keep({
        view: { x: Math.round(this.view.x), y: Math.round(this.view.y), z: +this.view.z.toFixed(3) },
        open: [...this.open].filter((id) => this.el.has(id)),
      });
  }

  first() {
    this.shown = true;
    if (this.view) return this.look();
    const r = this.pane;
    const z = Math.min(1, (r.clientWidth - 24) / PLANE.w);
    this.view = { x: Math.round(r.clientWidth * 0.08), y: 24, z };
    this.look();
    if (this.start && this.box.has(this.start)) this.show(this.start, 420);
  }

  /* Walks just far enough to see all of it; a tall one from its top. Comes closer when the text would be too small to read. */
  show(id, more = 0) {
    const b = this.box.get(id) || this.area.get(id);
    const r = this.pane;
    const v = this.view;
    const was = JSON.stringify(v);
    if (!b || !v || !r.clientWidth) return;
    if (v.z < 0.7) {
      const z = Math.min(1, (r.clientWidth - 24) / b.w);
      v.x = r.clientWidth / 2 - (b.x + b.w / 2) * z;
      v.y = r.clientHeight / 3 - b.y * z;
      v.z = z;
    }
    const [dx, dy] = stepInto({ ...b, h: b.h + more }, v, r, 14, PLANE.low + 12);
    v.x += dx;
    v.y += dy;
    if (JSON.stringify(v) === was) return;
    this.glide();
    this.look();
  }

  glide() {
    this.world.classList.add('glide');
    clearTimeout(this.gliding);
    this.gliding = setTimeout(() => this.world.classList.remove('glide'), 220);
  }

  fit() {
    const l = [...this.box.values(), ...this.area.values()];
    const r = this.pane;
    if (!l.length) return;
    const x0 = Math.min(...l.map((b) => b.x));
    const y0 = Math.min(...l.map((b) => b.y));
    const wide = Math.max(...l.map((b) => b.x + b.w)) - x0;
    const high = Math.max(...l.map((b) => b.y + b.h)) - y0;
    const z = Math.max(
      0.1,
      Math.min(1, (r.clientWidth - 40) / wide, (r.clientHeight - PLANE.low - 40) / high),
    );
    this.glide();
    this.view = { z, x: (r.clientWidth - wide * z) / 2 - x0 * z, y: 20 - y0 * z };
    this.look();
  }

  zoom(k, cx = this.pane.clientWidth / 2, cy = this.pane.clientHeight / 2) {
    zoomView(this.view, k, cx, cy, 0.1, 2);
    this.look();
  }

  spotOf(e) {
    return spotUnder(e, this.pane, this.view);
  }

  middle() {
    const r = this.pane;
    const v = this.view;
    return [(r.clientWidth / 2 - v.x) / v.z - PLANE.w / 2, (r.clientHeight / 3 - v.y) / v.z];
  }

  ask(options) {
    return planeAsk(this, options);
  }

  freeSpot(from, at, area, part) {
    return planeFreeSpot(this, from, at, area, part);
  }

  source(id) {
    return planeSource(this, id);
  }

  shift(id, dx, dy, alone, into) {
    return planeShift(this, id, dx, dy, alone, into);
  }

  addArea(id, r) {
    return planeAddArea(this, id, r);
  }

  areaAround(id, box) {
    return planeAreaAround(this, id, box);
  }

  dropArea(id) {
    return planeDropArea(this, id);
  }

  remember(x) {
    const area = (id) => {
      const a = this.areas.find((y) => y.id === id);
      return a ? { at: a.at, size: [a.w, a.h], ...a.keep } : null;
    };
    this.undo.push({
      spots: Object.fromEntries(Object.keys(x.spots || {}).map((id) => [id, this.get(id)?.at || null])),
      into: Object.fromEntries(Object.keys(x.into || {}).map((id) => [id, this.get(id)?.area || null])),
      areas: Object.fromEntries(Object.keys(x.areas || {}).map((id) => [id, area(id)])),
    });
    if (this.undo.length > 40) this.undo.shift();
    this.on.moved(x);
  }

  takeBack() {
    const u = this.undo.pop();
    if (u) this.on.moved(u);
  }

  tidy() {
    this.remember({
      spots: Object.fromEntries(this.boxes.map((b) => [b.id, null])),
      areas: Object.fromEntries(this.areas.map((a) => [a.id, { at: null, size: [0, 0] }])),
    });
    this.fit();
  }

  more(id) {
    if (this.open.has(id)) this.open.delete(id);
    else if (this.el.get(id)?.classList.contains('cut')) this.open.add(id);
    else return;
    planeLay(this);
    this.keep();
  }

  press(e, combo) {
    return planePress(this, e, combo);
  }

  sketch(on) {
    return planeSketch(this, on);
  }
}
