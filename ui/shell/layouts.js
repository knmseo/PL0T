/* Panel layouts: using one, keeping your own, and going on where you left off. */
import { loadGit } from '../panels/git/state.js';
import { level, setLevel } from '../panels/map/links.js';
import { fit } from '../panels/map/map.js';
import { $, esc } from '../shared/dom.js';
import { hideMenu, openMenu, say } from '../shared/menu.js';
import { askFor } from '../shared/parts.js';
import { store } from '../shared/store.js';
import { base, dirOf, w } from '../shared/text.js';
import { K, SKETCH, keepSketch, sketchOf, turn } from './arrange.js';
import { drawAll } from './bars.js';
import { keyText } from './commands.js';
import { here, projectMenu } from './home.js';
import { focusPane, frameMap } from './pane-view.js';
import { restorePanes, syncPanes } from './panes.js';
import { FIXED, S } from './state.js';
import { Tiles } from './tiles.js';

export const named = () => store.get('layouts').filter((l) => l && l.name && Tiles.valid(l.tree, SKETCH));
export const paneNames = (tree) =>
  Tiles.leaves(tree)
    .filter((x) => SKETCH.includes(x))
    .map((x) => w('p_' + x))
    .join(', ');

// ---------- opening, closing and saving ----------
export function useLayout(tree, code = false) {
  let t = turn(tree);
  const was = {};
  const take = (id) => {
    const x = Tiles.remove(t, id);
    t = x.tree;
    return x.was;
  };
  if (Tiles.has(t, 'code')) {
    was.code = take('code');
    code = true;
  }
  if (Tiles.has(t, 'file')) was.file = take('file');
  if (!t) return;
  Object.assign(S, {
    full: null,
    docs: [],
    act: null,
    last: null,
    was: Object.fromEntries(Object.entries(was).filter((x) => x[1])),
    auto: true,
    tree: t,
    off: new Set(FIXED.filter((id) => !Tiles.has(t, id) && !(id === 'code' && code))),
  });
  S.pins.clear();
  if (K.tree !== tree) K.from = '';
  K.tree = tree;
  K.root = null;
  keepSketch(null);
  syncPanes();
  drawAll();
  frameMap();
  focusPane(Tiles.has(t, 'chat') ? 'chat' : Tiles.leaves(S.tree)[0]);
  if (Tiles.has(t, 'git')) loadGit();
}

export function carryOnLayout() {
  const k = S.saved;
  if (!k?.tree) return;
  K.root = null;
  keepSketch(null);
  restorePanes(k);
  drawAll();
  frameMap();
  focusPane(S.focus);
}

export function closeAll() {
  S.saved = store.get('tiles:' + here());
  K.root = null;
  Object.assign(S, { full: null, docs: [], act: null, last: null, tree: null, off: new Set(FIXED) });
  S.pins.clear();
  document.activeElement?.blur?.();
  syncPanes();
  drawAll();
}

export async function saveTree(tree, name = '') {
  const v = await askFor(w('y_save'), [{ hint: w('y_hint'), value: name }], w('g_save'));
  if (!v) return '';
  const n = v[0].trim().slice(0, 60);
  const l = named();
  const i = l.findIndex((x) => x.name === n);
  if (!n) return '';
  if (i < 0) l.push({ name: n, tree });
  else l[i] = { name: n, tree };
  store.set('layouts', l);
  say(`${w('y_saved')}: ${n}`);
  return n;
}

const saveLayout = () => {
  const t = sketchOf({ tree: S.tree, was: S.was, off: [...S.off] });
  if (t) saveTree(t);
};

// ---------- the Layout menu ----------
export function layoutMenu() {
  const r = $('bPanes').getBoundingClientRect();
  const open = !!S.tree;
  const mine = named();
  const items = [
    ...mine.map((l, i) => [
      '',
      () => useLayout(l.tree),
      '',
      `${esc(l.name)} <small>${esc(paneNames(l.tree))}</small>`,
    ]),
    ...(mine.length ? [null] : []),
    ['y_arrange', open ? closeAll : null],
    ['y_save', open ? saveLayout : null],
    null,
    ['c_less', level() > 0 ? () => setLevel(level() - 1) : null, keyText('less')],
    ['c_more', level() < 2 ? () => setLevel(level() + 1) : null, keyText('more')],
  ];
  if (S.docs.length)
    items.push(
      null,
      ...S.docs.map((d, i) => [
        '',
        () => focusPane(d.id),
        keyText('file_' + (i + 1)),
        `${d.id === S.act ? '&gt;' : '&nbsp;'} ${esc(base(d.path))} <small>${esc(dirOf(d.path))}</small>`,
      ]),
      [
        'closeFiles',
        () => {
          S.docs = [];
          S.pins.clear();
          S.act = null;
          S.full = null;
          S.focus = 'map';
          syncPanes();
          drawAll();
          if (S.auto) fit();
          focusPane('map');
        },
      ],
    );
  openMenu(r.left, r.bottom + 4, items);
}

export function listenToLayouts() {
  $('bPanes').onclick = (e) => {
    e.stopPropagation();
    $('menu').hidden ? layoutMenu() : hideMenu();
  };
  $('name').onclick = (e) => {
    e.stopPropagation();
    $('menu').hidden ? projectMenu() : hideMenu();
  };
}
