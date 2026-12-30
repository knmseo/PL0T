/* What the buttons in Git do. */
import { press } from '../../shared/press.js';
import { $ } from '../../shared/dom.js';
import { say } from '../../shared/menu.js';
import { askFor, sure, tall } from '../../shared/parts.js';
import { store } from '../../shared/store.js';
import { base, num, w } from '../../shared/text.js';
import { closePane, focusPane, showPane } from '../../shell/pane-view.js';
import { openSettings } from '../../shell/settings.js';
import { S, bodyOf } from '../../shell/state.js';
import { Tiles } from '../../shell/tiles.js';
import { pickChat } from '../chat/chat.js';
import { T } from '../chat/state.js';
import { drawTalk } from '../chat/talk.js';
import { Q, loadHub, loadList } from '../github/state.js';
import { drawDiff } from './diff.js';
import { drawGit, groupsNow } from './git.js';
import { both, copyText, gitMenu } from './menu.js';
import { G, gitDo, gitGet, loadLog, loadView, look2 } from './state.js';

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
export const newBranch = async (from) => {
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

export async function forcePush() {
  if (await sure(`${w('g_forceSure')} ${G.s.head}`, w('g_force')))
    gitDo('push', { force: true }, w('g_pushed'));
}

export const GIT = {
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

export function showGit(t) {
  if (!Tiles.has(S.tree, 'git')) showPane('git');
  else focusPane('git');
  if (t) gitTab(t);
}

export function fileHistory(p) {
  G.file = p;
  G.log = null;
  showGit('history');
}

/* From a finished step in Chat: tick its files, write the message, ready to press Commit */
export async function commitTurn(id) {
  const g = G.s?.groups?.find((x) => x.id === id);
  if (!g) return;
  showGit('changes');
  stepMessage(g);
  await gitDo('stage', { paths: g.files });
  bodyOf('git').querySelector('.t4 textarea')?.focus();
}

export async function uncommit() {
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

let findT;

/* What the buttons in the Git and Diff panels do. Those with data-g are in GIT, or in PIECES when they are about one file or one piece of it */
const BUTTONS = {
  g: async ({ d, at }) => {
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
  },
  gtab: ({ d }) => gitTab(d.gtab),
  gfile: ({ d }) => look2({ file: d.gfile }),
  gshow: ({ d }) => look2({ hash: d.gshow }),
  gopen: ({ d }) => {
    const i = +d.gopen;
    G.open.has(i) ? G.open.delete(i) : G.open.add(i);
    drawDiff();
  },
  gshut: ({ d }) => {
    G.shut.has(d.gshut) ? G.shut.delete(d.gshut) : G.shut.add(d.gshut);
    drawGit();
  },
  gtick: ({ at, d }) => {
    const f = at(d.gtick);
    if (f) {
      if (f.work && !f.staged) {
        const g = groupsNow().find((x) => x.chat && x.files.includes(f));
        if (g) stepMessage(g);
      }
      gitDo(f.work ? 'stage' : 'unstage', { paths: both(f) });
    }
  },
  gset: ({ d }) => {
    const g = groupsNow().find((x) => x.id === d.gset);
    const l = g?.files.filter((f) => !f.conflict) || [];
    const on = l.every((f) => f.staged && !f.work);
    if (!on) stepMessage(g);
    gitDo(on ? 'unstage' : 'stage', { paths: l.flatMap(both) });
  },
  gdrop: ({ d }) => gitDo('discard', { paths: [d.gdrop] }),
  gswitch: ({ d, has }) => switchTo(d.gswitch, has('far')),
  gpop: ({ s, d }) => {
    const x = s.stashes.find((y) => y.ref === d.gpop);
    if (x) gitDo('unstash', x, w('g_done'));
  },
  gmenu: ({ e, d, t }) => {
    e.stopPropagation();
    const i = d.gmenu.indexOf(':');
    gitMenu(d.gmenu.slice(0, i), d.gmenu.slice(i + 1), t);
  },
  gpick: ({ d }) => {
    const [k, v] = d.gpick.split(':');
    G.picks[k] = v;
    drawDiff();
  },
  gchat: ({ d }) => {
    if (T.chats.some((c) => c.id === d.gchat)) {
      pickChat(d.gchat);
      showPane('chat');
      drawTalk();
    } else say(w('g_chatGone'));
  },
  gcopy: ({ d }) => copyText(d.gcopy),
  accounts2: () => openSettings('accounts'),
};

export function listenToGitButtons() {
  $('main').addEventListener('click', async (e) => {
    const t = e.target.closest('.gitp button');
    if (!t || t.disabled) return;
    const d = t.dataset;
    const has = (k) => k in d;
    const s = G.s;
    const at = (p) => s.files.find((f) => f.path === p);
    press(BUTTONS, d, { d, at, has, s, e, t });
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
}
