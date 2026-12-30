/* Opens the list of projects, or the project that is already open. Then listens for saves and for news from Claude Code. */
import { hear, takeTalk } from '../panels/chat/hear.js';
import { T, resetTalk } from '../panels/chat/state.js';
import { drawTalk } from '../panels/chat/talk.js';
import { drawGit } from '../panels/git/git.js';
import { loadGit } from '../panels/git/state.js';
import { take } from '../panels/map/links.js';
import { D, drawDesign, heardDesign } from '../panels/preview/design.js';
import { PV, drawPreview } from '../panels/preview/preview.js';
import { drawPrep, hearPrep } from '../prep/prep.js';
import { R, loadPreps, openPrep, pageSession } from '../prep/state.js';
import { api } from '../shared/api.js';
import { $ } from '../shared/dom.js';
import { say } from '../shared/menu.js';
import { SOLO } from '../shared/store.js';
import { HAS, findEngine, setInstalled, w } from '../shared/text.js';
import { H, downloadNews, drawHome, here } from './home.js';
import { drawNew, lookForNews } from './news.js';
import { P } from './state.js';
import { applyLook } from './themes.js';
import { PREP, post, takeLate } from './windows.js';

async function load() {
  const r = await fetch('api/project' + location.search);
  if (!r.ok) throw Error(r.status);
  return r.json();
}

/* In PL0T's own window, web pages open in your normal browser, where you are signed in */
export const openPage = (url) => {
  if (window.WINDOW) api('link', { url }).catch(() => {});
  else window.open(url, '_blank', 'noopener');
};

/* Opening PL0T twice moves it to the new window. What you were typing comes along, also when it restarts after an update. */
const ME = Date.now() + '-' + Math.random().toString(36).slice(2);
export const leaveDraft = () => {
  if (P || R.on)
    try {
      localStorage.setItem(
        'typed',
        JSON.stringify({ in: here(), at: Date.now(), draft: T.draft, refs: T.refs, picks: T.picks }),
      );
    } catch {
      /* it stays behind */
    }
};

function takeDraft() {
  try {
    const d = JSON.parse(localStorage.getItem('typed'));
    if (!d || d.in !== here()) return;
    localStorage.removeItem('typed');
    if (Date.now() - d.at > 60000) return;
    Object.assign(T.draft, d.draft);
    T.refs = d.refs;
    T.picks = d.picks || {};
    resetTalk();
    if (P) {
      drawTalk();
      drawGit();
    }
  } catch {
    /* nothing was left */
  }
}

function movedAway() {
  if (SOLO) return close();
  leaveDraft();
  window.close();
  setTimeout(() => {
    document.body.innerHTML = `<p class="gone">${w('v_moved')}</p>`;
  }, 400);
}

export let restarting = false;

async function enterProject() {
  say(w('loading'), 60000);
  try {
    const [p, t] = await Promise.all([
      load(),
      fetch('api/talk' + location.search)
        .then((r) => r.json())
        .catch(() => ({})),
    ]);
    $('home').hidden = true;
    document.body.classList.remove('nohome');
    document.activeElement?.blur?.();
    takeTalk(t, p.root || p.name);
    take(p);
    loadGit();
    drawNew();
    $('note').classList.remove('on');
  } catch (e) {
    console.error(e.stack);
    say(w('failed') + ' ' + e.message, 60000);
  }
}

export function setRestarting(value) {
  restarting = value;
}

/* In the app's own window, links open in your browser */
function linksOutside(e) {
  const a = window.WINDOW && e.target.closest('a[target=_blank]');
  if (!a) return;
  e.preventDefault();
  openPage(a.href);
}

/* A window with one panel: it closes when there is nothing to show */
async function openSolo(open) {
  if (PREP) {
    if (!R.preps.some((p) => p.id === PREP.id)) return close();
    openPrep(PREP.id);
  } else {
    if (!open) return close();
    await enterProject();
  }
  post({ do: 'hello', panel: SOLO });
}

async function openMain(open) {
  const at = pageSession.get();
  if (open) await enterProject();
  else if (R.preps.some((p) => p.id === at)) openPrep(at);
  else drawHome();
  lookForNews();
  takeLate();
}

/* The app's own window says goodbye when it closes, so the app can stop too */
function onlyWindow() {
  if (!window.WINDOW) return;
  if (!SOLO) api('onlyMe', { me: ME }).catch(() => {});
  addEventListener('pagehide', () =>
    navigator.sendBeacon(
      'api/do/bye' + location.search,
      new Blob([JSON.stringify({ me: ME })], { type: 'application/json' }),
    ),
  );
  if (!SOLO && (P || R.on)) setTimeout(takeDraft, 500);
}

/* The project's files changed: read them again, and stay where you were */
async function readAgain() {
  if (!P) return;
  try {
    const next = await load();
    const keep = [...document.querySelectorAll('.pane>.body')].map((x) => [x, x.scrollTop]);
    if (next.root !== P.root) return location.reload();
    take(next);
    for (const [x, t] of keep) x.scrollTop = t;
  } catch {
    /* the next save tries again */
  }
}

/* What the app tells this page. The first three work without a project. */
const NEWS = {
  moved(m) {
    if (m.to === ME) return;
    line.close();
    movedAway();
  },
  signin: (m) => hear(m),
  download: (m) => downloadNews(m.download),
};
const PROJECT_NEWS = {
  files() {
    readAgain();
    loadGit();
  },
  git: () => loadGit(),
  preview(m) {
    PV.s = m.preview;
    drawPreview();
  },
  design: (m) => heardDesign(m.design),
};

function heard(e) {
  const m = JSON.parse(e.data);
  if (Object.hasOwn(NEWS, m.type)) NEWS[m.type](m);
  else if (/^prep/.test(m.type)) hearPrep(m);
  else if (P) (PROJECT_NEWS[m.type] || hear)(m);
}

// ---------- the line to the app ----------
let line = null;
let there = true;
let lost = [];

/* A short gap is normal, for example after sleep. Only say it stopped when it really doesn't come back. */
async function back() {
  lost.forEach(clearTimeout);
  lost = [];
  if (there) return;
  if (restarting) return location.reload();
  there = true;
  $('note').classList.remove('on');
  await loadPreps();
  drawPrep();
  if (!P) return;
  try {
    takeTalk(await (await fetch('api/talk' + location.search)).json(), P.root);
  } catch {
    /* keep what is shown */
  }
  PV.asked = D.asked = false;
  PV.s = D.d = null;
  drawPreview();
  drawDesign();
  readAgain();
}

function gone() {
  if (there) {
    there = false;
    if (restarting) say(w('v_restarting'), 600000);
    else
      lost = [
        setTimeout(() => say(w('reconnecting'), 600000), 2500),
        setTimeout(() => say(w(window.WINDOW ? 'lostWindow' : 'lost'), 600000), 12000),
      ];
  }
  if (line.readyState === 2) setTimeout(listen, 1500);
}

function listen() {
  line = new EventSource(`api/events${location.search}&me=${ME}`);
  line.onmessage = heard;
  line.onopen = back;
  line.onerror = gone;
}

export async function start() {
  applyLook();
  document.addEventListener('click', linksOutside, true);
  let h;
  try {
    h = await (await fetch('api/home' + location.search)).json();
  } catch (e) {
    return say(w('failed') + ' ' + e.message, 60000);
  }
  H.list = h.list;
  setInstalled(h.has || HAS);
  findEngine();
  await loadPreps();
  await (SOLO ? openSolo : openMain)(h.open);
  onlyWindow();
  listen();
}
