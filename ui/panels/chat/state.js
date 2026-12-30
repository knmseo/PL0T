/* The conversations of this project, and which one you are in. */
import { drawPrep } from '../../prep/prep.js';
import { $ } from '../../shared/dom.js';
import { store } from '../../shared/store.js';
import { ENGINE, w } from '../../shared/text.js';
import { planName } from './plan.js';

export const T = {
  chats: [],
  posts: [],
  chat: null,
  post: null,
  refs: { chat: [], ask: [] },
  sort: 'active',
  find: '',
  writing: false,
  replyTo: null,
  folded: new Set(),
  full: new Set(),
  more: new Set(),
  draft: {},
  picks: {},
  queue: [], // messages that wait until the answer before them is there
  held: false, // they wait for you
  stick: true,
};

/* The one you used last comes first */
export const chatsByUse = () => [...T.chats].sort((a, b) => (b.active || b.at) - (a.active || a.at));
export const agentOptions = () => ({ ...store.get('agent'), engine: ENGINE });

export const chatNow = () => T.chats.find((c) => c.id === T.chat) || null;
export const running = () => {
  const c = T.chats.find((x) => x.turns.some((t) => t.running));
  return c ? { chat: c, turn: c.turns.find((t) => t.running) } : null;
};

// ---------- Ask: inquiries as posts and threads ----------
export const stateOf = (p) =>
  p.comments.some((c) => c.running) ? 'answering' : p.solved ? 'solved' : 'open';
export const pState = (p) => {
  const s = stateOf(p);
  return `<span class="tag ${s}">${w('st_' + s)}</span>`;
};

export const talkTitle = (id) =>
  id === 'chat'
    ? chatNow()
      ? planName(chatNow())
      : ''
    : id === 'ask'
      ? T.posts.find((p) => p.id === T.post)?.title || ''
      : '';

export function resetTalk() {
  for (const e of document.querySelectorAll('.body.talk')) e.innerHTML = '';
  $('prep').innerHTML = '';
  drawPrep();
}
