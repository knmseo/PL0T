/* One message and its answer. */
import { uploadChip } from '../../shared/attach.js';
import { cpBtn } from '../../shared/copy.js';
import { esc } from '../../shared/dom.js';
import { PATHISH, fileNamed, goBtn, inlineText, md, preBox, mdOnce } from '../../shared/markdown.js';
import { AI, ago, base, num, w } from '../../shared/text.js';
import { files } from '../../shell/state.js';
import { G } from '../git/state.js';
import { level } from '../map/links.js';
import { designChip } from '../preview/design.js';
import { tokensHtml } from './engines.js';
import { asksBox } from './questions.js';
import { T } from './state.js';

// ---------- small pieces ----------
export const fileChip = (p, extra = '') => {
  const real = p.replace(/^\+\s*/, '');
  const known = files.has(real);
  return `<button class="chip file${extra}"${known ? ` data-go="${esc(real)}"` : ' disabled'} title="${esc(real)}">${/^\+/.test(p) ? '+ ' : ''}${esc(base(real))}</button>`;
};
export const refChip = (r, i) =>
  r.file
    ? uploadChip(r.file, i)
    : `<span class="chip${r.el ? ' el' : ''}"${r.el ? ` title="${esc(r.el.sel)}"` : ''}>${r.el ? `&lt;${esc(r.el.name)}&gt;${r.el.text ? ` <small>${esc(r.el.text.slice(0, 30))}</small>` : ''}` : esc(base(r.path))}${r.fn ? ` <small>${esc(r.fn)}</small>` : ''}${i == null ? '' : `<button data-unref="${i}" aria-label="${w('remove')}">x</button>`}</span>`;

export const doing = (d, t, id) =>
  `<div class="doing"><span class="spin" aria-hidden="true"></span> ${esc(d ? w('do_' + d.k) : w('do_start'))} <span class="dim">${esc(d?.t || '')}</span> <span class="dim clock" data-since="${t}"></span><button data-stop="${id}">${w('stop')}</button></div>`;
/* An answer while it is being written */
export const liveBox = (t) =>
  `<div class="md" data-live="${t.id}">${t.doing?.live ? md(t.doing.live) : ''}</div>`;

/* New words for an answer that is on screen. Only its own box changes. False: it isn't there, so draw everything */
export function showLive(id, d) {
  const box = document.querySelector(`[data-live="${CSS.escape(id)}"]`);
  const line = box?.nextElementSibling;
  if (!line?.matches('.doing')) return false;
  const html = d?.live ? md(d.live) : '';
  if (box.seen !== html) box.innerHTML = box.seen = html;
  const [, what] = line.children;
  line.childNodes[1].textContent = ` ${d ? w('do_' + d.k) : w('do_start')} `;
  what.textContent = d?.t || '';
  return true;
}

export const trouble = (x, retry) =>
  `<div class="say warn">${esc(w('err_' + x.error, x.engine || 'claude'))}${x.detail ? preBox(x.detail) : ''}<div class="acts">${x.error === 'signin' || x.error === 'missing' ? `<button data-accounts>${w('openAccounts')}</button>` : ''}${retry}</div></div>`;

/* What you said, then what came back: a block each, with the answer in short sections that each have a heading */
const youSaid = (t, tag = '') =>
  `<div class="who1"><b>${w('you')}</b>${tag}<span class="dim">${ago(t.at)}</span></div><div class="said"><div class="md">${mdOnce(t.text)}</div>${t.refs?.length ? `<div class="chips">${t.refs.map((x) => refChip(x)).join('')}</div>` : ''}</div>`;
const claudeSaid = (t) =>
  `<div class="who1 cl"><b>${AI[t.engine] || 'Claude'}</b>${t.took ? `<span class="dim">${Math.max(1, Math.round(t.took / 1000))}s</span>` : ''}${tokensHtml(t.tokens)}</div>`;

export const diffText = (d) =>
  (d.order
    ? w('r_order')
    : (d.part
        ? `${w('r_part')}: `
        : d.goal
          ? `${w('goal')}: `
          : d.act
            ? `<span class="dim">${w('k_' + d.act)}</span> `
            : '') + esc(d.t)) + (d.was ? `<br><span class="dim">${w('r_was')} ${esc(d.was)}</span>` : '');

/* The files an answer talks about without having changed them, with what PL0T knows about each: the note at the top of the file, or else its kind and size */
function namedFiles(c, t, told) {
  const r = t.report;
  const text = [
    told ? t.full : '',
    ...r.did,
    ...r.found,
    r.next,
    ...r.asks.flatMap((a) => [
      a.question,
      ...a.options.flatMap((o) => [o.label, o.then || '', ...o.changes]),
    ]),
  ].join('\n');
  const own = new Set((t.files || []).map((f) => f.path));
  const l = [...new Set((text.match(PATHISH) || []).map(fileNamed))].filter((p) => p && !own.has(p));
  if (!l.length) return '';
  const made = (p) => c.turns.findIndex((x) => x.files?.some((f) => f.path === p && f.how === 'new'));
  const about = (p) => {
    const f = files.get(p);
    const m = made(p);
    return [
      f.note
        ? esc(f.note.length > 140 ? f.note.slice(0, 139) + '\u2026' : f.note)
        : `${esc(f.lang || '')}, ${num(f.lines, 'lines')}`,
      m >= 0 && c.turns[m] !== t ? w('madeHere') : '',
    ]
      .filter(Boolean)
      .join('. ');
  };
  return `<section class="sec"><h3>${w('named')}</h3><ul class="named">${l
    .slice(0, 6)
    .map((p) => `<li>${goBtn(p, esc(p))} <span class="dim">${about(p)}</span></li>`)
    .join('')}</ul></section>`;
}

const section = (k, inner, cls = '') => `<section class="sec ${cls}"><h3>${w(k)}</h3>${inner}</section>`;
const oneOrMany = (l) =>
  l.length === 1
    ? `<p>${inlineText(l[0])}</p>`
    : `<ul>${l.map((x) => `<li>${inlineText(x)}</li>`).join('')}</ul>`;
/* The first ones, and how many more there are */
const firstOf = (l, max, html) => [
  l.slice(0, max).map(html).join(''),
  l.length > max ? `<p class="dim">+${l.length - max}</p>` : '',
];

/* The steps of a new plan. Only the last answer shows them all: after that the plan line has them. */
function plannedHtml(c, r, last) {
  if (!last || !c.plan) return section('planned', `<p>${num(r.steps.length, 'stepsN')}</p>`);
  const [steps, more] = firstOf(c.plan.steps, 12, (s, i) => {
    const acts = s.blocks?.length ? ` <span class="dim">${num(s.blocks.length, 'k_actions')}</span>` : '';
    return `<li class="${s.done ? 'done' : ''}">${i + 1}. ${esc(s.title)}${acts}</li>`;
  });
  return section('planned', `<ol class="plsteps">${steps}</ol>${more}`);
}

function changedHtml(diff) {
  const cls = { '+': 'add', '-': 'del', '~': 'mod' };
  return section(
    'pf_changed',
    firstOf(
      diff,
      24,
      (d) => `<div class="gd ${cls[d.k]}"><b>${d.k}</b><span>${diffText(d)}</span></div>`,
    ).join(''),
  );
}

function filesHtml(t) {
  const chips = t.files.map((f) => fileChip((f.how === 'new' ? '+ ' : '') + f.path, f.off ? ' off' : ''));
  const off = t.files.some((f) => f.off) ? `<p class="warn">! ${w('offPlan')}</p>` : '';
  return section('filesL', `<div class="chips">${chips.join('')}</div>${off}`);
}

const decidedHtml = (l) =>
  section(
    'decided',
    l
      .map((d) => {
        const instead = d.instead
          ? ` <span class="dim">${w('insteadOf')} ${inlineText(d.instead)}</span>`
          : '';
        const why = d.why ? `<br><span class="dim">${inlineText(d.why)}</span>` : '';
        return `<p>${inlineText(d.chose)}${instead}${why}</p>`;
      })
      .join(''),
  );

/* Commands that weren't allowed. You can allow them, once. */
function deniedHtml(t, last) {
  const { net } = t.denied[0];
  const allow = last
    ? `<div class="acts"><button data-allow="${t.id}">${w(net ? 'allowNet' : 'allowOnce')}</button></div>`
    : '';
  return `<div class="say warn">${w(net ? 'blockedNet' : 'blocked', t.engine || 'claude')}${t.denied.map((d) => preBox(d.command)).join('')}${allow}</div>`;
}

function undoneHtml({ done, kept }) {
  const names = (l) => l.map(base).map(esc).join(', ');
  const left = kept.length ? `<div class="warn">${w('undoKept')}: ${names(kept)}</div>` : '';
  return `<div class="dim">${w('undone')}: ${names(done) || '0'}${left}</div>`;
}

/* What came out of it: a plan or changes to one, what was done, a mockup */
function resultHtml(c, t, last, told) {
  const r = t.report;
  const made = t.design?.version ? `<div class="chips dsmade">${designChip(t.design)}</div>` : '';
  const words = t.full ? `<div class="md">${md(t.full)}</div>` : '';
  if (!r) return made + words;
  return [
    t.mode === 'plan' && r.steps.length && !t.diff ? plannedHtml(c, r, last) : '',
    t.diff?.length ? changedHtml(t.diff) : '',
    t.odd ? `<p class="warn">! ${num(t.odd, 'pf_odd')}</p>` : '',
    t.plan ? `<div class="acts"><button data-blue="${t.id}">${w('bp_see')}</button></div>` : '',
    r.did.length ? section('did', oneOrMany(r.did), 'lead') : '',
    made,
    told ? words : '',
  ].join('');
}

/* What it found, chose and suggests next. Relaxed folds away what it chose, minimal the findings too. -> the text, and how much is folded */
function findingsHtml(c, t, told, more) {
  const r = t.report;
  const showFound = more || (level() && !told);
  const html = [
    r.found.length && showFound ? section('found', oneOrMany(r.found)) : '',
    r.decided.length && more ? decidedHtml(r.decided) : '',
    r.next ? section('next', `<p>${inlineText(r.next)}</p>`) : '',
    namedFiles(c, t, told),
  ].join('');
  return [html, (showFound ? 0 : r.found.length) + (more ? 0 : r.decided.length)];
}

/* The small buttons below an answer */
function footHtml(t, { folded, told, more }) {
  const lv = level();
  const sign = (on) => (on ? '[-]' : '[+]');
  const details = lv < 2 && (folded || T.more.has(t.id));
  const whole = t.report && t.full && !told && (more || lv === 2);
  return [
    cpBtn('turn:' + t.id),
    details ? `<button data-more="${t.id}">${sign(T.more.has(t.id))} ${w('y_details')}</button>` : '',
    whole
      ? `<button data-full2="${t.id}">${sign(T.full.has(t.id))} ${w('fullAnswer')}, ${num(t.full.split('\n').length, 'lines')}</button>`
      : '',
    t.undo && !t.undone?.done.length ? `<button data-undo="${t.id}">&lt;- ${w('undoTurn')}</button>` : '',
    G.s?.groups?.some((g) => g.id === t.id)
      ? `<button data-gcommit="${t.id}">${w('g_commitThis')}</button>`
      : '',
  ].join('');
}

/* Nothing was changed or planned, so its own words are the answer and come first */
function onlyTold(t) {
  const r = t.report;
  const did = r && (r.did.length || r.steps.length || t.diff?.length || t.design?.version);
  return !!t.full && !did;
}

export function turnHtml(c, t, last) {
  const r = t.report;
  const kind = t.step ? `${w('step')} ${t.step.n} / ${t.step.of}` : w('mode_' + t.mode);
  const top = `<article class="turn">${youSaid(t, `<span class="tag">${kind}</span>`)}${claudeSaid(t)}<div class="ans">`;
  if (t.running) return `${top}${liveBox(t)}${doing(t.doing, t.at, t.id)}</div></article>`;
  const more = level() === 2 || T.more.has(t.id);
  const told = onlyTold(t);
  const [findings, folded] = r ? findingsHtml(c, t, told, more) : ['', 0];
  const foot = footHtml(t, { folded, told, more });
  return [
    top,
    resultHtml(c, t, last, told),
    t.files?.length ? filesHtml(t) : '',
    findings,
    t.error ? trouble(t, `<button data-again="${t.id}">${w('again')}</button>`) : '',
    t.denied?.length ? deniedHtml(t, last) : '',
    t.undone ? undoneHtml(t.undone) : '',
    foot ? `<div class="foot2">${foot}</div>` : '',
    r && T.full.has(t.id) && !told ? `<div class="md">${md(t.full)}</div>` : '',
    r?.asks.length ? asksBox(t, last) : '',
    '</div></article>',
  ].join('');
}
