/* What is on the open space as boxes: questions, answers, the ideas in an answer, your memos, and the regions around them. */
import { shownIdeas } from '../../shared/ideas.js';
import { composer } from '../panels/chat/chat.js';
import { tokensHtml } from '../panels/chat/engines.js';
import { asksBox } from '../panels/chat/questions.js';
import { T } from '../panels/chat/state.js';
import { doing, liveBox, refChip, trouble } from '../panels/chat/turn.js';
import { cpBtn } from '../shared/copy.js';
import { esc } from '../shared/dom.js';
import { bareText, mdOnce } from '../shared/markdown.js';
import { AI, ago, num, w } from '../shared/text.js';
import { narrow } from '../shell/panes.js';
import { PREP } from '../shell/windows.js';
import { fileBox } from './file-boxes.js';
import { boxOf, ideaBoxId, ideaBoxes, ideaList, ideaTitle, rowOf } from './ideas.js';
import { memoBox } from './memos.js';
import { rootsOf } from './notes.js';
import { cells, titleWide, wideFor } from './shape.js';
import { focusSpace } from './space.js';
import { R, nameOfTurn, planTitle, prepNow } from './state.js';

/* Blank boxes with something typed in them wait here until you come back */
export const blankKey = (b) => 'prep:' + b.id;
export const typed = (b) =>
  (T.draft[blankKey(b)] || '').trim() || b.sent || (b.refs?.length && !b.on ? ' ' : '');
export const newKey = () => Math.random().toString(36).slice(2, 12).padEnd(8, '0');

const oneLine = (text, max) => text.replace(/\s+/g, ' ').slice(0, max);
const said = (text) => `<div class="asked md">${mdOnce(text)}</div>`;
export const dots = () =>
  `<button class="x2" data-r="boxmenu" aria-label="${w('r_more')}" title="${w('r_more')}">...</button>`;

/* What a box's id stands for: { kind, turn, idea } */
export function partsOf(id) {
  const [, kind, turn, idea] = /^([qaimf])(\w+)(?:\.([\d.]+))?$/.exec(id || '') || [];
  return { kind, turn, idea };
}
export const turnIn = (p, id) => p.turns.find((t) => t.id === partsOf(id).turn) || null;

/* Where something asked from an answer hangs: on the answer, or on an idea that was taken out of it. part: the row it's about, so its line starts there */
const hangsOn = (p, from, idea) => from && boxOf(p, idea ? ideaBoxId(from, idea) : 'a' + from);
const rowFor = (p, from, idea) => from && idea && rowOf(p, ideaBoxId(from, idea));

// ---------- questions ----------
const wordsHtml = (x) => (x ? `<blockquote class="quoted">${esc(x)}</blockquote>` : '');

function ideaName(p, { turn, idea }) {
  const t = p.turns.find((x) => x.id === turn);
  return (t && idea && ideaTitle(t, idea)) || (t ? nameOfTurn(t) : '');
}

/* A line can hang on the box of a file */
const onFile = (p, x) => (!x.from && p.files.some((f) => f.id === x.on) ? 'f' + x.on : null);
const filesHtml = (refs, edit) =>
  refs?.length ? `<div class="chips">${refs.map((r, i) => refChip(r, edit ? i : null)).join('')}</div>` : '';

/* What a question is about: files, answers and ideas you picked, or the part it went on from when that has no box of its own */
function aboutHtml(p, x) {
  const { words, about, from, idea } = x;
  const files = onFile(p, x) ? '' : filesHtml(x.refs); // the box it hangs on shows it already
  const part = !words && rowFor(p, from, idea) ? ideaName(p, { turn: from, idea }) : '';
  const picked = (about || []).map(
    (x) => `<span class="chip">${esc(oneLine(ideaName(p, x), 60).replace(/[*\`]/g, ''))}</span>`,
  );
  return (
    files +
    wordsHtml(words || bareText(part)) +
    (picked.length ? `<div class="chips">${picked.join('')}</div>` : '')
  );
}

const alsoOf = (p, id, about) => [
  ...p.links.filter((l) => l.to === id).map((l) => 'a' + l.from),
  ...(about || []).map((x) => hangsOn(p, x.turn, x.idea)),
];

/* The plan a line starts with, when it isn't made there */
function planTag(p, t) {
  const x = t.plan && t.of !== t.plan && p.plans.length && p.plans.find((y) => y.id === t.plan);
  return x && !t.from
    ? `<button class="plantag" data-r="seeplan" data-id="${x.id}" title="${w('pl_knows')}">${esc(oneLine(planTitle(p, x), 40))}</button>`
    : '';
}

/* What stands over the question counts too */
const questionWide = (x, text = x.text) =>
  wideFor(`${x.words || ''}\n${text}`.trim(), { least: x.refs?.length || x.plan ? 40 : 30 });

const questionBox = (p, t) => ({
  id: 'q' + t.id,
  up: onFile(p, t) || hangsOn(p, t.from, t.idea),
  part: rowFor(p, t.from, t.idea),
  name: bareText(t.text, 120),
  side: 'beside',
  at: t.pos || null,
  area: t.from || onFile(p, t) ? null : t.region || null,
  also: alsoOf(p, t.id, t.about),
  cls: 'q',
  wide: questionWide(t),
  head: `<b>${w('you')}</b><span class="dim">${ago(t.at)}</span>${planTag(p, t)}<span class="gap"></span>${dots()}`,
  body: aboutHtml(p, t) + said(t.text),
  far: esc(bareText(t.text, 120)),
});

// ---------- answers ----------
function answerHead(t) {
  const who = AI[t.engine] || 'Claude';
  const title = t.title || (t.running || t.from ? '' : oneLine(t.text, 60));
  const took = t.took ? Math.max(1, Math.round(t.took / 1000)) + 's' : '';
  const by = title ? who + (took ? ', ' : '') : '';
  return `<b title="${esc(title)}">${esc(title || who)}</b><span class="dim">${by}${took}</span>${tokensHtml(t.tokens)}<span class="gap"></span>${t.full ? cpBtn('turn:' + t.id, 'x2') : ''}${dots()}`;
}

/* While it is being written you can read along. Once it's there: what it comes down to, and its ideas as a closed list. */
function answerBody(p, t) {
  if (t.running) return liveBox(t) + doing(t.doing, t.at, t.id);
  const failed = t.error ? trouble(t, `<button data-r="again" data-id="${t.id}">${w('again')}</button>`) : '';
  const { lead, ideas } = shownIdeas(t);
  const words = ideas.length ? lead || t.gist || '' : t.full;
  return (words ? `<div class="md">${mdOnce(words)}</div>` : '') + ideaList(p, t) + failed;
}

/* What the answer left behind: a version of a plan, notes, and questions for you */
function answerFoot(p, t) {
  if (t.running) return '';
  const x = t.v && p.plans.find((y) => y.id === t.of);
  const v = x?.log.find((y) => y.v === t.v);
  const n = (t.notes || []).filter((id) => p.notes.some((y) => y.id === id)).length;
  const answered = p.turns.some((y) => y.from === t.id && y.reply);
  const named = x && p.plans.length > 1 ? `${esc(oneLine(planTitle(p, x), 40))} ` : '';
  const plan = v
    ? `<button data-r="see" data-id="${x.id}" data-v="${v.v}"><b>${named}v${v.v}</b> ${esc(v.message)}</button>`
    : '';
  const notes = n ? `<button data-r="seenotes">+ ${num(n, 'r_notesN')}</button>` : '';
  return `${t.odd ? `<p class="warn">! ${num(t.odd, 'pf_odd')}</p>` : ''}${plan || notes ? `<div class="kept">${plan}${notes}</div>` : ''}${t.report?.asks.length ? asksBox(t, !answered) : ''}`;
}

/* What is left of it from far away */
function answerFar(t) {
  const words = t.error
    ? `<span class="warn">! ${esc(w('err_' + t.error, t.engine || 'claude'))}</span>`
    : t.running
      ? w('pl_working')
      : esc(bareText(shownIdeas(t).lead || t.gist, 260));
  return (t.title ? `<b>${esc(t.title)}</b>` : '') + words;
}

/* What you'd miss when the box is closed: it failed, or it asks you something */
const answerFlag = (p, t) =>
  t.error || (t.report?.asks.length && !p.turns.some((y) => y.from === t.id && y.reply))
    ? `<span class="warn">${t.error ? '!' : '?'}</span>`
    : '';

/* Broad enough for its title and its longest idea, so opening one doesn't change it. While it is being written it stays the same. */
function answerWide(t) {
  if (t.running) return null;
  const { lead, ideas } = shownIdeas(t);
  const least = Math.max(t.error || t.report?.asks.length ? 56 : 46, Math.min(66, cells(t.title || '') + 44));
  if (!ideas.length) return wideFor(t.full || '', { least });
  const head = lead || t.gist || '';
  const long = ideas.reduce((a, x) => ((x.text || '').length > a.length ? x.text : a), '');
  const list = ideas.filter((x) => !x.up).map((x) => `${x.title}        ${x.kind}`);
  return wideFor(`${head}\n${list.join('\n')}\n${long}`, { least, more: 3 });
}

const answerBox = (p, t) => ({
  id: 'a' + t.id,
  up: 'q' + t.id,
  side: 'under',
  at: t.apos || null,
  grab: !t.running && !!t.full,
  wide: answerWide(t),
  cls: `a${t.running ? ' busy' : ''}${shownIdeas(t).ideas.length ? ' listed' : ''}`,
  keepOpen: t.running,
  name:
    t.title || bareText(shownIdeas(t).lead || t.gist, 120) || (t.error ? w('err_' + t.error, t.engine) : ''),
  flag: answerFlag(p, t),
  head: answerHead(t),
  body: answerBody(p, t),
  foot: answerFoot(p, t),
  far: answerFar(t),
});

// ---------- a box you are typing in, or one that was just sent ----------
function blankBox(p, b) {
  const box = {
    id: 'q' + b.id,
    up: onFile(p, b) || hangsOn(p, b.from, b.idea),
    part: rowFor(p, b.from, b.idea),
    keepOpen: true,
    side: 'beside',
    at: b.at,
    area: onFile(p, b) ? null : b.region || null,
    also: [...(b.links || []), ...alsoOf(p, b.id, b.about)],
  };
  if (b.sent)
    return {
      ...box,
      wide: questionWide(b, b.sent),
      cls: 'q',
      head: `<b>${w('you')}</b>`,
      body: aboutHtml(p, b) + said(b.sent),
    };
  const hint = w(b.about ? 'r_hintPicked' : b.from ? 'r_goon' : 'r_hint');
  const form = composer(blankKey(b), hint, w('r_send'), '', onFile(p, b) ? '' : filesHtml(b.refs, true));
  return {
    ...box,
    fresh: true,
    cls: 'q pnew',
    head: planTag(p, b),
    body: aboutHtml(p, { ...b, refs: null }) + form,
  };
}

// ---------- all of them ----------
/* Every box can be closed to just its title. Not the one you're typing in, or one that is being written. */
function closable(b) {
  if (b.keepOpen) return b;
  const shut = R.shut.has(b.id);
  const word = w(shut ? 'r_openBox' : 'r_closeBox');
  const btn = `<button class="shut1" data-r="shut" aria-expanded="${!shut}" aria-label="${word}" title="${word}">${shut ? '&gt;' : 'v'}</button>`;
  if (!shut) return { ...b, head: btn + b.head };
  return {
    ...b,
    wide: titleWide(b.name),
    cls: b.cls + ' shut',
    head: `${btn}<b>${esc(b.name)}</b><span class="gap"></span>${b.flag || ''}${dots()}`,
    body: '',
    foot: '',
    far: esc(b.name),
  };
}

/* A folded box puts away everything that hangs on it, apart from the answer right under a question */
function putAway(boxes) {
  if (!R.folded.size) return boxes;
  const by = new Map(boxes.map((b) => [b.id, b]));
  const hidden = new Map();
  const under = (b) => {
    const up = b.up && by.get(b.up);
    if (!up || b.fresh) return null;
    if (R.folded.has(up.id) && !(up.id[0] === 'q' && b.side === 'under')) return up.id;
    return under(up);
  };
  for (const b of boxes) {
    const at = under(b);
    if (at) hidden.set(at, [...(hidden.get(at) || []), b.id]);
  }
  const gone = new Set([...hidden.values()].flat());
  return boxes
    .filter((b) => !gone.has(b.id))
    .map((b) =>
      hidden.has(b.id)
        ? {
            ...b,
            far: `${b.far || ''} <span class="acc">+${hidden.get(b.id).length}</span>`,
            foot: `${b.foot || ''}<button class="unfold" data-r="unfold">+ ${num(hidden.get(b.id).length, 'r_boxesN')}</button>`,
          }
        : b,
    );
}

const picked = (b) => (R.picked.has(b.id) ? { ...b, cls: b.cls + ' many' } : b);

export const prepBoxes = (p) =>
  putAway(
    [
      ...p.turns.flatMap((t) => [questionBox(p, t), answerBox(p, t), ...ideaBoxes(p, t)]),
      ...p.memos.map((m) => memoBox(p, m)),
      ...p.files.map((f) => fileBox(f)),
      ...R.blanks.map((b) => blankBox(p, b)),
    ].map(closable),
  ).map(picked);

// ---------- regions ----------
/* A name's field is as wide as its words; a Korean letter takes two places */
const roomFor = (name) => {
  const n = [...name].reduce((k, ch) => k + (ch > '\u1100' ? 2 : 1), 1);
  return Math.max(8, Math.min(44, n));
};

/* Each region with its name, how many lines share it, how much they know, and its plan */
export const prepAreas = (p) =>
  p.regions.map((x) => {
    const l = rootsOf(p, x.id);
    const ids = new Set(l.map((t) => t.id));
    const n = p.notes.filter((k) => k.region === x.id || ids.has(k.line)).length;
    const plan = x.plan && p.plans.find((y) => y.id === x.plan);
    const planBtn = plan
      ? `<button class="plantag" data-r="seeplan" data-id="${plan.id}" title="${w('pl_knowsAll')}">${esc(oneLine(planTitle(p, plan), 40))}</button>`
      : l.length
        ? `<button data-r="regionplan" data-id="${x.id}" title="${w('pl_regionWhy')}">+ ${w('plan1')}</button>`
        : '';
    return {
      id: x.id,
      at: x.pos || null,
      w: x.size?.[0] || 0,
      h: x.size?.[1] || 0,
      keep: { name: x.name },
      head: `<input class="bare hi" data-region="${x.id}" value="${esc(x.name)}" size="${roomFor(x.name)}" aria-label="${w('rg_name')}"><span class="dim">${num(l.length, 'rg_linesN')}</span><button data-r="regionnotes" data-id="${x.id}" title="${w('rg_know')}">${num(n, 'r_notesN')}</button>${planBtn}<button class="x2" data-r="regionmenu" data-id="${x.id}" aria-label="${w('r_more')}" title="${w('r_more')}">...</button>`,
    };
  });

/* Opening an empty project: a blank box waits in the middle. Otherwise the keys go to the space. */
export function firstAsk() {
  const p = prepNow();
  if (!p || PREP?.part === 'plan') return;
  if (!p.turns.length && !p.memos.length && !p.files.length && !R.blanks.length && !narrow()) R.plane?.ask();
  else focusSpace();
}
