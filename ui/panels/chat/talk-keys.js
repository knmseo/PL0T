/* Keys while you type a message: Enter sends, and the up arrow brings back what you sent before. */
import { mentionKey } from './mention.js';
import { answerTo, sendAnswers, turnOf2 } from './questions.js';
import { T } from './state.js';
import { submitTalk } from './talk.js';
import { prepNow } from '../../prep/state.js';
import { nextItem, recall } from '../../shared/typing.js';

/* What you sent before in this place, the newest first */
function sentIn(form) {
  const texts =
    form === 'chat'
      ? T.chats.flatMap((c) => c.turns).filter((t) => !t.step)
      : form.startsWith('prep:')
        ? prepNow().turns
        : T.posts.flatMap((p) => p.comments.filter((c) => c.by !== 'claude'));
  return [...new Set([...texts].sort((a, b) => b.at - a.at).map((t) => t.text))].slice(0, 50);
}

function recallKey(e) {
  const way = { ArrowUp: 1, ArrowDown: -1 }[e.code];
  const form = e.target.closest('[data-form]')?.dataset.form;
  if (!way || !form || e.shiftKey || !e.target.matches('textarea')) return false;
  if (!recall(e.target, way, sentIn(form))) return false;
  e.preventDefault();
  return true;
}

/* A new line inside a list */
function listKey(e) {
  if (e.isComposing || !e.target.matches('textarea:not(.bare)') || !nextItem(e.target)) return false;
  e.preventDefault();
  return true;
}

export function talkKey(e) {
  // true when handled. Enter sends, Shift+Enter makes a new line
  if (mentionKey(e) || recallKey(e)) return true;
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
  if (!f || e.shiftKey) return listKey(e);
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
