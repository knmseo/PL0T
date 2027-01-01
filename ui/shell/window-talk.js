/* What PL0T's windows tell each other, and what each does when it hears it. */
import { seeBlueprint } from '../panels/blueprint/show.js';
import { setMode } from '../panels/chat/chat.js';
import { addRef, askAbout, focusPrompt } from '../panels/chat/refs.js';
import { T, resetTalk } from '../panels/chat/state.js';
import { drawTalk } from '../panels/chat/talk.js';
import { openFile } from '../panels/file/files.js';
import { toChat } from '../panels/github/actions.js';
import { select } from '../panels/map/hand.js';
import { fit } from '../panels/map/map.js';
import { pickScreen, sendDesign } from '../panels/preview/design.js';
import { sayInChat } from '../panels/preview/frame.js';
import { prepAsk } from '../prep/ask.js';
import { firstAsk } from '../prep/boxes.js';
import { openFor } from '../prep/ideas.js';
import { drawPrep } from '../prep/prep.js';
import { seeTurn } from '../prep/space.js';
import { R } from '../prep/state.js';
import { $ } from '../shared/dom.js';
import { SOLO, bus } from '../shared/store.js';
import { findEngine, lang, useLang } from '../shared/text.js';
import { drawAll, drawBars } from './bars.js';
import { runCommand, setOwnKeys } from './commands.js';
import { here } from './home.js';
import { drawTitles, placePanes, showPane } from './pane-view.js';
import { P, S, files } from './state.js';
import { applyLook } from './themes.js';
import {
  OUT,
  PANE,
  PREP,
  adopt,
  comeBack,
  forgetLeft,
  post,
  quiet,
  still,
  takeLate,
  toAll,
} from './windows.js';

export const WITH = { git: 'diff', f1: 'code' }; // what may open beside it there

export const follow = () => {
  if (!still && P && (SOLO || OUT.size)) toAll({ do: 'at', pick: S.pick, open: S.open, fn: S.fn });
};

export const HEAR = {
  close: () => close(),
  main: () => {
    if (SOLO) close();
  }, // the main window opened again, or shows another project
  prepsee: (m) => {
    R.tab = m.tab;
    if (m.plan) R.plan = m.plan;
    if (m.step) R.more.add(m.step);
    if (m.v) R.v = m.v;
    if (m.region) R.region = m.region;
    drawPrep();
    if (m.region)
      $('prepPlan').querySelector(`[data-rgsec="${m.region}"]`)?.scrollIntoView({ block: 'nearest' });
    if (m.step)
      $('prepPlan')
        .querySelector(`[data-r="step"][data-id="${m.step}"]`)
        ?.scrollIntoView({ block: 'center' });
  },
  prepbox: (m) => {
    const pl = R.plane;
    if (!pl) return;
    if (pl.area.has(m.id)) pl.chooseArea(m.id);
    else pl.choose(openFor(m.id));
    pl.show(m.id, 200);
  },
  prepask: (m) => prepAsk(m.text || '', m.plan),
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
    window.PREFS[m.k] = m.v;
    if (m.k === 'look') {
      applyLook();
      if (P) placePanes();
    } else if (m.k === 'lang' && m.v !== lang) {
      useLang(m.v || 'en');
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
      setOwnKeys(m.v || {});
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
    addRef(m.r, m.pane);
  },
  askabout: (m) => askAbout(m.r),
  tochat: (m) => sayInChat(m.x),
  hubchat: (m) => toChat(...m.a),
  draw: (m) => sendDesign(m.x),
  see: () => {},
  blue: (m) => seeBlueprint(m.turn),
};

export function hearWindows() {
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
}
