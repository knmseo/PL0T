/* The plan line: the plan of the chat you're in, down the left edge of Dev, whichever panels are open. Each step is a dot. Pressing one shows what is in that step.
   Where building stops is a mark on the line: drag it, or set it from a step. This is the only place where you choose a plan, a step or a stop. */
import { importPlan, stepCount, takePlan } from '../../prep/plan.js';
import { R, prepTitle } from '../../prep/state.js';
import { api } from '../../shared/api.js';
import { $, esc } from '../../shared/dom.js';
import { openMenu, say } from '../../shared/menu.js';
import { complain, sure } from '../../shared/parts.js';
import { SOLO, store } from '../../shared/store.js';
import { ago, num, w } from '../../shared/text.js';
import { focusPane, showPane } from '../../shell/pane-view.js';
import { narrow } from '../../shell/panes.js';
import { P, S } from '../../shell/state.js';
import { BP, drawBlueprint } from '../blueprint/show.js';
import { pickChat } from '../chat/chat.js';
import { buildPlan, nextStep, planName, prepNewer, savePlan, stepFlags, untilStep } from '../chat/plan.js';
import { focusPrompt, hintFiles } from '../chat/refs.js';
import { T, chatNow, chatsByUse, running } from '../chat/state.js';
import { drawTalk, stopRun } from '../chat/talk.js';
import { showDesign } from '../preview/design.js';
import { sayInChat } from '../preview/frame.js';
import { buildText, closeStep, drawStep, openStep } from './step.js';

export const LN = { open: null, wide: store.get('lineWide'), drag: null, sig: '' }; // open: 'plan' or the id of a step
export const lineStep = () => {
  const p = chatNow()?.plan;
  const i = p ? p.steps.findIndex((s) => s.id === LN.open) : -1;
  return i < 0 ? null : { p, i, s: p.steps[i] };
};
export const progress = (p) => `${p.steps.filter((s) => s.done).length}/${p.steps.length}`;
/* Chats and plans, the ones you used last first */
export const chatsNow = () => chatsByUse();

export function drawLine() {
  const el = $('line');
  const on =
    !!P && !R.on && !SOLO && (T.chats.some((c) => c.plan) || R.preps.some((x) => x.plan.parts.length));
  document.body.classList.toggle('lined', on);
  document.body.classList.toggle('lwide', on && LN.wide && !narrow());
  el.hidden = !on;
  if (!on) return closeStep();
  el.style.top = $('main').offsetTop + 'px';
  el.style.bottom = innerHeight - $('main').offsetTop - $('main').offsetHeight + 'px';
  const c = chatNow();
  const p = c?.plan;
  const n = p ? nextStep(p) : -1;
  const to = p ? untilStep(p) : -1;
  const busy = !!running() || T.chats.some((x) => x.building);
  const wide = LN.wide && !narrow();
  const bad = c && (c.trouble || c.unsaved || prepNewer(c));
  let part = null;
  if (LN.drag) return;
  const html = `<button class="lplan" data-ln="plan" aria-expanded="${LN.open === 'plan'}" data-tip="${esc(p ? planName(c) : w('ln_none'))}"><b>${w('plan1')}</b><span class="dim">${bad ? '<b class="warn">!</b> ' : ''}${p ? progress(p) : '-'}</span></button>
    <ol>${(p?.steps || [])
      .map((s, i) => {
        const head = s.part && s.part !== part ? `<li class="lpart">${wide ? esc(s.part) : ''}</li>` : '';
        part = s.part;
        const go = !s.done && i >= n && i <= to;
        const now = i === n;
        return `${head}<li class="${s.done ? 'done' : now ? 'now' : ''}${go ? ' go' : ''}${c.building && now ? ' busy' : ''}" data-files="${esc(s.files.map((f) => f.replace(/^\+\s*/, '')).join('|'))}"><button data-ln="${s.id}" data-i="${i}" aria-expanded="${LN.open === s.id}" aria-label="${w('step')} ${i + 1}: ${esc(s.title)}" data-tip="${esc(`${i + 1}. ${s.title || w('bp_noname')}`)}"><i></i><span>${i + 1}${wide ? `. ${esc(s.title || w('bp_noname'))}` : ''}</span>${!s.done && stepFlags(c.flags, s).length ? '<b class="warn">!</b>' : ''}</button></li>${i === to && n >= 0 ? `<li class="lstop" role="slider" tabindex="0" aria-orientation="vertical" aria-valuemin="${n + 1}" aria-valuemax="${p.steps.length}" aria-valuenow="${to + 1}" aria-label="${w('until1')}" data-tip="${w('ln_stop')}"><span>${w('ln_stopS')}</span></li>` : ''}`;
      })
      .join('')}</ol>
    <div class="lfoot">${p && n < 0 ? `<span class="ok" data-tip="${w('allDone')}">${w('pl_done')}</span>` : n >= 0 ? (busy ? `<button data-ln="halt">${w('stop')}</button>` : `<button class="main" data-ln="build" data-tip="${esc(buildText(p))}">${wide ? esc(buildText(p)) : `${w('build')}<br>${n === to ? n + 1 : `${n + 1}-${to + 1}`}`}</button>`) : ''}${narrow() || !p ? '' : `<button class="x2" data-ln="wide" aria-pressed="${wide}" data-tip="${w(wide ? 'ln_slim' : 'ln_wide')}" aria-label="${w(wide ? 'ln_slim' : 'ln_wide')}">${wide ? '&lt;' : '&gt;'}</button>`}</div>`;
  if (html !== el.last) {
    const f = el.contains(document.activeElement) && document.activeElement;
    const key = f && (f.dataset.ln || 'stop');
    const ol = el.querySelector('ol');
    const at = ol?.scrollTop;
    el.innerHTML = html;
    el.last = html;
    if (at) el.querySelector('ol').scrollTop = at;
    if (key)
      (key === 'stop'
        ? el.querySelector('.lstop')
        : el.querySelector(`[data-ln="${CSS.escape(key)}"]`)
      )?.focus({ preventScroll: true });
    $('lineTip').hidden = true;
  }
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

// ---------- clicks, dragging the mark, keys ----------
async function lineDo(what, d) {
  const c = chatNow();
  const at = lineStep();
  const p = c?.plan;
  if (what === 'close') return closeStep(true);
  if (what === 'wide') {
    LN.wide = !LN.wide;
    store.set('lineWide', LN.wide);
    return drawLine();
  }
  if (what === 'build') {
    closeStep();
    return buildPlan();
  }
  if (what === 'halt') return stopRun();
  if (what === 'refresh') {
    closeStep();
    return takePlan(c.from.prep, c.from.parts, c.id);
  }
  if (what === 'blue') {
    closeStep();
    return showPane('blueprint');
  }
  if (what === 'add') {
    const s = { id: 'n' + Date.now().toString(36), title: '', files: [], done: false };
    p.steps.push(s);
    openStep(s.id);
    $('stepbox').querySelector('textarea').focus();
    return;
  }
  if (!at) return openStep(what);
  const { i, s } = at;
  if (what === 'prev' || what === 'next') {
    const o = p.steps[i + (what === 'next' ? 1 : -1)];
    if (o) openStep(o.id);
  } else if (what === 'stophere') stopAt(i);
  else if (what === 'buildto') {
    p.until = s.id;
    closeStep();
    buildPlan();
  } else if (what === 'tick') {
    s.done = !s.done;
    $('stepbox').last = null;
    savePlan(c);
  } else if (what === 'ask') {
    closeStep();
    sayInChat({ text: `${w('r_aboutText')} ${i + 1}, "${s.title}": `, mode: 'plan' });
  } else if (what === 'seeblue') {
    closeStep();
    showPane('blueprint');
    drawBlueprint();
    BP.one?.goTo(s.id);
  } else if (what === 'cut') {
    if (!(await sure(`${w('ln_cutSure')} ${i + 1}. ${s.title}`, w('remove')))) return;
    p.steps.splice(p.steps.indexOf(s), 1);
    closeStep();
    savePlan(c);
  } else LN.open === what ? closeStep(true) : openStep(what);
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

/* The chat's name opens this: every chat, and the few things you can do with them */
export function chatMenu(x, y) {
  const c = chatNow();
  const l = chatsNow().slice(0, 40);
  const sign = (k) => (k === c ? '&gt;' : '&nbsp;');
  openMenu(x, y, [
    [
      'newChat',
      () => {
        pickChat(null);
        focusPrompt('chat');
      },
      '',
      `&nbsp; + ${w('newOne')}`,
    ],
    ...(R.preps.some((k) => k.plan.parts.length)
      ? [['importPrep', () => setTimeout(() => prepMenu(x, y)), '', `&nbsp; ${w('importPrep')}`]]
      : []),
    ...(c
      ? [
          [
            'deleteChat',
            async () => {
              if (await sure(w(c.file ? 'pf_dropSure' : 'deleteChatSure')))
                api('dropChat', { chat: c.id }).catch(complain);
            },
            '',
            `&nbsp; ${w('deleteChat')}`,
          ],
        ]
      : []),
    ...(l.length ? [null] : []),
    ...l.map((k) => [
      '',
      () => {
        pickChat(k.id);
        T.stick = true;
        drawTalk();
      },
      '',
      `${sign(k)} ${esc(planName(k).slice(0, 70))} <small>${k.plan ? `${w('plan1').toLowerCase()} ${progress(k.plan)}, ` : ''}${ago(k.active || k.at)}</small>`,
    ]),
  ]);
}

export const prepMenu = (x, y) =>
  openMenu(
    x,
    y,
    R.preps
      .filter((k) => k.plan.parts.length)
      .sort((a, b) => b.active - a.active)
      .slice(0, 12)
      .map((k) => [
        '',
        () => importPlan(k.id),
        '',
        `${esc(prepTitle(k))} <small>${num(stepCount(k.plan), 'stepsN')}</small>`,
      ]),
  );

export function listenToPlanLine() {
  for (const el of [$('line'), $('stepbox')])
    el.addEventListener('click', (e) => {
      const t = e.target.closest('button');
      if (!t || t.disabled) return;
      const d = t.dataset;
      if (d.ln) {
        if (t.closest('#line') && !/^(build|halt|wide)$/.test(d.ln))
          return LN.open === d.ln ? closeStep(true) : openStep(d.ln);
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
    });
  document.addEventListener('pointerdown', (e) => {
    if (LN.open && !e.target.closest('#line,#stepbox,#menu,.sure')) {
      if ($('stepbox').contains(document.activeElement)) document.activeElement.blur();
      const s = lineStep();
      if (s && !s.s.title) {
        s.p.steps.splice(s.i, 1);
      }
      closeStep();
      drawLine();
    }
  });
  for (const [ev, on] of [
    ['pointerover', 1],
    ['pointerout', 0],
    ['focusin', 1],
    ['focusout', 0],
  ])
    $('line').addEventListener(ev, (e) => {
      lineTip(on ? e.target : null);
      const l = e.target.closest('li[data-files]');
      if (l && P) hintFiles(on ? l.dataset.files.split('|') : [], +l.firstElementChild.dataset.i + 1);
    });
  $('line').addEventListener('pointerdown', (e) => {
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
      for (const b of dots)
        b.closest('li').classList.toggle(
          'go',
          +b.dataset.i >= n && +b.dataset.i <= best && !b.closest('li').classList.contains('done'),
        );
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
  });
  /* Up and down walk the dots, Enter opens one, S stops there, Escape closes. On the mark, up and down move it. */
  $('line').addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const c = e.code;
    const stop = e.target.matches('.lstop');
    const l = [...$('line').querySelectorAll('.lplan,li>button,.lstop,.lfoot button')];
    const i = l.indexOf(e.target.closest('button,.lstop'));
    const way = { ArrowDown: 1, ArrowUp: -1 }[c];
    const done = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (way && stop) {
      done();
      stopAt(untilStep(chatNow().plan) + way);
    } else if (way) {
      done();
      const b = l[i + way];
      if (b) {
        b.focus();
        if (LN.open && b.dataset.ln && !/^(build|halt|wide)$/.test(b.dataset.ln)) openStep(b.dataset.ln);
      }
    } else if (c === 'KeyS' && e.target.dataset.i) {
      done();
      stopAt(+e.target.dataset.i);
    } else if (c === 'Escape') {
      done();
      if (LN.open) closeStep(true);
      else focusPane(S.focus);
    } else if (/Enter|Space/.test(c)) e.stopPropagation();
  });
}
