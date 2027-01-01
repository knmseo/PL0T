/* Draws the boxes, the areas around them and the lines between them. */
import { PLANE, planeLayout, planeLine } from './layout.js';

// ---------- drawing ----------
const BOX_HTML =
  '<div class="pbh"></div><div class="pbb"></div><button class="pbm" tabindex="-1"></button><div class="pbf"></div><i class="pbe r"></i><i class="pbe b"></i><i class="pbe l"></i><div class="pfar" aria-hidden="true"></div>';
const KEPT_CLASSES = ['away', 'caught', 'pick', 'cut', 'open', 'lifted'];

/* Another project: forget what was drawn and start from how it was left */
function planeSwitch(plane, key) {
  const k = plane.on.kept(key) || {};
  Object.assign(plane, {
    key,
    shown: false,
    view: k.view || null,
    open: new Set(k.open || []),
    pick: null,
    zone: null,
    undo: [],
  });
  dropGone(plane.ael, new Set());
  dropGone(plane.el, new Set(), plane.sizes);
}

/* Takes away what isn't in the list any more */
function dropGone(els, now, sizes) {
  for (const [id, e] of els) {
    if (now.has(id)) continue;
    sizes?.unobserve(e);
    e.remove();
    els.delete(id);
  }
}

function drawArea(plane, a) {
  let e = plane.ael.get(a.id);
  if (!e) {
    e = document.createElement('section');
    e.className = 'parea';
    e.dataset.area = a.id;
    e.innerHTML = '<div class="pah"></div><i class="pas"></i>';
    plane.zones.append(e);
    plane.ael.set(a.id, e);
  }
  plane.on.put(e.firstChild, a.head || '');
}

function makeBox(plane, b) {
  const e = document.createElement('article');
  e.dataset.box = b.id;
  e.innerHTML = BOX_HTML;
  plane.all.append(e);
  plane.el.set(b.id, e);
  plane.sizes.observe(e);
  return e;
}

function drawBox(plane, b) {
  const e = plane.el.get(b.id) || makeBox(plane, b);
  const c = `pb ${b.cls || ''}${b.grab ? ' grab' : ''}`;
  if (e.kind !== c) {
    const was = KEPT_CLASSES.filter((x) => e.classList.contains(x));
    e.className = c;
    e.classList.add(...was);
    e.kind = c;
  }
  const wide = b.wide || PLANE.w + 'px';
  if (e.wide !== wide) e.style.width = e.wide = wide;
  const [h, m, , f] = e.children;
  plane.on.put(h, b.head || '');
  plane.on.put(m, b.body || '');
  plane.on.put(f, b.foot || '');
  plane.on.put(e.lastChild, b.far || '');
}

export function planeDraw(plane, boxes, { key, start, areas = [] } = {}) {
  if (key !== plane.key) planeSwitch(plane, key);
  Object.assign(plane, { boxes, areas, start, byId: new Map(boxes.map((b) => [b.id, b])) });
  const zones = new Set(areas.map((a) => a.id));
  const now = new Set(boxes.map((b) => b.id));
  dropGone(plane.ael, zones);
  dropGone(plane.el, now, plane.sizes);
  if (!zones.has(plane.zone)) plane.zone = null;
  if (!now.has(plane.pick)) plane.pick = null;
  for (const a of areas) drawArea(plane, a);
  for (const b of boxes) drawBox(plane, b);
  planeLay(plane);
}

/* How far down in its box a part is, or null when it can't be seen */
export function planePartAt(plane, id, part) {
  const e = plane.el.get(id)?.querySelector(`[data-part="${CSS.escape(part)}"]`);
  return e?.offsetParent ? e.offsetTop + 14 : null;
}

export function planeLay(plane) {
  if (plane.hand.dragging() || !plane.key || !plane.pane.clientWidth) return;
  for (const b of plane.boxes) {
    const e = plane.el.get(b.id);
    const m = e.children[1];
    const open = plane.open.has(b.id);
    e.classList.toggle('open', open);
    const cut = !open && m.scrollHeight > m.clientHeight + 4;
    e.classList.toggle('cut', cut);
    const t = cut ? plane.on.words.more : open ? plane.on.words.less : '';
    if (e.children[2].textContent !== t) e.children[2].textContent = t;
  }
  for (const b of plane.boxes) {
    const e = plane.el.get(b.id);
    b.w = e.offsetWidth;
    b.h = e.offsetHeight;
  }
  for (const b of plane.boxes) b.out = b.up && b.part ? planePartAt(plane, b.up, b.part) : null;
  const L = planeLayout(plane.boxes, plane.areas);
  plane.box = L.box;
  plane.kids = L.kids;
  plane.area = L.area;
  plane.org = L.org;
  for (const [id, a] of L.area)
    Object.assign(plane.ael.get(id).style, {
      left: a.x + 'px',
      top: a.y + 'px',
      width: a.w + 'px',
      height: a.h + 'px',
    });
  for (const [id, r] of L.box) plane.set(id, r.x, r.y);
  planeLines(plane);
  planeMark(plane);
  if (!plane.shown) plane.first();
  plane.overview();
  if (Object.keys(L.loose).length || Object.keys(L.looseAreas).length)
    plane.on.moved(
      {
        spots: L.loose,
        areas: Object.fromEntries(Object.entries(L.looseAreas).map(([id, at]) => [id, { at }])),
      },
      true,
    );
}

/* Every line there is, or only those of these boxes: its name, how it looks and where it goes */
function* linesOf(plane, only) {
  const { box, pick } = plane;
  const on = (...ids) => (pick && ids.includes(pick) ? ' on' : '');
  for (const b of plane.boxes) {
    const mine = !only || only.has(b.id);
    if (b.up && box.has(b.up) && (mine || only.has(b.up))) {
      const look = `${b.side === 'under' ? 'u' : ''}${b.fresh ? ' new' : ''}${on(b.id, b.up)}`;
      yield [b.id, look, planeLine(box.get(b.up), box.get(b.id), b.out)];
    }
    for (const x of b.also || [])
      if (box.has(x) && (mine || only.has(x)))
        yield [`${x}>${b.id}`, `also${on(b.id, x)}`, planeLine(box.get(x), box.get(b.id))];
  }
}

const newPath = (plane) =>
  plane.svg.insertBefore(document.createElementNS('http://www.w3.org/2000/svg', 'path'), plane.pulled);

/* Only touches the lines that changed. only: the boxes you are dragging, as nothing else can change then */
export function planeLines(plane, only = null) {
  const now = new Set();
  for (const [id, look, d] of linesOf(plane, only)) {
    now.add(id);
    let e = plane.paths.get(id);
    if (!e) plane.paths.set(id, (e = newPath(plane)));
    if (e.look !== look) e.setAttribute('class', (e.look = look));
    if (e.d !== d) e.setAttribute('d', (e.d = d));
  }
  if (!only) dropGone(plane.paths, now);
}

/* Painting every box for each step you walk is what makes a big space slow. Those out of sight are left empty, with half a screen to spare. */
export function planeSight(plane) {
  const { view: v, pane, box } = plane;
  if (!v) return;
  const [dx, dy] = [pane.clientWidth / 2, pane.clientHeight / 2];
  const r = {
    x0: (-dx - v.x) / v.z,
    x1: (3 * dx - v.x) / v.z,
    y0: (-dy - v.y) / v.z,
    y1: (3 * dy - v.y) / v.z,
  };
  for (const [id, b] of box) {
    const e = plane.el.get(id);
    if (!e) continue;
    const out = b.x > r.x1 || b.x + b.w < r.x0 || b.y > r.y1 || b.y + b.h < r.y0;
    /* What you are typing in would lose the cursor */
    const away = out && !plane.get(id)?.fresh && !e.contains(document.activeElement);
    if (!!e.away !== away) e.classList.toggle('away', (e.away = away));
  }
}

export function planeMark(plane) {
  for (const [id, e] of plane.el) e.classList.toggle('pick', id === plane.pick);
  for (const [id, e] of plane.ael) e.classList.toggle('pick', id === plane.zone);
}
