/* The small menu you get with the right mouse button, and the line that says what just happened. */
import { addRef, askAbout } from '../panels/chat/refs.js';
import { openFile } from '../panels/file/files.js';
import { fileHistory } from '../panels/git/actions.js';
import { G } from '../panels/git/state.js';
import { toggleFolder } from '../panels/map/hand.js';
import { shutFolders } from '../panels/map/links.js';
import { paint } from '../panels/map/map.js';
import { S } from '../shell/state.js';
import { copy } from './copy.js';
import { $ } from './dom.js';
import { w } from './text.js';

let noteT;
export const say = (t, ms = 1600) => {
  $('note').textContent = t;
  $('note').classList.add('on');
  clearTimeout(noteT);
  noteT = setTimeout(() => $('note').classList.remove('on'), ms);
};

export function showMenu(x, y, id) {
  const dir = id.endsWith('/');
  const shut = dir && shutFolders.has(id.slice(0, -1));
  const items = dir
    ? [[shut ? 'openFolder' : 'closeFolder', () => toggleFolder(id)]]
    : [
        ['open', () => openFile(id)],
        ['attach', () => addRef({ path: id })],
        ['askAbout', () => askAbout({ path: id })],
        ...(G.s?.files ? [['g_fileHistory', () => fileHistory(G.s.prefix + id)]] : []),
        ['copy', () => copy(id)],
        null,
      ];
  items.push(
    [
      'showUsers',
      () => {
        S.only = 'used';
        paint();
      },
    ],
    [
      'showUses',
      () => {
        S.only = 'uses';
        paint();
      },
    ],
    [
      'showBoth',
      () => {
        S.only = null;
        paint();
      },
    ],
  );
  openMenu(x, y, items);
}

export function openMenu(x, y, items) {
  const m = $('menu');
  m.innerHTML = items
    .map((t, i) =>
      t
        ? `<button role="menuitem" data-i="${i}"${t[1] ? '' : ' disabled'}>${t[2] ? `<kbd>${t[2]}</kbd>` : ''}${t[3] || w(t[0])}</button>`
        : '<hr>',
    )
    .join('');
  m.hidden = false;
  m.style.left = Math.max(6, Math.min(x, innerWidth - m.offsetWidth - 6)) + 'px';
  m.style.top = Math.min(y, innerHeight - m.offsetHeight - 6) + 'px';
  m.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    hideMenu();
    items[b.dataset.i][1]();
  };
  m.querySelector('button:not(:disabled)').focus({ focusVisible: false });
}

export const hideMenu = () => {
  $('menu').hidden = true;
};
