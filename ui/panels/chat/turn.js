/* One message and its answer. */
import { cpBtn } from '../../shared/copy.js';
import { esc } from '../../shared/dom.js';
import { PATHISH, fileNamed, goBtn, inlineText, md, preBox } from '../../shared/markdown.js';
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
  `<span class="chip${r.el ? ' el' : ''}"${r.el ? ` title="${esc(r.el.sel)}"` : ''}>${r.el ? `&lt;${esc(r.el.name)}&gt;${r.el.text ? ` <small>${esc(r.el.text.slice(0, 30))}</small>` : ''}` : esc(base(r.path))}${r.fn ? ` <small>${esc(r.fn)}</small>` : ''}${i == null ? '' : `<button data-unref="${i}" aria-label="${w('remove')}">x</button>`}</span>`;

export const doing = (d, t, id) =>
  `<div class="doing"><span class="spin" aria-hidden="true"></span> ${esc(d ? w('do_' + d.k) : w('do_start'))} <span class="dim">${esc(d?.t || '')}</span> <span class="dim clock" data-since="${t}"></span><button data-stop="${id}">${w('stop')}</button></div>`;
export const trouble = (x, retry) =>
  `<div class="say warn">${esc(w('err_' + x.error, x.engine || 'claude'))}${x.detail ? preBox(x.detail) : ''}<div class="acts">${x.error === 'signin' || x.error === 'missing' ? `<button data-accounts>${w('openAccounts')}</button>` : ''}${retry}</div></div>`;

/* What you said, then what came back: a block each, with the answer in short sections that each have a heading */
const youSaid = (t, tag = '') =>
  `<div class="who1"><b>${w('you')}</b>${tag}<span class="dim">${ago(t.at)}</span></div><div class="said">${esc(t.text).replace(/\n/g, '<br>')}${t.refs?.length ? `<div class="chips">${t.refs.map((x) => refChip(x)).join('')}</div>` : ''}</div>`;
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

export function turnHtml(c, t, last) {
  const r = t.report;
  const sec = (k, v, cls = '') => `<section class="sec ${cls}"><h3>${w(k)}</h3>${v}</section>`;
  const many = (l) =>
    l.length === 1
      ? `<p>${inlineText(l[0])}</p>`
      : `<ul>${l.map((x) => `<li>${inlineText(x)}</li>`).join('')}</ul>`;
  const lv = level();
  const more = lv === 2 || T.more.has(t.id);
  const told = !!t.full && !(r && (r.did.length || r.steps.length || t.diff?.length || t.design?.version));
  let folded = 0; // told: nothing was changed or planned, so its own words are the answer and come first. Relaxed folds away what it chose, minimal the findings too
  let h = `<article class="turn">${youSaid(t, `<span class="tag">${t.step ? `${w('step')} ${t.step.n} / ${t.step.of}` : w('mode_' + t.mode)}</span>`)}${claudeSaid(t)}<div class="ans">`;
  if (t.running) return h + doing(t.doing, t.at, t.id) + '</div></article>';
  if (r) {
    if (t.mode === 'plan' && r.steps.length && !t.diff)
      h += sec(
        'planned',
        last && c.plan
          ? `<ol class="plsteps">${c.plan.steps
              .slice(0, 12)
              .map(
                (s, i) =>
                  `<li class="${s.done ? 'done' : ''}">${i + 1}. ${esc(s.title)}${s.blocks?.length ? ` <span class="dim">${num(s.blocks.length, 'k_actions')}</span>` : ''}</li>`,
              )
              .join(
                '',
              )}</ol>${c.plan.steps.length > 12 ? `<p class="dim">+${c.plan.steps.length - 12}</p>` : ''}`
          : `<p>${num(r.steps.length, 'stepsN')}</p>`,
      );
    if (t.diff?.length)
      h += sec(
        'pf_changed',
        t.diff
          .slice(0, 24)
          .map(
            (d) =>
              `<div class="gd ${{ '+': 'add', '-': 'del', '~': 'mod' }[d.k]}"><b>${d.k}</b><span>${diffText(d)}</span></div>`,
          )
          .join('') + (t.diff.length > 24 ? `<p class="dim">+${t.diff.length - 24}</p>` : ''),
      );
    if (t.odd) h += `<p class="warn">! ${num(t.odd, 'pf_odd')}</p>`;
    if (t.plan) h += `<div class="acts"><button data-blue="${t.id}">${w('bp_see')}</button></div>`;
    if (r.did.length) h += sec('did', many(r.did), 'lead');
    if (t.design?.version) h += `<div class="chips dsmade">${designChip(t.design)}</div>`;
    if (told) h += `<div class="md">${md(t.full)}</div>`;
  } else {
    if (t.design?.version) h += `<div class="chips dsmade">${designChip(t.design)}</div>`;
    if (t.full) h += `<div class="md">${md(t.full)}</div>`;
  }
  if (t.files?.length)
    h += sec(
      'filesL',
      `<div class="chips">${t.files.map((f) => fileChip((f.how === 'new' ? '+ ' : '') + f.path, f.off ? ' off' : '')).join('')}</div>${t.files.some((f) => f.off) ? `<p class="warn">! ${w('offPlan')}</p>` : ''}`,
    );
  if (r) {
    if (r.found.length) {
      if (more || (lv && !told)) h += sec('found', many(r.found));
      else folded += r.found.length;
    }
    if (r.decided.length && !more) folded += r.decided.length;
    else if (r.decided.length)
      h += sec(
        'decided',
        r.decided
          .map(
            (d) =>
              `<p>${inlineText(d.chose)}${d.instead ? ` <span class="dim">${w('insteadOf')} ${inlineText(d.instead)}</span>` : ''}${d.why ? `<br><span class="dim">${inlineText(d.why)}</span>` : ''}</p>`,
          )
          .join(''),
      );
    if (r.next) h += sec('next', `<p>${inlineText(r.next)}</p>`);
    h += namedFiles(c, t, told);
  }
  if (t.error) h += trouble(t, `<button data-again="${t.id}">${w('again')}</button>`);
  if (t.denied?.length)
    h += `<div class="say warn">${w(t.denied[0].net ? 'blockedNet' : 'blocked', t.engine || 'claude')}${t.denied.map((d) => preBox(d.command)).join('')}${last ? `<div class="acts"><button data-allow="${t.id}">${w(t.denied[0].net ? 'allowNet' : 'allowOnce')}</button></div>` : ''}</div>`;
  if (t.undone)
    h += `<div class="dim">${w('undone')}: ${t.undone.done.map(base).map(esc).join(', ') || '0'}${t.undone.kept.length ? `<div class="warn">${w('undoKept')}: ${t.undone.kept.map(base).map(esc).join(', ')}</div>` : ''}</div>`;
  const open = T.full.has(t.id);
  const n = (t.full || '').split('\n').length;
  const foot = `${cpBtn('turn:' + t.id)}${lv < 2 && (folded || T.more.has(t.id)) ? `<button data-more="${t.id}">${T.more.has(t.id) ? '[-]' : '[+]'} ${w('y_details')}</button>` : ''}${r && t.full && !told && (more || lv === 2) ? `<button data-full2="${t.id}">${open ? '[-]' : '[+]'} ${w('fullAnswer')}, ${num(n, 'lines')}</button>` : ''}${t.undo && !t.undone?.done.length ? `<button data-undo="${t.id}">&lt;- ${w('undoTurn')}</button>` : ''}${G.s?.groups?.some((g) => g.id === t.id) ? `<button data-gcommit="${t.id}">${w('g_commitThis')}</button>` : ''}`;
  if (foot) h += `<div class="foot2">${foot}</div>`;
  if (r && open && !told) h += `<div class="md">${md(t.full)}</div>`;
  if (r?.asks.length) h += asksBox(t, last);
  return h + '</div></article>';
}
