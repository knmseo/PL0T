'use strict';

/* Any panel can move to a window of its own, for a second screen: also Prep's open space (prep:project:space) or its plan (prep:project:plan). It's the same app showing one panel (?panel=...), and closing it brings the panel back.
   A panel is only ever in one place. The windows tell each other what you pick, open and type through a channel that only PL0T's own pages can hear. */
const OUT = new Map(); // in the main window: what is in a window of its own -> { win }
const PANE = !SOLO ? null : /^file:/.test(SOLO) ? 'f1' : /^code:/.test(SOLO) ? 'code' : SOLO; // in such a window: its panel
const WITH = { git: 'diff', f1: 'code' }; // what may open beside it there
const whatOf = (id) => {
  const d = id === 'code' ? codeDoc() : docOf(id);
  return /^f\d/.test(id) ? 'file:' + d?.path : /^c(\d|ode)/.test(id) ? 'code:' + d?.path : id;
};
const post = (m) => {
  try {
    bus?.postMessage({ root: here(), ...m });
  } catch {
    /* something that can't be copied */
  }
};
const toAll = (m) => post({ ...m, all: true });

/* true when the panel is in another window; the message goes there and that window comes to the front */
function elsewhere(pane, m) {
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

function popOut(id) {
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
const PREP = SOLO?.startsWith('prep:') ? { id: SOLO.split(':')[1], part: SOLO.split(':')[2] } : null;
const prepWhat = (part, id = R.id) => `prep:${id}:${part}`;

function popPrep(part) {
  const r = $(part === 'plan' ? 'prepPlan' : 'prepSpace')?.getBoundingClientRect();
  if (
    SOLO ||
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
});

function adopt(what, x) {
  if (!x) return;
  if (what.startsWith('prep:')) {
    const k = what.split(':')[2];
    const mine = (y) => (k === 'plan' ? y.startsWith('note:') : /^(prep|answer):/.test(y));
    for (const y of Object.keys(T.draft)) if (mine(y)) delete T.draft[y];
    for (const [y, v] of Object.entries(x.draft)) if (mine(y)) T.draft[y] = v;
    Object.assign(T.picks, x.picks);
    if (k === 'space') R.blanks = x.blanks || [];
    for (const e of document.querySelectorAll('#prep :is(.r3,.scroll,.pbb,.pbf)')) e.last = null;
    return;
  }
  if (what === 'chat' || what === 'ask') {
    const mine = (k) => (what === 'ask') === /^(title$|body$|findpost$|reply:)/.test(k);
    for (const k of Object.keys(T.draft)) if (mine(k)) delete T.draft[k];
    for (const [k, v] of Object.entries(x.draft)) if (mine(k)) T.draft[k] = v;
    T.refs[what] = x.refs[what];
  }
  if (what === 'chat') {
    T.picks = x.picks;
    T.chat = x.chat;
    S.mode = x.mode;
  } else if (what === 'ask') {
    T.post = x.post;
    T.writing = x.writing;
  } else if (what === 'preview') {
    PV.at = x.at;
  } else if (what === 'blueprint') {
    T.chat = x.chat;
    BP.turn = x.turn;
  }
  if (what === 'map') {
    closed = new Set(store.get('closed:' + here(), [...closed]));
    spots = new Map(Object.entries(store.get('spots:' + here(), Object.fromEntries(spots))));
  }
  D.screen = x.screen;
  if (SOLO && x.pick && (files.has(x.pick) || x.pick.endsWith('/'))) S.pick = x.pick;
  for (const e of document.querySelectorAll('.pane .t4,.pane .scroll,.pane .t1')) e.last = null;
  if (what === 'preview' && FR.preview) FR.preview.src = '';
}

function comeBack(what) {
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
function onlyHere() {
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
let still = false;
const quiet = (f) => {
  const was = still;
  still = true;
  try {
    return f();
  } finally {
    still = was;
  }
};
const follow = () => {
  if (!still && P && (SOLO || OUT.size)) toAll({ do: 'at', pick: S.pick, open: S.open, fn: S.fn });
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
const forgetLeft = (panel) => {
  try {
    localStorage.removeItem(LEFT + panel);
  } catch {
    /* nothing there */
  }
};

function takeLate() {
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

const HEAR = {
  close: () => close(),
  main: () => {
    if (SOLO) close();
  }, // the main window opened again, or shows another project
  prepsee: (m) => {
    R.tab = m.tab;
    if (m.v) R.v = m.v;
    if (m.region) R.region = m.region;
    drawPrep();
    if (m.region)
      $('prepPlan').querySelector(`[data-rgsec="${m.region}"]`)?.scrollIntoView({ block: 'nearest' });
  },
  prepbox: (m) => {
    const pl = R.plane;
    if (!pl) return;
    if (pl.area.has(m.id)) pl.chooseArea(m.id);
    else pl.choose(m.id);
    pl.show(m.id, 200);
  },
  prepask: (m) => prepAsk(m.text || ''),
  prepturn: (m) => seeTurn(m.id),
  hello: (m) => {
    if (SOLO) return;
    const o = OUT.get(m.panel);
    if (!o) return post({ to: m.panel, do: 'close' });
    forgetLeft(m.panel);
    post({ to: m.panel, do: 'state', state: o.state });
  },
  state: (m) => {
    quiet(() => {
      adopt(SOLO, m.state);
      drawAll();
      if (PREP) return firstAsk();
      if (S.auto) fit();
      if (PANE === 'chat' || PANE === 'ask') focusPrompt(PANE);
    });
  },
  bye: (m) => {
    if (SOLO) return;
    const o = m.root === here() && OUT.get(m.panel);
    if (!o) return takeLate();
    o.state = m.state;
    setTimeout(() => {
      if (OUT.get(m.panel) === o && (!o.win || o.win.closed)) {
        forgetLeft(m.panel);
        adopt(m.panel, m.state);
        comeBack(m.panel);
      }
    }, 400);
  }, // still open means it was only reloaded
  at: (m) => {
    if (!P) return;
    quiet(() => {
      if (PANE === 'code' && m.open && m.open !== S.open && files.has(m.open)) {
        openFile(m.open, m.fn, null, true);
        S.full = 'code';
        placePanes();
        return;
      }
      if (m.pick !== S.pick && (!m.pick || m.pick.endsWith('/') || files.has(m.pick)))
        select(m.pick || null, !!SOLO && PANE !== 'map');
    });
  },
  pref: (m) => {
    if (!window.PREFS) return;
    window.PREFS[m.k] = m.v;
    if (m.k === 'look') {
      applyLook();
      if (P) placePanes();
    } else if (m.k === 'lang' && m.v !== lang) {
      lang = m.v || 'en';
      for (const b of document.querySelectorAll('.codeBody')) b.file = null;
      resetTalk();
      drawAll();
    } else if (m.k === 'agent') {
      findEngine();
      if (P || R.on) {
        resetTalk();
        drawAll();
      }
    } else if (m.k === 'keys') {
      ownKeys = m.v || {};
      if (P) {
        drawBars();
        drawTitles();
      }
    }
  },
  chat: (m) => {
    T.chat = m.id;
    drawTalk();
    drawTitles();
  },
  screen: (m) => pickScreen(m.id, false),
  show: (m) => showPane(m.pane),
  open: (m) => openFile(m.path, m.fn, m.line),
  run: (m) => runCommand(m.id),
  mode: (m) => setMode(m.m),
  prompt: (m) => focusPrompt(m.pane),
  ref: (m) => {
    S.into = m.pane;
    addRef(m.r);
  },
  askabout: (m) => askAbout(m.r),
  tochat: (m) => sayInChat(m.x),
  hubchat: (m) => toChat(...m.a),
  draw: (m) => sendDesign(m.x),
  see: () => {},
  blue: (m) => seeBlueprint(m.turn),
};
/* A message is for the window that has the panel. The main window has every panel that isn't in a window of its own. */
if (bus)
  bus.onmessage = ({ data: m }) => {
    if (!m || !Object.hasOwn(HEAR, m.do)) return;
    if (m.do === 'main') return HEAR.main();
    if (m.do !== 'pref' && m.do !== 'bye' && m.root !== here()) return;
    if (
      m.all ||
      m.do === 'pref' ||
      m.do === 'hello' ||
      m.do === 'bye' ||
      (SOLO ? m.to === SOLO || m.to === PANE : !OUT.has(m.to))
    )
      HEAR[m.do](m);
  };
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

function soloPanes() {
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

const ELSE = new Set(['projects', 'layout']); // these belong to the main window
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
