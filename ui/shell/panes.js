/* Which panels are open, and where a new one goes. The tree itself is in tiles.js. */
import { codeDoc } from '../panels/file/code.js';
import { drawTabs } from '../panels/file/files.js';
import { $ } from '../shared/dom.js';
import { SOLO, store } from '../shared/store.js';
import { drawAll } from './bars.js';
import { here, session } from './home.js';
import { focusPane, placePanes } from './pane-view.js';
import { FIXED, P, S, bodyOf, docOf, files } from './state.js';
import { Tiles } from './tiles.js';
import { OUT, onlyHere, soloPanes } from './windows.js';

// ---------- panes: tiled, never overlapping ----------
const HOME = {
  file: { by: ['map'], side: 'right', share: 0.5 },
  code: { by: ['info'], side: 'bottom', share: 0.62 },
  info: { by: ['map'], side: 'bottom', share: 0.42 },
  ask: { by: ['map'], side: 'bottom', share: 0.4 },
  map: { by: [], side: 'left' },
  chat: { by: [], side: 'right' },
};
export const narrow = () => innerWidth <= 600;
export const boxes = () => ({ x: 0, y: 0, w: $('main').clientWidth, h: $('main').clientHeight });

/* An empty screen isn't kept, so the last real one can be brought back */
export const keepPanes = () => {
  if (!S.tree || !P || SOLO) return;
  session.set(here());
  store.set('tiles:' + here(), {
    mode: S.mode,
    tree: S.tree,
    off: [...S.off],
    was: S.was,
    docs: S.docs.map((d) => ({ id: d.id, path: d.path })),
    pins: [...S.pins],
    act: S.act,
    out: [...OUT.keys()],
  });
};

export function restorePanes(k) {
  S.docs = (k.docs || [])
    .filter((d) => files.has(d.path) && /^f\d+$/.test(d.id))
    .map((d) => ({ ...d, fn: null, mark: null, shown: new Set(), q: '', top: 0, back: [] }));
  S.pins = new Set(k.pins);
  S.act = S.docs.some((d) => d.id === k.act) ? k.act : (S.docs[0]?.id ?? null);
  S.pick = S.open;
  const names = [...FIXED, ...(k.docs || []).flatMap((d) => [d.id, 'c' + String(d.id).slice(1)])];
  if (!k.tree || !Tiles.valid(k.tree, names)) return;
  Object.assign(S, {
    full: null,
    tree: k.tree,
    off: new Set([...(k.off || []), ...FIXED.filter((id) => id !== 'code' && !Tiles.has(k.tree, id))]),
    was: k.was || {},
  });
  for (const x of k.out || [])
    if (FIXED.includes(x)) S.off.delete(x);
    else if (/^file:/.test(x) && files.has(x.slice(5)) && !S.docs.some((d) => d.path === x.slice(5))) {
      let n = 1;
      while (S.docs.some((d) => d.id === 'f' + n)) n++;
      S.docs.push({
        id: 'f' + n,
        path: x.slice(5),
        fn: null,
        mark: null,
        shown: new Set(),
        q: '',
        top: 0,
        back: [],
      });
      S.act ??= 'f' + n;
    }
  syncPanes();
  S.focus = Tiles.has(S.tree, 'map') ? 'map' : Tiles.leaves(S.tree)[0];
}

/* A project opens without panels, on the page in arrange.js. After a page reload, or when PL0T moved to a new window, it carries on where it was. */
export function startPanes() {
  if (SOLO) return soloPanes();
  S.saved = store.get('tiles:' + here());
  if (S.saved?.mode === 'code') S.mode = 'code';
  S.off = new Set(FIXED);
  if (
    S.saved?.tree &&
    (session.get() === here() ||
      (window.WINDOW && session.get() === null) ||
      store.get('openWith') === 'last')
  )
    restorePanes(S.saved);
  else syncPanes();
}

/* Which panes should exist right now. Files each have one; Code exists while some open file has no pinned code of its own. */
const wantedPanes = () => [
  ...FIXED.filter((id) => id !== 'code' && !S.off.has(id)),
  ...S.docs.map((d) => d.id),
  ...(!S.off.has('code') && S.docs.some((d) => !S.pins.has(d.id)) ? ['code'] : []),
  ...S.docs.filter((d) => S.pins.has(d.id)).map((d) => 'c' + d.id.slice(1)),
];

/* Where a new pane goes: beside which one, on which side, and how much of the room it gets */
function spotFor(id) {
  const now = Tiles.place(S.tree, boxes()).panes;
  const was = S.was[id];
  const by = was?.by.flatMap((x) => (x === 'file' ? S.docs.map((d) => d.id) : [x])).filter((x) => now[x]);
  if (by?.length) return { ...was, by };
  if (/^f/.test(id)) return spotForFile(now);
  if (/^c\d/.test(id)) return { ...beside(now, 'f' + id.slice(1)), by: ['f' + id.slice(1)] };
  return SPOTS[id]?.(now) || HOME[id];
}

const longSide = (b) => (b.w > b.h ? 'right' : 'bottom');
const biggest = (now, but = []) =>
  Object.keys(now)
    .filter((x) => !but.includes(x))
    .sort((a, b) => now[b].w * now[b].h - now[a].w * now[a].h)[0];
const beside = (now, to, share = 0.5) => ({
  by: [to].filter((x) => now[x]),
  side: now[to] ? longSide(now[to]) : 'right',
  share,
});
/* Inquiries sit right under the map, so the two are one column */
const askUnderMap = ({ map, ask }) => !!map && !!ask && ask.x === map.x && ask.w === map.w;

/* Files go beside each other while there is room, and otherwise into the biggest pane */
function spotForFile(now) {
  const others = Object.keys(now).filter((x) => /^f/.test(x));
  if (!others.length) {
    if (S.was.file?.by.some((x) => now[x])) return S.was.file;
    if (!now[HOME.file.by[0]]) return { ...beside(now, biggest(now)), side: 'right' };
    return askUnderMap(now) ? { by: ['map', 'ask'], side: 'right', share: 0.5 } : beside(now, 'map');
  }
  const roomy = (x) => (now[x].w > now[x].h ? now[x].w >= 640 : now[x].h >= 420);
  const last = now[S.last] && /^f/.test(S.last) ? S.last : others.at(-1);
  const bigFile = biggest(Object.fromEntries(others.map((x) => [x, now[x]])));
  return beside(now, [last, bigFile].find(roomy) || biggest(now));
}

const withPage = (other) => (now) => beside(now, now[other] ? other : biggest(now, ['chat']) || 'chat', 0.55);
const withMap = (now) => (now.map && Object.keys(now).length === 1 ? beside(now, 'map') : null);
const SPOTS = {
  preview: withPage('design'),
  design: withPage('preview'),
  ask: withMap,
  info: withMap,
  blueprint: (now) => {
    const to = now.map ? 'map' : biggest(now);
    const spot = beside(now, to, 0.62);
    return now[to]?.h >= 620 ? { ...spot, side: 'bottom' } : spot;
  },
  git: (now) =>
    askUnderMap(now) && now.map.w >= 640
      ? { by: ['map', 'ask'], side: 'right', share: 0.52 }
      : beside(now, biggest(now)),
  diff: (now) => {
    const c = now.chat;
    const to = c && c.h >= 480 && c.w >= 380 ? 'chat' : biggest(now, ['git']) || 'git';
    const spot = { ...beside(now, to, 0.55), by: [to] };
    return to === 'chat' ? { ...spot, side: 'bottom' } : spot;
  },
  code: (now) => {
    const f = [S.act, ...S.docs.map((d) => d.id)].find((x) => now[x]);
    return f && beside(now, f);
  },
};

export function syncPanes() {
  const want = wantedPanes();
  const turnOf = (id) => (/^c(\d|ode)/.test(id) ? 0 : /^f\d/.test(id) ? 1 : 2); // code goes first, so a file remembers the place both had together
  for (const id of Tiles.leaves(S.tree).sort((a, b) => turnOf(a) - turnOf(b)))
    if (!want.includes(id)) {
      const x = Tiles.remove(S.tree, id);
      S.tree = x.tree;
      if (x.was)
        S.was[/^f\d/.test(id) ? 'file' : id] =
          id === 'code' ? { ...x.was, by: x.was.by.map((y) => (/^f\d/.test(y) ? 'file' : y)) } : x.was;
    }
  for (const id of want)
    if (!Tiles.has(S.tree, id)) {
      let at = spotFor(id);
      if (!at.by.some((x) => Tiles.has(S.tree, x))) at = { by: null, side: at.side, share: 0.45 };
      S.tree = Tiles.insert(S.tree, id, at.by, at.side, at.share);
    }
  for (const el of document.querySelectorAll('.pane'))
    if (/^[fc]\d/.test(el.dataset.pane) && !want.includes(el.dataset.pane)) el.remove();
  for (const id of want)
    if (!bodyOf(id)) {
      const el = document.createElement('section');
      el.className = 'pane';
      el.dataset.pane = id;
      el.innerHTML = `<div class="tbar"></div><div class="body ${id[0] === 'f' ? 'inside' : 'codeBody'}" tabindex="0"></div>`;
      $('bars').before(el);
    }
  if (S.full && !Tiles.has(S.tree, S.full)) S.full = null;
  if (!Tiles.has(S.tree, S.focus))
    S.focus = Tiles.has(S.tree, S.act) ? S.act : Tiles.leaves(S.tree)[0] || 'map';
  onlyHere();
  keepPanes();
  placePanes();
  drawTabs();
}

export function pinCode(id) {
  // from the shared Code pane to a pinned one, and back
  if (id === 'code') {
    const d = codeDoc();
    if (!d) return;
    const c = 'c' + d.id.slice(1);
    S.pins.add(d.id);
    S.tree = Tiles.swap(S.tree, 'code', c);
    S.focus = c;
  } else {
    const d = docOf(id);
    S.pins.delete(d.id);
    if (!Tiles.has(S.tree, 'code')) {
      S.tree = Tiles.swap(S.tree, id, 'code');
      S.off.delete('code');
      S.focus = 'code';
    }
  }
  syncPanes();
  drawAll();
  focusPane(S.focus);
}
