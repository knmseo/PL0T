/* Chat and Inquiries together: drawing them, sending, and hearing what the agent does. */
import { drawBlueprint } from '../blueprint/show.js';
import { drawChat, pickChat, sendChat, setMode } from './chat.js';
import { hideMention, lookForMention } from './mention.js';
import { buildPlan } from './plan.js';
import { answersText, dropAnswers, pickText, sendAnswers } from './questions.js';
import { addToQueue, atWork, dropFromQueue, nextInQueue, takeFromQueue } from './queue.js';
import { focusPrompt, hintFiles, refsSent } from './refs.js';
import { T, agentOptions, chatNow, running, stateOf, talkTitle } from './state.js';
import { commitTurn } from '../git/actions.js';
import { drawAsk } from '../inquiries.js';
import { drawLine } from '../plan-line/line.js';
import { chatMenu, prepMenu } from '../plan-line/menus.js';
import { pickScreen, screenName, screens } from '../preview/design.js';
import { takePlan } from '../../prep/plan.js';
import { cannotOpen, wordsFor } from '../../shared/attach.js';
import { api } from '../../shared/api.js';
import { $, esc } from '../../shared/dom.js';
import { openMenu } from '../../shared/menu.js';
import {
  complain,
  draftOf,
  keepTyped,
  markAnswer,
  sendBox,
  setDraft,
  sure,
  tall,
} from '../../shared/parts.js';
import { press } from '../../shared/press.js';
import { num, w } from '../../shared/text.js';
import { nameWindow } from '../../shell/notice.js';
import { filesLanded } from '../../shell/drop.js';
import { drawTitles, focusPane, showPane } from '../../shell/pane-view.js';
import { openSettings } from '../../shell/settings.js';
import { P, bodyOf } from '../../shell/state.js';

let titled = '';

export function drawTalk() {
  if (!P) return;
  drawAsk();
  drawChat();
  const now = talkTitle('chat') + '\n' + talkTitle('ask');
  if (now !== titled) {
    titled = now;
    drawTitles();
  }
  drawState();
  drawBlueprint();
  drawLine();
  if (!document.querySelector('#line li:hover')) hintFiles([]);
}

/* The first block of the bottom line: what Claude is doing. Click it to go there. */
export function drawState() {
  const el = $('state');
  if (!el) return;
  const r = running();
  const b = T.chats.find((c) => c.building);
  const asks = T.posts.filter((p) => stateOf(p) === 'answering').length;
  const held = T.chats.find((c) => c.paused);
  const st = r?.turn.step;
  const text = st
    ? `${w('building')} ${st.n} / ${st.of}`
    : r
      ? w(
          r.turn.mode === 'plan' ? 'st_planning' : r.turn.mode === 'design' ? 'st_drawing' : 'st_coding',
          r.turn.engine || 'claude',
        )
      : b
        ? w('do_work')
        : asks
          ? `${w('st_answers')} ${asks}`
          : held
            ? w('st_held')
            : w('st_idle');
  const busy = !!(r || b || asks);
  el.className = busy ? 'busy' : held ? 'held' : '';
  el.textContent = text;
  el.title = '';
  el.onclick = () => {
    if (r || b || held) {
      pickChat((r?.chat || b || held).id);
      showPane('chat');
    } else showPane(asks ? 'ask' : 'chat');
    drawTalk();
  };
  nameWindow((busy ? '* ' : '') + P.name + ' - PL0T');
}

export function stopRun() {
  const r = running();
  if (r) api('stop', { id: r.turn.id }).catch(() => {});
}

export async function submitTalk(form) {
  await filesLanded();
  if (form === 'chat') {
    const t = chatNow()?.turns.at(-1);
    const set = t?.report?.asks.length ? answersText(t) : '';
    const send = (x) => (atWork() ? addToQueue(x) : sendChat(x));
    const ok = await sendBox('chat', (x) => send([set, x].filter(Boolean).join('\n\n')));
    if (ok) {
      if (set) dropAnswers(t);
      drawTalk();
    }
    return;
  }
  const refs = [...T.refs.ask];
  if (form === 'post') {
    if (!draftOf('title') || cannotOpen(refs)) return;
    const r = await api('post', {
      title: draftOf('title'),
      text: draftOf('body'),
      refs,
      options: agentOptions(),
      chat: T.chat,
    }).catch(complain);
    if (r?.post) {
      ['title', 'body'].forEach((key) => setDraft(key));
      refsSent('ask', refs);
      T.writing = false;
      T.post = r.post;
      drawTalk();
      focusPane('ask');
    }
    return;
  }
  const id = form.slice(6);
  if (!wordsFor(draftOf(form), refs) || cannotOpen(refs)) return;
  const pointed = refs.filter((x) => !x.file);
  const ok = await sendBox(
    form,
    async (x1) =>
      !!(
        await api('reply', {
          post: T.post,
          parent: id === T.post ? null : id,
          text:
            wordsFor(x1, refs) +
            (pointed.length
              ? '\n\n' +
                pointed
                  .map((x) =>
                    x.el
                      ? `"${x.el.text || x.el.name}" (${x.el.sel})`
                      : '`' + x.path + '`' + (x.fn ? ` (${x.fn})` : ''),
                  )
                  .join(' ')
              : ''),
          refs: refs.filter((x) => x.file),
          options: agentOptions(),
          chat: T.chat,
        }).catch(complain)
      )?.comment,
  );
  if (ok) {
    refsSent('ask', refs);
    T.replyTo = null;
    drawTalk();
  }
}

/* What the buttons in Chat and Inquiries do. c: the chat you are in, p: the inquiry that is open */
const BUTTONS = {
  unref: ({ t, d }) => {
    T.refs[t.closest('.pane').dataset.pane].splice(+d.unref, 1);
    drawTalk();
  },
  mode: ({ d }) => setMode(d.mode),
  stop: ({ go, d }) => go('stop', { id: d.stop }),
  accounts: () => openSettings('accounts'),
  gcommit: ({ d }) => commitTurn(d.gcommit),
  newscreen: () => {
    pickScreen(null);
    focusPrompt('chat');
  },
  screens: ({ e, t }) => {
    e.stopPropagation();
    const b = t.getBoundingClientRect();
    openMenu(
      b.left,
      b.bottom + 4,
      screens().map((x) => [
        '',
        () => pickScreen(x.id),
        '',
        `${esc(screenName(x))} <small>${num(x.versions.length, 'ds_versionsN')}</small>`,
      ]),
    );
  },
  newchat: () => {
    pickChat(null);
    focusPrompt('chat');
  },
  allchats: ({ e, t }) => {
    e.stopPropagation();
    const b = t.getBoundingClientRect();
    chatMenu(b.left, b.bottom + 4);
  },
  importmenu: ({ e, t }) => {
    e.stopPropagation();
    const b = t.getBoundingClientRect();
    prepMenu(b.left, b.bottom + 4);
  },
  refresh: ({ c }) => takePlan(c.from, c.id),
  run: () => buildPlan(),
  qgo: () => nextInQueue(true),
  qdrop: ({ d }) => dropFromQueue(+d.qdrop),
  qedit: ({ d }) => {
    const text = takeFromQueue(+d.qedit);
    setDraft('chat', [draftOf('chat'), text].filter(Boolean).join('\n\n'));
    focusPrompt('chat');
  },
  pick: async ({ d, c }) => {
    const [id, i, j] = d.pick.split(':');
    const x = c.turns.find((y) => y.id === id);
    const ds = x.design && { screen: x.design.screen, version: x.design.version || x.design.from };
    if (markAnswer(x, i, j)) drawTalk();
    else if (await sendChat(pickText(x, i, j), { refs: [], mode: x.mode, ...(ds ? { design: ds } : {}) }))
      dropAnswers(x);
  },
  answers: ({ c, d }) => sendAnswers(c.turns.find((y) => y.id === d.answers)),
  again: ({ c, d }) => {
    const x = c.turns.find((y) => y.id === d.again);
    sendChat(x.text, {
      refs: x.refs,
      mode: x.mode,
      ...(x.design
        ? { design: { screen: x.design.screen, version: x.design.from, fresh: x.design.fresh } }
        : {}),
    });
  },
  allow: ({ c, d }) => {
    const x = c.turns.find((y) => y.id === d.allow);
    sendChat(`${w('sayAllowed')}\n${x.denied.map((y) => y.command).join('\n')}`, {
      mode: 'code',
      refs: [],
      allow: x.id,
    });
  },
  undo: async ({ go, c, d }) => {
    if (await sure(w('undoSure'))) go('undo', { chat: c.id, turn: d.undo });
  },
  more: ({ d }) => {
    T.stick = false;
    T.more.has(d.more) ? T.more.delete(d.more) : T.more.add(d.more);
    drawTalk();
  },
  full2: ({ d }) => {
    T.stick = false;
    T.full.has(d.full2) ? T.full.delete(d.full2) : T.full.add(d.full2);
    drawTalk();
  },
  write: () => {
    T.writing = !T.writing;
    drawTalk();
    if (T.writing) focusPrompt('ask');
  },
  post: ({ d }) => {
    T.post = d.post;
    T.writing = false;
    T.replyTo = null;
    drawTalk();
  },
  posts: () => {
    T.post = null;
    T.replyTo = null;
    drawTalk();
  },
  cancel: () => {
    T.writing = false;
    T.replyTo = null;
    T.refs.ask = [];
    drawTalk();
  },
  reply: ({ d }) => {
    T.replyTo = T.replyTo === d.reply ? null : d.reply;
    drawTalk();
    if (T.replyTo) bodyOf('ask').querySelector(`[data-keep="reply:${T.replyTo}"]`)?.focus();
  },
  fold2: ({ d }) => {
    T.folded.has(d.fold2) ? T.folded.delete(d.fold2) : T.folded.add(d.fold2);
    drawTalk();
  },
  retry: ({ go, p, d }) =>
    go('retry', { post: p.id, comment: d.retry, options: agentOptions(), chat: T.chat }),
  up: ({ d, go }) => {
    const [pid, cid] = d.up.split(':');
    const q = T.posts.find((x) => x.id === pid);
    const x = cid ? q.comments.find((y) => y.id === cid) : q;
    x.up = !x.up;
    go('mark', { post: pid, comment: cid, what: 'up', on: x.up });
    drawTalk();
  },
  solved: ({ p, go }) => {
    p.solved = !p.solved;
    go('mark', { post: p.id, what: 'solved', on: p.solved });
    drawTalk();
  },
  droppost: async ({ go, p }) => {
    if (await sure(w('deletePostSure'))) go('dropPost', { post: p.id });
  },
  toprompt: ({ p, d }) => {
    const x = p.comments.find((y) => y.id === d.toprompt);
    T.draft.chat = `${w('fromAsk')} "${p.title}":\n${x.text}\n\n`;
    T.refs.chat = [...p.refs];
    setMode('code');
    const f = bodyOf('chat').querySelector('[data-keep="chat"]');
    f.value = T.draft.chat;
    tall(f);
  },
};

export function listenToTalk() {
  $('main').addEventListener('focusout', () => hideMention());
  setInterval(() => {
    for (const c of document.querySelectorAll('.clock')) {
      const s = Math.max(0, Math.round((Date.now() - c.dataset.since) / 1000));
      c.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }
  }, 1000);
  // ---------- what clicks, typing and forms do ----------
  $('main').addEventListener('input', (e) => {
    const k = keepTyped(e);
    if (!e.isComposing) lookForMention(e.target);
    if (k === 'findpost' && !e.isComposing) {
      T.find = e.target.value;
      drawTalk();
    }
  });
  $('main').addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-sort]')) {
      T.sort = t.value;
      drawTalk();
    }
  });
  $('main').addEventListener('submit', (e) => {
    const f = e.target.closest('[data-form]');
    if (f) {
      e.preventDefault();
      submitTalk(f.dataset.form);
    }
  });
  $('main').addEventListener('click', async (e) => {
    const t = e.target.closest('.talk button');
    if (!t) return;
    const d = t.dataset;
    const c = chatNow();
    const p = T.posts.find((x) => x.id === T.post);
    const go = (a, b) => {
      api(a, b).catch(complain);
    };
    press(BUTTONS, d, { t, d, go, e, c, p });
  });
}
