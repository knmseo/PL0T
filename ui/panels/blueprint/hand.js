/* Mouse, touch and keys on a blueprint. */
import * as PLAN from '../../../shared/plan.js';
import { hideMenu, openMenu } from '../../shared/menu.js';
import { store } from '../../shared/store.js';
import { files } from '../../shell/state.js';
import { ARROWS, aimAt, moveAround, nearestBox, spotUnder, zoomKey } from '../../space/zoom.js';
import { openFile } from '../file/files.js';
import { bpDrawTools, bpPlace } from './draw.js';
import { bpCutPicked, bpDo, bpFromList, bpPick, bpSave, bpSend, bpTakeBack, bpWire } from './edit.js';
import { BPS, bpFree } from './layout.js';

function bpGo(bp, dx, dy) {
  // to the nearest block that way
  const l = [...bp.L.box].filter(([, b]) => !b.shut);
  if (!l.length) return;
  const me = bp.sel?.t === 'act' && bp.L.box.get(bp.sel.id);
  if (!me) {
    const now = PLAN.stepsOf(bp.doc).find((s) => s.id === bp.s.now)?.blocks[0]?.id;
    return bpPick(bp, { t: 'act', id: l.some(([id]) => id === now) ? now : l[0][0] });
  }
  let best = nearestBox(l, me, [dx, dy], { reach: dx ? 400 : Infinity });
  if (!best && dx) {
    const i = l.findIndex(([id]) => id === bp.sel.id);
    best = l[i + dx]?.[0];
  }
  if (best) bpPick(bp, { t: 'act', id: best }); // at the end of a row, on to the next
}

/* true when handled. For keys that aren't typed into something. */
export function bpKey(bp, e, combo) {
  if (!bp.s?.doc) return false;
  const go = ARROWS[combo];
  if (go) bpGo(bp, ...go);
  else if (combo === 'Mod+KeyZ') bpTakeBack(bp);
  else if (combo === 'Enter') {
    if (e.target.closest?.('.bpfoot')) return false;
    if (bp.sel) bpDo(bp, 'edit');
    else bpGo(bp, 1, 0);
  } else if (combo === 'Delete' || combo === 'Backspace') {
    if (!bp.sel) return combo === 'Backspace';
    bpCutPicked(bp);
  } else if (combo === 'KeyN') bpDo(bp, bp.sel && bp.sel.t !== 'wire' ? 'after' : 'step');
  else if (combo === 'Shift+Slash') bpDo(bp, 'ask');
  else if (combo === 'Escape') {
    if (bp.edit) bpDo(bp, 'noedit');
    else if (bp.list) bpDo(bp, 'nolist');
    else if (bp.sel) bpPick(bp, null);
    else return false;
  } else if (!zoomKey(bp, combo)) return false;
  e.preventDefault();
  return true;
}

// ---------- mouse and touch ----------
export function bpListen(bp) {
  const p = bp.pane;
  bp.host.addEventListener('submit', (e) => {
    if (e.target.matches('[data-bpform]')) {
      e.preventDefault();
      bpSave(bp, e.target);
    }
  });
  bp.host.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && bp.edit && e.target.closest('.bpform')) {
      e.preventDefault();
      e.stopPropagation();
      bpDo(bp, 'noedit');
    }
  });
  bp.host.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bp],[data-bpgo],[data-bpbad],[data-bpmend],[data-shut1],[data-step1]');
    if (!b) return;
    const x = b.dataset;
    if (x.bpgo) bp.goTo(x.bpgo);
    else if (x.bpbad) bpFromList(bp, x.bpbad);
    else if (x.bpmend) bpFromList(bp, x.bpmend, x.code);
    else if (x.shut1) {
      if (!bp.hand.dragged) bp.fold(x.shut1);
    } else if (x.step1) {
      if (!bp.hand.dragged) bpPick(bp, { t: 'step', id: x.step1 });
    } else bpDo(bp, x.bp, x);
  });
  bp.hand = moveAround(p, {
    view: () => bp.view,
    look: () => bpMoved(bp),
    zoom: (...by) => bp.zoom(...by),
    wheel: () => store.get('wheel'),
    keepWheel: (e) => e.target.closest('.bpnone'),
    down: (e) => bpGrab(bp, e),
    lift: (d) => bpLiftUp(bp, d),
    drag: (d, e, dx, dy) => (d.what === 'block' ? bpDragBlock(bp, d, e, dx, dy) : bpDragWire(bp, d, e)),
    up: (d, e, stopped) => bpLetGo(bp, d, e, stopped),
  });
  p.addEventListener('dblclick', (e) => {
    if (e.target.closest('.bn')) bpDo(bp, 'edit');
  });
  p.addEventListener('contextmenu', (e) => {
    const n = e.target.closest('.bn');
    const f = e.target.closest('[data-step1]');
    if ((!n && !f) || !bp.can) return;
    e.preventDefault();
    bpPick(bp, n ? { t: 'act', id: n.dataset.b } : { t: 'step', id: f.dataset.step1 }, false);
    const b = bp.act;
    const known = b && PLAN.KINDS[b.kind] && files.has(b.target);
    openMenu(e.clientX, e.clientY, [
      ['y_edit', () => bpDo(bp, 'edit'), 'Enter'],
      ['bp_after', () => bpDo(bp, 'after'), 'N'],
      ['r_about', () => bpDo(bp, 'ask'), '?'],
      ...(b
        ? [['open', known ? () => openFile(b.target) : null]]
        : [
            ['r_up', () => bpDo(bp, 'up')],
            ['r_down', () => bpDo(bp, 'down')],
          ]),
      null,
      ['remove', () => bpDo(bp, 'cut'), 'Del'],
    ]);
  });
}

/* The view moved because you moved it, so it no longer follows the size of the pane */
export function bpMoved(bp) {
  bp.auto = false;
  bp.look();
}

function bpGrab(bp, e) {
  hideMenu();
  if (e.target.closest('.bptools,.bpnone')) return false;
  const pin = e.target.closest('.bpin');
  const n = e.target.closest('.bn');
  const what = e.button === 0 && pin ? 'wire' : e.button === 0 && n ? 'block' : 'view';
  if (what === 'wire') e.preventDefault();
  return { what, a: n?.dataset.b, kind: pin?.dataset.pin, n };
}

function bpLiftUp(bp, d) {
  if (d.what !== 'view') bp.pane.classList.add('moving');
  if (d.what !== 'block') return;
  const b = bp.L.box.get(d.a);
  d.f = b.f;
  d.bx = b.x;
  d.by = b.y;
  d.n.classList.add('lifted');
}

function bpDragBlock(bp, d, e, dx, dy) {
  d.nx = d.bx + dx / bp.view.z;
  d.ny = d.by + dy / bp.view.z;
  d.n.style.left = d.nx + 'px';
  d.n.style.top = d.ny + 'px';
  const [x, y] = spotUnder(e, bp.pane, bp.view);
  d.over = bp.L.frames.find((f) => x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h);
  for (const f of bp.all.querySelectorAll('.bframe'))
    f.classList.toggle('over', !!d.over && bp.can && d.over !== d.f && f.dataset.frame === d.over.id);
}

function bpDragWire(bp, d, e) {
  const b = bp.L.box.get(d.a);
  const x1 = b.x + b.w;
  const y1 = b.y + bp.pins.get(d.a + (d.kind === 'order' ? ' out' : ' give'));
  const [x2, y2] = spotUnder(e, bp.pane, bp.view);
  const k = Math.max(30, Math.abs(x2 - x1) / 2);
  const line = bp.svg.querySelector('.pull');
  line.removeAttribute('hidden');
  line.classList.toggle('pass', d.kind === 'pass');
  line.setAttribute('d', `M${x1} ${y1}C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}`);
  const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.bn');
  aimAt(d, t && bp.el.get(t.dataset.b) === t && t.dataset.b !== d.a ? t : null);
}

function bpLetGo(bp, d, e, stopped) {
  bp.pane.classList.remove('moving');
  if (!d) return;
  if (!d.on) {
    if (!stopped && e.type === 'pointerup') bpClick(bp, e);
    return;
  }
  if (d.what === 'view') return;
  if (d.what === 'wire') {
    d.to?.classList.remove('aim');
    bp.svg.querySelector('.pull')?.setAttribute('hidden', '');
    if (d.to && !stopped) bpWire(bp, d.kind, d.a, d.to.dataset.b);
    return;
  }
  d.n.classList.remove('lifted');
  for (const f of bp.all.querySelectorAll('.over')) f.classList.remove('over');
  if (stopped) return bpPlace(bp);
  if (!d.over || d.over === d.f || !bp.can) return bpSettle(bp, d);
  delete bp.at[d.a];
  bp.keep();
  bpSend(bp, `move ${d.a} > ${d.over.id}`, { t: 'act', id: d.a }).then((ok) => {
    if (!ok) bpPlace(bp);
  });
}

function bpClick(bp, e) {
  const n = e.target.closest('.bn');
  const g = e.target.closest('.wire');
  if (e.target.closest('button,.bptools,.bpnone')) return;
  bp.pane.focus({ preventScroll: true });
  if (n) return bpPick(bp, { t: 'act', id: n.dataset.b });
  const x = g && bp.wires[g.dataset.wire];
  bpPick(bp, x ? { t: 'wire', k: x.k, a: x.a, b: x.b, x: x.x, z: x.z } : null);
}

/* Where you let go. The rest of that step stays exactly where it is, and nothing ends up covered. */
function bpSettle(bp, g) {
  const f = g.f;
  const mine = PLAN.stepsOf(bp.doc)
    .find((s) => s.id === f.id)
    .blocks.map((b) => b.id);
  const near = (v) => Math.round(v / 8) * 8;
  const rest = mine
    .filter((id) => id !== g.a)
    .map((id) => {
      const b = bp.L.box.get(id);
      return { id, x: b.x - f.x, y: b.y - f.y, w: b.w, h: b.h };
    });
  for (const b of rest) bp.at[b.id] = [b.x, b.y];
  bp.at[g.a] = bpFree(
    Math.max(BPS.pad, near(g.nx - f.x)),
    Math.max(BPS.head, near(g.ny - f.y)),
    BPS.w,
    bp.tall.get(g.a),
    rest,
  );
  bp.keep();
  bpPlace(bp);
  bpDrawTools(bp);
  bpPick(bp, { t: 'act', id: g.a }, false);
}
