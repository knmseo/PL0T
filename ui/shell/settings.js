/* The settings window: sections on the left, one setting per row, changes apply right away. */
import { setEngine } from '../panels/chat/engines.js';
import { drawTalk } from '../panels/chat/talk.js';
import { G } from '../panels/git/state.js';
import { Q, loadHub } from '../panels/github/state.js';
import { setLevel } from '../panels/map/links.js';
import { drawPrep } from '../prep/prep.js';
import { focusSpace } from '../prep/space.js';
import { R } from '../prep/state.js';
import { api } from '../shared/api.js';
import { $ } from '../shared/dom.js';
import { hideMenu } from '../shared/menu.js';
import { store } from '../shared/store.js';
import { findEngine, setInstalled, w } from '../shared/text.js';
import { drawStart } from './arrange.js';
import { drawBars, setLang } from './bars.js';
import { act } from './clicks.js';
import { byId, keysOf, ownKeys, setKeys, setOwnKeys } from './commands.js';
import { hideFinder } from './finder.js';
import { drawHome, smallLogo } from './home.js';
import { drawNew, showNews } from './news.js';
import { drawTitles, focusPane, placePanes } from './pane-view.js';
import { PAGES, V, setTypingModel, typingModel } from './settings-pages.js';
import { leaveDraft, setRestarting } from './start.js';
import { P, S } from './state.js';
import { applyLook, lookPref } from './themes.js';

const SECTIONS = [
  ['general', 'look', 'keys'],
  ['accounts', 'agent', 'mapset'],
];
let section = 'general';
export let recording = null;
export let keyFind = '';
export let who = null;
export const signing = {};

export async function versionDo(what) {
  V.state = what === 'check' ? 'checking' : 'updating';
  drawSettings();
  if (what === 'update' && window.WINDOW) {
    setRestarting(true);
    leaveDraft();
  }
  const r = await api(what).catch((e) => ({ why: 'nofetch', said: e.message }));
  V.state = '';
  if (what === 'check') {
    V.now = r;
    drawNew();
  } else if (!r.ok) {
    setRestarting(false);
    V.now = { ...V.now, news: null, why: r.why, said: r.said };
  } else V.state = r.restarts ? 'restarting' : 'done';
  drawSettings();
}

export function drawSettings() {
  const el = $('settings');
  if (el.hidden) return;
  const old = el.querySelector('.page');
  const at = old?.scrollTop || 0;
  const a = document.activeElement;
  const k = el.contains(a) ? [...a.attributes].find((x) => x.name.startsWith('data-')) : null;
  const sel = a?.selectionStart;
  el.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="${w('settings')}"><nav>${smallLogo()}${SECTIONS.map((g, i) => `<div class="dim">${w(i ? 'setApp' : 'setYou')}</div>` + g.map((s) => `<button data-sec="${s}" class="${s === section ? 'on' : ''}"${s === section ? ' aria-current="page"' : ''}>${w('s_' + s)}</button>`).join('')).join('')}</nav><div class="page"><h1>${w('s_' + section)}</h1>${PAGES[section]()}</div><button class="x" data-closeset aria-label="${w('close')}">x</button></div>`;
  const page = el.querySelector('.page');
  if (old) page.scrollTop = at;
  if (k) {
    const f = el.querySelector(`[${k.name}="${CSS.escape(k.value)}"]`);
    f?.focus({ preventScroll: true });
    if (f?.matches('[type=search],[type=text]')) f.setSelectionRange(sel, sel);
  }
}

export function openSettings(s) {
  if (s) section = s;
  hideMenu();
  if (!$('finder').hidden) hideFinder();
  $('settings').hidden = false;
  drawSettings();
  $('settings').querySelector('nav .on').focus({ preventScroll: true });
  if (section === 'accounts' || (section === 'agent' && !who)) recheck();
}

export function closeSettings() {
  if ($('settings').hidden) return;
  recording = null;
  setTypingModel(false);
  $('settings').hidden = true;
  $('settings').innerHTML = '';
  if (P && S.tree) focusPane(S.focus);
  else if (P) drawStart();
  else if (R.on) focusSpace();
  else drawHome();
}

export const trapTab = (e) => {
  if (e.code !== 'Tab') return;
  const f = [...$('settings').querySelectorAll('button,input,select,a[href]')].filter((x) => !x.disabled);
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey ? i <= 0 : i === f.length - 1) {
    e.preventDefault();
    f[e.shiftKey ? f.length - 1 : 0].focus();
  }
};

async function recheck() {
  try {
    const r = await fetch('api/accounts' + location.search);
    who = await r.json();
    setInstalled({ claude: who.claude.installed, codex: !!who.codex?.installed });
    findEngine();
    drawTalk();
    if (R.on) drawPrep();
  } catch {
    who = null;
  }
  if (section === 'accounts' || (section === 'agent' && !document.activeElement?.matches('.mdl')))
    drawSettings();
}

export function signinNews(n) {
  if (n.done && n.who === 'github') {
    Q.s = null;
    if (P && G.tab === 'github') loadHub(true);
  }
  if (n.done) {
    signing[n.who] = { ...signing[n.who], ...n };
    recheck();
  } else signing[n.who] = n;
  drawSettings();
}

export function recordKey(e, combo) {
  e.preventDefault();
  e.stopPropagation();
  const k = combo.split('+').pop();
  if (/^(Control|Alt|Shift|Meta|OS)/.test(k)) return;
  const id = recording;
  recording = null;
  if (combo !== 'Escape' && k && !/^(Lang\d|KanaMode|Convert|NonConvert|CapsLock)$/.test(k))
    setKeys(id, [...new Set([...keysOf(id), combo])]);
  drawSettings();
}

export const setLook = (x) => {
  store.set('look', { ...lookPref(), ...x });
  applyLook();
};

export function listenToSettings() {
  $('settings').addEventListener('click', (e) => {
    if (e.target === $('settings')) return closeSettings();
    const t = e.target.closest('button');
    if (!t) return;
    const d = t.dataset;
    const has = (k) => k in d;
    e.stopPropagation();
    if (has('dense')) {
      setLevel(+d.dense);
      return drawSettings();
    }
    if (has('closeset')) return closeSettings();
    if (has('sec')) {
      section = d.sec;
      recording = null;
      $('settings').querySelector('.page').scrollTop = 0;
      if (section === 'accounts' || (section === 'agent' && !who)) recheck();
    } else if (has('base')) setLook({ base: d.base });
    else if (has('theme2')) setLook({ theme: d.theme2, accent: '' });
    else if (has('noaccent')) setLook({ accent: '' });
    else if (has('notes')) showNews(false);
    else if (has('toggle2')) {
      if (d.toggle2 === 'lines') act('lines');
      else store.set(d.toggle2, !store.get(d.toggle2));
    } else if (has('rec')) recording = recording === d.rec ? null : d.rec;
    else if (has('unkey')) {
      const [id, i] = d.unkey.split(':');
      setKeys(
        id,
        keysOf(id).filter((_, j) => j !== +i),
      );
    } else if (has('rekey')) {
      setKeys(d.rekey, byId[d.rekey].keys);
    } else if (has('allkeys')) {
      setOwnKeys({});
      store.set('keys', ownKeys);
      drawBars();
      drawTitles();
    } else if (has('signin')) {
      signing[d.signin] = { who: d.signin };
      api('signin', { who: d.signin })
        .then((r) => {
          if (!r.started) signinNews({ who: d.signin, done: true, ok: false });
        })
        .catch(() => signinNews({ who: d.signin, done: true, ok: false }));
    } else if (has('recheck')) recheck();
    else if (has('newer')) return versionDo('check');
    else if (has('update')) return versionDo('update');
    else if (has('tidy')) {
      if (P) $('bTidy').click();
    }
    drawSettings();
  });
  $('settings').addEventListener('change', (e) => {
    const t = e.target;
    const d = t.dataset;
    if ('lang2' in d) setLang(t.value);
    else if ('wheel' in d) store.set('wheel', t.value);
    else if ('openwith' in d) store.set('openWith', t.value);
    else if ('agent' in d && d.agent === 'engine') {
      setTypingModel(false);
      setEngine(t.value);
    } else if ('model' in d) {
      setTypingModel(t.value === '?');
      if (!typingModel) store.set('agent', { ...store.get('agent'), [d.model]: t.value });
      drawSettings();
      $('settings')
        .querySelector(typingModel ? '.mdl' : '[data-model]')
        ?.focus();
      return;
    } else if ('agent' in d)
      store.set('agent', {
        ...store.get('agent'),
        [d.agent]: d.agent === 'budget' ? Math.max(0, +t.value) || '' : t.value.trim(),
      });
    else if ('font' in d) setLook({ font: t.value });
    else return;
    drawSettings();
  });
  $('settings').addEventListener('input', (e) => {
    const t = e.target;
    const d = t.dataset;
    if ('accent' in d) setLook({ accent: t.value });
    else if ('size' in d) {
      setLook({ size: +t.value });
      t.nextElementSibling.textContent = t.value;
      placePanes();
    } else if ('keyfind' in d && !e.isComposing) {
      keyFind = t.value;
      drawSettings();
    }
  });
}
