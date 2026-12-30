/* What opens beside the plan line when you press a dot: the step, or the whole plan. */
import { stepCount } from '../../prep/plan.js';
import { R, prepTitle } from '../../prep/state.js';
import { cpBtn } from '../../shared/copy.js';
import { $, esc } from '../../shared/dom.js';
import { inlineText, md } from '../../shared/markdown.js';
import { put, tall } from '../../shared/parts.js';
import { lang, num, w } from '../../shared/text.js';
import {
  actionList,
  flagText,
  flagsOf,
  nextStep,
  planName,
  planSource,
  planState,
  planWarn,
  prepNewer,
  savePlan,
  stateTag,
  untilStep,
} from '../chat/plan.js';
import { T, chatNow, running } from '../chat/state.js';
import { fileChip } from '../chat/turn.js';
import { designChip } from '../preview/design.js';
import { LN, chatsNow, drawLine, lineStep, progress } from './line.js';

export const buildText = (p) => {
  const from = nextStep(p) + 1;
  const to = untilStep(p) + 1;
  return lang === 'ko'
    ? `${from}${from === to ? '' : `~${to}`}단계 ${w('build')}`
    : `${w('build')} ${from === to ? `${w('step').toLowerCase()} ${from}` : `${w('steps')} ${from} ${w('to')} ${to}`}`;
};

// ---------- what is in it ----------
function planBox(c) {
  const p = c?.plan;
  const others = chatsNow().filter((x) => x !== c && x.plan);
  const preps = R.preps.filter((x) => x.plan.parts.length).sort((x, y) => y.active - x.active);
  const row = (x) =>
    `<li><button data-lnplan="${x.id}"><span>${esc(planName(x))}</span> <span class="dim">${progress(x.plan)}, ${w('pl_' + planState(x))}</span></button></li>`;
  return `<div class="chead"><span class="akind">${w('plan1')}</span>${p ? stateTag(c) : ''}<span class="gap"></span><button class="x2" data-ln="close" aria-label="${w('close')}" title="${w('close')}">x</button></div>${planWarn({ trouble: c?.trouble, unsaved: c?.unsaved, flags: c?.flags })}
    ${p ? `<textarea class="bare hi" rows="1" data-lngoal aria-label="${w('goal')}">${esc(p.goal)}</textarea>${c.paused && !c.building ? `<p class="warn">! ${w('why_' + c.paused)}</p>` : ''}${prepNewer(c) ? `<p class="warn">! ${w('prepChanged')} <button data-ln="refresh">${w('takeNew')}</button></p>` : ''}<p class="dim">${[planSource(c), c.file ? `.pl0t/plans/${esc(c.file)}` : ''].filter(Boolean).join('<br>')}</p><div class="acts"><button data-ln="add">+ ${w('step')}</button><button data-ln="blue">${w('p_blueprint')}</button>${cpBtn('plan')}</div>` : `<p>${w('ln_none')}</p>`}
    ${others.length ? `<h3>${w('ln_others')}</h3><ul class="lnrows">${others.slice(0, 30).map(row).join('')}</ul>` : ''}${
      preps.length
        ? `<h3>${w('importPrep')}</h3><ul class="lnrows">${preps
            .slice(0, 12)
            .map(
              (x) =>
                `<li><button data-lnprep="${x.id}"><span>${esc(prepTitle(x))}</span> <span class="dim">${num(stepCount(x.plan), 'stepsN')}</span></button></li>`,
            )
            .join('')}</ul>`
        : ''
    }`;
}

function stepBox(c, { p, i, s }) {
  const n = nextStep(p);
  const to = untilStep(p);
  const busy = !!running() || T.chats.some((x) => x.building);
  const fl = s.done ? [] : c.flags;
  const list = s.blocks?.length ? s.touch || [] : s.files;
  return `<div class="chead"><span class="akind">${w('step')} ${i + 1} / ${p.steps.length}</span>${s.part ? `<span class="dim">${esc(s.part)}</span>` : ''}${s.done ? `<span class="tag solved">${w('pl_done')}</span>` : i === n ? `<span class="tag answering">${w(c.building ? 'now1' : 'next')}</span>` : ''}<span class="gap"></span>${cpBtn('step:' + s.id, 'x2')}<button class="x2" data-ln="prev"${i ? '' : ' disabled'} aria-label="${w('ln_prev')}" title="${w('ln_prev')}">^</button><button class="x2" data-ln="next"${i < p.steps.length - 1 ? '' : ' disabled'} aria-label="${w('ln_next')}" title="${w('ln_next')}">v</button><button class="x2" data-ln="close" aria-label="${w('close')}" title="${w('close')}">x</button></div>
    <textarea class="bare hi" rows="1" data-lnstep="${s.id}" aria-label="${w('r_title')}" placeholder="${w('r_title')}">${esc(s.title)}</textarea>${s.design ? `<div class="chips">${designChip(s.design)}</div>` : ''}${s.detail ? `<div class="md">${md(s.detail)}</div>` : ''}${s.check ? `<p><span class="lab">${w('doneWhen')}</span> ${inlineText(s.check)}</p>` : ''}${actionList(p, s, fl)}${flagsOf(
      fl,
      [s.id],
    )
      .map((f) => `<div class="warn">! ${esc(flagText(f))}</div>`)
      .join('')}${list.length ? `<div class="chips">${list.map((f) => fileChip(f)).join('')}</div>` : ''}
    <div class="acts">${s.done ? '' : `<button class="main" data-ln="buildto"${busy ? ' disabled' : ''}>${esc(i === n ? buildText({ ...p, until: s.id }) : lang === 'ko' ? `${i + 1}단계까지 ${w('build')}` : `${w('build')} ${w('to')} ${w('step').toLowerCase()} ${i + 1}`)}</button>${i === to ? `<span class="acc">${w('stops1')}</span>` : `<button data-ln="stophere">${w('stopHere')}</button>`}`}<button data-ln="tick">${w(s.done ? 'markTodo' : 'markDone')}</button><button data-ln="ask">${w('r_about')}</button>${s.blocks?.length ? `<button data-ln="seeblue">${w('p_blueprint')}</button>` : ''}<button data-ln="cut"${busy ? ' disabled' : ''}>${w('remove')}</button></div>`;
}

export function drawStep() {
  const el = $('stepbox');
  const c = chatNow();
  const at = LN.open === 'plan' ? true : lineStep();
  if (!LN.open || !at || $('line').hidden) {
    if (LN.open) LN.open = null;
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const f = el.contains(document.activeElement) && document.activeElement;
  if (!f || !f.matches('textarea')) {
    const k = f && f.dataset.ln;
    put(el, LN.open === 'plan' ? planBox(c) : stepBox(c, at));
    el.querySelectorAll('textarea').forEach(tall);
    if (f && !el.contains(document.activeElement)) {
      const b = k && el.querySelector(`[data-ln="${k}"]:not(:disabled)`);
      (b || el.querySelector('[data-ln=close]')).focus({ preventScroll: true });
    }
  }
  const l = $('line').getBoundingClientRect();
  const dot =
    $('line')
      .querySelector(`[data-ln="${CSS.escape(LN.open)}"]`)
      ?.getBoundingClientRect() || l;
  el.style.left = l.right + 6 + 'px';
  el.style.maxHeight = l.height - 8 + 'px';
  el.style.top = Math.max(l.top + 4, Math.min(dot.top - 10, l.bottom - el.offsetHeight - 4)) + 'px';
}

export function closeStep(focus) {
  const was = LN.open;
  LN.open = null;
  $('stepbox').hidden = true;
  $('lineTip').hidden = true;
  for (const b of $('line').querySelectorAll('[aria-expanded=true]'))
    b.setAttribute('aria-expanded', 'false');
  if ($('line').last) $('line').last = '';
  if (focus && was)
    $('line')
      .querySelector(`[data-ln="${CSS.escape(was)}"]`)
      ?.focus();
}

export function openStep(id) {
  LN.open = id;
  $('line').last = '';
  $('stepbox').last = null;
  drawLine();
}

export function listenToStep() {
  $('stepbox').addEventListener('input', (e) => {
    if (e.target.matches('textarea')) tall(e.target);
  });
  $('stepbox').addEventListener('change', (e) => {
    const c = chatNow();
    const t = e.target;
    const v = t.value.trim().replace(/\s*\n\s*/g, ' ');
    if ('lngoal' in t.dataset) {
      if (v) c.plan.goal = v;
    } else {
      const s = c.plan.steps.find((x) => x.id === t.dataset.lnstep);
      if (!s) return;
      if (v) s.title = v;
      else if (!s.title) c.plan.steps = c.plan.steps.filter((x) => x !== s);
    }
    savePlan(c);
  });
  $('stepbox').addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (e.target.matches('textarea')) e.target.blur();
      closeStep(true);
    } else if (e.key === 'Enter' && e.target.matches('textarea') && !e.isComposing) {
      e.preventDefault();
      e.target.blur();
    }
  });
}
