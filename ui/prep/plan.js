/* The left side of Prep: the plan like a git history, its versions, and the notes. */
import { pickChat } from '../panels/chat/chat.js';
import { actionList, planWarn, stepFlags } from '../panels/chat/plan.js';
import { T } from '../panels/chat/state.js';
import { drawTalk } from '../panels/chat/talk.js';
import { diffText, fileChip } from '../panels/chat/turn.js';
import { R, prepDo } from './state.js';
import { esc } from '../shared/dom.js';
import { md } from '../shared/markdown.js';
import { say } from '../shared/menu.js';
import { askFor } from '../shared/parts.js';
import { AI, ago, num, w } from '../shared/text.js';
import { useLayout } from '../shell/layouts.js';
import { showPane } from '../shell/pane-view.js';
import { keepPanes } from '../shell/panes.js';
import { S } from '../shell/state.js';

export const stepCount = (plan) => plan.parts.reduce((n, p) => n + p.steps.length, 0);

// ---------- the plan, on the left. x: which of the project's plans ----------
export function planTree(p, x) {
  if (!x) return `<p class="dim r_none">${w('r_noplan')}</p>`;
  if (!x.plan.parts.length) return planWarn(x) + `<p class="dim r_none">${w('r_noplan')}</p>`;
  const goal = x.plan.goal && x.plan.goal !== p.title ? `<p class="r_goal">${esc(x.plan.goal)}</p>` : '';
  const part = (y, i) =>
    `<li class="gpart"><span class="node">*</span><div class="gline"><input class="bare" data-part="${y.id}" value="${esc(y.title)}" aria-label="${w('r_part')} ${i + 1}"></div></li>${y.steps.map((s) => stepNode(x, s)).join('')}<li class="gadd"><button data-r="addstep" data-id="${y.id}">+ ${w('step')}</button></li>`;
  return `${planWarn(x)}${goal}<ol class="gplan">${x.plan.parts.map(part).join('')}</ol><div class="acts"><button data-r="addpart">+ ${w('r_part')}</button></div>`;
}

function stepNode(x, s) {
  const open = R.more.has(s.id);
  const flag = !open && stepFlags(x.flags, s).length ? ' <span class="warn">!</span>' : '';
  const inside = !open ? '' : R.edit?.id === s.id ? stepForm(s) : stepMore(x, s);
  return `<li class="gstep${open ? ' open' : ''}"><span class="node">o</span><button class="gline" data-r="step" data-id="${s.id}" aria-expanded="${open}">${esc(s.title)}${flag}</button>${inside}</li>`;
}

function stepForm(s) {
  const files = s.blocks?.length
    ? ''
    : `<label>${w('r_files')}<input type="text" name="files" value="${esc(s.files.join(', '))}"></label>`;
  return `<form class="gform" data-rform="step"><label>${w('r_title')}<input type="text" name="title" value="${esc(s.title)}"></label><label>${w('r_detail')}<textarea name="detail" rows="5">${esc(s.detail)}</textarea></label><label>${w('doneWhen')}<input type="text" name="check" value="${esc(s.check)}"></label>${files}<div class="acts"><button class="main">${w('r_save')}</button><button type="button" data-r="noedit">${w('cancel')}</button></div></form>`;
}

function stepMore(x, s) {
  const files = (s.blocks?.length ? s.touch || [] : s.files).map((f) => fileChip(f));
  const act = (what, word) => `<button data-r="${what}" data-id="${s.id}">${w(word)}</button>`;
  const move = (what, sign, word) =>
    `<button data-r="${what}" data-id="${s.id}" aria-label="${w(word)}" title="${w(word)}">${sign}</button>`;
  return `<div class="gmore">${s.detail ? `<div class="md">${md(s.detail)}</div>` : ''}${s.check ? `<p><span class="lab">${w('doneWhen')}</span><br>${esc(s.check)}</p>` : ''}${actionList(x.plan, s, x.flags)}${files.length ? `<div class="chips">${files.join('')}</div>` : ''}<div class="acts">${act('about', 'r_about')}${act('edit', 'y_edit')}${move('up', '^', 'r_up')}${move('down', 'v', 'r_down')}${act('cut', 'remove')}</div></div>`;
}

/* Newest first, like git log. Opening one shows what it changed and lets you go back to it. */
export function planLog(p, x) {
  if (!x?.log.length) return `<p class="dim r_none">${w('r_nolog')}</p>`;
  const row = (v, i) => {
    const open = R.v === v.v;
    const by = v.by === 'you' ? w('you') : AI[v.by] || 'Claude';
    return `<li class="gstep${open ? ' open' : ''}"><span class="node">*</span><button class="gline" data-r="version" data-v="${v.v}" aria-expanded="${open}"><span class="hi">${esc(v.message)}</span><br><span class="dim">v${v.v}, ${by}, ${ago(v.at)}</span></button>${open ? versionMore(p, v, i) : ''}</li>`;
  };
  return `<ol class="gplan glog">${[...x.log].reverse().map(row).join('')}</ol>`;
}

const SIGN = { '+': 'add', '-': 'del', '~': 'mod' };

function versionMore(p, v, older) {
  const changes = v.diff.map(
    (d) => `<div class="gd ${SIGN[d.k]}"><b>${d.k}</b><span>${diffText(d)}</span></div>`,
  );
  const answer = p.turns.some((t) => t.id === v.turn)
    ? `<button data-r="goturn" data-id="${v.turn}">${w('r_goturn')}</button>`
    : '';
  const back = older ? `<button data-r="back" data-v="${v.v}">${w('r_back')}</button>` : '';
  return `<div class="gmore">${changes.join('')}<div class="acts">${answer}${back}</div></div>`;
}

export const findStep = (plan, id) => {
  for (const x of plan.parts) {
    const i = x.steps.findIndex((s) => s.id === id);
    if (i >= 0) return [x, i];
  }
  return [];
};

// ---------- taking a plan into Dev ----------
async function pickParts(x) {
  if (x.plan.parts.length < 2) return [];
  const v = await askFor(
    w('r_which'),
    x.plan.parts.map((y) => ({
      check: true,
      on: true,
      label: `${y.title} (${num(y.steps.length, 'stepsN')})`,
    })),
    w('import'),
  );
  return v && x.plan.parts.filter((_, i) => v[i]).map((y) => y.id);
}

/* from: { prep, plan, parts }. chat: the one to bring up to date, or a new one */
export async function takePlan({ prep, plan, parts }, chat = null) {
  const r = await prepDo('take', { prep, plan, parts, chat });
  if (r.busy) return say(w('busy'));
  if (r.trouble) return say(w('pf_' + r.trouble), 6000);
  if (!r.chat) return say(w('r_nothing'));
  if (!T.chats.some((c) => c.id === r.chat)) await new Promise((ok) => setTimeout(ok, 120));
  pickChat(r.chat);
  T.steps = true;
  S.mode = 'plan';
  if (!S.tree) useLayout({ dir: 'row', r: 0.5, a: 'map', b: 'chat' });
  else showPane('chat');
  keepPanes();
  drawTalk();
}

/* id: 'project:plan' */
export async function importPlan(id) {
  const [prep, plan] = id.split(':');
  const x = R.preps.find((p) => p.id === prep)?.plans.find((y) => y.id === plan);
  const parts = x && (await pickParts(x));
  if (!parts || (x.plan.parts.length > 1 && !parts.length)) return;
  takePlan({ prep, plan, parts });
}
