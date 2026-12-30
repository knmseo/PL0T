/* What a question or an answer looks like as a box on the open space. */
import { composer } from '../panels/chat/chat.js';
import { tokensHtml } from '../panels/chat/engines.js';
import { asksBox } from '../panels/chat/questions.js';
import { T } from '../panels/chat/state.js';
import { doing, trouble } from '../panels/chat/turn.js';
import { cpBtn } from '../shared/copy.js';
import { esc } from '../shared/dom.js';
import { md } from '../shared/markdown.js';
import { AI, ago, num, w } from '../shared/text.js';
import { narrow } from '../shell/panes.js';
import { PREP } from '../shell/windows.js';
import { rootsOf } from './plan.js';
import { focusSpace } from './space.js';
import { R, prepNow } from './state.js';

/* Blank boxes with something typed in them wait here until you come back */
export const blankKey = (b) => 'prep:' + b.id;
export const typed = (b) => (T.draft[blankKey(b)] || '').trim() || b.sent;

// ---------- the open space, on the right ----------
const wordsHtml = (x) => (x ? `<blockquote class="quoted">${esc(x)}</blockquote>` : '');

/* Every question and answer as boxes, then the blank ones you're typing in */
export function prepBoxes(p) {
  const out = [];
  const dots = `<button class="x2" data-r="boxmenu" aria-label="${w('r_more')}" title="${w('r_more')}">...</button>`;
  for (const t of p.turns) {
    const v = t.v && p.log.find((x) => x.v === t.v);
    const n = (t.notes || []).filter((id) => p.notes.some((x) => x.id === id)).length;
    const done = p.turns.some((x) => x.from === t.id && x.reply);
    const title = t.title || (t.running ? '' : t.from ? '' : t.text.replace(/\s+/g, ' ').slice(0, 60));
    out.push({
      id: 'q' + t.id,
      up: t.from ? 'a' + t.from : null,
      side: 'beside',
      at: t.pos || null,
      area: t.from ? null : t.region || null,
      also: p.links.filter((l) => l.to === t.id).map((l) => 'a' + l.from),
      cls: 'q',
      head: `<b>${w('you')}</b><span class="dim">${ago(t.at)}</span><span class="gap"></span>${dots}`,
      body: `${wordsHtml(t.words)}<div class="asked">${esc(t.text).replace(/\n/g, '<br>')}</div>`,
      far: esc(t.text.replace(/\s+/g, ' ').slice(0, 120)),
    });
    out.push({
      id: 'a' + t.id,
      up: 'q' + t.id,
      side: 'under',
      at: t.apos || null,
      grab: !t.running && !!t.full,
      cls: `a${t.running ? ' busy' : ''}`,
      head: `<b>${esc(title || AI[t.engine] || 'Claude')}</b><span class="dim">${title ? (AI[t.engine] || 'Claude') + (t.took ? ', ' : '') : ''}${t.took ? Math.max(1, Math.round(t.took / 1000)) + 's' : ''}</span>${tokensHtml(t.tokens)}<span class="gap"></span>${t.full ? cpBtn('turn:' + t.id, 'x2') : ''}${dots}`,
      body: t.running
        ? doing(t.doing, t.at, t.id)
        : `${t.full ? `<div class="md">${md(t.full)}</div>` : ''}${t.error ? trouble(t, `<button data-r="again" data-id="${t.id}">${w('again')}</button>`) : ''}`,
      foot: t.running
        ? ''
        : `${t.odd ? `<p class="warn">! ${num(t.odd, 'pf_odd')}</p>` : ''}${v || n ? `<div class="kept">${v ? `<button data-r="see" data-v="${v.v}"><b>v${v.v}</b> ${esc(v.message)}</button>` : ''}${n ? `<button data-r="seenotes">+ ${num(n, 'r_notesN')}</button>` : ''}</div>` : ''}${t.report?.asks.length ? asksBox(t, !done) : ''}`,
      far: `${t.title ? `<b>${esc(t.title)}</b>` : ''}${t.error ? `<span class="warn">! ${esc(w('err_' + t.error, t.engine || 'claude'))}</span>` : t.running ? w('pl_working') : esc((t.gist || t.full || '').replace(/[#*`]/g, '').slice(0, 260))}`,
    });
  }
  for (const b of R.blanks) {
    const box = {
      id: 'q' + b.id,
      up: b.from ? 'a' + b.from : null,
      side: 'beside',
      at: b.at,
      area: b.region || null,
      also: b.links,
    };
    const asked = `<div class="asked">${esc(b.sent).replace(/\n/g, '<br>')}</div>`;
    const hint = w(b.from ? 'r_goon' : 'r_hint');
    out.push(
      b.sent
        ? { ...box, cls: 'q', head: `<b>${w('you')}</b>`, body: wordsHtml(b.words) + asked }
        : {
            ...box,
            fresh: true,
            cls: 'q pnew',
            body: wordsHtml(b.words) + composer(blankKey(b), hint, w('r_send'), '', ''),
          },
    );
  }
  return out;
}

/* Each region with its name, how many lines share it and how much they know */
export const prepAreas = (p) =>
  p.regions.map((x) => {
    const l = rootsOf(p, x.id);
    const ids = new Set(l.map((t) => t.id));
    const n = p.notes.filter((k) => k.region === x.id || ids.has(k.line)).length;
    return {
      id: x.id,
      at: x.pos || null,
      w: x.size?.[0] || 0,
      h: x.size?.[1] || 0,
      keep: { name: x.name },
      head: `<input class="bare hi" data-region="${x.id}" value="${esc(x.name)}" size="${Math.max(
        8,
        Math.min(
          44,
          [...x.name].reduce((k, ch) => k + (ch > '\u1100' ? 2 : 1), 1),
        ),
      )}" aria-label="${w('rg_name')}"><span class="dim">${num(l.length, 'rg_linesN')}</span><button data-r="regionnotes" data-id="${x.id}" title="${w('rg_know')}">${num(n, 'r_notesN')}</button><button class="x2" data-r="regionmenu" data-id="${x.id}" aria-label="${w('r_more')}" title="${w('r_more')}">...</button>`,
    };
  });
export const newKey = () => Math.random().toString(36).slice(2, 12).padEnd(8, '0');

/* Opening an empty project: a blank box waits in the middle. Otherwise the keys go to the space. */
export function firstAsk() {
  const p = prepNow();
  if (!p || PREP?.part === 'plan') return;
  if (!p.turns.length && !R.blanks.length && !narrow()) R.plane?.ask();
  else focusSpace();
}
