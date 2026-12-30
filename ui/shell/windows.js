/* Any panel can move to a window of its own, for a second screen: also Prep's open space (prep:project:space) or its plan (prep:project:plan). It's the same app showing one panel (?panel=...), and closing it brings the panel back.
   A panel is only ever in one place. The windows tell each other what you pick, open and type through a channel that only PL0T's own pages can hear. */
import { keepMemo } from '../prep/memos.js';
import { BP } from '../panels/blueprint/show.js';
import { T } from '../panels/chat/state.js';
import { codeDoc } from '../panels/file/code.js';
import { closeFile, drawTabs, openFile } from '../panels/file/files.js';
import { setShutFolders, setSpots, shutFolders, spots } from '../panels/map/links.js';
import { D } from '../panels/preview/design.js';
import { FR } from '../panels/preview/frame.js';
import { PV } from '../panels/preview/preview.js';
import { drawPrep } from '../prep/prep.js';
import { focusSpace } from '../prep/space.js';
import { R, keepPrep } from '../prep/state.js';
import { $ } from '../shared/dom.js';
import { openMenu, say } from '../shared/menu.js';
import { SOLO, bus, store } from '../shared/store.js';
import { w } from '../shared/text.js';
import { drawAll } from './bars.js';
import { keyText } from './commands.js';
import { here } from './home.js';
import { closePane, frameMap, fullPane, placePanes, placed } from './pane-view.js';
import { keepPanes, narrow, syncPanes } from './panes.js';
import { FIXED, P, S, docOf, files } from './state.js';
import { Tiles } from './tiles.js';

export const OUT = new Map(); // in the main window: what is in a window of its own -> { win }
export const PANE = !SOLO ? null : /^file:/.test(SOLO) ? 'f1' : /^code:/.test(SOLO) ? 'code' : SOLO; // in such a window: its panel

const whatOf = (id) => {
  const d = id === 'code' ? codeDoc() : docOf(id);
  return /^f\d/.test(id) ? 'file:' + d?.path : /^c(\d|ode)/.test(id) ? 'code:' + d?.path : id;
};
export const post = (m) => {
  try {
    bus?.postMessage({ root: here(), ...m });
  } catch {
    /* something that can't be copied */
  }
};
export const toAll = (m) => post({ ...m, all: true });

/* true when the panel is in another window; the message goes there and that window comes to the front */
export function elsewhere(pane, m) {
  if (SOLO) {
    if (pane === PANE || Tiles.has(S.tree, pane)) return false;
    post({ to: pane, ...m });
    try {
      opener?.focus();
    } catch {
      /* it stays behind */
    }
    return true;
  }
  const o = OUT.get(pane);
  if (!o) return false;
  post({ to: pane, ...m });
  try {
    o.win?.focus();
  } catch {
    /* it stays behind */
  }
  return true;
}

function openOut(what, b) {
  const q = new URLSearchParams(location.search);
  q.set('panel', what);
  const wide = Math.round(Math.max(420, Math.min(b.w, screen.availWidth - 80)));
  const high = Math.round(Math.max(360, Math.min(b.h, screen.availHeight - 80)));
  const win = open(
    '/?' + q,
    'pl0t-' + what.replace(/\W/g, '_'),
    `popup,width=${wide},height=${high},left=${Math.round(screenX + b.x + 40)},top=${Math.round(screenY + b.y + 60)}`,
  );
  if (!win) {
    say(w('w_blocked'), 6000);
    return false;
  }
  OUT.set(what, { win, state: gather() });
  return true;
}

export function popOut(id) {
  if (
    SOLO ||
    !Tiles.has(S.tree, id) ||
    !openOut(whatOf(id), placed.panes[id] || { x: 0, y: 0, w: 700, h: 600 })
  )
    return;
  S.full = null;
  if (/^f\d/.test(id)) closeFile(id);
  else closePane(id);
  keepPanes();
  drawTabs();
}

/* In Prep: part is 'space' or 'plan'. One of the two always stays here. */
export const PREP = SOLO?.startsWith('prep:') ? { id: SOLO.split(':')[1], part: SOLO.split(':')[2] } : null;
export const prepWhat = (part, id = R.id) => `prep:${id}:${part}`;

export function popPrep(part) {
  const r = $(part === 'plan' ? 'prepPlan' : 'prepSpace')?.getBoundingClientRect();
  if (
    SOLO ||
    keepMemo() ||
    !r?.width ||
    OUT.has(prepWhat(part === 'plan' ? 'space' : 'plan')) ||
    !openOut(prepWhat(part), { x: r.x, y: r.y, w: r.width, h: r.height })
  )
    return;
  R.edit = null;
  if (part === 'space') R.blanks = [];
  drawPrep();
  focusSpace();
}

// ---------- what a panel takes along ----------
const gather = () => ({
  draft: T.draft,
  refs: T.refs,
  picks: T.picks,
  chat: T.chat,
  post: T.post,
  writing: T.writing,
  mode: S.mode,
  pick: S.pick,
  at: PV.at,
  screen: D.screen,
  turn: BP.turn,
  blanks: R.blanks,
  queue: T.queue,
  held: T.held,
});

/* The drafts that belong to this panel come from the other window, the rest stays */
function takeDrafts(draft, mine) {
  for (const k of Object.keys(T.draft)) if (mine(k)) delete T.draft[k];
  for (const [k, v] of Object.entries(draft)) if (mine(k)) T.draft[k] = v;
}

const forget = (what) => {
  for (const e of document.querySelectorAll(what)) e.last = null;
};

/* What each panel takes over from the window it was in */
const TAKES = {
  chat(x) {
    takeDrafts(x.draft, (k) => !ASKING.test(k));
    T.refs.chat = x.refs.chat;
    T.picks = x.picks;
    T.chat = x.chat;
    T.queue = x.queue || [];
    T.held = !!x.held;
    S.mode = x.mode;
  },
  ask(x) {
    takeDrafts(x.draft, (k) => ASKING.test(k));
    T.refs.ask = x.refs.ask;
    T.post = x.post;
    T.writing = x.writing;
  },
  preview(x) {
    PV.at = x.at;
    if (FR.preview) FR.preview.src = '';
  },
  blueprint(x) {
    T.chat = x.chat;
    BP.turn = x.turn;
  },
  map() {
    setShutFolders(new Set(store.get('closed:' + here(), [...shutFolders])));
    setSpots(new Map(Object.entries(store.get('spots:' + here(), Object.fromEntries(spots)))));
  },
};
const ASKING = /^(title$|body$|findpost$|reply:)/;

function adoptPrep(part, x) {
  takeDrafts(x.draft, (k) => (part === 'plan' ? k.startsWith('note:') : /^(prep|answer):/.test(k)));
  Object.assign(T.picks, x.picks);
  if (part === 'space') R.blanks = x.blanks || [];
  forget('#prep :is(.r3,.scroll,.pbb,.pbf)');
}

export function adopt(what, x) {
  if (!x) return;
  if (what.startsWith('prep:')) return adoptPrep(what.split(':')[2], x);
  if (Object.hasOwn(TAKES, what)) TAKES[what](x);
  D.screen = x.screen;
  if (SOLO && x.pick && (files.has(x.pick) || x.pick.endsWith('/'))) S.pick = x.pick;
  forget('.pane .t4,.pane .scroll,.pane .t1');
}

export function comeBack(what) {
  const o = OUT.get(what);
  if (!o) return;
  OUT.delete(what);
  if (what.startsWith('prep:')) {
    drawPrep();
    return keepPrep();
  }
  if (/^file:/.test(what)) {
    quiet(() => openFile(what.slice(5)));
    return;
  }
  if (/^code:/.test(what)) {
    if (!S.docs.length && files.has(what.slice(5))) openFile(what.slice(5));
    S.off.delete('code');
    syncPanes();
    drawAll();
    return;
  }
  S.off.delete(what);
  const bare = !S.tree;
  syncPanes();
  drawAll();
  if (bare) {
    S.auto = true;
    frameMap();
  }
}

/* Panels that a layout brought into the main window leave their own window */
export function onlyHere() {
  if (SOLO || !OUT.size) return;
  for (const id of Tiles.leaves(S.tree)) {
    const x = whatOf(id);
    if (OUT.has(x)) {
      OUT.delete(x);
      post({ to: x, do: 'close' });
    }
  }
}

// ---------- what you pick in one window shows in the others ----------
export let still = false;
export const quiet = (f) => {
  const was = still;
  still = true;
  try {
    return f();
  } finally {
    still = was;
  }
};

/* When the main window starts over, the others close, maybe before it listens again. So each leaves what was typed in the browser's storage, and the main window picks it up. */
const LEFT = 'out:';
const leave = (m) => {
  try {
    localStorage.setItem(LEFT + m.panel, JSON.stringify({ ...m, when: Date.now() }));
  } catch {
    /* it's still sent */
  }
};
export const forgetLeft = (panel) => {
  try {
    localStorage.removeItem(LEFT + panel);
  } catch {
    /* nothing there */
  }
};

export function takeLate() {
  if (SOLO || (!P && !R.on)) return;
  let any = false;
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(LEFT)) continue;
      const m = JSON.parse(localStorage.getItem(k));
      if (Date.now() - m.when > 120000) localStorage.removeItem(k);
      else if (m.root === here() && !OUT.has(m.panel)) {
        localStorage.removeItem(k);
        adopt(m.panel, m.state);
        any = true;
      }
    }
  } catch {
    /* nothing readable */
  }
  if (any) {
    if (P) drawAll();
    else {
      drawPrep();
      keepPrep();
    }
  }
}

export function soloPanes() {
  // a window with one panel
  S.off = new Set(FIXED);
  const path = SOLO.replace(/^(file|code):/, '');
  if (PANE === 'f1' || PANE === 'code') {
    if (!files.has(path)) return close();
    S.docs = [{ id: 'f1', path, fn: null, mark: null, shown: new Set(), q: '', top: 0, back: [] }];
    S.act = 'f1';
    S.pick = path;
    if (PANE === 'code') S.off.delete('code');
  } else if (FIXED.includes(PANE)) S.off.delete(PANE);
  else return close();
  syncPanes();
  S.focus = PANE;
  if (PANE === 'code') S.full = 'code';
  placePanes();
}

export const ELSE = new Set(['projects', 'layout']); // these belong to the main window

export function listenToWindows() {
  if (SOLO) {
    document.body.classList.add('solo');
    addEventListener('pagehide', () => {
      if (!P && !R.on) return;
      const m = { do: 'bye', panel: SOLO, state: gather() };
      leave({ root: here(), ...m });
      post(m);
    });
  } else {
    if (bus) bus.postMessage({ do: 'main' });
    setInterval(() => {
      for (const [k, o] of OUT)
        if (o.win?.closed && !o.late) {
          o.late = true;
          setTimeout(() => {
            if (OUT.get(k) === o) {
              adopt(k, o.state);
              comeBack(k);
            }
          }, 700);
        }
    }, 1500);
    addEventListener('pagehide', () => {
      if (OUT.size) bus?.postMessage({ do: 'main' });
    });
  } // in case a window ended without saying so
  $('main').addEventListener('contextmenu', (e) => {
    const b = e.target.closest('.tbar');
    if (!b) return;
    e.preventDefault();
    const id = b.closest('.pane').dataset.pane;
    openMenu(
      e.clientX,
      e.clientY,
      SOLO
        ? [['w_back', () => closePane(id)]]
        : [
            ['w_out', narrow() ? null : () => popOut(id), keyText('popout')],
            [S.full === id ? 'unfull' : 'full', () => fullPane(id), keyText('full')],
            [/^f\d/.test(id) ? 'closeFile' : 'closePane', () => closePane(id), keyText('close')],
          ],
    );
  });
}
