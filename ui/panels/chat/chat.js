/* The Chat panel: the conversation, and the box you type in. */
import { R } from '../../prep/state.js';
import { api } from '../../shared/api.js';
import { esc } from '../../shared/dom.js';
import { say } from '../../shared/menu.js';
import { put } from '../../shared/parts.js';
import { store } from '../../shared/store.js';
import { w } from '../../shared/text.js';
import { keyText } from '../../shell/commands.js';
import { focusPane, showPane } from '../../shell/pane-view.js';
import { keepPanes, narrow } from '../../shell/panes.js';
import { S, bodyOf } from '../../shell/state.js';
import { Tiles } from '../../shell/tiles.js';
import { elsewhere, toAll } from '../../shell/windows.js';
import { D, loadDesign, screenName, screenNow, verNow } from '../preview/design.js';
import { engineBtn } from './engines.js';
import { howTo, nextStep, planName, planWarn, todo } from './plan.js';
import { focusPrompt } from './refs.js';
import { T, agentOptions, chatNow, running } from './state.js';
import { drawTalk } from './talk.js';
import { refChip, turnHtml } from './turn.js';

export const refsBox = (at) =>
  T.refs[at].length ? `<div class="chips">${T.refs[at].map(refChip).join('')}</div>` : '';
export const composer = (key, hint, button, extra, refs) =>
  `<form class="write" data-form="${key}">${refs}<div class="line"><textarea rows="${key === 'chat' || key.startsWith('prep:') ? 2 : 1}" data-keep="${key}" placeholder="${esc(hint)}" aria-label="${esc(hint)}"></textarea></div><div class="r">${extra || `<span class="modes">${engineBtn()}<span class="dim">${w('writeHint')}</span></span>`}<button class="main">${button}</button></div></form>`;
/* What the next message does, in words */
const modeSwitch = () =>
  `<div class="modes"><div class="seg" role="group" aria-label="${w('modeWhat')}">${['plan', 'design', 'code'].map((m) => `<button type="button" data-mode="${m}" aria-pressed="${S.mode === m}" title="${keyText('mode_' + m)}">${w('mode_' + m)}</button>`).join('')}</div>${engineBtn()}<span class="dim">${w('mode_' + S.mode + '_why')}</span></div>`;

/* The chat stays at its newest line, also when the panel or the text box changes size. Scrolling up lets go; scrolling back down holds on again. */
function keepDown(sc) {
  let was = { h: 0, c: 0, t: 0 };
  const see = () => {
    was = { h: sc.scrollHeight, c: sc.clientHeight, t: sc.scrollTop };
  };
  sc.addEventListener(
    'scroll',
    () => {
      const same = sc.scrollHeight === was.h && sc.clientHeight === was.c;
      if (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 30) T.stick = true;
      else if (same && sc.scrollTop < was.t) T.stick = false;
      see();
    },
    { passive: true },
  );
  const o = new ResizeObserver(() => {
    if (T.stick && chatNow()) sc.scrollTop = sc.scrollHeight;
    see();
  });
  for (const x of [sc, ...sc.children]) o.observe(x);
}

export function drawChat() {
  const el = bodyOf('chat');
  if (!el || el.closest('.pane').hidden) return;
  if (!el.firstChild) {
    el.innerHTML =
      '<div class="t1"></div><div class="scroll" tabindex="-1"><div class="t3"></div></div><div class="t4"></div>';
    keepDown(el.children[1]);
  }
  const [a, sc, d] = el.children;
  const [c3] = sc.children;
  const c = chatNow();
  const p = c?.plan;
  put(
    a,
    T.chats.length || R.preps.some((x) => x.plan.parts.length)
      ? `<div class="chead"><button class="pick1 big" data-allchats title="${w('ln_chats')}"><span>${esc(c ? planName(c) : w('newOne'))}</span> v</button><span class="gap"></span>${c ? `<button data-newchat>+ ${w('newChat')}</button>` : ''}</div>`
      : '',
  );
  a.hidden = !a.last;
  put(
    c3,
    c && !c.turns.length && p
      ? `<div class="blank"><p class="hi">${esc(p.goal)}</p><p class="dim">${w('ln_empty')}</p></div>`
      : c
        ? c.turns.map((t, i) => turnHtml(c, t, i === c.turns.length - 1)).join('')
        : howTo(),
  );
  const work = running() || T.chats.some((x) => x.building);
  const plan = S.mode === 'plan';
  const ds = S.mode === 'design';
  const scr = ds && screenNow();
  if (ds && !D.d) loadDesign();
  put(
    d,
    (c?.trouble || c?.unsaved
      ? `<div class="todo slim">${planWarn({ trouble: c.trouble, unsaved: c.unsaved })}</div>`
      : '') +
      todo(c) +
      composer(
        'chat',
        ds
          ? scr
            ? `${w('ds_hintChange')} ${screenName(scr)}`
            : w('ds_hint')
          : w(plan ? (p ? 'hint_change' : 'hint_plan') : p ? 'hint_code2' : 'hint_code'),
        work
          ? w('waiting')
          : ds
            ? w(scr ? 'ds_change' : 'ds_draw')
            : w(plan ? (p ? 'sendChange' : 'sendPlan') : p && nextStep(p) >= 0 ? 'r_send' : 'sendCode'),
        modeSwitch(),
        refsBox('chat'),
      ),
  );
  {
    const b = d.querySelector('form .r>button');
    b.disabled = !!work;
    b.classList.toggle('main', plan || ds || !p || nextStep(p) < 0);
  }
  const now = c?.id || '';
  if (c && T.stick) sc.scrollTop = sc.scrollHeight;
  else if (now !== sc.dataset.of) sc.scrollTop = 0;
  sc.dataset.of = now;
}

export async function sendChat(text, more = {}) {
  text = text.trim();
  if (!text) return false;
  if (running()) {
    say(w('busy'));
    return false;
  }
  const refs = more.refs || T.refs.chat;
  if ((more.mode || S.mode) === 'design') {
    const at = more.design || { screen: screenNow()?.id || null, version: verNow(screenNow())?.id || null };
    T.follow = true;
    const x = await api('draw', { chat: T.chat, text, refs, options: agentOptions(), ...at }).catch((e) => {
      say(e.message, 5000);
      return { failed: true };
    });
    if (x.failed || x.empty) return false;
    if (x.busy) {
      say(w('busy'));
      return false;
    }
    if (!more.refs) T.refs.chat = [];
    T.stick = true;
    S.mode = 'design';
    if (!Tiles.has(S.tree, 'design') && !elsewhere('design', { do: 'see' }) && !narrow()) {
      showPane('design');
      focusPane('chat');
    }
    drawTalk();
    return true;
  }
  const r = await api('say', {
    ...(T.issue && text.startsWith(`#${T.issue.n} `) ? { issue: T.issue } : {}),
    chat: T.chat,
    mode: S.mode,
    text,
    refs,
    options: agentOptions(),
    ...more,
  }).catch((e) => {
    say(e.message, 5000);
    return { failed: true };
  });
  if (r.trouble) {
    say(w('pf_' + r.trouble), 6000);
    return false;
  }
  if (r.failed || r.busy || r.empty) return false;
  if (!more.refs) {
    T.refs.chat = [];
    T.issue = null;
  }
  if (r.chat) pickChat(r.chat);
  T.stick = true;
  drawTalk();
  return true;
}

export let talkOf = '';
export const pickChat = (id) => {
  if (id !== T.chat) toAll({ do: 'chat', id });
  T.chat = id;
  store.set('chat:' + talkOf, id);
};

export function setMode(m, focus = true) {
  if (elsewhere('chat', { do: 'mode', m })) return;
  S.mode = m;
  keepPanes();
  if (!Tiles.has(S.tree, 'chat')) showPane('chat');
  drawTalk();
  if (focus) focusPrompt('chat');
}

export function setTalkOf(value) {
  talkOf = value;
}
