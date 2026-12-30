/* What git said last, and asking it again. */
import { say } from '../../shared/menu.js';
import { runOp } from '../../shared/parts.js';
import { store } from '../../shared/store.js';
import { w } from '../../shared/text.js';
import { drawBars } from '../../shell/bars.js';
import { drawTitles, placed, showPane } from '../../shell/pane-view.js';
import { P, S, bodyOf, files } from '../../shell/state.js';
import { drawTalk } from '../chat/talk.js';
import { drawInfo } from '../details.js';
import { hubTitle } from '../github/github.js';
import { Q, isHub, loadHub } from '../github/state.js';
import { select } from '../map/hand.js';
import { paint } from '../map/map.js';
import { drawGit } from './git.js';

export const G = {
  s: null,
  tab: store.get('gitTab'),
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
  then: store.get('thenPush'),
  wrote: '',
  lost: null,
};
export const gitGet = async (what, q = {}) => {
  const u = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(q)) u.set(k, v);
  const r = await fetch('api/git' + what + '?' + u);
  if (!r.ok) throw Error(await r.text());
  return r.json();
};
export const inMap = (p) => {
  const x = G.s?.prefix || '';
  return p.startsWith(x) && files.has(p.slice(x.length)) ? p.slice(x.length) : null;
};
export const seen = (id) => !!placed.panes[id];
/* Reads everything again. Asked while already reading, it reads once more, and everyone waits for the newest answer. */
export let loading = null;
let once = false;
let gitNamed = '';
export const loadGit = () => {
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
export const loadLog = async () => {
  G.log = await gitGet('/log', { all: G.all ? 1 : 0, q: G.q, file: G.file, n: G.n });
};

export async function loadView() {
  const v = G.view;
  const d = await gitGet(v.file ? '/diff' : '/show', v.file ? { file: v.file } : { hash: v.hash }).catch(
    () => null,
  );
  if (v !== G.view) return;
  if (d?.sum !== G.d?.sum || d?.path !== G.d?.path) G.picks = [];
  G.d = d;
}

/* Shows on the map which files a commit or pull request is about */
export function lightUp(changed, name) {
  S.pick = null;
  S.lit = new Set(changed.map((f) => inMap(f.path)).filter(Boolean));
  S.litName = name;
  paint();
  drawInfo();
  drawBars();
}

export async function look2(v, show = true) {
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
    lightUp(G.d.files, G.d.h);
  }
  if (show) {
    showPane('diff');
    bodyOf('diff').querySelector('.scroll').scrollTop = 0;
  }
  drawGit();
  drawTitles();
}

/* Runs one git action, and shows what came of it */
export async function gitDo(op, b = {}, done = '') {
  if (G.now) return {};
  const r = await runOp('git', op, b);
  if (r.ok && done) say(done);
  if (r.why === 'conflict') {
    G.tab = 'changes';
    say(w('g_conflicts'), 4000);
  }
  await loadGit();
  if (!r.ok && !seen('git')) showPane('git');
  if (r.why === 'conflict') {
    const f = G.s.files?.find((x) => x.conflict);
    if (f) look2({ file: f.path });
  }
  return r;
}

// ---------- the Git pane ----------
export const arrows = (a, b) => (a ? ` ^${a}` : '') + (b ? ` v${b}` : '');
export const branchText = () => {
  const s = G.s;
  return s?.files
    ? `(${s.detached ? w('g_at') + ' ' : ''}${s.head}${arrows(s.ahead, s.behind)}${s.doing ? ', ' + w('g_do_' + s.doing) : ''})`
    : P.git
      ? `(${P.git.branch})`
      : '';
};
export const gitTitle = (id) => {
  if (id === 'git') return G.s?.files ? branchText().slice(1, -1) : '';
  return isHub(G.view)
    ? hubTitle()
    : G.view
      ? G.view.file || (G.d ? `${G.d.h.slice(0, 7)} ${G.d.title}` : '')
      : '';
};
