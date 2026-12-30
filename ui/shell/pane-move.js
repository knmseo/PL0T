/* Moving and sizing panels, by mouse and by keyboard. */
import { $ } from '../shared/dom.js';
import { hideMenu } from '../shared/menu.js';
import { putAt } from '../space/zoom.js';
import { drawTitles, focusPane, fullPane, placePanes, placed, setFocus } from './pane-view.js';
import { boxes, keepPanes, narrow } from './panes.js';
import { S } from './state.js';
import { Tiles } from './tiles.js';

function movePane(id, target, side) {
  S.full = null;
  S.tree = Tiles.move(S.tree, id, target, side);
  keepPanes();
  placePanes();
  drawTitles();
  focusPane(id);
}

// dragging a pane by its title (or anywhere in it with Alt held), and dragging the borders
export let lifted = null;
const mainAt = (e) => {
  const r = $('main').getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};

export function letGo(drop) {
  if (!lifted) return;
  const l = lifted;
  lifted = null;
  l.el.classList.remove('lifted');
  document.body.classList.remove('dragging');
  $('drop').hidden = true;
  if (l.on && drop && l.at) movePane(l.id, l.at.target, l.at.side);
  else if (!l.on) focusPane(l.id);
}

export function goPane(dx, dy) {
  const to = Tiles.beside(Tiles.place(S.tree, boxes()).panes, S.focus, dx, dy);
  if (!to) return;
  if (S.full) {
    S.full = to;
    placePanes();
    drawTitles();
  }
  focusPane(to);
}

export function shiftPane(dx, dy) {
  if (Tiles.leaves(S.tree).length < 2) return;
  const to = Tiles.beside(Tiles.place(S.tree, boxes()).panes, S.focus, dx, dy);
  movePane(S.focus, to, to ? 'middle' : dx < 0 ? 'left' : dx ? 'right' : dy < 0 ? 'top' : 'bottom');
}

export function sizePane(by) {
  S.tree = Tiles.grow(S.tree, S.focus, by);
  keepPanes();
  placePanes();
}

export function listenToPaneMoves() {
  $('main').addEventListener(
    'pointerdown',
    (e) => {
      if (e.target.closest('#empty')) return; // the sketch has its own
      const el = e.target.closest('.pane');
      const bar = e.target.closest('.split');
      hideMenu();
      if (bar) {
        e.preventDefault();
        const b = placed.bars[bar.dataset.i];
        bar.classList.add('on');
        bar.setPointerCapture(e.pointerId);
        bar.onpointermove = (m) => {
          if (narrow()) return;
          const [x, y] = mainAt(m);
          S.tree = Tiles.setRatio(
            S.tree,
            b.path,
            b.dir === 'row' ? (x - b.box.x) / b.box.w : (y - b.box.y) / b.box.h,
          );
          placePanes();
        };
        bar.onpointerup = bar.onpointercancel = () => {
          bar.onpointermove = null;
          bar.classList.remove('on');
          keepPanes();
        };
        return;
      }
      if (!el) return;
      const onTitle = !!e.target.closest('.tbar');
      const onButton = !!e.target.closest('.tbar button'); // asked first: focusing redraws the titles
      if (el.dataset.pane !== S.focus && !onButton) setFocus(el.dataset.pane);
      if (!(onTitle || e.altKey) || onButton || e.button || narrow()) return;
      e.preventDefault();
      if (e.altKey) e.stopPropagation();
      lifted = { id: el.dataset.pane, el, x: e.clientX, y: e.clientY, on: false, at: null, p: e.pointerId };
    },
    true,
  );
  addEventListener('pointermove', (e) => {
    if (!lifted || e.pointerId !== lifted.p) return;
    if (!lifted.on && Math.hypot(e.clientX - lifted.x, e.clientY - lifted.y) < 6) return;
    if (!lifted.on) {
      lifted.on = true;
      if (S.full) {
        S.full = null;
        placePanes();
        drawTitles();
      }
      lifted.el.classList.add('lifted');
      document.body.classList.add('dragging');
    }
    const [x, y] = mainAt(e);
    const at = Tiles.dropAt(placed.panes, boxes(), lifted.id, x, y);
    lifted.at = at;
    $('drop').hidden = !at;
    if (at) {
      const b = Tiles.preview(at.target ? placed.panes[at.target] : boxes(), at.side, at.target ? 0.5 : 0.35);
      putAt($('drop'), b);
    }
  });
  addEventListener('pointerup', () => letGo(true));
  addEventListener('pointercancel', () => letGo(false));
  $('main').addEventListener('dblclick', (e) => {
    const t = e.target.closest('.tbar');
    if (t && !e.target.closest('button') && !narrow()) fullPane(t.parentElement.dataset.pane);
  });
}
