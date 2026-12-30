/* Draws the map: folders, files and the lines between them. It never changes the project. */
import { $, esc } from '../../shared/dom.js';
import { base, dirOf, num, w } from '../../shared/text.js';
import { P, S, tree } from '../../shell/state.js';
import { Tiles } from '../../shell/tiles.js';
import { zoomView } from '../../space/zoom.js';
import { G } from '../git/state.js';
import { layoutTree } from './layout.js';
import { changedSet, keepSpots, level, map, near, setMap, shutFolders, spots, visible } from './links.js';

export function drawMap() {
  const had = spots.size;
  setMap(layoutTree(tree, shutFolders, spots));
  if (spots.size !== had) keepSpots();
  map.at = new Map(map.blocks.map((b) => [b.id, b]));
  map.fr = new Map(map.frames.map((f) => [f.path + '/', f]));
  const mod = P.git?.changed || {};
  const open = new Set(S.docs.map((d) => d.path));
  $('blocks').innerHTML =
    map.frames
      .map(
        (f) =>
          `<div class="frame${f.depth ? '' : ' root'}" data-f="${esc(f.path)}/" style="left:${f.x}px;top:${f.y}px;width:${f.w}px;height:${f.h}px"><button class="fname" tabindex="-1" data-folder="${esc(f.path)}/">${f.depth ? '<span data-fold>[-]</span>' : ''}${esc(f.name || P.name)}/</button></div>`,
      )
      .join('') +
    map.blocks
      .map((b) =>
        b.dir
          ? `<button class="blk dir" tabindex="-1" data-id="${esc(b.id)}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"><span><u data-fold>[+]</u>${esc(b.dir.name)}/</span><span>${num(b.dir.all.length, 'files')}</span></button>`
          : `<button class="blk${mod[b.id] || S.fresh.has(b.id) ? ' mod' : ''}${open.has(b.id) ? ' opn' : ''}" tabindex="-1" data-id="${esc(b.id)}" title="${esc(b.id)}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"><span>${esc(base(b.id))}</span>${mod[b.id] || S.fresh.has(b.id) ? `<span>${mod[b.id] === 'new' ? '+' : '*'}</span>` : ''}</button>`,
      )
      .join('');
  $('lines').setAttribute('width', map.w);
  $('lines').setAttribute('height', map.h);
  paint();
}

export const inside = (id, p) => (id.endsWith('/') ? p.startsWith(id) || id === '/' : p === id);

export const boxOf = (id) => map.at.get(id) || map.fr.get(id) || map.at.get(visible(id));

function curve(a, b, cls, width, dash, arrow) {
  const ax = a.x + a.w / 2;
  const ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2;
  const by = b.y + b.h / 2;
  const dx = bx - ax;
  const dy = by - ay;
  let x1;
  let y1;
  let x2;
  let y2;
  let c;
  const apart = a.x + a.w < b.x || b.x + b.w < a.x;
  if (apart) {
    const s = dx > 0 ? 1 : -1;
    x1 = ax + (s * a.w) / 2;
    y1 = ay;
    x2 = bx - (s * b.w) / 2;
    y2 = by;
    const k = Math.max(24, Math.abs(x2 - x1) * 0.45);
    c = `C${x1 + s * k} ${y1} ${x2 - s * k} ${y2} ${x2} ${y2}`;
  } else {
    const s = dy > 0 ? 1 : -1;
    if (Math.abs(dy) < a.h + 14) {
      x1 = a.x;
      y1 = ay;
      x2 = b.x;
      y2 = by;
      c = `C${x1 - 22} ${y1} ${x2 - 22} ${y2} ${x2} ${y2}`;
    } else {
      x1 = ax;
      y1 = ay + (s * a.h) / 2;
      x2 = bx;
      y2 = by - (s * b.h) / 2;
      const k = Math.max(16, Math.abs(y2 - y1) * 0.45);
      c = `C${x1} ${y1 + s * k} ${x2} ${y2 - s * k} ${x2} ${y2}`;
    }
  }
  return `<path d="M${x1} ${y1}${c}" style="stroke:${cls}" stroke-width="${width}"${dash ? ' stroke-dasharray="5 4"' : ''}${arrow ? ` marker-end="url(#${arrow})"` : ''}/>`;
}

const DEFS =
  '<defs>' +
  [
    ['a', 'var(--acc)'],
    ['i', 'var(--in)'],
    ['g', 'var(--line2)'],
  ]
    .map(
      ([i, c]) =>
        `<marker id="${i}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" style="fill:${c}"/></marker>`,
    )
    .join('') +
  '</defs>';

/* The lines of the picked file or folder. -> the lines, and which blocks are near and why */
function linesOf(pick) {
  const n = near(pick);
  const me = boxOf(pick);
  const near1 = new Map();
  const done = new Set();
  let svg = '';
  const draw = (m, uses) => {
    for (const [k, ls] of m) {
      const v = visible(k);
      if (!near1.has(v)) near1.set(v, uses ? 'near uses' : 'near used');
      const b = boxOf(k);
      if (done.has(v + uses) || !me || !S.lines || !b || b === me) continue;
      done.add(v + uses);
      const soft = ls.every((l) => Object.keys(l.how).every((h) => h === 'opens' || h === 'names'));
      svg += uses ? curve(me, b, 'var(--acc)', 1.5, soft, 'a') : curve(b, me, 'var(--in)', 1.5, soft, 'i');
    }
  };
  if (S.only !== 'used') draw(n.uses, 1);
  if (S.only !== 'uses') draw(n.used, 0);
  return [svg, near1];
}

/* Nothing picked: only how folders lean on each other */
function linesOfFolders() {
  const folder = (p) => (p.endsWith('/') ? p : dirOf(p) + '/');
  const sum = new Map();
  for (const l of P.links) {
    if (l.how.opens && Object.keys(l.how).length === 1) continue;
    const a = folder(visible(l.from));
    const b = folder(visible(l.to));
    if (a === '/' || b === '/' || a.startsWith(b) || b.startsWith(a)) continue;
    const k = a + '\0' + b;
    sum.set(k, (sum.get(k) || 0) + 1);
  }
  const most = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 18);
  return most
    .map(([k, n]) => {
      const [a, b] = k.split('\0').map(boxOf);
      return a && b ? curve(a, b, 'var(--line2)', Math.min(5, 1 + n / 14), false, 'g') : '';
    })
    .join('');
}

export function paint() {
  const el = $('blocks');
  let svg = '';
  let close = new Map();
  if (S.pick) [svg, close] = linesOf(S.pick);
  else if (S.lines && !S.lit && level()) svg = linesOfFolders();
  $('lines').innerHTML = DEFS + svg;
  el.classList.toggle('dimmed', !!((S.pick && close.size) || S.lit));
  const lit = S.lit && new Set([...S.lit].map(visible));
  const folder = S.pick?.endsWith('/');
  for (const b of el.querySelectorAll('.blk')) {
    const { id } = b.dataset;
    b.classList.remove('near', 'uses', 'used', 'pick', 'lit');
    if (close.has(id)) b.classList.add(...close.get(id).split(' '));
    if (id === S.pick) b.classList.add('pick');
    if (lit?.has(id)) b.classList.add('lit');
    if (folder && inside(S.pick, id)) b.classList.add('near');
  }
  drawLegend();
  for (const f of el.querySelectorAll('.frame'))
    f.classList.toggle('pick', f.dataset.f === S.pick && f.dataset.f !== '/');
}

export function look() {
  const { x, y, z } = S.view;
  $('world').style.transform = `translate(${x}px,${y}px) scale(${z})`;
  const k = Math.min(1.75, Math.max(1, 0.95 / z));
  for (const f of document.querySelectorAll('.fname')) f.style.transform = `scale(${k})`;
}

export function fit(box) {
  const r = $('mapPane').getBoundingClientRect();
  const b = box || { x: 0, y: 0, w: map.w, h: map.h };
  if (!r.width) return;
  const z = Math.min(1.25, (r.width - 24) / b.w, (r.height - 88) / b.h);
  S.view = {
    z,
    x: (r.width - b.w * z) / 2 - b.x * z,
    y: 30 - b.y * z + Math.max(0, (r.height - 88 - b.h * z) / 2),
  };
  S.auto = !box;
  look();
}

export function zoom(f, cx, cy) {
  S.auto = false;
  const r = $('mapPane').getBoundingClientRect();
  zoomView(S.view, f, cx ?? r.width / 2, cy ?? r.height / 2, 0.12, 2.5);
  look();
}

export function reveal(id) {
  const b = boxOf(id);
  const r = $('mapPane').getBoundingClientRect();
  if (!b || !r.width) return;
  const v = S.view;
  const x = b.x * v.z + v.x;
  const y = b.y * v.z + v.y;
  if (x < 8 || y < 30 || x + b.w * v.z > r.width - 8 || y + b.h * v.z > r.height - 50) {
    v.x = r.width / 2 - (b.x + b.w / 2) * v.z;
    v.y = r.height / 2 - (b.y + Math.min(b.h, 200) / 2) * v.z;
    S.auto = false;
    look();
  }
}

/* One line above the map says what the colours mean right now */
export function drawLegend(step) {
  let h;
  const c = S.lit && (S.litName === 'changed' ? changedSet() : null);
  const b = (attr, t) => ` <button ${attr} tabindex="-1">${w(t)}</button>`;
  if (step) h = `<b>${w('lgOutline')}</b> ${w('lgStep')} ${step}`;
  else if (S.pick) {
    const n = near(S.pick);
    const dir = S.pick.endsWith('/');
    h =
      `<b>${esc(base(S.pick) || P.name)}${dir ? '/' : ''}</b> <span class="acc">${w('uses')} ${n.uses.size}</span>  <span class="in">${w('usedBy')} ${n.used.size}</span>` +
      (dir ? '' : b('data-do="open"', 'open')) +
      (Tiles.has(S.tree, 'info') ? '' : b('data-show="info"', 'p_info'));
  } else if (S.lit)
    h = `<b>${w('lgLit')}</b> ${c ? `${num(c.set.size, 'files')}, ${w(c.why)}` : esc(P.git?.log?.find((x) => x.id === S.litName)?.title || (G.d?.h === S.litName ? G.d.title : ''))}`;
  else h = w('lgNone');
  $('legend').innerHTML = h;
}
