/* Prep: think a project through before building it. These projects are apart from the ones in Dev, which can import a finished plan. A plan stays on the left, drawn like a git history: its parts and steps,
   every version it went through, and the notes. There can be several; each belongs to the line or the region it was made for. On the right is an open space (ui/space) where you ask: a question is a box, its answer a box under it, and from any answer you can go on in as many directions as you like.
   Lines in one region know each other's notes (core/prep/regions.js). */
import { shownIdeas } from '../../shared/ideas.js';
import { filesLanded } from '../shell/drop.js';
import { finished, tellReady } from '../shell/notice.js';
import { drawPrepBlue } from '../panels/blueprint/show.js';
import { dropAnswers, pickText, sendAnswers, turnOf2 } from '../panels/chat/questions.js';
import { T } from '../panels/chat/state.js';
import { drawTalk } from '../panels/chat/talk.js';
import { showLive } from '../panels/chat/turn.js';
import { prepReply, prepSay } from './ask.js';
import { blankKey, typed } from './boxes.js';
import { prepClick, prepEdit } from './clicks.js';
import { pickMany } from './many.js';
import { keepMemo, saveMemo } from './memos.js';
import { noteList } from './notes.js';
import { findStep, planLog, planTree, stepCount } from './plan.js';
import { addTo, drawSpace } from './space.js';
import {
  R,
  keepPrep,
  pageSession,
  planNow,
  planTitle,
  prepBar,
  prepDo,
  prepNow,
  prepTitle,
} from './state.js';
import { cpBtn } from '../shared/copy.js';
import { wordsFor } from '../shared/attach.js';
import { $, esc } from '../shared/dom.js';
import { keepTyped, markAnswer, put, sendBox } from '../shared/parts.js';
import { SOLO, bus, store } from '../shared/store.js';
import { num, w } from '../shared/text.js';
import { openSettings } from '../shell/settings.js';
import { P } from '../shell/state.js';
import { OUT, PREP, prepWhat } from '../shell/windows.js';

const FRAME =
  '<aside id="prepPlan" aria-label="Plan"><div class="r1"></div><div class="scroll" tabindex="-1"></div><div class="r3"></div><div class="bpbox" hidden></div></aside><div id="prepBar"></div><section id="prepSpace"><div class="pbox"></div><div class="pnone"></div><div class="ptools"></div></section>';

export function drawPrep() {
  if (!R.on) return;
  prepBar();
  const p = prepNow();
  const el = $('prep');
  const blue = R.tab === 'blue';
  el.style.setProperty('--side', (blue ? R.wideB : R.wide) + 'px');
  el.classList.toggle('blue', blue);
  if (!el.firstChild) el.innerHTML = FRAME;
  if (!p) return;
  el.classList.toggle('noplan', OUT.has(prepWhat('plan')) || (!!PREP && PREP.part !== 'plan'));
  el.classList.toggle('nospace', OUT.has(prepWhat('space')) || PREP?.part === 'plan');
  drawPlanSide(p, planNow(p));
  if (!el.classList.contains('nospace')) drawSpace($('prepSpace'), p);
}

/* Beside the plan: put it in a window of its own, or back */
function sideButton() {
  if (OUT.has(prepWhat('space')))
    return `<button data-r="showspace" title="${w('w_elsewhere')}">${w('r_space')} -&gt;</button>`;
  if (!bus) return '';
  return SOLO
    ? `<button class="x2" data-r="comeback" aria-label="${w('w_back')}" title="${w('w_back')}">&lt;-</button>`
    : `<button class="x2" data-r="popout" data-id="plan" aria-label="${w('w_out')}" title="${w('w_out')}">-&gt;</button>`;
}

/* The project's name, which of its plans this is, and the four ways to look at it */
function planHead(p, x) {
  const tabs = [
    ['plan', w('plan1')],
    ['blue', w('p_blueprint')],
    ['log', `${w('r_history')} ${x?.log.length || ''}`],
    ['notes', `${w('r_notes')} ${p.notes.length || ''}`],
  ];
  const which =
    p.plans.length > 1 || x?.name
      ? `<div class="chead"><button class="pick1 big" data-r="plans" title="${w('pl_which')}"><span>${esc(planTitle(p, x))}</span> v</button><span class="gap"></span><span class="dim">${p.plans.indexOf(x) + 1} / ${p.plans.length}</span></div>`
      : '';
  return `<div class="chead"><h1>${esc(prepTitle(p))}</h1><span class="gap"></span>${x?.plan.parts.length || p.notes.length ? cpBtn('prepplan') : ''}<button data-r="menu" aria-label="${w('r_more')}" title="${w('r_more')}">...</button>${sideButton()}</div>${which}<div class="seg" role="group">${tabs.map(([k, t]) => `<button data-rtab="${k}" aria-pressed="${R.tab === k}">${t.trim()}</button>`).join('')}</div>`;
}

function planFoot(p, x) {
  if (R.tab === 'notes')
    return `<form data-rform="note" class="r"><input type="text" name="text" data-keep="note:${p.id}" placeholder="${esc(addTo(p))}" aria-label="${esc(addTo(p))}"><button>${w('r_add')}</button></form>`;
  if (!x?.plan.parts.length) return '';
  return `<div class="r"><span class="dim">v${x.log.at(-1)?.v || 0}, ${num(stepCount(x.plan), 'stepsN')}</span><span class="dim">${w('r_import')}</span></div>`;
}

function drawPlanSide(p, x) {
  const [head, body, foot, blueBox] = $('prepPlan').children;
  const blue = R.tab === 'blue';
  put(head, planHead(p, x));
  blueBox.hidden = !blue;
  body.hidden = foot.hidden = blue;
  if (blue) return drawPrepBlue(blueBox, p);
  put(foot, planFoot(p, x));
  if (body.contains(document.activeElement) && document.activeElement.matches('input,textarea')) return;
  const of = `${p.id}:${R.tab}:${x?.id}`;
  const at = body.dataset.of === of ? body.scrollTop : 0;
  put(body, R.tab === 'log' ? planLog(p, x) : R.tab === 'notes' ? noteList(p) : planTree(p, x));
  body.scrollTop = at;
  body.dataset.of = of;
}

/* A project changed. A plan that wasn't there yet comes up on the left. */
function tookPrep(prep) {
  const i = R.preps.findIndex((p) => p.id === prep.id);
  const had = new Set(R.preps[i]?.plans.map((x) => x.id));
  const t = finished(R.preps[i]?.turns, prep.turns);
  if (t) tellReady(prepTitle(prep), shownIdeas(t).lead || t.title || w('err_' + t.error, t.engine));
  if (i < 0) R.preps.unshift(prep);
  else R.preps[i] = keepWriting(prep);
  const fresh = i >= 0 && prep.id === R.id && prep.plans.find((x) => !had.has(x.id));
  if (!fresh) return;
  R.plan = fresh.id;
  if (R.tab !== 'blue') R.tab = 'plan';
  keepPrep();
}

/* A memo you are writing in may not be known to the app yet */
function keepWriting(prep) {
  const m =
    R.memo && !prep.memos.some((x) => x.id === R.memo) && prepNow()?.memos.find((x) => x.id === R.memo);
  if (m && prep.id === R.id) prep.memos.push(m);
  return prep;
}

/* The words of one answer as they come. Only that box changes. */
function liveTurn(m) {
  const t = turnOf2(m.turn);
  if (!t) return;
  t.doing = m.doing;
  if (!showLive(m.turn, m.doing)) drawPrep();
}

export function hearPrep(m) {
  if (m.type === 'prepDoing') return liveTurn(m);
  if (m.type === 'prep') tookPrep(m.prep);
  else if (m.type === 'prepGone') {
    R.preps = R.preps.filter((p) => p.id !== m.gone);
    if (R.on && R.id === m.gone) {
      pageSession.set('');
      location.reload();
      return;
    }
  }
  drawPrep();
  if (P) drawTalk();
}

// ---------- clicks, typing and forms ----------
async function clicked(e) {
  const t = e.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  if (d.rtab) {
    R.tab = d.rtab;
    R.edit = null;
    keepPrep();
    drawPrep();
  } else if (d.pick) {
    const [id, i, j] = d.pick.split(':');
    const x = turnOf2(id);
    if (markAnswer(x, i, j)) drawPrep();
    else if (await prepReply(id, pickText(x, i, j))) dropAnswers(x);
  } else if (d.answers) sendAnswers(turnOf2(d.answers));
  else if (d.stop) prepDo('stop', { id: d.stop });
  else if ('accounts' in d) openSettings('accounts');
  else if (d.r === 'idea' && (e.shiftKey || e.ctrlKey || e.metaKey)) pickMany(d.id);
  else if (d.r) {
    if (/^(menu|lines|boxmenu|ideamenu|regionmenu|notekind|plans)$/.test(d.r)) e.stopPropagation(); // a click that gets further closes the menu it opened
    prepClick(d.r, d, prepNow(), t);
  }
}

function typedIn(e) {
  const [kind] = (keepTyped(e) || '').split(':');
  if (kind !== 'prep' && kind !== 'memo') return;
  clearTimeout(R.later);
  R.later = setTimeout(kind === 'memo' ? saveMemo : keepPrep, 500);
}

const oneLine = (text) => text.trim().replace(/\s*\n\s*/g, ' ');

/* A note, a region's name or a part's title was changed in place */
function changed({ target: t }) {
  const { note, region, part } = t.dataset;
  const v = t.value.trim();
  if (note) {
    const n = prepNow().notes.find((x) => x.id === note);
    if (!n || !v || oneLine(v) === n.text) return;
    n.text = oneLine(v);
    prepDo('note', { prep: R.id, id: n.id, text: n.text });
  } else if (region) {
    const x = prepNow().regions.find((y) => y.id === region);
    if (x && v && v !== x.name) {
      x.name = v;
      prepDo('place', { prep: R.id, regions: { [x.id]: { name: v } } });
    }
    drawPrep();
  } else if (part)
    prepEdit((x) => {
      if (v) x.parts.find((y) => y.id === part).title = v;
    });
}

const filesIn = (text) =>
  text
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

function saveStep(f) {
  const v = Object.fromEntries(new FormData(f));
  const { id } = R.edit;
  const files = v.files == null ? {} : { touch: filesIn(v.files), files: filesIn(v.files) };
  R.edit = null;
  document.activeElement.blur();
  prepEdit((x) => {
    const [a, i] = findStep(x, id);
    if (!a) return;
    const title = v.title.trim() || a.steps[i].title;
    Object.assign(a.steps[i], { title, detail: v.detail.trim(), check: v.check.trim(), ...files });
  });
}

function addNote(f, p) {
  const text = f.elements.text.value;
  f.elements.text.value = '';
  delete T.draft['note:' + p.id];
  if (!text.trim()) return;
  const region = p.regions.some((y) => y.id === R.region) ? { region: R.region } : {};
  prepDo('note', { prep: p.id, text, kind: 'decision', ...region });
}

/* Sends a box. It stays where it is, as the question it now is. */
async function sendBlank(key, p) {
  await filesLanded();
  const b = R.blanks.find((x) => blankKey(x) === key);
  if (!b || !typed(b)) return;
  const ok = await sendBox(key, (text) => {
    b.sent = wordsFor(text, b.refs);
    drawPrep();
    R.plane.pane.focus({ preventScroll: true });
    const { from, idea, words, about, refs, on, region, plan, at: pos } = b;
    const links = b.links?.map((x) => x.slice(1));
    return prepSay(p, text, { from, idea, words, about, refs, on, region, plan, pos, links, key: b.id });
  });
  delete b.sent;
  if (!ok) return drawPrep();
  if (R.id !== p.id) return;
  if (prepNow().turns.some((t) => t.id === b.id)) R.blanks = R.blanks.filter((x) => x !== b);
  keepPrep();
  drawPrep();
}

function submitted(e) {
  e.preventDefault();
  const f = e.target;
  if (f.dataset.rform === 'step') saveStep(f);
  else if (f.dataset.rform === 'note') addNote(f, prepNow());
  else if (f.dataset.form) sendBlank(f.dataset.form, prepNow());
}

/* The border between the plan and the space */
function dragBorder(e) {
  if (e.target.id !== 'prepBar') return;
  e.preventDefault();
  const move = (x) => {
    const wide = Math.round(Math.max(260, Math.min(innerWidth - 420, x.clientX)));
    R[R.tab === 'blue' ? 'wideB' : 'wide'] = wide;
    drawPrep();
  };
  const up = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    store.set('prepWide', R.wide);
    store.set('prepWideB', R.wideB);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
}

export function listenToPrep() {
  const el = $('prep');
  el.addEventListener('click', clicked);
  el.addEventListener('input', typedIn);
  el.addEventListener('change', changed);
  el.addEventListener('submit', submitted);
  el.addEventListener('pointerdown', dragBorder);
  el.addEventListener('focusout', (e) => {
    if (e.target.dataset?.keep?.startsWith('memo:') && document.hasFocus()) keepMemo();
  });
}
