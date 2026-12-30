/* GitHub on screen: the list of pull requests and issues in the Git panel, and one of them in the Diff panel.
   Everything written by other people is shown as text; md() can only ever make a few harmless tags. */
import { esc } from '../../shared/dom.js';
import { md } from '../../shared/markdown.js';
import { put } from '../../shared/parts.js';
import { ago, num, w } from '../../shared/text.js';
import { counts, hunkHtml } from '../git/diff.js';
import { LETTERS, errorHtml, gbtn } from '../git/git.js';
import { G, inMap } from '../git/state.js';
import { Q, standing } from './state.js';

// ---------- the GitHub tab ----------
const dot = {
  ok: '<span class="ok">ok</span>',
  bad: '<span class="minus">failed</span>',
  wait: '<span class="spin"></span>',
  skip: '<span class="dim">-</span>',
};
const stTag = (x) =>
  `<span class="tag ${{ open: 'solved', merged: 'answering', closed: '' }[x.state]}">${w(x.draft && x.state === 'open' ? 'u_draft' : 'u_' + x.state).toLowerCase()}</span>`;

export function hubHtml() {
  const s = Q.s;
  const L = Q.list;
  if (!s) return `<p class="dim"><span class="spin"></span> ${w('checking')}</p>`;
  if (s.why || s.none) {
    const none = s.none && !s.elsewhere;
    return `<div class="blank"><p class="hi">${w(s.none ? (none ? 'u_none' : 'u_elsewhere') : 'ge_' + s.why)}</p>${none ? `<p class="dim">${w('u_noneWhy')}</p>` : s.said ? `<pre>${esc(s.said)}</pre>` : ''}<div class="acts">${s.none ? (none ? gbtn('publish', w('u_publish'), 'main') : '') : s.why === 'nogh' ? `<a class="btn" href="https://cli.github.com" target="_blank" rel="noopener noreferrer">${w('getIt')}</a>` : s.why === 'signedout' ? `<button class="main" data-accounts2>${w('openAccounts')}</button>` : ''}${gbtn('hubAgain', w('recheck'))}</div></div>`;
  }
  const pr = Q.kind === 'prs';
  const here = pr && Q.show === 'open' && L?.rows;
  const mayAsk = here && !L.here && L.branch !== s.base.main;
  let h = `<div class="gtop hubwho"><a href="${esc(s.base.url)}" target="_blank" rel="noopener noreferrer">${esc(s.base.repo)}</a>${s.mine.fork ? `<span class="dim">${w('u_yourFork')} ${esc(s.mine.repo)} ${gbtn('syncFork', w('u_sync'))}</span>` : !s.mine.push ? `<span class="dim">${w('u_noPush')} ${gbtn('fork', w('u_fork'), 'main')}</span>` : ''}</div>
    <div class="gtop"><div class="seg" role="group"><button data-hkind="prs" aria-pressed="${pr}">${w('u_prs')}</button>${s.base.issues ? `<button data-hkind="issues" aria-pressed="${!pr}">${w('u_issues')}</button>` : ''}</div><div class="seg" role="group"><button data-hshow="open" aria-pressed="${Q.show === 'open'}">${w('u_open')}</button><button data-hshow="closed" aria-pressed="${Q.show === 'closed'}">${w('u_closed')}</button></div></div>`;
  if (mayAsk)
    h += `<p>${gbtn('newPr', '+ ' + w('u_newPr'), 'main')} <span class="dim">${w('u_from')} ${esc(L.branch)}</span></p>`;
  if (!pr && Q.show === 'open') h += `<p>${gbtn('newIssue', '+ ' + w('u_newIssue'), 'main')}</p>`;
  if (!L) return h + `<p class="dim"><span class="spin"></span> ${w('checking')}</p>`;
  if (L.why) return h + `<p class="warn">${w('ge_' + L.why)}</p>${L.said ? `<pre>${esc(L.said)}</pre>` : ''}`;
  return (
    h +
    (L.rows
      .map(
        (x) =>
          `<article class="post pl"><div><button class="ptitle" data-hopen2="${pr ? 'pr' : 'issue'}:${x.n}"><span class="dim">#${x.n}</span> ${esc(x.title)}</button><div class="meta">${Q.show === 'closed' || x.draft ? stTag(x) : ''}<span>${esc(x.who)}</span><span>${ago(x.at)}</span>${x.n === L.here ? `<span class="acc">${w('u_here')}</span>` : ''}${x.forMe ? `<span class="warn">${w('u_forMe')}</span>` : ''}${x.who2.length && !pr ? `<span>-&gt; ${esc(x.who2.join(', '))}</span>` : ''}${x.labels.map((l) => `<span class="tag">${esc(l)}</span>`).join('')}</div></div><span class="dim">${x.replies ? num(x.replies, 'replies') : ''}</span></article>`,
      )
      .join('') ||
      `<p class="dim">${w(pr ? (Q.show === 'open' ? 'u_noPrs' : 'u_noOld') : Q.show === 'open' ? 'u_noIssues' : 'u_noOld')}</p>`)
  );
}

// ---------- one pull request or issue, in the Diff pane ----------
const words = (x) =>
  md(
    String(x || '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .trim(),
  );
const bubble = (c, extra = '') =>
  `<div class="cm"><span></span><div><div class="who"><b>${esc(c.who)}</b> ${c.kind && c.kind !== 'comment' ? `<span class="tag ${{ approved: 'solved', changes: 'warn' }[c.kind] || ''}">${w('u_k_' + c.kind)}</span> ` : ''}<span class="dim">${ago(c.at)}</span></div>${c.body ? `<div class="md">${words(c.body)}</div>` : ''}${extra}</div></div>`;
export const box = (form, hint, acts, rows = 2) =>
  `<form class="write" data-hform2="${form}"><textarea rows="${rows}" data-keep="${form}" placeholder="${esc(hint)}" aria-label="${esc(hint)}"></textarea><div class="gbs">${acts}</div></form>`;
const sub = (k, t, cls = '') =>
  `<button type="submit" value="${k}"${cls ? ` class="${cls}"` : ''}${G.now ? ' disabled' : ''}>${t}</button>`;

function notesFor(p, f) {
  // line comments of one file, threads together, by the line they sit on
  const by = new Map();
  const roots = p.notes.filter((n) => n.path === f.path && !n.to);
  for (const r of roots) {
    const k = r.line ? (r.side === 'LEFT' ? 'L' : 'R') + r.line : 'old';
    (by.get(k) || by.set(k, []).get(k)).push([r, ...p.notes.filter((n) => n.to === r.id)]);
  }
  return by;
}

const thread = (t, f) =>
  `<div class="nt">${t.map((c) => bubble(c)).join('')}<div class="cacts">${Q.note === 'a' + t[0].id ? '' : `<button data-hanswer="${t[0].id}">${w('reply')}</button>`}<button data-hfix="${t[0].id}">${w('u_fix')}</button></div>${Q.note === 'a' + t[0].id ? box('answer:' + t[0].id, w('hint_reply'), sub('answer', w('reply'), 'main') + `<button type="button" data-hcancel>${w('cancel')}</button>`) : ''}</div>`;

function hubFile(p, f, i) {
  const n = f.hunks.reduce((k, h) => k + h.lines.length, 0);
  const on = G.open.has(i) !== !(p.files.length > 12 || n > 400);
  const by = notesFor(p, f);
  const has = [...by.values()].reduce((k, x) => k + x.length, 0);
  const open = inMap(f.path);
  return `<section class="gg"><div class="gh"><button class="gt" data-gopen="${i}" aria-expanded="${on}">${on ? '[-]' : '[+]'} <span class="${LETTERS[f.how] || 'dim'}">${f.how}</span> ${esc(f.path)}${f.from ? ` <span class="dim">&lt;- ${esc(f.from)}</span>` : ''}</button>${has ? `<span class="acc">${num(has, 'u_notes')}</span>` : ''}<span>${counts(f)}</span>${open ? `<button data-open="${esc(open)}">${w('open')}</button>` : ''}</div>${
    on
      ? f.binary
        ? `<p class="dim">${w('g_binary')}</p>`
        : f.hunks
            .map((h) =>
              hunkHtml(
                f,
                h,
                '',
                p.state === 'open'
                  ? (k, l) => {
                      const id = (k === '-' ? 'L' : 'R') + l;
                      const t = (by.get(id) || []).map((x) => thread(x, f)).join('');
                      return (
                        t +
                        (Q.note === `n${i}:${id}`
                          ? `<div class="nt">${box('note:' + i + ':' + id, w('u_noteHint'), sub('note', w('u_comment'), 'main') + `<button type="button" data-hcancel>${w('cancel')}</button>`)}</div>`
                          : '')
                      );
                    }
                  : null,
                i,
              ),
            )
            .join('') +
          (f.cutoff ? `<p class="dim">${w('g_cut')}</p>` : '') +
          (by.get('old') || [])
            .map((x) => `<p class="dim">${w('u_oldNote')} ${x[0].was || ''}</p>${thread(x, f)}`)
            .join('')
      : ''
  }</section>`;
}

export function drawHub(a, sc, d) {
  const v = G.view;
  const f = G.d;
  const isPr = v.hub === 'pr';
  a.hidden = false;
  if (v.hub === 'newpr' || v.hub === 'newissue') {
    const pr = v.hub === 'newpr';
    put(a, `<div class="gtop"><b class="hi">${w(pr ? 'u_newPr' : 'u_newIssue')}</b></div>${errorHtml()}`);
    if (!f) {
      put(sc, `<p class="dim"><span class="spin"></span> ${w('checking')}</p>`);
      return;
    }
    if (pr && !f.title) {
      put(
        sc,
        `<div class="blank"><p class="hi">${w(f.onMain ? 'ge_onmain' : f.nothing ? 'u_nothing' : 'ge_' + (f.why || 'failed'))}</p><div class="acts">${f.onMain ? gbtn('newBranch', '+ ' + w('g_newBranch'), 'main') : ''}</div></div>`,
      );
      return;
    }
    put(
      sc,
      `<form class="write hnew" data-hform2="${v.hub}"><label><span class="dim">${w('u_title')}</span><input type="text" data-keep="${pr ? 'prtitle' : 'istitle'}" maxlength="250"></label><label><span class="dim">${w('u_text')}</span><textarea rows="6" data-keep="${pr ? 'prbody' : 'isbody'}"></textarea></label>${pr ? `<p class="dim">${esc(f.head)} -&gt; ${esc(f.base)}, ${num(f.commits, 'u_commits')}${f.unpushed ? `. ${w('u_willPush')}` : ''}${f.dirty ? `<br><span class="warn">! ${w('u_dirty')} ${num(f.dirty, 'files')}</span>` : ''}</p>` : ''}<div class="gbs">${sub('create', w(pr ? 'u_create' : 'postIt'), 'main')}${pr ? sub('draft', w('u_createDraft')) : ''}</div></form>`,
    );
    return;
  }
  if (!f || f.why) {
    put(a, errorHtml());
    put(
      sc,
      f
        ? `<p class="warn">${w('ge_' + f.why)}</p>`
        : `<p class="dim"><span class="spin"></span> ${w('checking')}</p>`,
    );
    return;
  }
  put(
    a,
    `<div class="gtop"><span class="htitle"><span class="dim">#${f.n}</span> <b class="hi">${esc(f.title)}</b></span><span class="gbs">${isPr && f.state === 'open' && G.s?.head !== f.head ? gbtn('checkoutPr', w('u_try')) : ''}${!isPr && f.state === 'open' ? gbtn('planIssue', w('u_plan'), 'main') : ''}<button class="ic" data-gmenu="hub:${f.n}" aria-label="${w('g_moreFor')} #${f.n}">...</button></span></div>
    <div class="meta">${stTag(f)}<span>${esc(f.who)}</span>${isPr ? `<span>${esc(f.from && !f.same ? f.from.split('/')[0] + ':' : '')}${esc(f.head)} -&gt; ${esc(f.base)}</span>` : f.who2.length ? `<span>-&gt; ${esc(f.who2.join(', '))}</span>` : ''}<span>${ago(f.made)}</span>${f.labels.map((l) => `<span class="tag">${esc(l)}</span>`).join('')}</div>${isPr ? standing(f) : ''}${errorHtml()}
    ${
      isPr
        ? `<div class="seg" role="group">${[
            ['talk', f.talk.length],
            ['files', f.files.length],
            ['checks', f.checks.length],
          ]
            .map(
              ([k, n]) =>
                `<button data-htab="${k}" aria-pressed="${Q.tab === k}">${w('u_t_' + k)}${n ? ' ' + n : ''}</button>`,
            )
            .join('')}</div>`
        : ''
    }`,
  );
  const top = sc.scrollTop;
  const me = f.mine;
  if (isPr && Q.tab === 'files')
    put(
      sc,
      `<p class="dim">${num(f.files.length, 'files')}, ${counts(f)}${f.state === 'open' ? `. ${w('u_lineWhy')}` : ''}</p>` +
        f.files.map((x, i) => hubFile(f, x, i)).join('') +
        (f.more ? `<p class="warn">${w('g_cut')}</p>` : ''),
    );
  else if (isPr && Q.tab === 'checks')
    put(
      sc,
      f.checks
        .map(
          (c) =>
            `<div class="gb"><span class="gm">${/^https:\/\//.test(c.url || '') ? `<a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.name)}</a>` : esc(c.name)}</span>${dot[c.state]}</div>`,
        )
        .join('') || `<p class="dim">${w('u_noChecks')}</p>`,
    );
  else
    put(
      sc,
      `<div class="md hbody">${words(f.body) || `<p class="dim">${w('u_noText')}</p>`}</div>${isPr && f.waiting.length ? `<p class="dim">${w('u_waiting')} ${esc(f.waiting.join(', '))}</p>` : ''}${f.talk.map((c) => bubble(c, `<div class="cacts"><button data-hsend="${c.id}">${w('toPrompt')}</button></div>`)).join('')}<div class="hsay">${box('hub:' + f.n, w(isPr ? 'u_sayPr' : 'hint_reply'), sub('comment', w('u_comment'), 'main') + (isPr && f.state === 'open' && !me ? sub('approve', w('u_approve')) + sub('changes', w('u_askChanges')) : ''))}</div>`,
    );
  sc.scrollTop = top;
}

export const hubTitle = () =>
  G.view.hub === 'newpr'
    ? w('u_newPr')
    : G.view.hub === 'newissue'
      ? w('u_newIssue')
      : `#${G.view.n}${G.d?.title ? ' ' + G.d.title : ''}`;
