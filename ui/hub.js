'use strict';

/* GitHub on screen. The Git pane's GitHub tab lists pull requests and issues. One of them opens in the Diff pane, where you can talk, review and merge.
   Everything written by other people is shown as text; md() can only ever make a few harmless tags. */
const Q = {
  s: null,
  kind: 'prs',
  show: 'open',
  list: null,
  asked: '',
  tab: 'talk',
  at: 0,
  note: null,
  people: null,
};
const isHub = (v) => !!v?.hub;
const hubGet = async (what, v = '') => {
  const u = new URLSearchParams(location.search);
  u.set('v', v);
  const r = await fetch('api/hub/' + what + '?' + u);
  if (!r.ok) throw Error(await r.text());
  return r.json();
};

async function loadHub(again) {
  Q.s = null;
  Q.list = null;
  drawGit();
  Q.s = await hubGet('state', again ? 'again' : '').catch((e) => ({ why: 'failed', said: e.message }));
  drawGit();
  if (Q.s?.base) await loadList();
}

async function loadList() {
  const k = (Q.asked = Q.kind + Q.show);
  Q.list = null;
  drawGit();
  const r = await hubGet(Q.kind, Q.show).catch((e) => ({ why: 'failed', said: e.message }));
  if (k === Q.asked) {
    Q.list = r;
    drawGit();
  }
}

async function loadHubView() {
  const v = G.view;
  const d =
    v.hub === 'pr' || v.hub === 'issue'
      ? await hubGet(v.hub, v.n).catch(() => null)
      : v.hub === 'newpr'
        ? await hubGet('draft').catch(() => null)
        : {};
  if (v !== G.view) return;
  G.d = d;
  Q.at = Date.now();
}

async function lookHub(v) {
  const same = G.view?.hub === v.hub && G.view?.n === v.n;
  if (!same) {
    Q.tab = 'talk';
    Q.note = null;
    G.open.clear();
  }
  G.view = v;
  G.d = null;
  showPane('diff');
  drawDiff();
  await loadHubView();
  if (G.view !== v) return;
  if (v.hub === 'newpr' && G.d?.title) {
    T.draft.prtitle ||= G.d.title;
    T.draft.prbody ||= G.d.body;
  }
  if (v.hub === 'pr' && G.d?.files) {
    S.pick = null;
    S.lit = new Set(G.d.files.map((f) => inMap(f.path)).filter(Boolean));
    S.litName = 'pr';
    paint();
    drawInfo();
    drawBars();
  }
  drawGit();
  drawTitles();
  if (!same) bodyOf('diff').querySelector('.scroll').scrollTop = 0;
}

async function hubDo(op, b = {}, done = '') {
  if (G.now) return {};
  G.now = op;
  G.err = null;
  drawGit();
  let r;
  try {
    r = await api('hub', { op, ...b });
  } catch (e) {
    r = { why: 'failed', said: e.message };
  }
  G.now = '';
  if (r.ok) {
    if (done) say(done, 3000);
  } else G.err = { op, b, ...r };
  await loadGit();
  if (isHub(G.view) && r.ok) {
    await loadHubView();
    drawGit();
  }
  return r;
}

// ---------- the GitHub tab ----------
const dot = {
  ok: '<span class="ok">ok</span>',
  bad: '<span class="minus">failed</span>',
  wait: '<span class="spin"></span>',
  skip: '<span class="dim">-</span>',
};
const stTag = (x) =>
  `<span class="tag ${{ open: 'solved', merged: 'answering', closed: '' }[x.state]}">${w(x.draft && x.state === 'open' ? 'u_draft' : 'u_' + x.state).toLowerCase()}</span>`;

function hubHtml() {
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
const box = (form, hint, acts, rows = 2) =>
  `<form class="write" data-hform2="${form}"><textarea rows="${rows}" data-keep="${form}" placeholder="${esc(hint)}" aria-label="${esc(hint)}"></textarea><div class="gbs">${acts}</div></form>`;
const sub = (k, t, cls = '') =>
  `<button type="submit" value="${k}"${cls ? ` class="${cls}"` : ''}${G.now ? ' disabled' : ''}>${t}</button>`;

/* Where a pull request stands, in one line, and what can be done about it */
function standing(p) {
  const s = Q.s;
  const b = p.checks.filter((c) => c.state === 'bad').length;
  const wait = p.checks.some((c) => c.state === 'wait');
  if (p.state !== 'open')
    return `<div class="gdo"><span class="${p.state === 'merged' ? 'ok' : 'dim'}">${w(p.state === 'merged' ? 'u_wasMerged' : 'u_wasClosed')}${p.mergedBy ? ' ' + esc(p.mergedBy) : ''}</span>${p.state === 'merged' && G.s?.head === p.head ? gbtn('leaveMerged', `${w('g_switch')}: ${esc(p.base)}`, 'main') : ''}</div>`;
  const line = p.draft
    ? ['dim', 'u_isDraft']
    : p.mergeable === false
      ? ['warn', 'u_clash']
      : p.no.length
        ? ['warn', 'u_wants']
        : b
          ? ['warn', 'u_red']
          : p.step === 'behind'
            ? ['warn', 'u_behind']
            : wait
              ? ['dim', 'u_running']
              : p.step === 'blocked'
                ? ['warn', 'u_blocked']
                : p.mergeable == null
                  ? ['dim', 'u_unknown']
                  : ['ok', 'u_ready'];
  return `<div class="gdo"><span class="${line[0]}">${w(line[1])}${p.no.length && line[1] === 'u_wants' ? ': ' + esc(p.no.join(', ')) : ''}</span><span class="gbs">${p.step === 'behind' ? gbtn('updatePr', w('u_update')) : ''}${p.draft && (p.mine || s?.canPush) ? gbtn('readyPr', w('u_markReady')) : ''}${s?.canMerge && !p.draft ? gbtn('mergePr', w('u_merge'), 'main', p.mergeable === false) : ''}</span></div>${s?.canMerge ? '' : `<p class="dim">${w('u_onlyOwner')} ${esc(s?.base.owner || '')}</p>`}`;
}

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

function drawHub(a, sc, d) {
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

const hubTitle = () =>
  G.view.hub === 'newpr'
    ? w('u_newPr')
    : G.view.hub === 'newissue'
      ? w('u_newIssue')
      : `#${G.view.n}${G.d?.title ? ' ' + G.d.title : ''}`;

// ---------- what each button does ----------
/* Puts something from GitHub in the prompt. You read it and press send yourself: other people wrote it. */
function toChat(mode, textNow, refs = [], issue = null) {
  if (elsewhere('chat', { do: 'hubchat', a: [mode, textNow, refs, issue] })) return;
  T.draft.chat = textNow;
  T.refs.chat = refs;
  T.issue = issue;
  if (mode === 'plan') pickChat(null);
  setMode(mode);
  const f = bodyOf('chat').querySelector('.t4 [data-keep="chat"]');
  f.value = textNow;
  tall(f);
}

Object.assign(GIT, {
  hubAgain: () => loadHub(true),
  newPr: () => {
    delete T.draft.prtitle;
    delete T.draft.prbody;
    lookHub({ hub: 'newpr' });
  },
  newIssue: () => lookHub({ hub: 'newissue' }),
  publish: async () => {
    const v = await askFor(
      w('u_publish'),
      [
        { label: w('u_repoName'), value: P.name.replace(/\s+/g, '-') },
        { check: true, label: w('u_public') },
      ],
      w('u_publishNow'),
    );
    if (!v) return;
    const r = await hubDo('publish', { name: v[0], open: v[1] === 'on' }, w('u_published'));
    if (r.ok) loadHub(true);
  },
  fork: async () => {
    if (!(await sure(`${Q.s?.base?.repo || ''}: ${w('u_forkSure')}`, w('u_fork')))) return;
    const r = await hubDo('fork', {}, w('u_forked'));
    if (r.ok) loadHub(true);
  },
  syncFork: async () => {
    const r = await hubDo('syncFork', {}, w('u_synced'));
    if (r.ok) loadList();
  },
  checkoutPr: async () => {
    const r = await hubDo('checkout', { n: G.view.n });
    if (r.ok) say(`${w('g_nowOn')} ${G.s.head}`);
  },
  updatePr: () => hubDo('update', { n: G.d.n, sha: G.d.sha }, w('u_updated')),
  readyPr: () => hubDo('ready', { n: G.d.n }, w('g_done')),
  leaveMerged: async () => {
    const r = await gitDo('switch', { name: G.d.base });
    if (r.ok) gitDo('pull', {}, w('g_pulled'));
  },
  mergePr: async () => {
    const p = G.d;
    const m = Q.s.base.methods;
    const v = await askFor(
      `${w('u_merge')} #${p.n} -> ${p.base}${p.checks.some((c) => c.state === 'bad') ? `. ${w('u_red')}` : ''}`,
      [
        ...(m.length > 1 ? [{ pick: m.map((x) => [x, w('u_m_' + x)]), label: w('u_how') }] : []),
        ...(p.same ? [{ check: true, on: Q.s.base.drop, label: w('u_drop') }] : []),
      ],
      w('u_merge'),
    );
    if (!v) return;
    const how = m.length > 1 ? v.shift() : m[0];
    const r = await hubDo('merge', { n: p.n, how, sha: p.sha, drop: v[0] === 'on' }, w('u_merged2'));
    if (r.ok && Q.kind === 'prs') loadList();
  },
  planIssue: () => {
    const i = G.d;
    toChat('plan', `#${i.n} ${i.title}\n\n${i.body}`.trim(), [], { n: i.n, title: i.title });
    say(w('u_check'), 4000);
  },
});

function hubMenu(add, items) {
  const f = G.d;
  const pr = G.view.hub === 'pr';
  const s = Q.s;
  const may = f.mine || s?.canPush;
  const kind = pr ? 'pr' : 'issue';
  add('u_web', () => openPage(f.url));
  add('u_link', () => copyText(f.url));
  add('askAbout', () => {
    askAbout(null);
    T.draft.title = `#${f.n} ${f.title}`;
    T.draft.body = f.body.slice(0, 4000);
    const b = bodyOf('ask');
    b.querySelector('[data-keep="title"]').value = T.draft.title;
    b.querySelector('[data-keep="body"]').value = T.draft.body;
  });
  items.push(null);
  if (pr && f.state === 'open' && may)
    add('u_askReview', async () => {
      Q.people ||= (await hubGet('people')).rows;
      const l = Q.people.filter((x) => x !== f.who && !f.waiting.includes(x));
      if (!l.length) return say(w('u_nobody'));
      const r = bodyOf('diff').getBoundingClientRect();
      openMenu(
        r.left + 20,
        r.top + 60,
        l
          .slice(0, 20)
          .map((x) => ['', () => hubDo('reviewer', { n: f.n, who: x }, `${w('u_asked')} ${x}`), '', esc(x)]),
      );
    });
  if (pr && f.state === 'open' && may && !f.draft)
    add('u_toDraft', () => hubDo('ready', { n: f.n, draft: true }, w('g_done')));
  if (!pr)
    add(f.who2.includes(s?.me) ? 'u_drop2' : 'u_take', () =>
      hubDo('take', { n: f.n, off: f.who2.includes(s?.me) }, w('g_done')),
    );
  if (may) {
    add('u_edit', async () => {
      const v = await askFor(
        w('u_edit'),
        [
          { label: w('u_title'), value: f.title },
          { label: w('u_text'), value: f.body, tall: true, free: true },
        ],
        w('g_save'),
      );
      if (v) hubDo('edit', { n: f.n, kind, title: v[0], body: v[1] }, w('g_done'));
    });
    if (f.state !== 'merged')
      add(f.state === 'open' ? 'u_close' : 'u_reopen', async () => {
        const r = await hubDo('open', { n: f.n, kind, open: f.state !== 'open' }, w('g_done'));
        if (r.ok) loadList();
      });
  }
  add('recheck', async () => {
    await loadHubView();
    drawGit();
  });
}

$('main').addEventListener('click', (e) => {
  const t = e.target.closest('.gitp button, .gitp .dl i');
  if (!t) return;
  const d = t.dataset;
  const has = (k) => k in d;
  if (has('hkind')) {
    Q.kind = d.hkind;
    loadList();
  } else if (has('hshow')) {
    Q.show = d.hshow;
    loadList();
  } else if (has('hopen2')) {
    const [k, n] = d.hopen2.split(':');
    lookHub({ hub: k, n: +n });
  } else if (has('htab')) {
    Q.tab = d.htab;
    Q.note = null;
    drawDiff();
    bodyOf('diff').querySelector('.scroll').scrollTop = 0;
  } else if (has('hanswer')) {
    Q.note = 'a' + d.hanswer;
    drawDiff();
    focusNote();
  } else if (has('hline')) {
    Q.note = d.hline;
    drawDiff();
    focusNote();
  } else if (has('hcancel')) {
    Q.note = null;
    drawDiff();
  } else if (has('hfix')) {
    const n = G.d.notes.find((x) => x.id === +d.hfix);
    const m = inMap(n.path);
    toChat(
      'code',
      `${w('u_fixIntro')} #${G.d.n}, ${n.path}${n.line ? ':' + n.line : ''} (${n.who}):\n${n.body}`,
      m ? [{ path: m }] : [],
    );
    say(w('u_check'), 4000);
  } else if (has('hsend')) {
    const c = G.d.talk.find((x) => x.id === +d.hsend);
    toChat(S.mode, `#${G.d.n} ${G.d.title} (${c.who}):\n${c.body}`);
    say(w('u_check'), 4000);
  }
});
const focusNote = () => bodyOf('diff').querySelector('.nt textarea')?.focus();
$('main').addEventListener('submit', async (e) => {
  const form = e.target.dataset.hform2;
  if (!form) return;
  e.preventDefault();
  const how = e.submitter?.value || 'comment';
  const p = G.d;
  const val = (k) => (T.draft[k] || '').trim();
  const clear = (...ks) => {
    for (const k of ks) {
      delete T.draft[k];
      for (const x of document.querySelectorAll(`[data-keep="${CSS.escape(k)}"]`)) x.value = '';
    }
  };
  if (form === 'newpr') {
    const r = await hubDo(
      'create',
      { title: val('prtitle'), body: val('prbody'), base: p.base, draft: how === 'draft' },
      w('u_created'),
    );
    if (r.ok) {
      clear('prtitle', 'prbody');
      loadList();
      lookHub({ hub: 'pr', n: r.n });
    }
    return;
  }
  if (form === 'newissue') {
    const r = await hubDo('newIssue', { title: val('istitle'), body: val('isbody') }, w('u_posted'));
    if (r.ok) {
      clear('istitle', 'isbody');
      loadList();
      lookHub({ hub: 'issue', n: r.n });
    }
    return;
  }
  const body = val(form);
  if (!body && how !== 'approve') {
    say(w('ge_nomessage'));
    return;
  }
  let r;
  if (form.startsWith('answer:')) r = await hubDo('answer', { n: p.n, id: +form.slice(7), body });
  else if (form.startsWith('note:')) {
    const [, i, id] = form.split(':');
    r = await hubDo('note', {
      n: p.n,
      path: p.files[i].path,
      line: +id.slice(1),
      side: id[0] === 'L' ? 'LEFT' : 'RIGHT',
      body,
      sha: p.sha,
    });
  } else
    r =
      how === 'comment'
        ? await hubDo('comment', { n: p.n, body })
        : await hubDo('review', { n: p.n, how, body, sha: p.sha }, w('u_reviewed'));
  if (r.ok) {
    clear(form);
    Q.note = null;
    drawDiff();
  }
});
/* While checks run, or after a minute away, look again */
setInterval(() => {
  if (
    G.view?.hub === 'pr' &&
    G.d?.checks &&
    seen('diff') &&
    !document.hidden &&
    !G.now &&
    G.d.state === 'open' &&
    Date.now() - Q.at > (G.d.checks.some((c) => c.state === 'wait') ? 20000 : 90000)
  )
    loadHubView().then(drawDiff);
}, 5000);
