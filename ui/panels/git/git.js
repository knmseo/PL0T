/* The Git panel. Four tabs: Changes (tick what to commit, grouped by the plan step that made it), History, Branches and GitHub (panels/github). */
import { $, esc } from '../../shared/dom.js';
import { put } from '../../shared/parts.js';
import { ago, base, dirOf, num, w } from '../../shared/text.js';
import { P, S, bodyOf } from '../../shell/state.js';
import { hubHtml } from '../github/github.js';
import { Q } from '../github/state.js';
import { showGit } from './actions.js';
import { branchesHtml } from './branches.js';
import { drawDiff } from './diff.js';
import { G, loadGit, seen } from './state.js';

export const gbtn = (k, t, cls = '', off = false) =>
  `<button data-g="${k}"${cls ? ` class="${cls}"` : ''}${off || G.now ? ' disabled' : ''}>${t}</button>`;
const mark = (f) => (f.conflict ? '!' : f.staged && f.work ? '[-]' : f.staged ? '[x]' : '[ ]');
const letter = (f) =>
  f.conflict ? '!' : f.work === '?' ? 'A' : f.staged && f.staged !== 'M' ? f.staged : f.work || f.staged;
export const LETTERS = { A: 'ok', D: 'warn', '!': 'warn', R: 'in', M: 'acc' };

function fileRow(f, g) {
  const l = letter(f);
  const dir = dirOf(f.path);
  const on = G.view?.file === f.path;
  return `<div class="gf${on ? ' on' : ''}">${f.conflict ? '<span class="tick warn">[!]</span>' : `<button class="tick${f.staged ? ' on' : ''}" data-gtick="${esc(f.path)}" role="checkbox" aria-checked="${f.staged ? (f.work ? 'mixed' : 'true') : 'false'}" aria-label="${w('g_include')} ${esc(f.path)}">${mark(f)}</button>`}<button class="gn" data-gfile="${esc(f.path)}" title="${esc(f.path)}"><span class="${LETTERS[l] || 'dim'}" title="${w('g_l_' + (l === '!' ? 'X' : l))}">${l}</span> <span class="hi">${esc(base(f.path))}</span> <span class="dim">${esc(dir)}${f.from ? ` &lt;- ${esc(base(f.from))}` : ''}</span>${g?.shared.includes(f.path) ? ` <span class="dim">(${w('g_shared')})</span>` : ''}${f.secret ? ` <span class="warn">(${w('g_secret')})</span>` : ''}</button>${f.conflict || !f.work ? '' : `<button class="ic" data-gdrop="${esc(f.path)}" title="${w('g_discard')}" aria-label="${w('g_discard')} ${esc(f.path)}"${G.now ? ' disabled' : ''}>&lt;-</button>`}</div>`;
}

/* Conflicts first, then one group for each Claude step, then everything else */
export function groupsNow() {
  const s = G.s;
  const by = new Map(s.files.map((f) => [f.path, f]));
  const out = [];
  const bad = s.files.filter((f) => f.conflict);
  const used = new Set(bad.map((f) => f.path));
  if (bad.length) out.push({ id: 'bad', name: w('g_conflict'), files: bad });
  for (const g of s.groups) {
    const l = g.files.map((p) => by.get(p)).filter((f) => f && !used.has(f.path));
    for (const f of l) used.add(f.path);
    if (l.length)
      out.push({ ...g, name: (g.n ? `${w('step')} ${g.n}: ` : '') + g.title, title: g.title, files: l });
  }
  const rest = s.files.filter((f) => !used.has(f.path));
  if (rest.length) out.push({ id: 'rest', name: w(out.length ? 'g_other' : 'g_changes'), files: rest });
  return out;
}

function changesHtml() {
  const s = G.s;
  const gs = groupsNow();
  let h = '';
  if (s.safety)
    h += `<p class="dim">${w('g_safety')} ${num(s.safety.n, 'files')} ${gbtn('putBack', w('g_putBack'))}</p>`;
  if (!s.files.length)
    return (
      h +
      `<div class="blank"><p class="hi">${w('g_clean')}</p>${s.stashes.length ? `<p class="dim">${w('g_hasStash')}</p>` : ''}</div>`
    );
  h += gs
    .map((g) => {
      const can = g.files.filter((f) => !f.conflict);
      const on = can.length && can.every((f) => f.staged && !f.work);
      const some = can.some((f) => f.staged);
      const shut = G.shut.has(g.id);
      return `<section class="gg"><div class="gh">${can.length ? `<button class="tick${some ? ' on' : ''}" data-gset="${esc(g.id)}" role="checkbox" aria-checked="${on ? 'true' : some ? 'mixed' : 'false'}" aria-label="${w('g_include')} ${esc(g.name)}">${on ? '[x]' : some ? '[-]' : '[ ]'}</button>` : ''}<button class="gt" data-gshut="${esc(g.id)}" aria-expanded="${!shut}">${esc(g.name)}</button>${g.chat ? `<button class="ic" data-gchat="${g.chat}" title="${w('g_toChat')}" aria-label="${w('g_toChat')}">&gt;</button>` : ''}<span class="dim">${g.files.length}</span></div>${
        shut
          ? ''
          : g.files
              .slice(0, 400)
              .map((f) => fileRow(f, g.shared ? g : null))
              .join('') + (g.files.length > 400 ? `<p class="dim">+ ${g.files.length - 400}</p>` : '')
      }</section>`;
    })
    .join('');
  return h + (s.total > s.files.length ? `<p class="warn">${w('g_tooMany')}</p>` : '');
}

export const refTags = (refs) =>
  refs
    .map((r) => {
      const head = r.startsWith('HEAD -> ');
      const tag = r.startsWith('tag: ');
      const n = r.replace(/^HEAD -> |^tag: /, '');
      return n.endsWith('/HEAD')
        ? ''
        : `<span class="tag${head || r === 'HEAD' ? ' answering' : tag ? ' warn' : ' solved'}">${esc(n)}</span>`;
    })
    .join(' ');
const stepTag = (from) =>
  (from || [])
    .map(
      (x) =>
        `<span class="tag">${x.n ? `${w('step').toLowerCase()} ${x.n}` : esc(x.title.slice(0, 40))}</span>`,
    )
    .join(' ');
const graph = (g) => `<span class="gr">${esc(g).replace(/\*/g, '<b>*</b>')}</span>`;

function historyHtml() {
  const l = G.log;
  if (!l) return `<p class="dim"><span class="spin"></span> ${w('checking')}</p>`;
  const up = new Set(G.s.unpushed);
  const down = new Set(G.s.incoming);
  const rows = l.rows
    .map((r) =>
      r.h
        ? `<button class="gc${G.view?.hash === r.h ? ' on' : ''}${down.has(r.h) ? ' far' : ''}" data-gshow="${r.h}">${graph(r.g || '* ')}<span class="gm"><span>${up.has(r.h) ? `<span class="acc" title="${w('g_unpushed')}">^</span> ` : down.has(r.h) ? `<span class="in" title="${w('g_incoming')}">v</span> ` : ''}<span class="hi">${esc(r.title)}</span> ${refTags(r.refs)} ${stepTag(r.from)}</span><span class="dim">${esc(r.who)}, ${ago(r.at)}</span></span></button>`
        : `<div class="gc">${graph(r.g)}</div>`,
    )
    .join('');
  return rows
    ? rows + (l.more ? `<div class="acts">${gbtn('more', w('g_more'))}</div>` : '')
    : `<p class="dim">${w(G.q || G.file ? 'noHits' : 'noCommits')}</p>`;
}

export function errorHtml() {
  const e = G.err;
  if (!e) return '';
  const fix =
    {
      behind: gbtn('pull', w('g_pull')),
      signin: `<button data-accounts2>${w('openAccounts')}</button>`,
      noaccess: gbtn('fork', w('u_fork')) + `<button data-accounts2>${w('openAccounts')}</button>`,
      noremote: gbtn('addRemote', w('g_addRemote')),
      overwritten: gbtn('stash', w('g_stash')),
      who: gbtn('who', w('g_setWho')),
      nogit: `<button data-accounts2>${w('openAccounts')}</button>`,
      noupstream: gbtn('push', w('g_publish')),
      nogh: `<button data-accounts2>${w('openAccounts')}</button>`,
      signedout: `<button data-accounts2>${w('openAccounts')}</button>`,
      mustfork: gbtn('fork', w('u_fork')),
      onmain: gbtn('newBranch', '+ ' + w('g_newBranch')),
    }[e.why] || '';
  return `<div class="gerr" role="alert"><div><b>!</b> ${w('ge_' + e.why) === 'ge_' + e.why ? w('ge_failed') : w('ge_' + e.why)}</div>${e.said ? `<pre>${esc(e.said)}</pre>` : ''}<div class="acts">${fix}${gbtn('hide', w('g_hide'))}</div></div>`;
}

/* What there is to see when this isn't a repository, or git isn't there */
function noGitHtml(s) {
  if (!s) return `<p class="dim">${w('checking')}</p>`;
  if (s.missing)
    return `<p class="hi">${w('ge_nogit')}</p><div class="acts"><a class="btn" href="https://git-scm.com/downloads" target="_blank" rel="noopener noreferrer">${w('getIt')}</a></div>`;
  if (s.none)
    return `<p class="hi">${w('g_none')}</p><p class="dim">${w('g_noneWhy')}</p><div class="acts">${gbtn('init', w('g_init'), 'main')}</div>`;
  return `<p class="warn">${w('ge_failed')}</p><pre>${esc(s.error || '')}</pre>`;
}

function workingHtml(now) {
  if (!now) return '';
  const said = w('gb_' + now);
  return `<span class="dim"><span class="spin"></span> ${said === 'gb_' + now ? w('do_work') : said}</span>`;
}

/* Fetch, pull and push. The one that makes sense now stands out. */
function remoteButtons(s, linked) {
  if (!s.remotes.length) return gbtn('addRemote', '+ ' + w('g_addRemote'));
  const ahead = linked ? s.ahead : s.oid && !s.detached;
  const next = s.doing ? '' : linked && s.behind ? 'pull' : ahead ? 'push' : '';
  const main = (k) => (next === k ? 'main' : '');
  const pull = linked
    ? gbtn('pull', w('g_pull') + (s.behind ? ' ' + s.behind : ''), main('pull'), !!s.doing)
    : '';
  const push = linked ? w('g_push') + (s.ahead ? ' ' + s.ahead : '') : w('g_publish');
  return (
    gbtn('fetch', w('g_fetch')) + pull + gbtn('push', push, main('push'), s.detached || !!s.doing || !s.oid)
  );
}

function whereHtml(s) {
  const linked = s.upstream && s.tracked;
  const up = s.upstream
    ? ` <span class="dim">-&gt; ${esc(s.upstream)}${linked ? '' : ` (${w('g_upGone')})`}</span>`
    : '';
  return `<div class="gtop"><span class="gwhere"><b class="ok">${esc(s.head)}</b>${up}</span><span class="gbs">${workingHtml(G.now || s.busy)}${remoteButtons(s, linked)}<button class="ic" data-gmenu="top:" aria-label="${w('g_moreFor')} git">...</button></span></div>`;
}

const tabsHtml = (s) =>
  `<div class="seg" role="group">${['changes', 'history', 'branches', 'github']
    .map(
      (k) =>
        `<button data-gtab="${k}" aria-pressed="${G.tab === k}">${w('gt_' + k)}${k === 'changes' && s.total ? ' ' + s.total : ''}</button>`,
    )
    .join('')}</div>`;

/* A merge or a rebase that is halfway */
function halfwayHtml(s) {
  if (!s.doing) return '';
  const left = s.files.filter((f) => f.conflict).length;
  const merge = s.doing === 'merge';
  const finish = gbtn('carryOn', w(merge ? 'g_finish' : 'g_carryOn'), left ? '' : 'main', !!left);
  return `<div class="gdo"><span class="warn"><b>!</b> ${w('gd_' + s.doing)} ${left ? `${w('g_left')} ${left}` : w('g_ready')}</span><span class="gbs">${finish}${merge ? '' : gbtn('skip', w('g_skip'))}${gbtn('abort', w('g_abort'))}</span></div>`;
}

/* Above the history: which branches, or which file, and a search */
function historyBar() {
  if (G.tab !== 'history') return '';
  const which = G.file
    ? `<span class="chip">${esc(base(G.file))}<button data-g="nofile" aria-label="${w('remove')}">x</button></span>`
    : `<div class="seg" role="group"><button data-g="mine" aria-pressed="${!G.all}">${w('g_this')}</button><button data-g="every" aria-pressed="${G.all}">${w('g_all')}</button></div>`;
  return `<div class="bar2 r">${which}<input type="search" data-keep="gitfind" placeholder="${w('g_find')}" aria-label="${w('g_find')}"></div>`;
}

function commitForm(s) {
  const n = s.files.filter((x) => x.staged).length;
  const tick = (on) => (on ? '[x] ' : '[ ] ');
  const then = s.remotes.length ? gbtn('then', tick(G.then) + w('g_then'), 'ck', s.detached) : '';
  const say = n ? `${w('g_commit')} ${num(n, 'files')}` : w(G.amend ? 'g_amendOnly' : 'g_tickFirst');
  return `<form class="write" data-gform="commit"><div class="line"><textarea rows="1" data-keep="commit" placeholder="${w('g_message')}" aria-label="${w('g_message')}"></textarea></div><div class="r"><span class="gbs">${gbtn('amend', tick(G.amend) + w('g_amend'), 'ck', !s.oid)}${then}</span><button class="main"${G.now || !(n || G.amend) ? ' disabled' : ''}>${say}</button></div></form>`;
}

/* The list of a tab. It stays where you scrolled to, and the button you were on keeps the focus. */
function putList(sc) {
  const lists = { changes: changesHtml, history: historyHtml, github: hubHtml, branches: branchesHtml };
  const shows = { history: () => G.all + G.q + G.file, github: () => Q.kind + Q.show }[G.tab];
  const key = G.tab + (shows ? shows() : '');
  const top = sc.dataset.of === key ? sc.scrollTop : 0;
  const f = sc.contains(document.activeElement) ? document.activeElement : null;
  const attr = f && [...f.attributes].find((x) => /^data-g/.test(x.name));
  put(sc, (lists[G.tab] || branchesHtml)());
  sc.dataset.of = key;
  sc.scrollTop = top;
  if (attr && !sc.contains(document.activeElement))
    sc.querySelector(`[${attr.name}="${CSS.escape(attr.value)}"]`)?.focus({ preventScroll: true });
}

export function drawGit() {
  drawDiff();
  const el = bodyOf('git');
  if (!el || !seen('git') || !P) return;
  if (!el.firstChild)
    el.innerHTML = '<div class="t1"></div><div class="scroll" tabindex="-1"></div><div class="t4"></div>';
  const [a, sc, d] = el.children;
  const s = G.s;
  if (!s?.files) {
    put(a, errorHtml());
    a.hidden = !G.err;
    d.hidden = true;
    put(sc, `<div class="blank">${noGitHtml(s)}</div>`);
    return;
  }
  a.hidden = false;
  put(a, whereHtml(s) + tabsHtml(s) + halfwayHtml(s) + errorHtml() + historyBar());
  el.dataset.list = '1';
  putList(sc);
  d.hidden = !(G.tab === 'changes' && !s.doing && (s.files.length || G.amend));
  if (!d.hidden) put(d, commitForm(s));
}

/* Up and down move through the rows; Enter opens one, Space ticks it */
export function stepGit(dy) {
  if (S.focus === 'diff') {
    bodyOf('diff')
      .querySelector('.scroll')
      ?.scrollBy(0, dy * 70);
    return;
  }
  const l = [...bodyOf('git').querySelectorAll('.scroll :is(.gn,.gc[data-gshow],.gb button:not(.ic))')];
  const i = l.indexOf(document.activeElement);
  l[i < 0 ? 0 : Math.max(0, Math.min(l.length - 1, i + dy))]?.focus();
}

export function listenToGit() {
  $('branch').onclick = () => showGit('branches');
  addEventListener('focus', () => {
    if (P) loadGit();
  });
}
