/* Messages you send while an answer is being made. They wait in line, and go one by one. When an answer asks you something, was blocked or went wrong, the rest waits for you. */
import { cannotOpen, wordsFor } from '../../shared/attach.js';
import { esc } from '../../shared/dom.js';
import { store } from '../../shared/store.js';
import { num, w } from '../../shared/text.js';
import { S } from '../../shell/state.js';
import { OUT } from '../../shell/windows.js';
import { sendChat, talkOf } from './chat.js';
import { T, agentOptions, running } from './state.js';
import { drawTalk } from './talk.js';

export const atWork = () => !!running() || T.chats.some((c) => c.building);

/* Kept with the project, so closing the window doesn't lose what you wrote. After that they only go when you say so. */
const keep = () => store.set('queue:' + talkOf, T.queue.length ? T.queue : null);

export function takeQueue(root) {
  T.queue = store.get('queue:' + root) || [];
  T.held = T.queue.length > 0;
}

export function addToQueue(text) {
  text = wordsFor(text, T.refs.chat);
  if (cannotOpen(T.refs.chat)) return false;
  if (!text || T.queue.length >= 20) return false;
  T.queue.push({ chat: T.chat, text, mode: S.mode, refs: T.refs.chat, options: agentOptions() });
  T.refs.chat = [];
  T.held = false;
  T.stick = true;
  keep();
  drawTalk();
  return true;
}

export function dropFromQueue(i) {
  T.queue.splice(i, 1);
  keep();
  drawTalk();
}

/* Back into the box, to change it */
export function takeFromQueue(i) {
  const [x] = T.queue.splice(i, 1);
  keep();
  T.refs.chat.push(...x.refs);
  return x.text;
}

/* What should be looked at first */
const needsYou = (c) => {
  const t = c?.turns.at(-1);
  return !!t && (!!t.error || !!t.report?.asks.length || !!t.denied?.length);
};

let going = false;

/** Sends the next one when nothing is being made. by: you pressed it, so it goes whatever the last answer said */
export async function nextInQueue(byYou = false) {
  const x = T.queue[0];
  if (!x || going || atWork() || OUT.has('chat')) return;
  if (!byYou && (T.held || needsYou(T.chats.find((c) => c.id === x.chat)))) {
    if (!T.held) {
      T.held = true;
      drawTalk();
    }
    return;
  }
  going = true;
  T.held = false;
  T.queue.shift();
  const ok = await sendChat(x.text, { chat: x.chat, refs: x.refs, mode: x.mode, options: x.options });
  going = false;
  if (!ok) {
    T.queue.unshift(x);
    T.held = true;
  }
  keep();
  drawTalk();
}

export function queueHtml() {
  if (!T.queue.length) return '';
  const row = (x, i) =>
    `<li><button class="qtext" data-qedit="${i}" title="${w('q_edit')}">${esc(x.text.replace(/\s+/g, ' ').slice(0, 160))}</button><span class="dim">${w('mode_' + x.mode)}</span><button class="x2" data-qdrop="${i}" aria-label="${w('remove')}" title="${w('remove')}">x</button></li>`;
  const go = T.held && !atWork() ? `<button data-qgo>${w('q_go')}</button>` : '';
  return `<div class="todo queue"><div class="r"><span class="dim">${T.held ? w('q_held') : num(T.queue.length, 'q_waiting')}</span>${go}</div><ol>${T.queue.map(row).join('')}</ol></div>`;
}
