/* The line at the top and at the bottom, and drawing everything again. */
import { drawBlueprint } from '../panels/blueprint/show.js';
import { resetTalk } from '../panels/chat/state.js';
import { drawState, drawTalk } from '../panels/chat/talk.js';
import { drawInfo } from '../panels/details.js';
import { drawCodes } from '../panels/file/code.js';
import { drawTabs } from '../panels/file/files.js';
import { drawInside } from '../panels/file/inside.js';
import { drawGit } from '../panels/git/git.js';
import { branchText } from '../panels/git/state.js';
import { changedSet } from '../panels/map/links.js';
import { drawMap, look, paint } from '../panels/map/map.js';
import { drawDesign } from '../panels/preview/design.js';
import { drawPreview } from '../panels/preview/preview.js';
import { drawPrep } from '../prep/prep.js';
import { R } from '../prep/state.js';
import { $ } from '../shared/dom.js';
import { SOLO, store } from '../shared/store.js';
import { lang, num, useLang, w } from '../shared/text.js';
import { keyText } from './commands.js';
import { drawHome } from './home.js';
import { drawNew } from './news.js';
import { closePane, drawTitles, showPane } from './pane-view.js';
import { narrow } from './panes.js';
import { openSettings } from './settings.js';
import { P, S, asDoc } from './state.js';
import { Tiles } from './tiles.js';

// ---------- bars, menu, finder ----------
export function drawBars() {
  if (!P) return;
  $('name').textContent = P.name;
  $('branch').textContent = branchText();
  $('branch').title = w('g_branchWhy');
  $('kFind').textContent = keyText('find');
  document.documentElement.lang = lang;
  for (const e of document.querySelectorAll('[data-w]')) e.textContent = w(e.dataset.w);
  const c = changedSet();
  $('bChanged').textContent = w('changed') + ' ' + c.set.size;
  $('bChanged').title = w(c.why);
  $('bChanged').classList.toggle('on', S.litName === 'changed');
  $('bLines').textContent = w(S.lines ? 'linesOn' : 'linesOff');
  drawTabs();
  if (SOLO) return;
  fitBar();
  $('foot').innerHTML =
    '<button id="state"></button>' +
    [
      ['open', 'kOpen'],
      ['back', 'kBack'],
      ['attach', 'kAttach'],
      ['lines', 'kLines'],
      ['copy', 'kCopy'],
    ]
      .map(([a, t]) => `<button data-do="${a}">${w(t)} <kbd>${keyText(a)}</kbd></button>`)
      .join('') +
    `<span class="gap"></span><span class="dim keys">${[
      ['kPane', 'focusRight'],
      ['kMovePane', 'moveRight'],
      ['kSize', 'grow'],
      ['kFull', 'full'],
    ]
      .map(([t, k]) => (keyText(k) ? w(t) + ' ' + keyText(k) : ''))
      .filter(Boolean)
      .join('  ')}</span><span class="dim keys">${num(P.files.length, 'files')}</span>`;
  drawState();
}

/* The top line gets shorter when its buttons don't fit, and only then a second row. How much fits depends on the language, the font and the names. */
export function fitBar() {
  const h = $('bar');
  const p = $('panes');
  const over = () => p.scrollWidth > p.clientWidth + 1 || h.scrollWidth > h.clientWidth + 1;
  h.classList.remove('shorter', 'barfold');
  if (over()) h.classList.add('shorter');
  if (over()) h.classList.add('barfold');
}

export function drawAll() {
  if (!P) return R.on ? drawPrep() : drawHome();
  drawNew();
  drawBars();
  drawMap();
  look();
  for (const d of S.docs) asDoc(d, () => drawInside(true));
  drawInfo();
  drawCodes();
  drawTitles();
  drawTalk();
  drawGit();
  drawPreview();
  drawDesign();
  drawBlueprint();
}

export function setLang(l) {
  useLang(l);
  store.set('lang', l);
  for (const b of document.querySelectorAll('.codeBody')) b.file = null;
  resetTalk();
  drawAll();
}

export function listenToBars() {
  $('bSet').onclick = () => openSettings();
  $('panes').onclick = (e) => {
    const id = e.target.closest('button')?.dataset.tab;
    if (!id) return;
    if (narrow() || S.full || !Tiles.has(S.tree, id)) showPane(id);
    else closePane(id);
  };
  $('bChanged').onclick = () => {
    const c = changedSet();
    const off = S.litName === 'changed';
    S.pick = null;
    S.only = null;
    S.lit = off || !c.set.size ? null : c.set;
    S.litName = off ? '' : 'changed';
    showPane('map');
    paint();
    drawInfo();
    drawTitles();
    drawBars();
  };
}
