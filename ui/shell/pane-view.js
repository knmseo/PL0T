/* Draws the panels where the tree says, with their titles, and moves the focus. */
import { blueTitle, drawBlueprint } from '../panels/blueprint/show.js';
import { chatNow, talkTitle } from '../panels/chat/state.js';
import { drawTalk } from '../panels/chat/talk.js';
import { drawInfo } from '../panels/details.js';
import { codeDoc, drawCode, drawCodes } from '../panels/file/code.js';
import { closeFile, drawTabs } from '../panels/file/files.js';
import { drawInside } from '../panels/file/inside.js';
import { drawGit } from '../panels/git/git.js';
import { gitTitle } from '../panels/git/state.js';
import { map } from '../panels/map/links.js';
import { boxOf, fit, look, paint, reveal } from '../panels/map/map.js';
import { drawDesign } from '../panels/preview/design.js';
import { frameTitle } from '../panels/preview/frame.js';
import { drawPreview } from '../panels/preview/preview.js';
import { $, TEXTY, esc } from '../shared/dom.js';
import { SOLO, bus } from '../shared/store.js';
import { base, dirOf, w } from '../shared/text.js';
import { putAt } from '../space/zoom.js';
import { drawStart } from './arrange.js';
import { drawBars, fitBar } from './bars.js';
import { keyText } from './commands.js';
import { boxes, keepPanes, narrow, syncPanes } from './panes.js';
import { P, S, asDoc, bodyOf, docOf } from './state.js';
import { Tiles } from './tiles.js';
import { WITH, follow } from './window-talk.js';
import { PANE, elsewhere } from './windows.js';

export let placed = { panes: {}, bars: [] };

function markFocus() {
  const many = Object.keys(placed.panes).length > 1;
  for (const el of document.querySelectorAll('.pane'))
    el.classList.toggle('focus', many && el.dataset.pane === S.focus);
}

/* In a narrow window at most two panels show: the one you're in, and the one that goes with it */
function narrowTree(tree) {
  const l = Tiles.leaves(tree);
  let two;
  if (/^(chat|ask|git|diff|preview|design|blueprint)$/.test(S.focus)) two = [S.focus];
  else if (S.focus === 'map' || S.focus === 'info' || !S.act) two = ['map', 'info'];
  else two = [S.act, S.pins.has(S.act) ? 'c' + S.act.slice(1) : 'code'];
  two = two.filter((x) => l.includes(x));
  return two.length > 1 ? { dir: 'col', r: 0.56, a: two[0], b: two[1] } : two[0] || l[0] || null;
}

function placeBars() {
  if ($('bars').children.length !== placed.bars.length)
    $('bars').innerHTML = placed.bars.map(() => '<div></div>').join('');
  placed.bars.forEach((b, i) => {
    const e = $('bars').children[i];
    e.className = 'split ' + b.dir + (e.classList.contains('on') ? ' on' : '');
    e.dataset.i = i;
    putAt(e, b);
  });
}

/* Panels draw nothing while they're hidden, so they draw when they come into view */
const seenLast = {};
const WHEN_SEEN = [
  [['chat', 'ask'], () => drawTalk()],
  [['git', 'diff'], () => drawGit()],
  [
    ['preview', 'design'],
    () => {
      drawPreview();
      drawDesign();
    },
  ],
  [['blueprint'], () => drawBlueprint()],
];

function drawSeen() {
  for (const [ids, draw] of WHEN_SEEN) {
    const now = ids.filter((x) => placed.panes[x]).join();
    if (now === (seenLast[ids[0]] || '')) continue;
    seenLast[ids[0]] = now;
    if (map) draw();
  }
}

export function placePanes() {
  const tree = S.full || (narrow() ? narrowTree(S.tree) : S.tree);
  placed = Tiles.place(tree, boxes());
  for (const el of document.querySelectorAll('.pane')) {
    if (!el.querySelector(':scope>.corner'))
      el.insertAdjacentHTML('beforeend', '<i class="corner" aria-hidden="true">+</i>'.repeat(4));
    const b = placed.panes[el.dataset.pane];
    el.hidden = !b;
    if (b) putAt(el, b);
  }
  markFocus();
  placeBars();
  $('empty').hidden = !!tree;
  document.body.classList.toggle('blankpage', !tree);
  drawStart();
  mapResized();
  drawSeen();
}

/* The map keeps fitting its pane until you pan or zoom; after that it keeps its middle in the middle */
let mapBox = null;

/* In a small pane the whole map would be too small to read, so show the part around the open file */
export function frameMap() {
  fit();
  const b = S.open && S.view.z < 0.55 && boxOf(S.pick);
  const r = placed.panes.map;
  if (!b || !r) return;
  const z = 0.8;
  S.view = { z, x: r.w / 2 - (b.x + b.w / 2) * z, y: r.h / 2 - 20 - (b.y + b.h / 2) * z };
  look();
}

function mapResized() {
  const b = placed.panes.map;
  if (!b || !map) return;
  const was = mapBox;
  mapBox = b;
  if (was && was.w === b.w && was.h === b.h) return;
  if (S.auto) frameMap();
  else if (was) {
    S.view.x += (b.w - was.w) / 2;
    S.view.y += (b.h - was.h) / 2;
    look();
  }
}

/* A panel's name, and what it shows now */
const SUB = {
  info: () => (S.pick ? base(S.pick) : P.name),
  git: (id) => gitTitle(id),
  diff: (id) => gitTitle(id),
  preview: (id) => frameTitle(id),
  design: (id) => frameTitle(id),
  blueprint: () => blueTitle(),
};

function titleOf(id, k) {
  if (k === 'file') {
    const { path } = docOf(id);
    return [base(path), dirOf(path)];
  }
  if (k === 'code') {
    const d = id === 'code' ? codeDoc() : docOf(id);
    return [w('p_code'), d ? base(d.path) : ''];
  }
  return [w('p_' + id), (SUB[id] || talkTitle)(id)];
}

const titleBtn = (attr, icon, word, key) =>
  `<button ${attr} tabindex="-1" title="${w(word)}${keyText(key) ? ` (${keyText(key)})` : ''}" aria-label="${w(word)}">${icon}</button>`;

function paneButtons(id, k) {
  if (SOLO && id === PANE) return titleBtn(`data-shut="${id}"`, '&lt;-', 'w_back', 'close');
  const big = S.full === id;
  return (
    (SOLO || !bus ? '' : titleBtn(`data-out="${id}"`, '-&gt;', 'w_out', 'popout')) +
    titleBtn(`data-full="${id}"`, big ? 'v' : '^', big ? 'unfull' : 'full', 'full') +
    titleBtn(`data-shut="${id}"`, 'x', k === 'file' ? 'closeFile' : 'closePane', 'close')
  );
}

export function drawTitles() {
  for (const el of document.querySelectorAll('.pane')) {
    const id = el.dataset.pane;
    const k = /^f\d/.test(id) ? 'file' : /^c\d|^code/.test(id) ? 'code' : id;
    const [name, sub] = titleOf(id, k);
    const copies = TEXTY.test(id) && !(id === 'chat' && !chatNow());
    el.firstElementChild.innerHTML =
      `<b>${esc(name)}</b><span>${sub ? `<i>${esc(sub)}</i>` : ''}</span>` +
      (copies
        ? `<button class="cp" data-cp="pane:${id}" tabindex="-1" title="${w('cp_pane')}">${w('cp')}</button>`
        : '') +
      (k === 'code'
        ? `<button data-pin="${id}" tabindex="-1" title="${w('pinWhy')}">${w(id === 'code' ? 'pin' : 'unpin')}</button>`
        : '') +
      paneButtons(id, k);
    el.setAttribute('aria-label', name + (sub ? ', ' + sub : ''));
  }
}

/* Going to a file's pane makes it the active file: the map, Details and Code follow it */
export function setFocus(id) {
  S.focus = id;
  if (id === 'chat' || id === 'ask') S.into = id;
  const d = docOf(id);
  if (d && d.id !== S.act) {
    S.last = S.act;
    S.act = d.id;
  }
  if (d && (S.pick !== d.path || S.lit)) {
    S.pick = d.path;
    S.lit = null;
    S.only = null;
    S.litName = '';
    paint();
    drawInfo();
    drawBars();
    if (S.auto) frameMap();
    else reveal(d.path);
  }
  if (d) {
    drawCode();
    drawTitles();
    keepPanes();
    follow();
  }
  if (narrow()) {
    placePanes();
    drawTabs();
  }
  markFocus();
}

export function focusPane(id) {
  if (!Tiles.has(S.tree, id) || (S.full && S.full !== id)) id = S.full || Tiles.leaves(S.tree)[0];
  if (!id) return;
  setFocus(id);
  const b = bodyOf(id);
  if (b && !b.contains(document.activeElement)) b.focus({ preventScroll: true });
}

export function showPane(id) {
  if (WITH[PANE] !== id && elsewhere(id, { do: 'show', pane: id })) return;
  const bare = !S.tree;
  if (S.full && S.full !== id) S.full = null;
  S.off.delete(id);
  syncPanes();
  drawCodes();
  drawTitles();
  if (id === 'code') for (const d of S.docs) asDoc(d, () => drawInside(true));
  focusPane(id);
  if (bare) {
    S.auto = true;
    frameMap();
  }
}

export function closePane(id) {
  if (SOLO && id === PANE) return close();
  if (!Tiles.has(S.tree, id)) return;
  if (/^f\d/.test(id)) return closeFile(id);
  if (/^c\d/.test(id)) (S.pins.delete(docOf(id).id), S.off.add('code'));
  else S.off.add(id);
  syncPanes();
  drawCodes();
  drawTitles();
  focusPane(S.focus);
}

export function fullPane(id) {
  if (SOLO) return;
  S.full = S.full === id ? null : id;
  placePanes();
  drawTitles();
  focusPane(id);
}

export function listenToSizes() {
  new ResizeObserver(() => {
    if (P) placePanes();
  }).observe($('main'));
  addEventListener('resize', () => {
    if (P && !SOLO) fitBar();
  });
  document.fonts?.ready.then(() => {
    if (P && !SOLO) fitBar();
  });
}
