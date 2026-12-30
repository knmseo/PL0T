/* The Diff panel: whatever you clicked in Git. A changed file, a commit, or a conflict to settle. */
import { tint } from '../../shared/tint.js';
import { esc } from '../../shared/dom.js';
import { put } from '../../shared/parts.js';
import { ago, base, dirOf, lang, num, w } from '../../shared/text.js';
import { P, bodyOf, files } from '../../shell/state.js';
import { drawHub } from '../github/github.js';
import { isHub } from '../github/state.js';
import { LETTERS, errorHtml, gbtn, refTags } from './git.js';
import { G, inMap, seen } from './state.js';

// ---------- the Diff pane ----------
const langOf = (p) =>
  files.get(inMap(p))?.lang ||
  {
    js: 'JavaScript',
    mjs: 'JavaScript',
    cjs: 'JavaScript',
    jsx: 'JavaScript',
    ts: 'TypeScript',
    tsx: 'TypeScript',
    css: 'CSS',
    sql: 'SQL',
    py: 'Python',
  }[p.split('.').pop()] ||
  '';

/* after(sign, line): what to show under a line. With it, line numbers can be clicked to write a comment. */
export function hunkHtml(f, h, acts, after, at) {
  let a = h.a;
  let b = h.b;
  const text = tint(
    h.lines.map((l) => (l.length > 1200 ? l.slice(1, 1200) + ' ...' : l.slice(1))).join('\n'),
    langOf(f.path),
  ).split('\n');
  return `<div class="hk"><div class="ha"><span class="dim">${w('line')} ${h.b || h.a}${h.in ? ` <span class="in">${esc(h.in.slice(0, 80))}</span>` : ''}</span><span class="gbs">${acts}</span></div>${h.lines
    .map((l, i) => {
      const k = l[0];
      const row =
        k === '\\'
          ? `<div class="dl no"><i></i><i></i><u></u><span>${w('g_noEnd')}</span></div>`
          : `<div class="dl ${k === '+' ? 'add' : k === '-' ? 'del' : ''}"><i${after && k === '-' ? ` data-hline="n${at}:L${a}"` : ''}>${k === '+' ? '' : a}</i><i${after && k !== '-' ? ` data-hline="n${at}:R${b}"` : ''}>${k === '-' ? '' : b}</i><u>${k === ' ' ? '' : k}</u><span>${text[i] || ' '}</span></div>${after ? after(k, k === '-' ? a : b) : ''}`;
      if (k !== '+' && k !== '\\') a++;
      if (k !== '-' && k !== '\\') b++;
      return row;
    })
    .join('')}</div>`;
}

export const counts = (f) => `<span class="ok">+${f.add}</span> <span class="minus">-${f.del}</span>`;

function sideHtml(f, side) {
  // the staged or the not yet staged part of one file
  const x = f[side];
  if (!x) return '';
  const st = side === 'staged';
  const p = esc(f.path);
  return (
    `<h2>${w(st ? 'g_staged' : 'g_unstaged')}<span class="dim">${counts(x)}</span></h2><div class="acts">${gbtn((st ? 'unstage:' : 'stage:') + p, w(st ? 'g_unstage' : 'g_stage'))}${st ? '' : gbtn('discard:' + p, w('g_discard'))}</div>` +
    (x.binary
      ? `<p class="dim">${w('g_binary')}</p>`
      : x.hunks
          .map((h) =>
            hunkHtml(
              x,
              h,
              x.whole || x.hunks.length < 2
                ? ''
                : st
                  ? gbtn(`unhunk:${h.id}`, w('g_unstage'))
                  : gbtn(`hunk:${h.id}`, w('g_stage')) + gbtn(`drophunk:${h.id}`, w('g_discard')),
            ),
          )
          .join('')) +
    (x.cutoff ? `<p class="warn">${w('g_cut')}</p>` : '')
  );
}

function conflictHtml(f) {
  const s = G.s;
  const mine = s.doing === 'rebase' ? w('g_already') : s.head;
  let i = -1;
  const who = (c) => {
    const n = c.theirName || w('g_theirs');
    return /^[0-9a-f]{40}$/.test(n) ? (s.incoming.includes(n) ? s.upstream : n.slice(0, 7)) : n;
  };
  if (f.whole) {
    const a = f.gone === 'ours';
    const b = f.gone === 'theirs';
    return `<p>${a || b ? `${w('g_goneOn')} ${esc(a ? mine : w('g_theirs'))}. ${w('g_changedOther')}` : w('g_wholeWhy')}</p><div class="acts">${gbtn('whole:ours', w(a ? 'g_letGo' : 'g_keep') + (a ? '' : ' ' + esc(mine)))}${gbtn('whole:theirs', w(b ? 'g_letGo' : 'g_keep') + (b ? '' : ' ' + w('g_theirs')))}</div>`;
  }
  const lines = (l, cls) =>
    tint(l.join('').replace(/\r?\n$/, ''), langOf(f.path))
      .split('\n')
      .map((x) => `<div class="dl ${cls}"><u></u><span>${x || ' '}</span></div>`)
      .join('');
  return (
    `<p class="dim">${f.left ? w('g_pickWhy') : w('g_noMarks')}</p>` +
    f.parts
      .map((c) => {
        if (c.same) {
          const n = c.same.length;
          return n > 8
            ? `<div class="hk">${lines(c.same.slice(0, 3), '')}<div class="dl no"><u></u><span>... ${num(n - 6, 'lines')}</span></div>${lines(c.same.slice(-3), '')}</div>`
            : `<div class="hk">${lines(c.same, '')}</div>`;
        }
        const k = ++i;
        const now = G.picks[k];
        const one = (v, t) =>
          `<button class="stop${now === v ? ' on' : ''}" data-gpick="${k}:${v}" aria-pressed="${now === v}">${t}</button>`;
        return `<div class="cf"><div class="gbs">${one('ours', esc(mine))}${one('theirs', esc(who(c)))}${one('both', w('g_both'))}${one('rev', w('g_rev'))}</div><div class="${now && now === 'theirs' ? 'out' : ''}"><div class="dim">${esc(mine)}</div>${lines(c.ours, 'add') || ''}</div><div class="${now === 'ours' ? 'out' : ''}"><div class="dim">${esc(who(c))}</div>${lines(c.theirs, 'the') || ''}</div></div>`;
      })
      .join('') +
    (f.left ? '' : `<div class="acts">${gbtn('resolved', w('g_resolved'), 'main')}</div>`)
  );
}

export function drawDiff() {
  const el = bodyOf('diff');
  if (!el || !seen('diff') || !P) return;
  if (!el.firstChild)
    el.innerHTML = '<div class="t1"></div><div class="scroll" tabindex="-1"></div><div class="t4"></div>';
  const [a, sc, d] = el.children;
  const f = G.d;
  const v = G.view;
  d.hidden = true;
  if (isHub(v)) return drawHub(a, sc, d);
  if (!v || !f) {
    a.hidden = true;
    put(sc, `<div class="blank"><p class="dim">${w('g_pickOne')}</p></div>`);
    return;
  }
  a.hidden = false;
  const open = (p) => (inMap(p) ? `<button data-open="${esc(inMap(p))}">${w('open')}</button>` : '');
  if (v.file) {
    put(
      a,
      `<div class="gtop"><span class="gwhere"><b class="hi">${esc(base(f.path))}</b> <span class="dim">${esc(dirOf(f.path))}</span></span><span class="gbs">${open(f.path)}<button class="ic" data-gmenu="file:${esc(f.path)}" aria-label="${w('g_moreFor')} ${esc(f.path)}">...</button></span></div>${errorHtml()}`,
    );
    put(
      sc,
      f.hidden
        ? `<p class="dim">${w('hidden')}</p>`
        : f.conflict
          ? conflictHtml(f)
          : f.clean
            ? `<p class="dim">${w('g_same')}</p>`
            : sideHtml(f, 'staged') + sideHtml(f, 'unstaged'),
    );
    if (f.conflict && f.left) {
      const n = G.picks.filter(Boolean).length;
      d.hidden = false;
      put(
        d,
        `<div class="r"><span class="dim">${n} / ${f.left}</span>${gbtn('resolve', w('g_resolve'), 'main', n < f.left)}</div>`,
      );
    }
    return;
  }
  const big = f.files.length > 12;
  put(
    a,
    `<div class="gtop"><span class="gwhere"><b class="hi">${esc(f.title)}</b></span><span class="gbs">${f.stash ? '' : `<button class="ic" data-gmenu="commit:${f.h}" aria-label="${w('g_moreFor')} ${esc(f.title)}">...</button>`}</span></div><div class="meta"><span>${esc(f.who)}</span><span title="${esc(new Date(f.at).toLocaleString(lang))}">${ago(f.at)}</span><button class="gt" data-gcopy="${f.h}" title="${w('g_copyHash')}">${f.h.slice(0, 7)}</button>${refTags(f.refs)}${(f.from || []).map((x) => `<button class="gt" data-gchat="${x.chat}">${x.n ? `${w('step')} ${x.n}: ` : ''}${esc(x.title)}</button>`).join('')}</div>${f.body ? `<div class="gbody">${esc(f.body)}</div>` : ''}`,
  );
  put(
    sc,
    `<p class="dim">${num(f.files.length, 'files')}, ${counts({ add: f.files.reduce((n, x) => n + x.add, 0), del: f.files.reduce((n, x) => n + x.del, 0) })}</p>` +
      f.files
        .map((x, i) => {
          const n = x.hunks.reduce((k, h) => k + h.lines.length, 0);
          const on = G.open.has(i) !== !(big || n > 400);
          return `<section class="gg"><div class="gh"><button class="gt" data-gopen="${i}" aria-expanded="${on}">${on ? '[-]' : '[+]'} <span class="${LETTERS[x.how] || 'dim'}">${x.how}</span> ${esc(x.path)}${x.from ? ` <span class="dim">&lt;- ${esc(x.from)}</span>` : ''}</button><span>${counts(x)}</span>${open(x.path)}</div>${on ? (x.hidden ? `<p class="dim">${w('hidden')}</p>` : x.binary ? `<p class="dim">${w('g_binary')}</p>` : x.hunks.map((h) => hunkHtml(x, h, '')).join('') + (x.cutoff ? `<p class="dim">${w('g_cut')}</p>` : '')) : ''}</section>`;
        })
        .join(''),
  );
}
