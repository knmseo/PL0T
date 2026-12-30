/* Chat and Inquiries together: drawing them, sending, and hearing what the agent does. */
import { takePlan } from '../../prep/plan.js';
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
import { SOLO, store } from '../../shared/store.js';
import { num, w } from '../../shared/text.js';
import { drawTitles, focusPane, showPane } from '../../shell/pane-view.js';
import { openSettings, signinNews } from '../../shell/settings.js';
import { P, bodyOf } from '../../shell/state.js';
import { drawBlueprint } from '../blueprint/show.js';
import { commitTurn } from '../git/actions.js';
import { drawAsk } from '../inquiries.js';
import { chatMenu, drawLine, prepMenu } from '../plan-line/line.js';
import { D, drawDesign, pickScreen, screenName, screens } from '../preview/design.js';
import { drawChat, pickChat, sendChat, setMode, setTalkOf, talkOf } from './chat.js';
import { buildPlan } from './plan.js';
import { answerTo, answersText, dropAnswers, pickText, sendAnswers, turnOf2 } from './questions.js';
import { focusPrompt, hintFiles } from './refs.js';
import { T, agentOptions, chatNow, chatsByUse, running, stateOf, talkTitle } from './state.js';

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
  document.title = (busy ? '* ' : '') + P.name + ' - PL0T';
}

export function stopRun() {
  const r = running();
  if (r) api('stop', { id: r.turn.id }).catch(() => {});
}

export async function submitTalk(form) {
  if (form === 'chat') {
    const t = chatNow()?.turns.at(-1);
    const set = t?.report?.asks.length ? answersText(t) : '';
    const ok = await sendBox('chat', (x) => sendChat([set, x].filter(Boolean).join('\n\n')));
    if (ok) {
      if (set) dropAnswers(t);
      drawTalk();
    }
    return;
  }
  if (form === 'post') {
    if (!draftOf('title')) return;
    const r = await api('post', {
      title: draftOf('title'),
      text: draftOf('body'),
      refs: T.refs.ask,
      options: agentOptions(),
      chat: T.chat,
    }).catch(complain);
    if (r?.post) {
      ['title', 'body'].forEach((key) => setDraft(key));
      T.refs.ask = [];
      T.writing = false;
      T.post = r.post;
      drawTalk();
      focusPane('ask');
    }
    return;
  }
  const id = form.slice(6);
  if (!draftOf(form)) return;
  const ok = await sendBox(
    form,
    async (x1) =>
      !!(
        await api('reply', {
          post: T.post,
          parent: id === T.post ? null : id,
          text:
            x1 +
            (T.refs.ask.length
              ? '\n\n' +
                T.refs.ask
                  .map((x) =>
                    x.el
                      ? `"${x.el.text || x.el.name}" (${x.el.sel})`
                      : '`' + x.path + '`' + (x.fn ? ` (${x.fn})` : ''),
                  )
                  .join(' ')
              : ''),
          options: agentOptions(),
          chat: T.chat,
        }).catch(complain)
      )?.comment,
  );
  if (ok) {
    T.refs.ask = [];
    T.replyTo = null;
    drawTalk();
  }
}

export function talkKey(e) {
  // true when handled. Enter sends, Shift+Enter makes a new line
  const f = e.target.closest('[data-form]');
  if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return false;
  if (e.target.matches('.own')) {
    e.preventDefault();
    if (e.isComposing) return true;
    const t = turnOf2(e.target.dataset.keep.split(':')[1]);
    const i = t.report.asks.findIndex((a, k) => !answerTo(t, k));
    if (i < 0) sendAnswers(t);
    else document.querySelector(`[data-keep="answer:${t.id}:${i}"]`).focus();
    return true;
  }
  if (e.target.matches('.bare')) {
    e.preventDefault();
    e.target.blur();
    return true;
  }
  if (!f || e.shiftKey) return false;
  if (e.target.matches('[data-keep="title"]')) {
    e.preventDefault();
    f.querySelector('textarea').focus();
    return true;
  }
  if (e.target.matches('textarea')) {
    e.preventDefault();
    f.closest('#prep') ? f.requestSubmit() : submitTalk(f.dataset.form);
    return true;
  }
  return false;
}

export function takeTalk(d, root) {
  setTalkOf(root);
  T.chats = d.chats || [];
  T.posts = d.posts || [];
  T.chat = store.get('chat:' + root);
  if (!chatNow()) T.chat = chatsByUse()[0]?.id || null;
}

export function hear(m) {
  // news from the app's engine
  const swap = (list, x) => {
    const i = list.findIndex((y) => y.id === x.id);
    if (i < 0) list.unshift(x);
    else list[i] = x;
  };
  if (m.type === 'chat') {
    const isNew = !T.chats.some((c) => c.id === m.chat.id);
    swap(T.chats, m.chat);
    if (isNew && !m.quiet) {
      T.chat = m.chat.id;
      T.stick = true;
      if (!SOLO) store.set('chat:' + talkOf, T.chat);
    }
    const t = m.chat.turns.at(-1);
    if (
      t?.design &&
      T.chat === m.chat.id &&
      (t.running || t.design.version) &&
      D.screen !== t.design.screen &&
      T.follow
    )
      pickScreen(t.design.screen);
    if (t && !t.running) T.follow = false;
    drawTalk();
    if (t?.design) drawDesign();
  }
  if (m.type === 'post') {
    swap(T.posts, m.post);
    drawTalk();
  }
  if (m.type === 'gone') {
    T.chats = T.chats.filter((c) => c.id !== m.gone);
    T.posts = T.posts.filter((p) => p.id !== m.gone);
    if (T.chat === m.gone) T.chat = null;
    if (T.post === m.gone) T.post = null;
    drawTalk();
  }
  if (m.type === 'signin') signinNews(m.signin);
}

export function listenToTalk() {
  setInterval(() => {
    for (const c of document.querySelectorAll('.clock')) {
      const s = Math.max(0, Math.round((Date.now() - c.dataset.since) / 1000));
      c.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }
  }, 1000);
  // ---------- what clicks, typing and forms do ----------
  $('main').addEventListener('input', (e) => {
    const k = keepTyped(e);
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
    const has = (k) => k in d;
    const go = (a, b) => {
      api(a, b).catch(complain);
    };
    if (has('unref')) {
      T.refs[t.closest('.pane').dataset.pane].splice(+d.unref, 1);
      drawTalk();
    } else if (has('mode')) setMode(d.mode);
    else if (has('stop')) go('stop', { id: d.stop });
    else if (has('accounts')) openSettings('accounts');
    else if (has('gcommit')) commitTurn(d.gcommit);
    else if (has('newscreen')) {
      pickScreen(null);
      focusPrompt('chat');
    } else if (has('screens')) {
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
    } else if (has('newchat')) {
      pickChat(null);
      focusPrompt('chat');
    } else if (has('allchats')) {
      e.stopPropagation();
      const b = t.getBoundingClientRect();
      chatMenu(b.left, b.bottom + 4);
    } else if (has('importmenu')) {
      e.stopPropagation();
      const b = t.getBoundingClientRect();
      prepMenu(b.left, b.bottom + 4);
    } else if (has('refresh')) takePlan(c.from.prep, c.from.parts, c.id);
    else if (has('run')) buildPlan();
    else if (has('pick')) {
      const [id, i, j] = d.pick.split(':');
      const x = c.turns.find((y) => y.id === id);
      const ds = x.design && { screen: x.design.screen, version: x.design.version || x.design.from };
      if (markAnswer(x, i, j)) drawTalk();
      else if (await sendChat(pickText(x, i, j), { refs: [], mode: x.mode, ...(ds ? { design: ds } : {}) }))
        dropAnswers(x);
    } else if (has('answers')) sendAnswers(c.turns.find((y) => y.id === d.answers));
    else if (has('again')) {
      const x = c.turns.find((y) => y.id === d.again);
      sendChat(x.text, {
        refs: x.refs,
        mode: x.mode,
        ...(x.design
          ? { design: { screen: x.design.screen, version: x.design.from, fresh: x.design.fresh } }
          : {}),
      });
    } else if (has('allow')) {
      const x = c.turns.find((y) => y.id === d.allow);
      sendChat(`${w('sayAllowed')}\n${x.denied.map((y) => y.command).join('\n')}`, {
        mode: 'code',
        refs: [],
        allow: x.id,
      });
    } else if (has('undo')) {
      if (await sure(w('undoSure'))) go('undo', { chat: c.id, turn: d.undo });
    } else if (has('more')) {
      T.stick = false;
      T.more.has(d.more) ? T.more.delete(d.more) : T.more.add(d.more);
      drawTalk();
    } else if (has('full2')) {
      T.stick = false;
      T.full.has(d.full2) ? T.full.delete(d.full2) : T.full.add(d.full2);
      drawTalk();
    } else if (has('write')) {
      T.writing = !T.writing;
      drawTalk();
      if (T.writing) focusPrompt('ask');
    } else if (has('post')) {
      T.post = d.post;
      T.writing = false;
      T.replyTo = null;
      drawTalk();
    } else if (has('posts')) {
      T.post = null;
      T.replyTo = null;
      drawTalk();
    } else if (has('cancel')) {
      T.writing = false;
      T.replyTo = null;
      T.refs.ask = [];
      drawTalk();
    } else if (has('reply')) {
      T.replyTo = T.replyTo === d.reply ? null : d.reply;
      drawTalk();
      if (T.replyTo) bodyOf('ask').querySelector(`[data-keep="reply:${T.replyTo}"]`)?.focus();
    } else if (has('fold2')) {
      T.folded.has(d.fold2) ? T.folded.delete(d.fold2) : T.folded.add(d.fold2);
      drawTalk();
    } else if (has('retry'))
      go('retry', { post: p.id, comment: d.retry, options: agentOptions(), chat: T.chat });
    else if (has('up')) {
      const [pid, cid] = d.up.split(':');
      const q = T.posts.find((x) => x.id === pid);
      const x = cid ? q.comments.find((y) => y.id === cid) : q;
      x.up = !x.up;
      go('mark', { post: pid, comment: cid, what: 'up', on: x.up });
      drawTalk();
    } else if (has('solved')) {
      p.solved = !p.solved;
      go('mark', { post: p.id, what: 'solved', on: p.solved });
      drawTalk();
    } else if (has('droppost')) {
      if (await sure(w('deletePostSure'))) go('dropPost', { post: p.id });
    } else if (has('toprompt')) {
      const x = p.comments.find((y) => y.id === d.toprompt);
      T.draft.chat = `${w('fromAsk')} "${p.title}":\n${x.text}\n\n`;
      T.refs.chat = [...p.refs];
      setMode('code');
      const f = bodyOf('chat').querySelector('[data-keep="chat"]');
      f.value = T.draft.chat;
      tall(f);
    }
  });
}
