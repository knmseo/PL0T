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

/* No repository on GitHub, or no way to ask */
function noHubHtml(s) {
  const none = s.none && !s.elsewhere;
  const why = none ? `<p class="dim">${w('u_noneWhy')}</p>` : s.said ? `<pre>${esc(s.said)}</pre>` : '';
  const help = {
    nogh: `<a class="btn" href="https://cli.github.com" target="_blank" rel="noopener noreferrer">${w('getIt')}</a>`,
    signedout: `<button class="main" data-accounts2>${w('openAccounts')}</button>`,
  };
  const act = none ? gbtn('publish', w('u_publish'), 'main') : (!s.none && help[s.why]) || '';
  return `<div class="blank"><p class="hi">${w(s.none ? (none ? 'u_none' : 'u_elsewhere') : 'ge_' + s.why)}</p>${why}<div class="acts">${act}${gbtn('hubAgain', w('recheck'))}</div></div>`;
}

/* Which repository, whether it is yours, and what to list */
function hubTop(s, pr) {
  const yours = s.mine.fork
    ? `<span class="dim">${w('u_yourFork')} ${esc(s.mine.repo)} ${gbtn('syncFork', w('u_sync'))}</span>`
    : !s.mine.push
      ? `<span class="dim">${w('u_noPush')} ${gbtn('fork', w('u_fork'), 'main')}</span>`
      : '';
  const issues = s.base.issues
    ? `<button data-hkind="issues" aria-pressed="${!pr}">${w('u_issues')}</button>`
    : '';
  const show = (k) => `<button data-hshow="${k}" aria-pressed="${Q.show === k}">${w('u_' + k)}</button>`;
  return `<div class="gtop hubwho"><a href="${esc(s.base.url)}" target="_blank" rel="noopener noreferrer">${esc(s.base.repo)}</a>${yours}</div>
    <div class="gtop"><div class="seg" role="group"><button data-hkind="prs" aria-pressed="${pr}">${w('u_prs')}</button>${issues}</div><div class="seg" role="group">${show('open')}${show('closed')}</div></div>`;
}

function hubRow(x, pr) {
  const L = Q.list;
  const meta = [
    Q.show === 'closed' || x.draft ? stTag(x) : '',
    `<span>${esc(x.who)}</span><span>${ago(x.at)}</span>`,
    x.n === L.here ? `<span class="acc">${w('u_here')}</span>` : '',
    x.forMe ? `<span class="warn">${w('u_forMe')}</span>` : '',
    x.who2.length && !pr ? `<span>-&gt; ${esc(x.who2.join(', '))}</span>` : '',
    ...x.labels.map((l) => `<span class="tag">${esc(l)}</span>`),
  ].join('');
  return `<article class="post pl"><div><button class="ptitle" data-hopen2="${pr ? 'pr' : 'issue'}:${x.n}"><span class="dim">#${x.n}</span> ${esc(x.title)}</button><div class="meta">${meta}</div></div><span class="dim">${x.replies ? num(x.replies, 'replies') : ''}</span></article>`;
}

/* Something new to start from here: a pull request from the branch you are on, or an issue */
function hubNew(s, pr) {
  const L = Q.list;
  if (Q.show !== 'open') return '';
  if (!pr) return `<p>${gbtn('newIssue', '+ ' + w('u_newIssue'), 'main')}</p>`;
  if (!L?.rows || L.here || L.branch === s.base.main) return '';
  return `<p>${gbtn('newPr', '+ ' + w('u_newPr'), 'main')} <span class="dim">${w('u_from')} ${esc(L.branch)}</span></p>`;
}

function hubRows(pr) {
  const L = Q.list;
  if (!L) return `<p class="dim"><span class="spin"></span> ${w('checking')}</p>`;
  if (L.why) return `<p class="warn">${w('ge_' + L.why)}</p>${L.said ? `<pre>${esc(L.said)}</pre>` : ''}`;
  const none = Q.show !== 'open' ? 'u_noOld' : pr ? 'u_noPrs' : 'u_noIssues';
  return L.rows.map((x) => hubRow(x, pr)).join('') || `<p class="dim">${w(none)}</p>`;
}

export function hubHtml() {
  const s = Q.s;
  if (!s) return `<p class="dim"><span class="spin"></span> ${w('checking')}</p>`;
  if (s.why || s.none) return noHubHtml(s);
  const pr = Q.kind === 'prs';
  return hubTop(s, pr) + hubNew(s, pr) + hubRows(pr);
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

const waitingHtml = () => `<p class="dim"><span class="spin"></span> ${w('checking')}</p>`;

/* The form for a new pull request or issue. f: what a pull request from this branch could say */
function newForm(pr, f) {
  if (!f) return waitingHtml();
  if (pr && !f.title) {
    const why = f.onMain ? 'ge_onmain' : f.nothing ? 'u_nothing' : 'ge_' + (f.why || 'failed');
    const act = f.onMain ? gbtn('newBranch', '+ ' + w('g_newBranch'), 'main') : '';
    return `<div class="blank"><p class="hi">${w(why)}</p><div class="acts">${act}</div></div>`;
  }
  const from = pr
    ? `<p class="dim">${esc(f.head)} -&gt; ${esc(f.base)}, ${num(f.commits, 'u_commits')}${f.unpushed ? `. ${w('u_willPush')}` : ''}${f.dirty ? `<br><span class="warn">! ${w('u_dirty')} ${num(f.dirty, 'files')}</span>` : ''}</p>`
    : '';
  return `<form class="write hnew" data-hform2="${G.view.hub}"><label><span class="dim">${w('u_title')}</span><input type="text" data-keep="${pr ? 'prtitle' : 'istitle'}" maxlength="250"></label><label><span class="dim">${w('u_text')}</span><textarea rows="6" data-keep="${pr ? 'prbody' : 'isbody'}"></textarea></label>${from}<div class="gbs">${sub('create', w(pr ? 'u_create' : 'postIt'), 'main')}${pr ? sub('draft', w('u_createDraft')) : ''}</div></form>`;
}

/* Its title and where it stands */
function hubHead(f, isPr) {
  const open = f.state === 'open';
  const act = !open
    ? ''
    : isPr
      ? G.s?.head !== f.head
        ? gbtn('checkoutPr', w('u_try'))
        : ''
      : gbtn('planIssue', w('u_plan'), 'main');
  const owner = f.from && !f.same ? f.from.split('/')[0] + ':' : '';
  const what = isPr
    ? `<span>${esc(owner)}${esc(f.head)} -&gt; ${esc(f.base)}</span>`
    : f.who2.length
      ? `<span>-&gt; ${esc(f.who2.join(', '))}</span>`
      : '';
  return `<div class="gtop"><span class="htitle"><span class="dim">#${f.n}</span> <b class="hi">${esc(f.title)}</b></span><span class="gbs">${act}<button class="ic" data-gmenu="hub:${f.n}" aria-label="${w('g_moreFor')} #${f.n}">...</button></span></div>
    <div class="meta">${stTag(f)}<span>${esc(f.who)}</span>${what}<span>${ago(f.made)}</span>${f.labels.map((l) => `<span class="tag">${esc(l)}</span>`).join('')}</div>${isPr ? standing(f) : ''}${errorHtml()}
    ${isPr ? hubTabs(f) : ''}`;
}

const hubTabs = (f) =>
  `<div class="seg" role="group">${['talk', 'files', 'checks']
    .map((k) => {
      const n = f[k].length;
      return `<button data-htab="${k}" aria-pressed="${Q.tab === k}">${w('u_t_' + k)}${n ? ' ' + n : ''}</button>`;
    })
    .join('')}</div>`;

const hubFiles = (f) =>
  `<p class="dim">${num(f.files.length, 'files')}, ${counts(f)}${f.state === 'open' ? `. ${w('u_lineWhy')}` : ''}</p>` +
  f.files.map((x, i) => hubFile(f, x, i)).join('') +
  (f.more ? `<p class="warn">${w('g_cut')}</p>` : '');

const hubChecks = (f) =>
  f.checks
    .map((c) => {
      const name = esc(c.name);
      const link = /^https:\/\//.test(c.url || '')
        ? `<a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${name}</a>`
        : name;
      return `<div class="gb"><span class="gm">${link}</span>${dot[c.state]}</div>`;
    })
    .join('') || `<p class="dim">${w('u_noChecks')}</p>`;

/* The text, what people said, and a box to say something. Your own pull request is not yours to approve. */
function hubTalk(f, isPr) {
  const judge =
    isPr && f.state === 'open' && !f.mine
      ? sub('approve', w('u_approve')) + sub('changes', w('u_askChanges'))
      : '';
  const waiting =
    isPr && f.waiting.length ? `<p class="dim">${w('u_waiting')} ${esc(f.waiting.join(', '))}</p>` : '';
  const said = f.talk.map((c) =>
    bubble(c, `<div class="cacts"><button data-hsend="${c.id}">${w('toPrompt')}</button></div>`),
  );
  const form = box(
    'hub:' + f.n,
    w(isPr ? 'u_sayPr' : 'hint_reply'),
    sub('comment', w('u_comment'), 'main') + judge,
  );
  return `<div class="md hbody">${words(f.body) || `<p class="dim">${w('u_noText')}</p>`}</div>${waiting}${said.join('')}<div class="hsay">${form}</div>`;
}

export function drawHub(a, sc) {
  const f = G.d;
  const kind = G.view.hub;
  a.hidden = false;
  if (kind === 'newpr' || kind === 'newissue') {
    const pr = kind === 'newpr';
    put(a, `<div class="gtop"><b class="hi">${w(pr ? 'u_newPr' : 'u_newIssue')}</b></div>${errorHtml()}`);
    return put(sc, newForm(pr, f));
  }
  if (!f || f.why) {
    put(a, errorHtml());
    return put(sc, f ? `<p class="warn">${w('ge_' + f.why)}</p>` : waitingHtml());
  }
  const isPr = kind === 'pr';
  put(a, hubHead(f, isPr));
  const top = sc.scrollTop;
  put(sc, ((isPr && { files: hubFiles, checks: hubChecks }[Q.tab]) || hubTalk)(f, isPr));
  sc.scrollTop = top;
}

export const hubTitle = () =>
  G.view.hub === 'newpr'
    ? w('u_newPr')
    : G.view.hub === 'newissue'
      ? w('u_newIssue')
      : `#${G.view.n}${G.d?.title ? ' ' + G.d.title : ''}`;
