'use strict';

/* The Git and Diff panes. Git has four tabs: Changes (tick what to commit, grouped by the plan step that made it),
   History, Branches and GitHub (hub.js). Diff shows whatever you clicked there: a changed file, a commit, or a conflict to settle. */
const G = {
  s: null,
  tab: store.get('gitTab', 'changes'),
  view: null,
  d: null,
  log: null,
  all: false,
  q: '',
  file: '',
  n: 200,
  now: '',
  err: null,
  open: new Set(),
  shut: new Set(),
  picks: [],
  amend: false,
  then: store.get('thenPush', false),
  wrote: '',
  lost: null,
};
const gitGet = async (what, q = {}) => {
  const u = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(q)) u.set(k, v);
  const r = await fetch('api/git' + what + '?' + u);
  if (!r.ok) throw Error(await r.text());
  return r.json();
};
const inMap = (p) => {
  const x = G.s?.prefix || '';
  return p.startsWith(x) && files.has(p.slice(x.length)) ? p.slice(x.length) : null;
};
const seen = (id) => !!placed.panes[id];
/* Reads everything again. Asked while already reading, it reads once more, and everyone waits for the newest answer. */
let loading = null;
let once = false;
let gitNamed = '';
const loadGit = () => {
  once = true;
  return (loading ||= (async () => {
    try {
      while (once) {
        once = false;
        G.s = await gitGet('');
        if (G.tab === 'history' && seen('git')) await loadLog();
        if (G.view && !isHub(G.view) && seen('diff')) await loadView();
      }
    } catch {
      /* the next change tries again */
    } finally {
      loading = null;
    }
    if (G.tab === 'github' && seen('git') && !Q.s && G.s?.files) loadHub();
    drawGit();
    drawBars();
    drawTalk();
    const now = gitTitle('git') + '\n' + gitTitle('diff');
    if (now !== gitNamed) {
      gitNamed = now;
      drawTitles();
    }
  })());
};
const loadLog = async () => {
  G.log = await gitGet('/log', { all: G.all ? 1 : 0, q: G.q, file: G.file, n: G.n });
};

async function loadView() {
  const v = G.view;
  const d = await gitGet(v.file ? '/diff' : '/show', v.file ? { file: v.file } : { hash: v.hash }).catch(
    () => null,
  );
  if (v !== G.view) return;
  if (d?.sum !== G.d?.sum || d?.path !== G.d?.path) G.picks = [];
  G.d = d;
}

async function look2(v, show = true) {
  // a file { file } or a commit { hash }
  G.view = v;
  G.open.clear();
  await loadView();
  if (!G.d) {
    G.view = null;
    return say(w('g_gone'));
  }
  if (v.file) {
    const m = inMap(v.file);
    if (m) select(m, true);
  } else {
    S.pick = null;
    S.lit = new Set(G.d.files.map((f) => inMap(f.path)).filter(Boolean));
    S.litName = G.d.h;
    paint();
    drawInfo();
    drawBars();
  }
  if (show) {
    showPane('diff');
    bodyOf('diff').querySelector('.scroll').scrollTop = 0;
  }
  drawGit();
  drawTitles();
}

/* Runs one git action. What went wrong stays on screen, in plain words, with git's own message under it. */
async function gitDo(op, b = {}, done = '') {
  if (G.now) return {};
  G.now = op;
  G.err = null;
  drawGit();
  let r;
  try {
    r = await api('git', { op, ...b });
  } catch (e) {
    r = { why: 'failed', said: e.message };
  }
  G.now = '';
  if (r.ok) {
    if (done) say(done);
  } else if (r.why === 'conflict') {
    G.tab = 'changes';
    say(w('g_conflicts'), 4000);
  } else G.err = { op, b, ...r };
  await loadGit();
  if (!r.ok && !seen('git')) showPane('git');
  if (r.why === 'conflict') {
    const f = G.s.files?.find((x) => x.conflict);
    if (f) look2({ file: f.path });
  }
  return r;
}

/* Asks for a name or two in a small window. Resolves with the text, or null */
function askFor(title, fields, yes) {
  return new Promise((ok) => {
    const b = document.createElement('div');
    b.className = 'sure';
    b.innerHTML = `<form role="dialog" aria-modal="true"><p>${esc(title)}</p>${fields.map((f) => (f.pick ? `<fieldset><legend class="dim">${esc(f.label)}</legend>${f.pick.map(([v, t], i) => `<label class="ckl"><input type="radio" name="pick" value="${v}"${i ? '' : ' checked'}> ${esc(t)}</label>`).join('')}</fieldset>` : f.check ? `<label class="ckl"><input type="checkbox"${f.on ? ' checked' : ''}> ${esc(f.label)}</label>` : `<label><span class="dim">${esc(f.label || '')}</span>${f.tall ? `<textarea rows="8">${esc(f.value || '')}</textarea>` : `<input type="text" value="${esc(f.value || '')}" placeholder="${esc(f.hint || '')}" spellcheck="false" autocomplete="off">`}</label>`)).join('')}<div class="acts"><button type="button" data-n>${w('cancel')}</button><button class="main">${esc(yes)}</button></div></form>`;
    const end = (v) => {
      b.remove();
      removeEventListener('keydown', k, true);
      ok(v);
    };
    const k = (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        end(null);
      }
    };
    b.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const v = [...b.querySelectorAll('input:not([type=radio]),input[type=radio]:checked,textarea')].map(
        (x) => (x.type === 'checkbox' ? (x.checked ? 'on' : '') : x.value.trim()),
      );
      if (v.every((x, i) => x || fields[i].free || fields[i].check)) end(v);
    };
    b.onclick = (e) => {
      if (e.target === b || e.target.closest('[data-n]')) end(null);
    };
    addEventListener('keydown', k, true);
    document.body.append(b);
    const f = b.querySelector('input[type=text],input');
    f.focus();
    if (f.type === 'text') f.select();
  });
}

// ---------- the Git pane ----------
const arrows = (a, b) => (a ? ` ^${a}` : '') + (b ? ` v${b}` : '');
const branchText = () => {
  const s = G.s;
  return s?.files
    ? `(${s.detached ? w('g_at') + ' ' : ''}${s.head}${arrows(s.ahead, s.behind)}${s.doing ? ', ' + w('g_do_' + s.doing) : ''})`
    : P.git
      ? `(${P.git.branch})`
      : '';
};
const gitTitle = (id) => {
  if (id === 'git') return G.s?.files ? branchText().slice(1, -1) : '';
  return isHub(G.view)
    ? hubTitle()
    : G.view
      ? G.view.file || (G.d ? `${G.d.h.slice(0, 7)} ${G.d.title}` : '')
      : '';
};
const gbtn = (k, t, cls = '', off = false) =>
  `<button data-g="${k}"${cls ? ` class="${cls}"` : ''}${off || G.now ? ' disabled' : ''}>${t}</button>`;
const mark = (f) => (f.conflict ? '!' : f.staged && f.work ? '[-]' : f.staged ? '[x]' : '[ ]');
const letter = (f) =>
  f.conflict ? '!' : f.work === '?' ? 'A' : f.staged && f.staged !== 'M' ? f.staged : f.work || f.staged;
const LETTERS = { A: 'ok', D: 'warn', '!': 'warn', R: 'in', M: 'acc' };

function fileRow(f, g) {
  const l = letter(f);
  const dir = dirOf(f.path);
  const on = G.view?.file === f.path;
  return `<div class="gf${on ? ' on' : ''}">${f.conflict ? '<span class="tick warn">[!]</span>' : `<button class="tick${f.staged ? ' on' : ''}" data-gtick="${esc(f.path)}" role="checkbox" aria-checked="${f.staged ? (f.work ? 'mixed' : 'true') : 'false'}" aria-label="${w('g_include')} ${esc(f.path)}">${mark(f)}</button>`}<button class="gn" data-gfile="${esc(f.path)}" title="${esc(f.path)}"><span class="${LETTERS[l] || 'dim'}" title="${w('g_l_' + (l === '!' ? 'X' : l))}">${l}</span> <span class="hi">${esc(base(f.path))}</span> <span class="dim">${esc(dir)}${f.from ? ` &lt;- ${esc(base(f.from))}` : ''}</span>${g?.shared.includes(f.path) ? ` <span class="dim">(${w('g_shared')})</span>` : ''}${f.secret ? ` <span class="warn">(${w('g_secret')})</span>` : ''}</button>${f.conflict || !f.work ? '' : `<button class="ic" data-gdrop="${esc(f.path)}" title="${w('g_discard')}" aria-label="${w('g_discard')} ${esc(f.path)}"${G.now ? ' disabled' : ''}>&lt;-</button>`}</div>`;
}

/* Conflicts first, then one group for each Claude step, then everything else */
function groupsNow() {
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

const refTags = (refs) =>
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

function branchesHtml() {
  const s = G.s;
  const menu = (k, n) =>
    `<button class="ic" data-gmenu="${k}:${esc(n)}" aria-label="${w('g_moreFor')} ${esc(n)}">...</button>`;
  const sec = (t, n, b, body) =>
    `<h2>${t}<span class="dim">${n}</span></h2>${body}${b ? `<div class="acts">${b}</div>` : ''}`;
  const line = (cls, name, more, act) =>
    `<div class="gb${cls}"><span class="gm"><span>${name}</span><span class="dim">${more}</span></span>${act}</div>`;
  const local = new Set(s.heads.map((b) => b.up).filter(Boolean));
  const only = s.away.filter((b) => !local.has(b.name));
  return (
    sec(
      w('g_branches'),
      s.heads.length,
      gbtn('newBranch', '+ ' + w('g_newBranch')),
      s.heads
        .map((b) => {
          const me = !s.detached && b.name === s.head;
          return line(
            me ? ' on' : '',
            `<span class="${me ? 'acc' : 'hi'}">${me ? '* ' : ''}${esc(b.name)}</span>${arrows(b.ahead, b.behind) ? ` <span class="acc">${arrows(b.ahead, b.behind).trim()}</span>` : ''}`,
            `${esc(b.subject)}, ${ago(b.at)}${b.up ? (b.gone ? `, ${w('g_upGone')}` : '') : `, ${w('g_local')}`}`,
            (me
              ? ''
              : `<button data-gswitch="${esc(b.name)}"${G.now ? ' disabled' : ''}>${w('g_switch')}</button>`) +
              menu('head', b.name),
          );
        })
        .join(''),
    ) +
    sec(
      w('g_away'),
      only.length,
      '',
      only.length
        ? only
            .map((b) =>
              line(
                '',
                `<span class="hi">${esc(b.name)}</span>`,
                `${esc(b.subject)}, ${ago(b.at)}`,
                `<button data-gswitch="${esc(b.name)}" data-far="1"${G.now ? ' disabled' : ''}>${w('g_switch')}</button>` +
                  menu('away', b.name),
              ),
            )
            .join('')
        : `<p class="dim">${w('g_noAway')}</p>`,
    ) +
    sec(
      w('g_stashes'),
      s.stashes.length,
      gbtn('stash', w('g_stash'), '', !s.files.length),
      (G.lost ? `<p class="dim">${w('g_lostStash')} ${gbtn('keepStash', w('g_putBack'))}</p>` : '') +
        (s.stashes.length
          ? s.stashes
              .map((x) =>
                line(
                  '',
                  `<button class="gt" data-gshow="${x.hash}">${esc(x.title.replace(/^(WIP on|On) ([^:]+): /, (_, a, b) => (a === 'On' ? '' : '')))}</button>`,
                  `${esc((/^(?:WIP on|On) ([^:]+):/.exec(x.title) || [])[1] || '')}, ${ago(x.at)}`,
                  `<button data-gpop="${x.ref}"${G.now ? ' disabled' : ''}>${w('g_pop')}</button>` +
                    menu('stash', x.ref),
                ),
              )
              .join('')
          : `<p class="dim">${w('g_noStash')}</p>`),
    ) +
    sec(
      w('g_tags'),
      s.tags.length,
      '',
      s.tags.length
        ? s.tags
            .slice(0, 50)
            .map((t) =>
              line(
                '',
                `<button class="gt" data-gshow="${t.hash}">${esc(t.name)}</button>`,
                `${esc(t.subject)}, ${ago(t.at)}`,
                menu('tag', t.name),
              ),
            )
            .join('')
        : `<p class="dim">${w('g_noTags')}</p>`,
    ) +
    sec(
      w('g_remotes'),
      s.remotes.length,
      gbtn('addRemote', '+ ' + w('g_addRemote')),
      s.remotes
        .map((r) => line('', `<span class="hi">${esc(r.name)}</span>`, esc(r.url), menu('remote', r.name)))
        .join(''),
    )
  );
}

function errorHtml() {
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

function drawGit() {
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
    put(
      sc,
      `<div class="blank">${!s ? `<p class="dim">${w('checking')}</p>` : s.missing ? `<p class="hi">${w('ge_nogit')}</p><div class="acts"><a class="btn" href="https://git-scm.com/downloads" target="_blank" rel="noopener noreferrer">${w('getIt')}</a></div>` : s.none ? `<p class="hi">${w('g_none')}</p><p class="dim">${w('g_noneWhy')}</p><div class="acts">${gbtn('init', w('g_init'), 'main')}</div>` : `<p class="warn">${w('ge_failed')}</p><pre>${esc(s.error || '')}</pre>`}</div>`,
    );
    return;
  }
  const has = s.remotes.length;
  const linked = s.upstream && s.tracked;
  const left = s.files.filter((f) => f.conflict).length;
  const next = s.doing
    ? ''
    : linked && s.behind
      ? 'pull'
      : (linked ? s.ahead : has && s.oid && !s.detached)
        ? 'push'
        : '';
  a.hidden = false;
  put(
    a,
    `<div class="gtop"><span class="gwhere"><b class="ok">${esc(s.head)}</b>${s.upstream ? ` <span class="dim">-&gt; ${esc(s.upstream)}${linked ? '' : ` (${w('g_upGone')})`}</span>` : ''}</span><span class="gbs">${G.now || s.busy ? `<span class="dim"><span class="spin"></span> ${w('gb_' + (G.now || s.busy)) === 'gb_' + (G.now || s.busy) ? w('do_work') : w('gb_' + (G.now || s.busy))}</span>` : ''}${has ? gbtn('fetch', w('g_fetch')) + (linked ? gbtn('pull', w('g_pull') + (s.behind ? ' ' + s.behind : ''), next === 'pull' ? 'main' : '', !!s.doing) : '') + gbtn('push', linked ? w('g_push') + (s.ahead ? ' ' + s.ahead : '') : w('g_publish'), next === 'push' ? 'main' : '', s.detached || !!s.doing || !s.oid) : gbtn('addRemote', '+ ' + w('g_addRemote'))}<button class="ic" data-gmenu="top:" aria-label="${w('g_moreFor')} git">...</button></span></div>` +
      `<div class="seg" role="group">${[
        ['changes', s.total],
        ['history', 0],
        ['branches', 0],
        ['github', 0],
      ]
        .map(
          ([k, n]) =>
            `<button data-gtab="${k}" aria-pressed="${G.tab === k}">${w('gt_' + k)}${n ? ' ' + n : ''}</button>`,
        )
        .join('')}</div>` +
      (s.doing
        ? `<div class="gdo"><span class="warn"><b>!</b> ${w('gd_' + s.doing)} ${left ? `${w('g_left')} ${left}` : w('g_ready')}</span><span class="gbs">${gbtn('carryOn', w(s.doing === 'merge' ? 'g_finish' : 'g_carryOn'), left ? '' : 'main', !!left)}${s.doing === 'merge' ? '' : gbtn('skip', w('g_skip'))}${gbtn('abort', w('g_abort'))}</span></div>`
        : '') +
      errorHtml() +
      (G.tab === 'history'
        ? `<div class="bar2 r">${G.file ? `<span class="chip">${esc(base(G.file))}<button data-g="nofile" aria-label="${w('remove')}">x</button></span>` : `<div class="seg" role="group"><button data-g="mine" aria-pressed="${!G.all}">${w('g_this')}</button><button data-g="every" aria-pressed="${G.all}">${w('g_all')}</button></div>`}<input type="search" data-keep="gitfind" placeholder="${w('g_find')}" aria-label="${w('g_find')}"></div>`
        : ''),
  );
  const key =
    G.tab + (G.tab === 'history' ? G.all + G.q + G.file : G.tab === 'github' ? Q.kind + Q.show : '');
  const top = sc.dataset.of === key ? sc.scrollTop : 0;
  const f = sc.contains(document.activeElement) ? document.activeElement : null;
  const attr = f && [...f.attributes].find((x) => /^data-g/.test(x.name));
  el.dataset.list = '1';
  put(
    sc,
    G.tab === 'changes'
      ? changesHtml()
      : G.tab === 'history'
        ? historyHtml()
        : G.tab === 'github'
          ? hubHtml()
          : branchesHtml(),
  );
  sc.dataset.of = key;
  sc.scrollTop = top;
  if (attr && !sc.contains(document.activeElement))
    sc.querySelector(`[${attr.name}="${CSS.escape(attr.value)}"]`)?.focus({ preventScroll: true });
  const n = s.files.filter((x) => x.staged).length;
  const can = G.tab === 'changes' && !s.doing && (s.files.length || G.amend);
  d.hidden = !can;
  if (can)
    put(
      d,
      `<form class="write" data-gform="commit"><div class="line"><textarea rows="1" data-keep="commit" placeholder="${w('g_message')}" aria-label="${w('g_message')}"></textarea></div><div class="r"><span class="gbs">${gbtn('amend', (G.amend ? '[x] ' : '[ ] ') + w('g_amend'), 'ck', !s.oid)}${has ? gbtn('then', (G.then ? '[x] ' : '[ ] ') + w('g_then'), 'ck', s.detached) : ''}</span><button class="main"${G.now || !(n || G.amend) ? ' disabled' : ''}>${n ? `${w('g_commit')} ${num(n, 'files')}` : G.amend ? w('g_amendOnly') : w('g_tickFirst')}</button></div></form>`,
    );
}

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
function hunkHtml(f, h, acts, after, at) {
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

const counts = (f) => `<span class="ok">+${f.add}</span> <span class="minus">-${f.del}</span>`;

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

function drawDiff() {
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

// ---------- what each button does ----------
const stepMessage = (g) => {
  if (!g?.title) return;
  const now = (T.draft.commit || '').trim();
  if (now && now !== G.wrote) return;
  G.wrote = T.draft.commit = g.title;
  const f = bodyOf('git')?.querySelector('[data-keep="commit"]');
  if (f) {
    f.value = g.title;
    tall(f);
  }
};
const newBranch = async (from) => {
  const v = await askFor(
    w('g_newBranch') + (from ? ` (${from.length > 30 ? from.slice(0, 7) : from})` : ''),
    [{ hint: 'feature/name' }],
    w('g_create'),
  );
  if (v) gitDo('branch', { name: v[0].replace(/\s+/g, '-'), from }, `${w('g_nowOn')} ${v[0]}`);
};
const switchTo = async (name, far) => {
  const r = await gitDo('switch', { name, remote: far });
  if (r.ok) say(`${w('g_nowOn')} ${far ? name.split('/').slice(1).join('/') : name}`);
};
const pushed = (h) => G.s.upstream && G.s.oid === h && !G.s.unpushed.includes(h);

async function commitNow() {
  const message = (T.draft.commit || '').trim();
  const s = G.s;
  const sure2 = s.files.find((f) => f.staged && f.secret && f.staged !== 'D');
  if (!message) {
    say(w('ge_nomessage'));
    return bodyOf('git').querySelector('textarea')?.focus();
  }
  if (sure2 && !(await sure(`${sure2.path}: ${w('g_secretSure')}`, w('g_commit')))) return;
  if (G.amend && pushed(s.oid) && !(await sure(w('g_amendSure'), w('g_amend')))) return;
  const then = G.then && !s.detached && s.remotes.length;
  const was = G.amend;
  const r = await gitDo('commit', { message, amend: G.amend }, w('g_done'));
  if (!r.ok) return;
  delete T.draft.commit;
  G.wrote = '';
  G.amend = false;
  const f = bodyOf('git')?.querySelector('[data-keep="commit"]');
  if (f) {
    f.value = '';
    tall(f);
  }
  if (G.view?.file) {
    await loadView();
    if (G.d?.clean) {
      G.view = null;
      closePane('diff');
    }
  }
  drawGit();
  if (then) {
    if (was && !(await sure(w('g_forceSure') + ' ' + G.s.head, w('g_force')))) return;
    gitDo('push', { force: was }, w('g_pushed'));
  }
}

async function forcePush() {
  if (await sure(`${w('g_forceSure')} ${G.s.head}`, w('g_force')))
    gitDo('push', { force: true }, w('g_pushed'));
}

const GIT = {
  fetch: () => gitDo('fetch', {}, w('g_fetched')),
  pull: () => gitDo('pull', {}, w('g_pulled')),
  push: () => gitDo('push', {}, w('g_pushed')),
  init: () => gitDo('init'),
  abort: async () => {
    if (await sure(w('g_abortSure'), w('g_abort'))) gitDo('abort');
  },
  skip: async () => {
    if (await sure(w('g_skipSure'), w('g_skip'))) gitDo('skip');
  },
  carryOn: async () => {
    const r = await gitDo('carryOn', {}, w('g_done'));
    if (r.ok && G.view?.file) {
      G.view = null;
      closePane('diff');
    }
  },
  putBack: async () => {
    const r = await gitDo('putBack');
    if (r.ok)
      say(
        `${w('undone')}: ${num(r.done.length, 'files')}${r.kept.length ? `. ${w('undoKept')}: ${r.kept.map(base).join(', ')}` : ''}`,
        4000,
      );
  },
  more: async () => {
    G.n += 300;
    await loadLog();
    drawGit();
  },
  mine: () => {
    G.all = false;
    again2();
  },
  every: () => {
    G.all = true;
    again2();
  },
  nofile: () => {
    G.file = '';
    again2();
  },
  hide: () => {
    G.err = null;
    drawGit();
  },
  newBranch: () => newBranch(),
  amend: async () => {
    G.amend = !G.amend;
    if (G.amend && !(T.draft.commit || '').trim()) {
      const c = await gitGet('/show', { hash: G.s.oid });
      G.wrote = T.draft.commit = c.title + (c.body ? '\n\n' + c.body : '');
    } else if (!G.amend && T.draft.commit === G.wrote) {
      delete T.draft.commit;
      const f = bodyOf('git').querySelector('[data-keep="commit"]');
      if (f) f.value = '';
    }
    drawGit();
  },
  then: () => {
    G.then = !G.then;
    store.set('thenPush', G.then);
    drawGit();
  },
  stash: async () => {
    const v = await askFor(w('g_stashWhat'), [{ hint: w('optional'), free: true }], w('g_stash'));
    if (v) gitDo('stash', { message: v[0] }, w('g_stashed'));
  },
  keepStash: async () => {
    const r = await gitDo('keepStash', G.lost);
    if (r.ok) {
      G.lost = null;
      drawGit();
    }
  },
  addRemote: async () => {
    const v = await askFor(
      w('g_addRemote'),
      [
        { label: w('g_name'), value: G.s?.remotes?.length ? '' : 'origin' },
        { label: w('g_url'), hint: 'https://github.com/you/project' },
      ],
      w('g_add'),
    );
    if (v) gitDo('addRemote', { name: v[0], url: v[1] });
  },
  who: async () => {
    const v = await askFor(
      w('g_whoWhy'),
      [
        { label: w('g_name'), value: G.s?.who?.name },
        { label: w('g_email'), value: G.s?.who?.email },
      ],
      w('g_save'),
    );
    if (v) {
      const r = await gitDo('who', { name: v[0], email: v[1] });
      if (r.ok) say(w('g_whoDone'));
    }
  },
  resolve: async () => {
    const f = G.d;
    const r = await gitDo('resolve', { path: f.path, picks: [...G.picks], sum: f.sum });
    if (r.ok) nextConflict();
  },
  resolved: async () => {
    const r = await gitDo('resolved', { path: G.d.path });
    if (r.ok) nextConflict();
  },
};
const nextConflict = () => {
  G.picks = [];
  const f = G.s.files.find((x) => x.conflict);
  if (f) look2({ file: f.path });
  else {
    say(w('g_allSettled'), 3000);
    showPane('git');
  }
};

async function again2() {
  G.n = 200;
  G.log = null;
  drawGit();
  await loadLog();
  drawGit();
}

async function gitTab(t) {
  if (t !== G.tab) G.log = null;
  G.tab = t;
  store.set('gitTab', t);
  drawGit();
  if (t === 'history') {
    await loadLog();
    drawGit();
  }
  if (t === 'github') {
    if (!Q.s || Q.s.why || Q.s.none) await loadHub();
    else loadList();
  }
}

function showGit(t) {
  if (!Tiles.has(S.tree, 'git')) showPane('git');
  else focusPane('git');
  if (t) gitTab(t);
}

function fileHistory(p) {
  G.file = p;
  G.log = null;
  showGit('history');
}

/* From a finished step in Chat: tick its files, write the message, ready to press Commit */
async function commitTurn(id) {
  const g = G.s?.groups?.find((x) => x.id === id);
  if (!g) return;
  showGit('changes');
  stepMessage(g);
  await gitDo('stage', { paths: g.files });
  bodyOf('git').querySelector('.t4 textarea')?.focus();
}

function gitMenu(kind, name, el) {
  const s = G.s;
  const items = [];
  const add = (t, fn) => items.push([t, fn]);
  const r = el.getBoundingClientRect();
  const far = (n) => sure(`${n}: ${w('g_farSure')}`, w('g_drop'));
  if (kind === 'top') {
    const on = s.remotes.length;
    if (s.upstream && s.tracked) {
      add('g_sync', () => gitDo('sync', {}, w('g_pushed')));
      add('g_pullRebase', () => gitDo('pull', { rebase: true }, w('g_pulled')));
      add('g_force', forcePush);
      items.push(null);
    }
    add('g_all2', s.files.length ? () => gitDo('stage', { all: true }) : null);
    add('g_none2', s.files.some((f) => f.staged) ? () => gitDo('unstage', { all: true }) : null);
    add(
      'g_dropAll',
      s.files.some((f) => f.work)
        ? async () => {
            if (await sure(w('g_dropSure'), w('g_discard'))) gitDo('discard', { all: true });
          }
        : null,
    );
    items.push(null);
    add('g_newBranch', () => newBranch());
    add('g_stash', s.files.length ? GIT.stash : null);
    add('g_uncommit', s.oid && !s.doing ? uncommit : null);
    add('g_setWho', GIT.who);
    if (on) add('g_addRemote', GIT.addRemote);
  }
  if (kind === 'head') {
    const b = s.heads.find((x) => x.name === name);
    const me = name === s.head && !s.detached;
    if (!b) return;
    if (!me) {
      items.push([
        '',
        () => gitDo('merge', { name }, w('g_done')),
        '',
        `${w('g_mergeInto')} <span class="ok">${esc(s.head)}</span>`,
      ]);
      items.push([
        '',
        () => gitDo('rebase', { name }, w('g_done')),
        '',
        `<span class="ok">${esc(s.head)}</span> ${w('g_rebaseOnto')}`,
      ]);
    } else if (s.remotes.length) add(b.up && !b.gone ? 'g_push' : 'g_publish', GIT.push);
    add('g_newFrom', () => newBranch(name));
    add('g_rename', async () => {
      const v = await askFor(w('g_rename'), [{ value: name }], w('g_rename'));
      if (v && v[0] !== name) gitDo('rename', { name, to: v[0] });
    });
    if (!me)
      add('g_drop', async () => {
        const x = await gitDo('dropBranch', { name });
        if (x.why === 'unmerged') {
          G.err = null;
          drawGit();
          if (await sure(`${name}: ${w('g_unmergedSure')}`, w('g_drop')))
            gitDo('dropBranch', { name, force: true }, `${w('g_dropped')}: ${name} (${b.hash})`);
        } else if (x.ok) say(`${w('g_dropped')}: ${name} (${b.hash})`, 5000);
      });
  }
  if (kind === 'away') {
    items.push([
      '',
      () => gitDo('merge', { name }, w('g_done')),
      '',
      `${w('g_mergeInto')} <span class="ok">${esc(s.head)}</span>`,
    ]);
    add('g_newFrom', () => newBranch(name));
    add('g_drop', async () => {
      if (await far(name)) gitDo('dropRemoteBranch', { name }, w('g_dropped'));
    });
  }
  if (kind === 'tag') {
    const t = s.tags.find((x) => x.name === name);
    if (s.remotes.length) add('g_pushTag', () => gitDo('pushTag', { name }, w('g_pushed')));
    add('g_newFrom', () => newBranch(t.hash));
    add('g_drop', async () => {
      if (await sure(`${name}: ${w('g_tagSure')}`, w('g_drop'))) gitDo('dropTag', { name }, w('g_dropped'));
    });
  }
  if (kind === 'stash') {
    const x = s.stashes.find((y) => y.ref === name);
    if (!x) return;
    add('g_apply', () => gitDo('unstash', { ...x, keep: true }, w('g_done')));
    add('g_drop', async () => {
      const y = await gitDo('dropStash', x);
      if (y.ok) {
        G.lost = y.stash;
        drawGit();
      }
    });
  }
  if (kind === 'remote')
    add('g_drop', async () => {
      if (await sure(`${name}: ${w('g_remoteSure')}`, w('g_drop')))
        gitDo('dropRemote', { name }, w('g_dropped'));
    });
  if (kind === 'file') {
    const f = s.files.find((x) => x.path === name);
    const m = inMap(name);
    if (m) {
      add('open', () => openFile(m));
      add('attach', () => addRef({ path: m }));
      add('askAbout', () => askAbout({ path: m }));
    }
    add('g_fileHistory', () => fileHistory(name));
    if (f && !f.conflict) {
      items.push(null);
      add(f.work ? 'g_stage' : 'g_unstage', () => gitDo(f.work ? 'stage' : 'unstage', { paths: both(f) }));
      if (f.work) add('g_discard', () => gitDo('discard', { paths: [name] }));
      if (f.work === '?') add('g_ignore', () => gitDo('ignore', { path: name }));
    }
  }
  if (kind === 'commit') {
    const head = name === s.oid;
    add('g_copyHash', () => copyText(name));
    items.push(null);
    add('g_newHere', () => newBranch(name));
    add('g_tagHere', async () => {
      const v = await askFor(w('g_tagHere'), [{ hint: 'v1.0' }], w('g_create'));
      if (v) gitDo('tag', { name: v[0], hash: name }, w('g_done'));
    });
    add(
      'g_checkout',
      head
        ? null
        : async () => {
            if (await sure(w('g_detachSure'), w('g_checkout'))) gitDo('switch', { hash: name });
          },
    );
    items.push(null);
    add('g_cherry', head ? null : () => gitDo('cherry', { hash: name }, w('g_done')));
    add('g_revert', () => gitDo('revert', { hash: name }, w('g_done')));
    if (head) add('g_uncommit', uncommit);
    else {
      add('g_resetKeep', async () => {
        if (await sure(`${s.head}: ${w('g_resetSure')}`, w('g_move')))
          gitDo('reset', { hash: name }, w('g_done'));
      });
      add('g_resetHard', async () => {
        if (await sure(`${s.head}: ${w('g_hardSure')}`, w('g_move')))
          gitDo('reset', { hash: name, hard: true }, w('g_done'));
      });
    }
  }
  if (kind === 'hub') hubMenu(add, items);
  if (items.length) openMenu(r.left, r.bottom + 4, items);
}

const both = (f) => (f.from ? [f.path, f.from] : [f.path]);

async function uncommit() {
  if (pushed(G.s.oid) && !(await sure(w('g_uncommitSure'), w('g_uncommit')))) return;
  const r = await gitDo('uncommit', {}, w('g_uncommitted'));
  if (r.ok) {
    if (!(T.draft.commit || '').trim()) T.draft.commit = r.message;
    G.view = null;
    showGit('changes');
    const f = bodyOf('git').querySelector('[data-keep="commit"]');
    if (f) {
      f.value = T.draft.commit || '';
      tall(f);
    }
  }
}

async function copyText(t) {
  try {
    await navigator.clipboard.writeText(t);
    say(w('copied') + ': ' + t.slice(0, 12));
  } catch {
    say(w('copyFail') + t, 6000);
  }
}

$('main').addEventListener('click', async (e) => {
  const t = e.target.closest('.gitp button');
  if (!t || t.disabled) return;
  const d = t.dataset;
  const has = (k) => k in d;
  const s = G.s;
  const at = (p) => s.files.find((f) => f.path === p);
  if (has('g')) {
    const i = d.g.indexOf(':');
    const k = i < 0 ? d.g : d.g.slice(0, i);
    const v = d.g.slice(i + 1);
    if (i < 0) GIT[k]?.();
    else if (k === 'stage' || k === 'unstage') gitDo(k, { paths: both(at(v) || { path: v }) });
    else if (k === 'discard') gitDo('discard', { paths: [v] });
    else if (k === 'hunk' || k === 'unhunk')
      gitDo('hunk', { path: G.d.path, id: v, from: k === 'hunk' ? 'work' : 'staged' });
    else if (k === 'drophunk') gitDo('discardHunk', { path: G.d.path, id: v });
    else if (k === 'whole') {
      const r = await gitDo('resolve', { path: G.d.path, whole: v });
      if (r.ok) nextConflict();
    }
  } else if (has('gtab')) gitTab(d.gtab);
  else if (has('gfile')) look2({ file: d.gfile });
  else if (has('gshow')) look2({ hash: d.gshow });
  else if (has('gopen')) {
    const i = +d.gopen;
    G.open.has(i) ? G.open.delete(i) : G.open.add(i);
    drawDiff();
  } else if (has('gshut')) {
    G.shut.has(d.gshut) ? G.shut.delete(d.gshut) : G.shut.add(d.gshut);
    drawGit();
  } else if (has('gtick')) {
    const f = at(d.gtick);
    if (f) {
      if (f.work && !f.staged) {
        const g = groupsNow().find((x) => x.chat && x.files.includes(f));
        if (g) stepMessage(g);
      }
      gitDo(f.work ? 'stage' : 'unstage', { paths: both(f) });
    }
  } else if (has('gset')) {
    const g = groupsNow().find((x) => x.id === d.gset);
    const l = g?.files.filter((f) => !f.conflict) || [];
    const on = l.every((f) => f.staged && !f.work);
    if (!on) stepMessage(g);
    gitDo(on ? 'unstage' : 'stage', { paths: l.flatMap(both) });
  } else if (has('gdrop')) gitDo('discard', { paths: [d.gdrop] });
  else if (has('gswitch')) switchTo(d.gswitch, has('far'));
  else if (has('gpop')) {
    const x = s.stashes.find((y) => y.ref === d.gpop);
    if (x) gitDo('unstash', x, w('g_done'));
  } else if (has('gmenu')) {
    e.stopPropagation();
    const i = d.gmenu.indexOf(':');
    gitMenu(d.gmenu.slice(0, i), d.gmenu.slice(i + 1), t);
  } else if (has('gpick')) {
    const [k, v] = d.gpick.split(':');
    G.picks[k] = v;
    drawDiff();
  } else if (has('gchat')) {
    if (T.chats.some((c) => c.id === d.gchat)) {
      pickChat(d.gchat);
      showPane('chat');
      drawTalk();
    } else say(w('g_chatGone'));
  } else if (has('gcopy')) copyText(d.gcopy);
  else if (has('accounts2')) openSettings('accounts');
});
$('main').addEventListener('contextmenu', (e) => {
  const f = e.target.closest('.gf');
  const c = e.target.closest('[data-gshow]');
  const at = { getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY - 4 }) };
  if (f) {
    e.preventDefault();
    gitMenu('file', f.querySelector('.gn').dataset.gfile, at);
  } else if (c && G.tab === 'history') {
    e.preventDefault();
    gitMenu('commit', c.dataset.gshow, at);
  }
});
$('main').addEventListener('submit', (e) => {
  if (e.target.dataset.gform === 'commit') {
    e.preventDefault();
    commitNow();
  }
});
let findT;
$('main').addEventListener('input', (e) => {
  if (e.target.dataset.keep === 'gitfind') {
    clearTimeout(findT);
    findT = setTimeout(() => {
      G.q = T.draft.gitfind || '';
      again2();
    }, 300);
  }
});
$('main').addEventListener('keydown', (e) => {
  if (e.target.dataset.keep === 'commit' && (e.ctrlKey || e.metaKey) && /Enter$/.test(e.code)) {
    e.preventDefault();
    e.stopPropagation();
    commitNow();
  }
  const f = e.target.closest('.gf');
  if (f && e.code === 'Space' && e.target.matches('.gn') && !e.isComposing) {
    e.preventDefault();
    e.stopPropagation();
    f.querySelector('.tick')?.click();
  }
});

/* Up and down move through the rows; Enter opens one, Space ticks it */
function stepGit(dy) {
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

$('branch').onclick = () => showGit('branches');
addEventListener('focus', () => {
  if (P) loadGit();
});
