/* The plan of a chat as text: its steps, their actions, what is wrong with it, and the build button. */
import { R, readyPlans } from '../../prep/state.js';
import { api } from '../../shared/api.js';
import { esc } from '../../shared/dom.js';
import { inlineText } from '../../shared/markdown.js';
import { say } from '../../shared/menu.js';
import { base, num, w } from '../../shared/text.js';
import { smallLogo } from '../../shell/home.js';
import { keepPanes } from '../../shell/panes.js';
import { S, files } from '../../shell/state.js';
import { buildText } from '../plan-line/step.js';
import { designChip, screenName, screenNow, screens, verNow } from '../preview/design.js';
import { T, agentOptions, chatNow, running } from './state.js';
import { drawTalk } from './talk.js';

// ---------- Plan and Code ----------
export const planName = (c) => c.plan?.goal || c.title;
export const nextStep = (p) => p.steps.findIndex((s) => !s.done);
/* The step to stop after. Until you choose one, that's just the next step. */
export const untilStep = (p) => {
  const n = nextStep(p);
  const i = p.steps.findIndex((s) => s.id === p.until);
  return i >= n && n >= 0 ? i : n;
};
export const planState = (c) =>
  c.building || c.turns.some((t) => t.running)
    ? 'working'
    : !c.plan
      ? 'draft'
      : nextStep(c.plan) < 0
        ? 'done'
        : c.paused
          ? 'paused'
          : c.plan.steps.some((s) => s.done)
            ? 'part'
            : 'ready';
export const stateTag = (c) => {
  const s = planState(c);
  return `<span class="tag ${{ working: 'answering', done: 'solved', paused: 'warn' }[s] || ''}">${w('pl_' + s)}</span>`;
};
export const planSource = (c) => {
  const x = c.from && typeof R !== 'undefined' && R.preps.find((y) => y.id === c.from.prep);
  return !c.from ? '' : `${w('fromPrep')}: ${esc(c.from.title || x?.title || '')}`;
};
export const prepNewer = (c) => {
  const p = c.from && R.preps.find((y) => y.id === c.from.prep);
  const x = p?.plans.find((y) => y.id === c.from.plan) || (c.from?.plan ? null : p?.plans[0]);
  const v = x?.log.at(-1)?.v || 0;
  return x && v > c.from.v && x.plan.parts.length ? v : 0;
};
export const howTo = () =>
  `<div class="blank">${smallLogo()}<p class="hi">${w(S.mode === 'code' ? 'blank_code' : 'blank_plan')}</p><ol class="how">${[1, 2, 3].map((n) => `<li>${w('how' + n)}</li>`).join('')}</ol></div>`;
const buildBtn = (c) =>
  `<button class="main" data-run${running() || T.chats.some((x) => x.building) ? ' disabled' : ''}>${esc(buildText(c.plan))}</button>`;

/* Above the prompt: one line at most, with what comes next. The plan itself, its steps and where to stop are on the plan line (panels/plan-line). */
export function todo(c) {
  const p = c?.plan;
  const n = p ? nextStep(p) : -1;
  const slim = (x) => `<div class="todo slim">${x}</div>`;
  if (S.mode === 'design') {
    const s = screenNow();
    const v = verNow(s);
    const any = screens().length;
    return s
      ? slim(
          `<span><span class="dim">${w('ds_changing')}</span> ${designChip({ screen: s.id, version: v?.id, name: screenName(s) }) || esc(screenName(s))}</span><button data-newscreen>+ ${w('ds_new')}</button>`,
        )
      : any
        ? slim(`<span class="dim">${w('ds_newWhy')}</span><button data-screens>${w('ds_choose')}</button>`)
        : '';
  }
  if (!p)
    return S.mode === 'code'
      ? slim(`<span class="dim">${w('noPlanHere')}</span>`)
      : readyPlans().length
        ? slim(
            `<span class="dim">${w('importWhy')}</span><button data-importmenu>${w('importPrep')}</button>`,
          )
        : '';
  const warn =
    (c.paused && !c.building ? slim(`<span class="warn">! ${w('why_' + c.paused)}</span>`) : '') +
    (prepNewer(c)
      ? slim(
          `<span class="warn">! ${w('prepChanged')}</span><button data-refresh="${c.id}">${w('takeNew')}</button>`,
        )
      : '');
  if (S.mode !== 'code') return warn;
  return (
    warn +
    slim(
      n < 0
        ? `<span class="ok">${w('allDone')}</span>`
        : `<span><span class="dim">${w(c.building ? 'now1' : 'next')}</span> <span class="hi">${n + 1}. ${esc(p.steps[n].title)}</span></span>${buildBtn(c)}`,
    )
  );
}

/* What happens in a step, in order: each action with its job and the reason for it. What the rules found wrong is said right there. */
export const flagsOf = (flags, ids) => (flags || []).filter((f) => ids.includes(f.id));
export const stepFlags = (flags, s) => flagsOf(flags, [s.id, ...(s.blocks || []).map((b) => b.id)]);
export const flagText = (f) => `${w('fl_' + f.code)}${f.t && f.code !== 'odd' ? `: ${f.t}` : ''}`;

export function actionList(plan, s, flags) {
  if (!s.blocks?.length) return '';
  const name = (id) => {
    const b = (plan.steps || plan.parts.flatMap((p) => p.steps))
      .flatMap((x) => x.blocks || [])
      .find((x) => x.id === id);
    return b ? b.fn || base(b.target) : id;
  };
  return `<ol class="acts1">${s.blocks
    .map((b) => {
      const known = files.has(b.target);
      const code = !['test', 'pick', 'ask', 'get'].includes(b.kind);
      const gives = (plan.passes || []).filter((x) => x[0] === b.id);
      return `<li class="k-${b.kind}"><div class="ahead"><span class="akind">${w('k_' + b.kind)}</span> ${code ? `<button class="chip file"${known ? ` data-go="${esc(b.target)}"` : ' disabled'} title="${esc(b.target)}">${esc(base(b.target))}</button>${b.fn ? ` <b>${esc(b.fn)}</b>` : ''}` : `<b>${esc(b.target)}</b>`}</div>${b.role ? `<div>${inlineText(b.role)}</div>` : ''}${b.why ? `<div class="dim"><span class="lab">${w('k_why')}</span> ${inlineText(b.why)}</div>` : ''}${gives.map((x) => `<div class="dim"><span class="lab">${w('k_gives')}</span> ${esc(x[1] || b.out || '')} -&gt; ${esc(name(x[2]))}</div>`).join('')}${flagsOf(
        flags,
        [b.id],
      )
        .map((f) => `<div class="warn">! ${esc(flagText(f))}</div>`)
        .join('')}</li>`;
    })
    .join('')}</ol>`;
}

/* A plan that can't be read or saved right now, and lines nobody understands */
export const planWarn = (x) =>
  (x?.trouble
    ? `<div class="warn">! ${w('pf_' + x.trouble)}</div>`
    : x?.unsaved
      ? `<div class="warn">! ${w('pf_unsaved')} (${esc(x.unsaved)})</div>`
      : '') +
  (x?.flags || [])
    .filter((f) => f.code === 'odd')
    .map((f) => `<div class="warn">! ${num(+f.t, 'pf_odd')}</div>`)
    .join('');

export const savePlan = (c) => {
  api('plan', { chat: c.id, plan: c.plan }).catch(() => {});
  drawTalk();
};

export async function buildPlan() {
  const c = chatNow();
  const to = untilStep(c.plan);
  if (to < 0) return;
  S.mode = 'code';
  keepPanes();
  T.stick = true;
  drawTalk();
  const r = await api('build', { chat: c.id, until: c.plan.steps[to].id, options: agentOptions() }).catch(
    (e) => {
      say(e.message, 5000);
      return {};
    },
  );
  if (r.busy) say(w('busy'));
  if (r.trouble) say(w('pf_' + r.trouble), 6000);
}
