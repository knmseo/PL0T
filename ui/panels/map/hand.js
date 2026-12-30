/* Mouse and touch on the map. */
import { $ } from '../../shared/dom.js';
import { hideMenu, showMenu } from '../../shared/menu.js';
import { store } from '../../shared/store.js';
import { dirOf } from '../../shared/text.js';
import { drawBars } from '../../shell/bars.js';
import { act } from '../../shell/clicks.js';
import { drawTitles } from '../../shell/pane-view.js';
import { S } from '../../shell/state.js';
import { follow } from '../../shell/window-talk.js';
import { moveAround } from '../../space/zoom.js';
import { drawInfo } from '../details.js';
import { openFile } from '../file/files.js';
import { defaultClosed, keepClosed, setShutFolders, shutFolders, spots } from './links.js';
import { boxOf, drawMap, fit, look, paint, reveal, zoom } from './map.js';

export function select(id, keep) {
  S.pick = id;
  S.lit = null;
  S.only = null;
  if (id && !id.endsWith('/')) {
    let d = dirOf(id);
    let any = false;
    while (d) {
      if (shutFolders.delete(d)) any = true;
      d = dirOf(d);
    }
    if (any) {
      keepClosed();
      drawMap();
      look();
    }
  }
  paint();
  drawInfo();
  drawTitles();
  if (id && !keep) reveal(id);
  follow();
}

export function toggleFolder(id, want) {
  const p = id.replace(/\/$/, '');
  if (!p) return;
  const was = boxOf(id);
  const v = S.view;
  const sx = was.x * v.z + v.x;
  const sy = was.y * v.z + v.y;
  if (want ?? !shutFolders.has(p)) shutFolders.add(p);
  else shutFolders.delete(p);
  keepClosed();
  drawMap();
  const now = boxOf(id);
  if (now) {
    v.x = sx - now.x * v.z;
    v.y = sy - now.y * v.z;
  }
  look();
  drawInfo();
}

// ---------- mouse ----------
export const pane = $('mapPane');
const mapHand = moveAround(pane, {
  view: () => S.view,
  look() {
    S.auto = false;
    look();
  },
  zoom,
  wheel: () => store.get('wheel'),
  down(e) {
    hideMenu();
    return e.target.closest('#tools,#legend') ? false : { what: 'view' };
  },
});

export function listenToMap() {
  pane.addEventListener('click', (e) => {
    if (mapHand.dragged || e.target.closest('#tools,#legend')) return;
    const b = e.target.closest('[data-id],[data-folder]');
    pane.focus({ preventScroll: true });
    if (!b) {
      if (S.pick || S.lit) {
        S.litName = '';
        select(null);
        drawBars();
      }
      return;
    }
    const id = b.dataset.id || b.dataset.folder;
    if (e.target.closest('[data-fold]')) {
      toggleFolder(id);
      return;
    }
    select(id === '/' ? null : id, true);
  });
  pane.addEventListener('dblclick', (e) => {
    if (e.target.closest('[data-fold]')) return;
    const b = e.target.closest('[data-id],[data-folder]');
    if (!b) return;
    const id = b.dataset.id || b.dataset.folder;
    id.endsWith('/') ? toggleFolder(id) : openFile(id);
  });
  pane.addEventListener('contextmenu', (e) => {
    const b = e.target.closest('[data-id],[data-folder]');
    if (!b) return;
    e.preventDefault();
    const id = b.dataset.id || b.dataset.folder;
    if (id === '/') return;
    select(id, true);
    showMenu(e.clientX, e.clientY, id);
  });
  $('bIn').onclick = () => zoom(1.3);
  $('bOut').onclick = () => zoom(1 / 1.3);
  $('bFit').onclick = () => fit();
  $('bLines').onclick = () => act('lines');
  $('bOpenAll').onclick = () => {
    shutFolders.clear();
    keepClosed();
    drawMap();
    fit();
  };
  $('bTidy').onclick = () => {
    setShutFolders(new Set(defaultClosed));
    spots.clear();
    keepClosed();
    drawMap();
    fit();
    drawInfo();
  };
}
