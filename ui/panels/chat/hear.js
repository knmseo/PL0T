/* What the app tells the page about chats and inquiries, and the first load of them. */
import { showPane } from '../../shell/pane-view.js';
import { P } from '../../shell/state.js';
import { planName } from './plan.js';
import { w } from '../../shared/text.js';
import { finished, tellReady } from '../../shell/notice.js';
import { takeQueue, nextInQueue } from './queue.js';
import { showLive } from './turn.js';
import { setTalkOf, talkOf } from './chat.js';
import { T, chatNow, chatsByUse } from './state.js';
import { drawTalk } from './talk.js';
import { D, drawDesign, pickScreen } from '../preview/design.js';
import { SOLO, store } from '../../shared/store.js';
import { signinNews } from '../../shell/settings.js';

export function takeTalk(d, root) {
  setTalkOf(root);
  T.chats = d.chats || [];
  T.posts = d.posts || [];
  takeQueue(root);
  T.chat = store.get('chat:' + root);
  if (!chatNow()) T.chat = chatsByUse()[0]?.id || null;
}

/* The newer one takes the place of the one with the same id */
function swap(list, x) {
  const i = list.findIndex((y) => y.id === x.id);
  if (i < 0) list.unshift(x);
  else list[i] = x;
}

/* A chat that wasn't here yet is the one you go to */
function goToNew(chat) {
  T.chat = chat.id;
  T.stick = true;
  if (!SOLO) store.set('chat:' + talkOf, T.chat);
}

/* Design shows the screen that is being drawn, when you asked for it here */
function followDrawing(chat, t) {
  const drawn = t.design && T.follow && T.chat === chat.id && (t.running || t.design.version);
  if (drawn && D.screen !== t.design.screen) pickScreen(t.design.screen);
  if (!t.running) T.follow = false;
}

/* News from the app, by what it is about */
const NEWS = {
  chat({ chat, quiet }) {
    const isNew = !T.chats.some((c) => c.id === chat.id);
    const t = chat.turns.at(-1);
    chatReady(chat);
    swap(T.chats, chat);
    if (isNew && !quiet) goToNew(chat);
    if (t) followDrawing(chat, t);
    drawTalk();
    if (t?.design) drawDesign();
    nextInQueue();
  },
  doing({ turn, doing }) {
    const t = doingIn(turn);
    if (!t) return;
    t.doing = doing;
    if (!showLive(turn, doing)) drawTalk();
  },
  post({ post }) {
    const old = T.posts.find((p) => p.id === post.id);
    const c = finished(old?.comments, post.comments);
    if (c) tellReady(post.title, c.text || w('err_' + c.error, c.engine));
    swap(T.posts, post);
    drawTalk();
  },
  gone({ gone }) {
    T.chats = T.chats.filter((c) => c.id !== gone);
    T.posts = T.posts.filter((p) => p.id !== gone);
    if (T.chat === gone) T.chat = null;
    if (T.post === gone) T.post = null;
    drawTalk();
  },
  signin: (m) => signinNews(m.signin),
};

export const hear = (m) => {
  if (Object.hasOwn(NEWS, m.type)) NEWS[m.type](m);
};

/* An answer that is being made, in a chat or an inquiry */
const doingIn = (id) =>
  [...T.chats.flatMap((c) => c.turns), ...T.posts.flatMap((p) => p.comments)].find((t) => t.id === id);

/* A plan that is being built is ready when all of it is, or when it stops for you */
function chatReady(chat) {
  const old = T.chats.find((c) => c.id === chat.id);
  const t = finished(old?.turns, chat.turns);
  if (!t || chat.building) return;
  const words = t.error ? w('err_' + t.error, t.engine) : t.report?.did[0] || t.full || '';
  tellReady(planName(chat) || P.name, words, () => showPane('chat'));
}
