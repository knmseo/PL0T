/* The plan line: the plan of the chat you're in, down the left edge of Dev, whichever panels are open. Each step is a dot. Pressing one shows what is in that step.
   Where building stops is a mark on the line: drag it, or set it from a step. This is the only place where you choose a plan, a step or a stop. */
import { BP, drawBlueprint } from '../blueprint/show.js';
import { pickChat } from '../chat/chat.js';
import { buildPlan, nextStep, planName, prepNewer, savePlan, stepFlags, untilStep } from '../chat/plan.js';
import { hintFiles } from '../chat/refs.js';
import { T, chatNow, chatsByUse, running } from '../chat/state.js';
import { drawTalk, stopRun } from '../chat/talk.js';
import { buildText, closeStep, drawStep, openStep } from './step.js';
import { showDesign } from '../preview/design.js';
import { sayInChat } from '../preview/frame.js';
import { importPlan, takePlan } from '../../prep/plan.js';
import { R, readyPlans } from '../../prep/state.js';
import { $, esc } from '../../shared/dom.js';
import { say } from '../../shared/menu.js';
import { sure } from '../../shared/parts.js';
import { SOLO, store } from '../../shared/store.js';
import { w } from '../../shared/text.js';
import { focusPane, showPane } from '../../shell/pane-view.js';
import { narrow } from '../../shell/panes.js';
import { P, S } from '../../shell/state.js';

export const LN = { open: null, wide: store.get('lineWide'), drag: null, sig: '' }; // open: 'plan' or the id of a step
export const lineStep = () => {
  const p = chatNow()?.plan;
  const i = p ? p.steps.findIndex((s) => s.id === LN.open) : -1;
  return i < 0 ? null : { p, i, s: p.steps[i] };
};
export const progress = (p) => `${p.steps.filter((s) => s.done).length}/${p.steps.length}`;
/* Chats and plans, the ones you used last first */
export const chatsNow = () => chatsByUse();

/* One step: a dot with its number, and with its name when the line is wide */
function stepDot(c, s, i, { n, to, wide }) {
  const now = i === n;
  const name = s.title || w('bp_noname');
  const cls = [
    s.done ? 'done' : now ? 'now' : '',
    !s.done && i >= n && i <= to ? ' go' : '',
    c.building && now ? ' busy' : '',
  ].join('');
  const uses = s.files.map((f) => f.replace(/^\+\s*/, '')).join('|');
  const bad = !s.done && stepFlags(c.flags, s).length ? '<b class="warn">!</b>' : '';
  return `<li class="${cls}" data-files="${esc(uses)}"><button data-ln="${s.id}" data-i="${i}" aria-expanded="${LN.open === s.id}" aria-label="${w('step')} ${i + 1}: ${esc(s.title)}" data-tip="${esc(`${i + 1}. ${name}`)}"><i></i><span>${i + 1}${wide ? `. ${esc(name)}` : ''}</span>${bad}</button></li>`;
}

const stopMark = (n, to, count) =>
  `<li class="lstop" role="slider" tabindex="0" aria-orientation="vertical" aria-valuemin="${n + 1}" aria-valuemax="${count}" aria-valuenow="${to + 1}" aria-label="${w('until1')}" data-tip="${w('ln_stop')}"><span>${w('ln_stopS')}</span></li>`;

function lineSteps(c, at) {
  const steps = c?.plan?.steps || [];
  let part = null;
  return steps.map((s, i) => {
    const head = s.part && s.part !== part ? `<li class="lpart">${at.wide ? esc(s.part) : ''}</li>` : '';
    part = s.part;
    const stop = i === at.to && at.n >= 0 ? stopMark(at.n, at.to, steps.length) : '';
    return head + stepDot(c, s, i, at) + stop;
  });
}

/* Build, stop, or done; and how wide the line is */
function lineFoot(p, { n, to, wide }) {
  if (!p) return '';
  const size = w(wide ? 'ln_slim' : 'ln_wide');
  const wider = narrow()
    ? ''
    : `<button class="x2" data-ln="wide" aria-pressed="${wide}" data-tip="${size}" aria-label="${size}">${wide ? '&lt;' : '&gt;'}</button>`;
  if (n < 0) return `<span class="ok" data-tip="${w('allDone')}">${w('pl_done')}</span>${wider}`;
  if (running() || T.chats.some((x) => x.building))
    return `<button data-ln="halt">${w('stop')}</button>${wider}`;
  const text = esc(buildText(p));
  const short = `${w('build')}<br>${n === to ? n + 1 : `${n + 1}-${to + 1}`}`;
  return `<button class="main" data-ln="build" data-tip="${text}">${wide ? text : short}</button>${wider}`;
}

/* Puts the line on screen when it changed. It stays where you scrolled to, and the dot you were on keeps the focus. */
function putLine(el, html) {
  if (html === el.last) return;
  const f = el.contains(document.activeElement) && document.activeElement;
  const key = f && (f.dataset.ln || 'stop');
  const at = el.querySelector('ol')?.scrollTop;
  el.innerHTML = html;
  el.last = html;
  if (at) el.querySelector('ol').scrollTop = at;
  if (key)
    el.querySelector(key === 'stop' ? '.lstop' : `[data-ln="${CSS.escape(key)}"]`)?.focus({
      preventScroll: true,
    });
  $('lineTip').hidden = true;
}

export function drawLine() {
  const el = $('line');
  const plans = T.chats.some((c) => c.plan) || readyPlans().length > 0;
  const on = !!P && !R.on && !SOLO && plans;
  const wide = LN.wide && !narrow();
  document.body.classList.toggle('lined', on);
  document.body.classList.toggle('lwide', on && wide);
  el.hidden = !on;
  if (!on) return closeStep();
  el.style.top = $('main').offsetTop + 'px';
  el.style.bottom = innerHeight - $('main').offsetTop - $('main').offsetHeight + 'px';
  if (LN.drag) return;
  const c = chatNow();
  const p = c?.plan;
  const at = { n: p ? nextStep(p) : -1, to: p ? untilStep(p) : -1, wide };
  const bad = c && (c.trouble || c.unsaved || prepNewer(c));
  putLine(
    el,
    `<button class="lplan" data-ln="plan" aria-expanded="${LN.open === 'plan'}" data-tip="${esc(p ? planName(c) : w('ln_none'))}"><b>${w('plan1')}</b><span class="dim">${bad ? '<b class="warn">!</b> ' : ''}${p ? progress(p) : '-'}</span></button>
    <ol>${lineSteps(c, at).join('')}</ol>
    <div class="lfoot">${lineFoot(p, at)}</div>`,
  );
  drawStep();
}

function stopAt(i) {
  const c = chatNow();
  const p = c?.plan;
  const n = p ? nextStep(p) : -1;
  if (n < 0) return;
  i = Math.max(n, Math.min(p.steps.length - 1, i));
  if (untilStep(p) === i && p.until) return;
  p.until = p.steps[i].id;
  savePlan(c);
}

/* What the buttons on the plan line do, by the word in data-ln. c: the chat, p: its plan */
const LINE = {
  close: () => closeStep(true),
  wide: () => {
    LN.wide = !LN.wide;
    store.set('lineWide', LN.wide);
    return drawLine();
  },
  build: () => {
    closeStep();
    return buildPlan();
  },
  halt: () => stopRun(),
  refresh: ({ c }) => {
    closeStep();
    return takePlan(c.from, c.id);
  },
  blue: () => {
    closeStep();
    return showPane('blueprint');
  },
  add: ({ p }) => {
    const s = { id: 'n' + Date.now().toString(36), title: '', files: [], done: false };
    p.steps.push(s);
    openStep(s.id);
    $('stepbox').querySelector('textarea').focus();
    return;
  },
};

/* The same for the box of one step. s: the step, i: which one it is */
const STEP = {
  prev: ({ p, i, what }) => {
    const o = p.steps[i + (what === 'next' ? 1 : -1)];
    if (o) openStep(o.id);
  },
  stophere: ({ i }) => stopAt(i),
  buildto: ({ p, s }) => {
    p.until = s.id;
    closeStep();
    buildPlan();
  },
  tick: ({ s, c }) => {
    s.done = !s.done;
    $('stepbox').last = null;
    savePlan(c);
  },
  ask: ({ i, s }) => {
    closeStep();
    sayInChat({ text: `${w('r_aboutText')} ${i + 1}, "${s.title}": `, mode: 'plan' });
  },
  seeblue: ({ s }) => {
    closeStep();
    showPane('blueprint');
    drawBlueprint();
    BP.one?.goTo(s.id);
  },
  cut: async ({ i, s, p, c }) => {
    if (!(await sure(`${w('ln_cutSure')} ${i + 1}. ${s.title}`, w('remove')))) return;
    p.steps.splice(p.steps.indexOf(s), 1);
    closeStep();
    savePlan(c);
  },
};
STEP.next = STEP.prev;

// ---------- clicks, dragging the mark, keys ----------
async function lineDo(what, d) {
  const c = chatNow();
  const at = lineStep();
  const p = c?.plan;
  if (Object.hasOwn(LINE, what)) return LINE[what]({ c, p });
  if (!at) return openStep(what);
  const { i, s } = at;
  if (Object.hasOwn(STEP, what)) STEP[what]({ p, i, what, s, c });
  else LN.open === what ? closeStep(true) : openStep(what);
}

/* The name of what is under the mouse, and its files on the map */
const lineTip = (t) => {
  const tip = $('lineTip');
  const x = t?.closest?.('#line [data-tip]');
  if (!x || LN.drag || (LN.wide && x.dataset.i)) {
    tip.hidden = true;
    return;
  }
  const r = x.getBoundingClientRect();
  tip.textContent = x.dataset.tip;
  tip.hidden = !!LN.open;
  tip.style.left = $('line').getBoundingClientRect().right + 6 + 'px';
  tip.style.top = r.top + r.height / 2 - 14 + 'px';
};

/* From the keyboard: to the next step */
export function toPlanLine() {
  drawLine();
  const b = $('line').querySelector('li.now button') || $('line').querySelector('.lplan');
  if ($('line').hidden || !b) return say(w('ln_none'));
  b.focus();
}

function lineClick(e) {
  const t = e.target.closest('button');
  if (!t || t.disabled) return;
  const d = t.dataset;
  if (d.ln) {
    if (t.closest('#line') && !NO_BOX.test(d.ln)) return LN.open === d.ln ? closeStep(true) : openStep(d.ln);
    lineDo(d.ln, d);
  } else if (d.lnplan) {
    pickChat(d.lnplan);
    T.stick = true;
    closeStep();
    drawTalk();
  } else if (d.lnprep) {
    closeStep();
    importPlan(d.lnprep);
  } else if (d.showdesign) {
    closeStep();
    showDesign(d.showdesign);
  } else if ('go' in d || 'jump' in d) closeStep();
}

const NO_BOX = /^(build|halt|wide)$/; // these do something at once instead of opening a box

/* A click anywhere else closes the box, and a new step without a name isn't kept */
function clickOutside(e) {
  if (!LN.open || e.target.closest('#line,#stepbox,#menu,.sure')) return;
  if ($('stepbox').contains(document.activeElement)) document.activeElement.blur();
  const s = lineStep();
  if (s && !s.s.title) s.p.steps.splice(s.i, 1);
  closeStep();
  drawLine();
}

function overLine(e, on) {
  lineTip(on ? e.target : null);
  const l = e.target.closest('li[data-files]');
  if (l && P) hintFiles(on ? l.dataset.files.split('|') : [], +l.firstElementChild.dataset.i + 1);
}

/* The mark that says where to stop follows the mouse, to the nearest dot that isn't done yet */
function dragStop(e) {
  const m = e.target.closest('.lstop');
  if (!m || e.button) return;
  e.preventDefault();
  m.focus();
  const dots = [...$('line').querySelectorAll('button[data-i]')];
  const n = nextStep(chatNow().plan);
  LN.drag = { i: +m.getAttribute('aria-valuenow') - 1 };
  document.body.classList.add('dragging');
  m.classList.add('held');
  const move = (x) => {
    let best = LN.drag.i;
    let near = Infinity;
    for (const b of dots) {
      const r = b.getBoundingClientRect();
      const d = Math.abs(r.top + r.height - x.clientY);
      if (+b.dataset.i >= n && d < near) {
        near = d;
        best = +b.dataset.i;
      }
    }
    if (best === LN.drag.i) return;
    LN.drag.i = best;
    dots[best].closest('li').after(m);
    for (const b of dots) {
      const l = b.closest('li');
      l.classList.toggle('go', +b.dataset.i >= n && +b.dataset.i <= best && !l.classList.contains('done'));
    }
    m.setAttribute('aria-valuenow', best + 1);
  };
  const end = (x) => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', end);
    removeEventListener('pointercancel', end);
    document.body.classList.remove('dragging');
    const i = LN.drag.i;
    LN.drag = null;
    $('line').last = '';
    if (x.type === 'pointerup') stopAt(i);
    drawLine();
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
}

/* Up and down walk the dots, Enter opens one, S stops there, Escape closes. On the mark, up and down move it. */
function lineKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const c = e.code;
  const way = { ArrowDown: 1, ArrowUp: -1 }[c];
  if (way && e.target.matches('.lstop')) stopAt(untilStep(chatNow().plan) + way);
  else if (way) walkLine(e.target, way);
  else if (c === 'KeyS' && e.target.dataset.i) stopAt(+e.target.dataset.i);
  else if (c === 'Escape') LN.open ? closeStep(true) : focusPane(S.focus);
  else {
    if (/Enter|Space/.test(c)) e.stopPropagation();
    return;
  }
  e.preventDefault();
  e.stopPropagation();
}

function walkLine(from, way) {
  const l = [...$('line').querySelectorAll('.lplan,li>button,.lstop,.lfoot button')];
  const b = l[l.indexOf(from.closest('button,.lstop')) + way];
  if (!b) return;
  b.focus();
  if (LN.open && b.dataset.ln && !NO_BOX.test(b.dataset.ln)) openStep(b.dataset.ln);
}

export function listenToPlanLine() {
  $('line').addEventListener('click', lineClick);
  $('stepbox').addEventListener('click', lineClick);
  document.addEventListener('pointerdown', clickOutside);
  for (const ev of ['pointerover', 'focusin']) $('line').addEventListener(ev, (e) => overLine(e, true));
  for (const ev of ['pointerout', 'focusout']) $('line').addEventListener(ev, (e) => overLine(e, false));
  $('line').addEventListener('pointerdown', dragStop);
  $('line').addEventListener('keydown', lineKey);
}
