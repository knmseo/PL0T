/* Opening and closing files, and the tabs. */
import { $ } from '../../shared/dom.js';
import { hideMenu } from '../../shared/menu.js';
import { SOLO } from '../../shared/store.js';
import { w } from '../../shared/text.js';
import { drawAll, drawBars } from '../../shell/bars.js';
import { keyText } from '../../shell/commands.js';
import { hideFinder } from '../../shell/finder.js';
import { drawTitles, focusPane, frameMap, placePanes, placed } from '../../shell/pane-view.js';
import { narrow, syncPanes } from '../../shell/panes.js';
import { FIXED, S, bodyOf, doc, docOf, files } from '../../shell/state.js';
import { Tiles } from '../../shell/tiles.js';
import { follow } from '../../shell/window-talk.js';
import { OUT, PANE, elsewhere, post, still } from '../../shell/windows.js';
import { select } from '../map/hand.js';
import { reveal } from '../map/map.js';
import { toLine } from './code.js';
import { drawInside } from './inside.js';

/* here: true follows a link inside the same pane. Otherwise the file gets its own pane, or the one it already has. */
export function openFile(path, fn = null, line = null, here = false) {
  if (!files.has(path)) return;
  if (SOLO && !still && !(here && /^(f1|code)$/.test(PANE)) && !(PANE === 'f1' && path === S.open)) {
    post({ to: 'main', do: 'open', path, fn, line });
    opener?.focus();
    return;
  } // files open in the main window
  if (!SOLO && !here && elsewhere('file:' + path, { do: 'open', path, fn, line })) return;
  const f = files.get(path);
  const have = !here && S.docs.find((d) => d.path === path);
  const blank = () => ({ path, fn: null, mark: null, shown: new Set(), q: '', top: 0 });
  if (have) S.act = have.id;
  else if (here && doc()) {
    const d = doc();
    if (here !== 'back') d.back.push({ path: d.path, fn: d.fn, shown: d.shown, top: bodyOf(d.id).scrollTop });
    if (d.path !== path) Object.assign(d, blank());
  } else {
    let n = 1;
    while (S.docs.some((d) => d.id === 'f' + n)) n++;
    S.last = S.act;
    S.docs.push({ id: 'f' + n, back: [], ...blank() });
    S.act = 'f' + n;
  }
  S.pick = path;
  S.lit = null;
  S.litName = '';
  S.focus = S.act;
  if (fn != null || !have) S.fn = fn;
  if (S.full && S.full !== S.act) S.full = null;
  if (fn != null)
    for (let x = f.funcs.find((k) => k.id === fn); x; x = f.funcs.find((k) => k.id === x.parent))
      S.shown.add(x.id);
  else if (!have && !S.shown.size) {
    const big = f.funcs.filter((x) => x.parent == null);
    if (big.length === 1) S.shown.add(big[0].id);
  }
  syncPanes();
  drawAll();
  if (S.auto) frameMap();
  else reveal(path);
  const box = bodyOf(S.act);
  if (!have) box.scrollTop = 0;
  if (fn != null) {
    const x = f.funcs.find((k) => k.id === fn);
    const el = box.querySelector(`.fn[data-id="${fn}"]`);
    if (el) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 14;
    toLine(line || x.line);
  } else if (line) toLine(line);
  focusPane(S.act);
  follow();
}

export function goBack() {
  if (!$('finder').hidden) return hideFinder();
  if (!$('menu').hidden) return hideMenu();
  const d = docOf(S.focus) && S.focus !== 'info' ? docOf(S.focus) : S.focus === 'code' ? doc() : null;
  if (d) {
    S.act = d.id;
    const b = d.back.pop();
    if (b && files.has(b.path)) {
      openFile(b.path, b.fn, null, 'back');
      d.shown = b.shown;
      drawInside();
      bodyOf(d.id).scrollTop = b.top;
    } else focusPane('map');
  } else if (S.focus === 'info') focusPane('map');
  else if (S.pick || S.lit) {
    S.litName = '';
    select(null);
    drawBars();
  }
}

export function closeFile(id) {
  const i = S.docs.findIndex((d) => d.id === id);
  if (i < 0) return;
  S.docs.splice(i, 1);
  S.pins.delete(id);
  if (S.act === id) S.act = (S.docs.find((d) => d.id === S.last) || S.docs[S.docs.length - 1])?.id ?? null;
  if (S.full && !S.docs.some((d) => S.full === d.id)) S.full = null;
  if (doc()) {
    S.pick = S.open;
    S.focus = S.act;
  } else S.focus = 'map';
  syncPanes();
  drawAll();
  if (S.auto) frameMap();
  else if (S.pick) reveal(S.pick);
  focusPane(S.focus);
}

/* The panes you can switch on and off, at the top. A bracket means it's open. */
export function drawTabs() {
  $('panes').innerHTML = FIXED.filter(
    (id) => (id !== 'diff' || Tiles.has(S.tree, 'diff')) && (id !== 'code' || S.docs.length),
  )
    .map((id) => {
      const code = id === 'code';
      const on =
        OUT.has(id) || narrow()
          ? !!placed.panes[id]
          : code
            ? Tiles.has(S.tree, 'code') || S.pins.size > 0
            : Tiles.has(S.tree, id);
      const none = code && !S.docs.length;
      const k = keyText('pane_' + id);
      return `<button data-tab="${id}" aria-pressed="${on}"${none ? ' disabled' : ''} title="${none ? w('p_code') + ', ' + w('needFile') : w('why_p_' + id) + (k ? ` (${k})` : '')}">${w('p_' + id)}</button>`;
    })
    .join('');
}

export const refilter = (el, at) => {
  S.act = el.closest('.pane').dataset.pane;
  S.q = el.value;
  drawInside(true);
  const n = bodyOf(S.act).querySelector('.fq');
  n.focus();
  n.setSelectionRange(at, at);
};

export function goFile(n) {
  const d = S.docs[n - 1];
  if (!d) return;
  if (S.full) {
    S.full = d.id;
    placePanes();
    drawTitles();
  }
  focusPane(d.id);
}
