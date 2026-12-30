/* What GitHub said last, and asking it again. */
import { esc } from '../../shared/dom.js';
import { say } from '../../shared/menu.js';
import { runOp } from '../../shared/parts.js';
import { w } from '../../shared/text.js';
import { drawTitles, showPane } from '../../shell/pane-view.js';
import { bodyOf } from '../../shell/state.js';
import { T } from '../chat/state.js';
import { drawDiff } from '../git/diff.js';
import { drawGit, gbtn } from '../git/git.js';
import { G, lightUp, loadGit } from '../git/state.js';

export const Q = {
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
export const isHub = (v) => !!v?.hub;
export const hubGet = async (what, v = '') => {
  const u = new URLSearchParams(location.search);
  u.set('v', v);
  const r = await fetch('api/hub/' + what + '?' + u);
  if (!r.ok) throw Error(await r.text());
  return r.json();
};

export async function loadHub(again) {
  Q.s = null;
  Q.list = null;
  drawGit();
  Q.s = await hubGet('state', again ? 'again' : '').catch((e) => ({ why: 'failed', said: e.message }));
  drawGit();
  if (Q.s?.base) await loadList();
}

export async function loadList() {
  const k = (Q.asked = Q.kind + Q.show);
  Q.list = null;
  drawGit();
  const r = await hubGet(Q.kind, Q.show).catch((e) => ({ why: 'failed', said: e.message }));
  if (k === Q.asked) {
    Q.list = r;
    drawGit();
  }
}

export async function loadHubView() {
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

export async function lookHub(v) {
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
  if (v.hub === 'pr' && G.d?.files) lightUp(G.d.files, 'pr');
  drawGit();
  drawTitles();
  if (!same) bodyOf('diff').querySelector('.scroll').scrollTop = 0;
}

export async function hubDo(op, b = {}, done = '') {
  if (G.now) return {};
  const r = await runOp('hub', op, b);
  if (r.ok && done) say(done, 3000);
  await loadGit();
  if (isHub(G.view) && r.ok) {
    await loadHubView();
    drawGit();
  }
  return r;
}

/* Why it can't be merged yet, the most important reason first. -> [how it looks, what it says] */
function standsAt(p) {
  const some = (state) => p.checks.some((c) => c.state === state);
  if (p.draft) return ['dim', 'u_isDraft'];
  if (p.mergeable === false) return ['warn', 'u_clash'];
  if (p.no.length) return ['warn', 'u_wants'];
  if (some('bad')) return ['warn', 'u_red'];
  if (p.step === 'behind') return ['warn', 'u_behind'];
  if (some('wait')) return ['dim', 'u_running'];
  if (p.step === 'blocked') return ['warn', 'u_blocked'];
  return p.mergeable == null ? ['dim', 'u_unknown'] : ['ok', 'u_ready'];
}

function overHtml(p) {
  const merged = p.state === 'merged';
  const leave =
    merged && G.s?.head === p.head ? gbtn('leaveMerged', `${w('g_switch')}: ${esc(p.base)}`, 'main') : '';
  return `<div class="gdo"><span class="${merged ? 'ok' : 'dim'}">${w(merged ? 'u_wasMerged' : 'u_wasClosed')}${p.mergedBy ? ' ' + esc(p.mergedBy) : ''}</span>${leave}</div>`;
}

/* Where a pull request stands, in one line, and what can be done about it */
export function standing(p) {
  if (p.state !== 'open') return overHtml(p);
  const s = Q.s;
  const [look, says] = standsAt(p);
  const who = says === 'u_wants' ? ': ' + esc(p.no.join(', ')) : '';
  const acts = [
    p.step === 'behind' ? gbtn('updatePr', w('u_update')) : '',
    p.draft && (p.mine || s?.canPush) ? gbtn('readyPr', w('u_markReady')) : '',
    s?.canMerge && !p.draft ? gbtn('mergePr', w('u_merge'), 'main', p.mergeable === false) : '',
  ].join('');
  const owner = s?.canMerge ? '' : `<p class="dim">${w('u_onlyOwner')} ${esc(s?.base.owner || '')}</p>`;
  return `<div class="gdo"><span class="${look}">${w(says)}${who}</span><span class="gbs">${acts}</span></div>${owner}`;
}
