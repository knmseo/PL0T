/* What the buttons in GitHub do. */
import { press } from '../../shared/press.js';
import { $, esc } from '../../shared/dom.js';
import { openMenu, say } from '../../shared/menu.js';
import { askFor, draftOf, setDraft, sure, tall } from '../../shared/parts.js';
import { w } from '../../shared/text.js';
import { openPage } from '../../shell/start.js';
import { P, S, bodyOf } from '../../shell/state.js';
import { elsewhere } from '../../shell/windows.js';
import { pickChat, setMode } from '../chat/chat.js';
import { askAbout } from '../chat/refs.js';
import { T } from '../chat/state.js';
import { GIT } from '../git/actions.js';
import { drawDiff } from '../git/diff.js';
import { drawGit } from '../git/git.js';
import { copyText } from '../git/menu.js';
import { G, gitDo, inMap, seen } from '../git/state.js';
import { Q, hubDo, hubGet, loadHub, loadHubView, loadList, lookHub } from './state.js';

// ---------- what each button does ----------
/* Puts something from GitHub in the prompt. You read it and press send yourself: other people wrote it. */
export function toChat(mode, textNow, refs = [], issue = null) {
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

export function hubMenu() {
  const items = [];
  const add = (word, go) => items.push([word, go]);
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
  return items;
}

const focusNote = () => bodyOf('diff').querySelector('.nt textarea')?.focus();

/* What the buttons about pull requests and issues do. Those with data-g are in GIT, below */
const BUTTONS = {
  hkind: ({ d }) => {
    Q.kind = d.hkind;
    loadList();
  },
  hshow: ({ d }) => {
    Q.show = d.hshow;
    loadList();
  },
  hopen2: ({ d }) => {
    const [k, n] = d.hopen2.split(':');
    lookHub({ hub: k, n: +n });
  },
  htab: ({ d }) => {
    Q.tab = d.htab;
    Q.note = null;
    drawDiff();
    bodyOf('diff').querySelector('.scroll').scrollTop = 0;
  },
  hanswer: ({ d }) => {
    Q.note = 'a' + d.hanswer;
    drawDiff();
    focusNote();
  },
  hline: ({ d }) => {
    Q.note = d.hline;
    drawDiff();
    focusNote();
  },
  hcancel: () => {
    Q.note = null;
    drawDiff();
  },
  hfix: ({ d }) => {
    const n = G.d.notes.find((x) => x.id === +d.hfix);
    const m = inMap(n.path);
    toChat(
      'code',
      `${w('u_fixIntro')} #${G.d.n}, ${n.path}${n.line ? ':' + n.line : ''} (${n.who}):\n${n.body}`,
      m ? [{ path: m }] : [],
    );
    say(w('u_check'), 4000);
  },
  hsend: ({ d }) => {
    const c = G.d.talk.find((x) => x.id === +d.hsend);
    toChat(S.mode, `#${G.d.n} ${G.d.title} (${c.who}):\n${c.body}`);
    say(w('u_check'), 4000);
  },
};

/* The commands other panels can call, added to the ones Git has */
const HUB = {
  hubAgain: () => loadHub(true),
  newPr() {
    delete T.draft.prtitle;
    delete T.draft.prbody;
    lookHub({ hub: 'newpr' });
  },
  newIssue: () => lookHub({ hub: 'newissue' }),
  async publish() {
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
  async fork() {
    if (!(await sure(`${Q.s?.base?.repo || ''}: ${w('u_forkSure')}`, w('u_fork')))) return;
    const r = await hubDo('fork', {}, w('u_forked'));
    if (r.ok) loadHub(true);
  },
  async syncFork() {
    const r = await hubDo('syncFork', {}, w('u_synced'));
    if (r.ok) loadList();
  },
  async checkoutPr() {
    const r = await hubDo('checkout', { n: G.view.n });
    if (r.ok) say(`${w('g_nowOn')} ${G.s.head}`);
  },
  updatePr: () => hubDo('update', { n: G.d.n, sha: G.d.sha }, w('u_updated')),
  readyPr: () => hubDo('ready', { n: G.d.n }, w('g_done')),
  async leaveMerged() {
    const r = await gitDo('switch', { name: G.d.base });
    if (r.ok) gitDo('pull', {}, w('g_pulled'));
  },
  async mergePr() {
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
  planIssue() {
    const i = G.d;
    toChat('plan', `#${i.n} ${i.title}\n\n${i.body}`.trim(), [], { n: i.n, title: i.title });
    say(w('u_check'), 4000);
  },
};

/* A new pull request or issue, from its two drafts */
async function sendNew(kind, what, more, said) {
  const short = kind === 'pr' ? 'pr' : 'is';
  const r = await hubDo(
    what,
    { title: draftOf(short + 'title'), body: draftOf(short + 'body'), ...more },
    said,
  );
  if (!r.ok) return;
  setDraft(short + 'title');
  setDraft(short + 'body');
  loadList();
  lookHub({ hub: kind, n: r.n });
}

/* An answer to a comment, a comment on a line, or one on the whole thing */
function sendComment(form, body, how, p) {
  if (form.startsWith('answer:')) return hubDo('answer', { n: p.n, id: +form.slice(7), body });
  if (form.startsWith('note:')) {
    const [, i, id] = form.split(':');
    const side = id[0] === 'L' ? 'LEFT' : 'RIGHT';
    return hubDo('note', { n: p.n, path: p.files[i].path, line: +id.slice(1), side, body, sha: p.sha });
  }
  return how === 'comment'
    ? hubDo('comment', { n: p.n, body })
    : hubDo('review', { n: p.n, how, body, sha: p.sha }, w('u_reviewed'));
}

async function sendHub(e) {
  const form = e.target.dataset.hform2;
  if (!form) return;
  e.preventDefault();
  const how = e.submitter?.value || 'comment';
  const p = G.d;
  if (form === 'newpr')
    return sendNew('pr', 'create', { base: p.base, draft: how === 'draft' }, w('u_created'));
  if (form === 'newissue') return sendNew('issue', 'newIssue', {}, w('u_posted'));
  const body = draftOf(form);
  if (!body && how !== 'approve') return say(w('ge_nomessage'));
  const r = await sendComment(form, body, how, p);
  if (!r.ok) return;
  setDraft(form);
  Q.note = null;
  drawDiff();
}

/* While checks run, or after a minute away, look again */
function lookAgain() {
  const open = G.view?.hub === 'pr' && G.d?.checks && G.d.state === 'open';
  if (!open || G.now || document.hidden || !seen('diff')) return;
  const wait = G.d.checks.some((c) => c.state === 'wait') ? 20000 : 90000;
  if (Date.now() - Q.at > wait) loadHubView().then(drawDiff);
}

export function listenToGitHub() {
  Object.assign(GIT, HUB);
  $('main').addEventListener('click', (e) => {
    const d = e.target.closest('.gitp button, .gitp .dl i')?.dataset;
    if (d) press(BUTTONS, d, { d });
  });
  $('main').addEventListener('submit', sendHub);
  setInterval(lookAgain, 5000);
}
