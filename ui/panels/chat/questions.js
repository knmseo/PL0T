/* What the agent asks you: options to press, or an answer of your own. */
import { prepReply } from '../../prep/clicks.js';
import { drawPrep } from '../../prep/prep.js';
import { R } from '../../prep/state.js';
import { esc } from '../../shared/dom.js';
import { fileNamed, inlineText } from '../../shared/markdown.js';
import { w } from '../../shared/text.js';
import { sendChat } from './chat.js';
import { T } from './state.js';
import { drawTalk } from './talk.js';

/* One question: picking an answer sends it, together with what you typed under it; or just type your own. Several: pick or type an answer to each, then send them together. */
export const answerTo = (t, i) =>
  [t.report.asks[i].options[T.picks[t.id]?.[i]]?.label, (T.draft[`answer:${t.id}:${i}`] || '').trim()]
    .filter(Boolean)
    .join('\n');
const answered = (t) => t.report.asks.filter((a, i) => answerTo(t, i)).length;

export function answersText(t) {
  return !answered(t)
    ? ''
    : t.report.asks.length === 1
      ? `${t.report.asks[0].question}\n${answerTo(t, 0)}`
      : t.report.asks
          .map(
            (a, i) =>
              `${i + 1}. ${a.question}\n${answerTo(t, i) || 'No answer. Pick what fits best and tell me what you chose.'}`,
          )
          .join('\n\n');
}

export function dropAnswers(t) {
  delete T.picks[t.id];
  for (const k of Object.keys(T.draft)) if (k.startsWith(`answer:${t.id}:`)) delete T.draft[k];
}

/* What picking it leads to, on a line of its own. In older answers that was mixed in with the files. */
const optMore = (o) => {
  const at = o.changes.filter((x) => fileNamed(x) || /^\S+\.\w{1,8}$|\/$/.test(x));
  const then = o.then || o.changes.filter((x) => !at.includes(x)).join('. ');
  return (
    (then ? `<span class="dim">${inlineText(then).replace(/<\/?(button|a)\b[^>]*>/g, '')}</span>` : '') +
    (at.length ? `<span class="dim">${w('changes')} ${esc(at.join(', '))}</span>` : '')
  );
};
const asksHtml = (t, last) => {
  const l = t.report.asks;
  const many = l.length > 1;
  const n = answered(t);
  return (
    l
      .map(
        (a, i) =>
          `<div class="ask1"><div class="hi">${many ? `${i + 1}. ` : ''}${inlineText(a.question)}</div>${a.options.map((o, j) => `<button class="opt" data-pick="${t.id}:${i}:${j}"${many ? ` aria-pressed="${T.picks[t.id]?.[i] === j}"` : ''}${last ? '' : ' disabled'}><b>${j + 1}</b> ${esc(o.label)}${optMore(o)}</button>`).join('')}${last ? `<input type="text" class="own" data-keep="answer:${t.id}:${i}" placeholder="${w(a.options.length ? 'a_own' : 'a_type')}" aria-label="${esc(a.question)}">` : ''}</div>`,
      )
      .join('') +
    (last
      ? `<div class="acts"><button data-answers="${t.id}" class="${n === l.length ? 'main' : ''}"${n ? '' : ' disabled'}>${w(many ? 'a_send' : 'a_send1')}</button>${many ? `<span class="dim" data-count>${n} / ${l.length}</span>` : ''}</div>`
      : '')
  );
};
/* One question, one pick: what you typed goes along */
export const pickText = (t, i, j) => {
  T.picks[t.id] = { [i]: +j };
  const x = `${t.report.asks[i].question}\n${answerTo(t, i)}`;
  delete T.picks[t.id];
  return x;
};

/* While typing only the count changes, so the text box is never redrawn under you */
export function countAnswers(t) {
  if (!t) return;
  const b = document.querySelector(`[data-answers="${t.id}"]`);
  const n = answered(t);
  if (!b) return;
  b.disabled = !n;
  b.classList.toggle('main', n === t.report.asks.length);
  if (b.nextElementSibling) b.nextElementSibling.textContent = `${n} / ${t.report.asks.length}`;
}

/* The questions can be in a chat here or in one of Prep's */
export const turnOf2 = (id) =>
  T.chats.flatMap((c) => c.turns).find((t) => t.id === id) ||
  R.preps.flatMap((p) => p.turns).find((t) => t.id === id);

export async function sendAnswers(t) {
  const x = answersText(t);
  if (!x) return;
  if (
    t.mode
      ? await sendChat(x, {
          refs: [],
          mode: t.mode,
          ...(t.design
            ? { design: { screen: t.design.screen, version: t.design.version || t.design.from } }
            : {}),
        })
      : await prepReply(t.id, x)
  ) {
    dropAnswers(t);
    t.mode ? drawTalk() : drawPrep();
  }
}

export const asksBox = (t, last) =>
  `<section class="askbox${last ? '' : ' past'}"><h3>${w('asks', t.engine || 'claude')}</h3>${asksHtml(t, last)}</section>`;
