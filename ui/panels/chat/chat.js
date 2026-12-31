/* The Chat panel: the conversation, and the box you type in. */
import { queueHtml, atWork } from './queue.js';
import { readyPlans } from '../../prep/state.js';
import { attachBtn, cannotOpen, wordsFor } from '../../shared/attach.js';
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
import { focusPrompt, refsSent } from './refs.js';
import { T, agentOptions, chatNow, running } from './state.js';
import { drawTalk } from './talk.js';
import { refChip, turnHtml } from './turn.js';

export const refsBox = (at) =>
  T.refs[at].length ? `<div class="chips">${T.refs[at].map(refChip).join('')}</div>` : '';
export const composer = (key, hint, button, extra, refs) =>
  `<form class="write" data-form="${key}">${refs}<div class="line"><textarea rows="${key === 'chat' || key.startsWith('prep:') ? 2 : 1}" data-keep="${key}" placeholder="${esc(hint)}" aria-label="${esc(hint)}"></textarea></div><div class="r">${extra || `<span class="modes">${engineBtn()}<span class="dim">${w('writeHint')}</span></span>`}${attachBtn()}<button class="main">${button}</button></div></form>`;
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

/* Which chat this is, and a button for a new one */
function chatHead(c) {
  if (!T.chats.length && !readyPlans().length) return '';
  const fresh = c ? `<button data-newchat>+ ${w('newChat')}</button>` : '';
  return `<div class="chead"><button class="pick1 big" data-allchats title="${w('ln_chats')}"><span>${esc(c ? planName(c) : w('newOne'))}</span> v</button><span class="gap"></span>${fresh}</div>`;
}

function chatTurns(c) {
  if (!c) return howTo();
  if (!c.turns.length && c.plan)
    return `<div class="blank"><p class="hi">${esc(c.plan.goal)}</p><p class="dim">${w('ln_empty')}</p></div>`;
  return c.turns.map((t, i) => turnHtml(c, t, i === c.turns.length - 1)).join('');
}

/* What the box says while it is empty, and what its button says */
function promptWords(p) {
  if (S.mode === 'design') {
    const s = screenNow();
    return s ? [`${w('ds_hintChange')} ${screenName(s)}`, w('ds_change')] : [w('ds_hint'), w('ds_draw')];
  }
  if (S.mode === 'plan') return p ? [w('hint_change'), w('sendChange')] : [w('hint_plan'), w('sendPlan')];
  return [w(p ? 'hint_code2' : 'hint_code'), w(p && nextStep(p) >= 0 ? 'r_send' : 'sendCode')];
}

function chatPrompt(c, busy) {
  const wrong =
    c?.trouble || c?.unsaved
      ? `<div class="todo slim">${planWarn({ trouble: c.trouble, unsaved: c.unsaved })}</div>`
      : '';
  const [hint, send] = promptWords(c?.plan);
  return (
    wrong +
    todo(c) +
    queueHtml() +
    composer('chat', hint, busy ? w('q_add') : send, modeSwitch(), refsBox('chat'))
  );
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
  const c = chatNow();
  const p = c?.plan;
  put(a, chatHead(c));
  a.hidden = !a.last;
  put(sc.firstElementChild, chatTurns(c));
  if (S.mode === 'design' && !D.d) loadDesign();
  const busy = atWork();
  put(d, chatPrompt(c, busy));
  const b = d.querySelector('form .r>button:last-child');
  b.title = busy ? w('q_why') : '';
  b.classList.toggle('main', !busy && (S.mode !== 'code' || !p || nextStep(p) < 0));
  const now = c?.id || '';
  if (c && T.stick) sc.scrollTop = sc.scrollHeight;
  else if (now !== sc.dataset.of) sc.scrollTop = 0;
  sc.dataset.of = now;
}

const troubled = (e) => {
  say(e.message, 5000);
  return { failed: true };
};
/* The app is still busy with another turn */
const isBusy = (yes) => {
  if (yes) say(w('busy'));
  return !!yes;
};

/* A drawing goes to Design, and Design opens to show it */
async function sendDrawing(text, refs, more) {
  const s = screenNow();
  const at = more.design || { screen: s?.id || null, version: verNow(s)?.id || null };
  T.follow = true;
  const x = await api('draw', { chat: T.chat, text, refs, options: agentOptions(), ...at }).catch(troubled);
  if (x.failed || x.empty || isBusy(x.busy)) return false;
  if (!more.refs) refsSent('chat', refs);
  T.stick = true;
  S.mode = 'design';
  if (!Tiles.has(S.tree, 'design') && !elsewhere('design', { do: 'see' }) && !narrow()) {
    showPane('design');
    focusPane('chat');
  }
  drawTalk();
  return true;
}

export async function sendChat(text, more = {}) {
  const refs = [...(more.refs || T.refs.chat)];
  text = wordsFor(text, refs);
  if (!text || isBusy(running()) || cannotOpen(refs, more.options)) return false;
  if ((more.mode || S.mode) === 'design') return sendDrawing(text, refs, more);
  const issue = T.issue && text.startsWith(`#${T.issue.n} `) ? { issue: T.issue } : {};
  const r = await api('say', {
    ...issue,
    chat: T.chat,
    mode: S.mode,
    text,
    refs,
    options: agentOptions(),
    ...more,
  }).catch(troubled);
  if (r.trouble) say(w('pf_' + r.trouble), 6000);
  if (r.trouble || r.failed || r.busy || r.empty) return false;
  if (!more.refs) {
    refsSent('chat', refs);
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
