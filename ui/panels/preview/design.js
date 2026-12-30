/* The Design panel: mockups Claude drew, with their versions. */
import { api } from '../../shared/api.js';
import { $, esc } from '../../shared/dom.js';
import { say } from '../../shared/menu.js';
import { askFor, put, sure } from '../../shared/parts.js';
import { store } from '../../shared/store.js';
import { num, w } from '../../shared/text.js';
import { here, smallLogo } from '../../shell/home.js';
import { drawTitles, showPane } from '../../shell/pane-view.js';
import { openPage } from '../../shell/start.js';
import { P, S, bodyOf } from '../../shell/state.js';
import { Tiles } from '../../shell/tiles.js';
import { elsewhere, toAll } from '../../shell/windows.js';
import { pickChat, sendChat, setMode } from '../chat/chat.js';
import { T, chatNow, running } from '../chat/state.js';
import { drawTalk } from '../chat/talk.js';
import { doing } from '../chat/turn.js';
import { FR, fitFrame, frameOf, pickBtn, showIn, sizeSeg } from './frame.js';

export const D = { d: null, screen: null, asked: false, pick: false };

// ---------- Design ----------
export const screens = () => (D.d?.screens || []).filter((s) => s.versions.length || s.busy);
export const screenNow = () => screens().find((s) => s.id === D.screen) || null;
export const screenName = (s) => s.name || w('ds_new');
export const verNow = (s) => s?.versions.find((v) => v.id === s.now) || s?.versions.at(-1) || null;
const drawing = () => {
  const r = running();
  return r?.turn.mode === 'design' ? r.turn : null;
};

export async function loadDesign() {
  if (D.asked) return;
  D.asked = true;
  try {
    D.d = await (await fetch('api/design' + location.search)).json();
  } catch {
    D.asked = false;
    return;
  }
  const k = store.get('design:' + here());
  if (!D.screen) D.screen = screens().some((s) => s.id === k) ? k : screens()[0]?.id || null;
  drawDesign();
  drawTalk();
}

export function pickScreen(id, tell = true) {
  D.screen = id;
  store.set('design:' + here(), id);
  if (tell) toAll({ do: 'screen', id });
  drawDesign();
  drawTalk();
  drawTitles();
}

function seeVersion(sid, v) {
  const s = D.d?.screens.find((x) => x.id === sid);
  if (!s) return say(w('ds_gone'), 4000);
  if (v && s.versions.some((x) => x.id === v)) {
    s.now = v;
    api('design', { do: 'see', screen: sid, version: v }).catch(() => {});
  }
  pickScreen(sid);
}

export function showDesign(ref) {
  const [sid, v] = ref.split(':');
  if (!elsewhere('design', { do: 'see', sid, v })) showPane('design');
  seeVersion(sid, v);
}

export function drawDesign() {
  if (!P || !bodyOf('design')) return;
  if (!Tiles.has(S.tree, 'design')) {
    if (FR.design) showIn('design', '');
    return;
  }
  const f = frameOf('design');
  if (!D.d) {
    f.box.hidden = f.top.hidden = f.foot.hidden = true;
    put(f.note, `<p class="dim">${w('loading')}</p>`);
    loadDesign();
    return;
  }
  const s = screenNow();
  const v = verNow(s);
  const all = screens();
  const t = drawing();
  const mine = t && s && t.design.screen === s.id ? t : null;
  const takes = s ? [...new Set(s.versions.map((x) => x.take))] : [];
  const same = v ? s.versions.filter((x) => x.take === v.take) : [];
  const at = same.indexOf(v);
  f.top.hidden = !s && !all.length;
  f.box.hidden = !v;
  f.note.hidden = !!v;
  if (!f.top.hidden)
    put(
      f.top,
      `<div class="fbar"><button class="pick1 big" data-ds="screens" title="${w('ds_screens')}"><span>${esc(s ? screenName(s) : w('ds_new'))}</span> v</button>${takes.length > 1 ? `<div class="seg" role="group" aria-label="${w('ds_takes')}">${takes.map((x) => `<button data-ds="take" data-take="${x}" aria-pressed="${x === v.take}">${x}</button>`).join('')}</div>` : ''}<span class="gap"></span>${v && same.length < 2 ? `<button class="pick1" data-ds="versions" title="${w('ds_versions')}">${v.id}</button>` : v ? `<button data-ds="prev" aria-label="${w('ds_prev')}" title="${w('ds_prev')}"${at ? '' : ' disabled'}>&lt;</button><button class="pick1" data-ds="versions" title="${w('ds_versions')}">${v.id} <span class="dim">${at + 1} / ${same.length}</span></button><button data-ds="next" aria-label="${w('ds_next')}" title="${w('ds_next')}"${at < same.length - 1 ? '' : ' disabled'}>&gt;</button>` : ''}${v ? `<button data-ds="more" aria-label="${w('f_more')}" title="${w('f_more')}">...</button>` : ''}</div>${v ? `<div class="fbar">${sizeSeg('design')}<span class="gap"></span>${pickBtn('design')}<button data-ds="another"${t ? ' disabled' : ''}>+ ${w('ds_another')}</button><button class="main" data-ds="use"${t ? ' disabled' : ''}>${w('ds_use')}</button></div>` : ''}`,
    );
  if (v) {
    const url = `${D.d.origin}/__pl0t/m/${s.id}/${v.id}`;
    if (f.src !== url) {
      showIn('design', url);
      fitFrame('design');
    }
  } else {
    showIn('design', '');
    put(
      f.note,
      mine
        ? `<div class="blank"><p class="hi">${esc(mine.text)}</p>${doing(mine.doing || { k: 'draw' }, mine.at, mine.id)}</div>`
        : `<div class="blank">${smallLogo()}<p class="hi">${w('ds_empty')}</p><ol class="how">${[1, 2, 3].map((n) => `<li>${w('ds_how' + n)}</li>`).join('')}</ol><div class="acts"><button class="main" data-mode="design">${w('ds_describe')}</button></div></div>`,
    );
  }
  f.foot.hidden = !v;
  if (v)
    put(
      f.foot,
      mine
        ? doing(mine.doing || { k: 'draw' }, mine.at, mine.id)
        : `<div class="dim two">${v.id}: ${esc(v.ask)}</div>`,
    );
}

export function designClick(d, menu) {
  const s = screenNow();
  const v = verNow(s);
  const step1 = (n) => {
    const l = s.versions.filter((x) => x.take === v.take);
    const to = l[l.indexOf(v) + n];
    if (to) seeVersion(s.id, to.id);
  };
  if (d.ds === 'screens')
    menu([
      ...screens().map((x) => [
        '',
        () => pickScreen(x.id),
        '',
        `${x === s ? '&gt;' : '&nbsp;'} ${esc(screenName(x))} <small>${num(x.versions.length, 'ds_versionsN')}</small>`,
      ]),
      null,
      [
        'ds_new',
        () => {
          pickScreen(null);
          setMode('design');
        },
      ],
    ]);
  else if (d.ds === 'versions')
    menu(
      [...s.versions]
        .reverse()
        .slice(0, 30)
        .map((x) => [
          '',
          () => seeVersion(s.id, x.id),
          '',
          `${x === v ? '&gt;' : '&nbsp;'} ${x.id} <small>${esc(x.ask.slice(0, 60))}</small>`,
        ]),
    );
  else if (d.ds === 'take') seeVersion(s.id, s.versions.filter((x) => x.take === d.take).at(-1).id);
  else if (d.ds === 'prev') step1(-1);
  else if (d.ds === 'next') step1(1);
  else if (d.ds === 'another')
    askFor(w('ds_another'), [{ hint: w('ds_anotherHint'), free: true }], w('ds_draw')).then((x) => {
      if (x)
        sendDesign({ text: x[0].trim() || 'Another version.', screen: s.id, version: v.id, fresh: true });
    });
  else if (d.ds === 'more')
    menu([
      ['pv_browser', () => openPage(`${D.d.origin}/__pl0t/m/${s.id}/${v.id}`)],
      [
        'ds_rename',
        async () => {
          const x = await askFor(w('ds_rename'), [{ value: screenName(s) }], w('g_save'));
          if (x) api('design', { do: 'rename', screen: s.id, name: x[0] }).catch(() => {});
        },
      ],
      null,
      [
        'ds_drop',
        async () => {
          if (await sure(`${w('ds_dropSure')} ${screenName(s)}`, w('g_drop'))) {
            const r = await api('design', { do: 'drop', screen: s.id }).catch(() => ({}));
            if (r.busy) say(w('busy'));
            else pickScreen(screens().find((x) => x.id !== s.id)?.id || null);
          }
        },
      ],
    ]);
  else if (d.ds === 'use') {
    const c = chatNow();
    const left = c?.plan?.steps.map((x, i) => [x, i]).filter(([x]) => !x.done) || [];
    if (!left.length) return useDesign(s, v, null);
    menu([
      ...left
        .slice(0, 20)
        .map(([x, i]) => ['', () => useDesign(s, v, x.id), '', `${i + 1}. ${esc(x.title)}`]),
      null,
      ['', () => useDesign(s, v, null), '', `+ ${esc(w('ds_newStep'))} ${esc(screenName(s))}`],
    ]);
  }
}

async function useDesign(s, v, step) {
  const r = await api('use', { chat: T.chat, screen: s.id, version: v.id, step }).catch((e) => {
    say(e.message, 5000);
    return null;
  });
  if (!r) return;
  if (r.busy || r.empty) return say(w('busy'));
  pickChat(r.chat);
  say(w('ds_used'), 5000);
  setMode('code', false);
}

/* Sends to the chat, wherever it is shown, so everything about a screen stays in one conversation */
export async function sendDesign(x) {
  if (elsewhere('chat', { do: 'draw', x })) return true;
  return sendChat(x.text, { refs: [], mode: 'design', design: x });
}

export const designChip = (d) =>
  d?.version
    ? `<button class="chip" data-showdesign="${esc(d.screen)}:${esc(d.version)}">${esc(d.name || w('p_design'))} ${esc(d.version)}</button>`
    : '';

export function heardDesign(x) {
  D.d = x;
  if (D.screen && !x.screens.some((s) => s.id === D.screen)) D.screen = null;
  drawDesign();
  drawTalk();
  drawTitles();
}

export function listenToDesign() {
  $('main').addEventListener('click', (e) => {
    const t = e.target.closest('[data-showdesign]');
    if (t) showDesign(t.dataset.showdesign);
  });
}
