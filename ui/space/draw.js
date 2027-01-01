/* Draws the boxes, the areas around them and the lines between them. */
import { PLANE, planeLayout, planeLine } from './layout.js';

// ---------- drawing ----------
const BOX_HTML =
  '<div class="pbh"></div><div class="pbb"></div><button class="pbm" tabindex="-1"></button><div class="pbf"></div><i class="pbe r"></i><i class="pbe b"></i><i class="pbe l"></i><div class="pfar" aria-hidden="true"></div>';
const KEPT_CLASSES = ['pick', 'cut', 'open', 'lifted'];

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
  e.style.width = (b.wide || PLANE.w) + 'px';
  const [h, m, , f] = e.children;
  plane.on.put(h, b.head || '');
  plane.on.put(m, b.body || '');
  plane.on.put(f, b.foot || '');
  plane.on.put(e.lastChild, b.far || '');
}

export function planeDraw(plane, boxes, { key, start, areas = [] } = {}) {
  if (key !== plane.key) planeSwitch(plane, key);
  Object.assign(plane, { boxes, areas, start });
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
    b.w = b.wide || PLANE.w;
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

export function planeLines(plane) {
  plane.svg.innerHTML =
    plane.boxes
      .filter((b) => b.up && plane.box.has(b.up))
      .map(
        (b) =>
          `<path class="${b.side === 'under' ? 'u' : ''}${b.fresh ? ' new' : ''}${plane.pick && (b.id === plane.pick || b.up === plane.pick) ? ' on' : ''}" d="${planeLine(plane.box.get(b.up), plane.box.get(b.id), b.out)}"/>`,
      )
      .join('') +
    plane.boxes
      .flatMap((b) =>
        (b.also || [])
          .filter((x) => plane.box.has(x))
          .map(
            (x) =>
              `<path class="also${plane.pick && (b.id === plane.pick || x === plane.pick) ? ' on' : ''}" d="${planeLine(plane.box.get(x), plane.box.get(b.id))}"/>`,
          ),
      )
      .join('') +
    '<path class="pull" hidden/>';
}

export function planeMark(plane) {
  for (const [id, e] of plane.el) e.classList.toggle('pick', id === plane.pick);
  for (const [id, e] of plane.ael) e.classList.toggle('pick', id === plane.zone);
}
