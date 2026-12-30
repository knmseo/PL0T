/* What the buttons in GitHub do. */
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

export function hubMenu(add, items) {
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

const focusNote = () => bodyOf('diff').querySelector('.nt textarea')?.focus();

export function listenToGitHub() {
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
  $('main').addEventListener('submit', async (e) => {
    const form = e.target.dataset.hform2;
    if (!form) return;
    e.preventDefault();
    const how = e.submitter?.value || 'comment';
    const p = G.d;
    if (form === 'newpr') {
      const r = await hubDo(
        'create',
        { title: draftOf('prtitle'), body: draftOf('prbody'), base: p.base, draft: how === 'draft' },
        w('u_created'),
      );
      if (r.ok) {
        setDraft('prtitle');
        setDraft('prbody');
        loadList();
        lookHub({ hub: 'pr', n: r.n });
      }
      return;
    }
    if (form === 'newissue') {
      const r = await hubDo(
        'newIssue',
        { title: draftOf('istitle'), body: draftOf('isbody') },
        w('u_posted'),
      );
      if (r.ok) {
        setDraft('istitle');
        setDraft('isbody');
        loadList();
        lookHub({ hub: 'issue', n: r.n });
      }
      return;
    }
    const body = draftOf(form);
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
      setDraft(form);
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
}
