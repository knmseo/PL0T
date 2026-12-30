/* The left side of Prep: the plan like a git history, its versions, and the notes. */
import { pickChat } from '../panels/chat/chat.js';
import { actionList, planWarn, stepFlags } from '../panels/chat/plan.js';
import { T } from '../panels/chat/state.js';
import { drawTalk } from '../panels/chat/talk.js';
import { diffText, fileChip } from '../panels/chat/turn.js';
import { esc } from '../shared/dom.js';
import { md } from '../shared/markdown.js';
import { say } from '../shared/menu.js';
import { askFor } from '../shared/parts.js';
import { AI, ago, num, w } from '../shared/text.js';
import { useLayout } from '../shell/layouts.js';
import { showPane } from '../shell/pane-view.js';
import { keepPanes } from '../shell/panes.js';
import { S } from '../shell/state.js';
import { R, nameOfTurn, prepDo } from './state.js';

export const stepCount = (plan) => plan.parts.reduce((n, p) => n + p.steps.length, 0);

// ---------- the plan, on the left ----------
export function planTree(p) {
  const e = R.edit;
  if (!p.plan.parts.length) return planWarn(p) + `<p class="dim r_none">${w('r_noplan')}</p>`;
  return `${planWarn(p)}${p.plan.goal && p.plan.goal !== p.title ? `<p class="r_goal">${esc(p.plan.goal)}</p>` : ''}<ol class="gplan">${p.plan.parts.map((x, i) => `<li class="gpart"><span class="node">*</span><div class="gline"><input class="bare" data-part="${x.id}" value="${esc(x.title)}" aria-label="${w('r_part')} ${i + 1}"></div></li>${x.steps.map((s) => stepNode(p, s, e?.id === s.id)).join('')}<li class="gadd"><button data-r="addstep" data-id="${x.id}">+ ${w('step')}</button></li>`).join('')}</ol><div class="acts"><button data-r="addpart">+ ${w('r_part')}</button></div>`;
}

function stepNode(p, s, edit) {
  const open = R.more.has(s.id);
  return `<li class="gstep${open ? ' open' : ''}"><span class="node">o</span><button class="gline" data-r="step" data-id="${s.id}" aria-expanded="${open}">${esc(s.title)}${!open && stepFlags(p.flags, s).length ? ' <span class="warn">!</span>' : ''}</button>${
    !open
      ? ''
      : edit
        ? `<form class="gform" data-rform="step"><label>${w('r_title')}<input type="text" name="title" value="${esc(s.title)}"></label><label>${w('r_detail')}<textarea name="detail" rows="5">${esc(s.detail)}</textarea></label><label>${w('doneWhen')}<input type="text" name="check" value="${esc(s.check)}"></label>${s.blocks?.length ? '' : `<label>${w('r_files')}<input type="text" name="files" value="${esc(s.files.join(', '))}"></label>`}<div class="acts"><button class="main">${w('r_save')}</button><button type="button" data-r="noedit">${w('cancel')}</button></div></form>`
        : `<div class="gmore">${s.detail ? `<div class="md">${md(s.detail)}</div>` : ''}${s.check ? `<p><span class="lab">${w('doneWhen')}</span><br>${esc(s.check)}</p>` : ''}${actionList(p.plan, s, p.flags)}${(s.blocks?.length ? s.touch || [] : s.files).length ? `<div class="chips">${(s.blocks?.length ? s.touch : s.files).map((f) => fileChip(f)).join('')}</div>` : ''}<div class="acts"><button data-r="about" data-id="${s.id}">${w('r_about')}</button><button data-r="edit" data-id="${s.id}">${w('y_edit')}</button><button data-r="up" data-id="${s.id}" aria-label="${w('r_up')}" title="${w('r_up')}">^</button><button data-r="down" data-id="${s.id}" aria-label="${w('r_down')}" title="${w('r_down')}">v</button><button data-r="cut" data-id="${s.id}">${w('remove')}</button></div></div>`
  }</li>`;
}

/* Newest first, like git log. Opening one shows what it changed and lets you go back to it. */
export const planLog = (p) =>
  p.log.length
    ? `<ol class="gplan glog">${[...p.log]
        .reverse()
        .map((v, i) => {
          const open = R.v === v.v;
          return `<li class="gstep${open ? ' open' : ''}"><span class="node">*</span><button class="gline" data-r="version" data-v="${v.v}" aria-expanded="${open}"><span class="hi">${esc(v.message)}</span><br><span class="dim">v${v.v}, ${v.by === 'you' ? w('you') : AI[v.by] || 'Claude'}, ${ago(v.at)}</span></button>${open ? `<div class="gmore">${v.diff.map((d) => `<div class="gd ${{ '+': 'add', '-': 'del', '~': 'mod' }[d.k]}"><b>${d.k}</b><span>${diffText(d)}</span></div>`).join('')}<div class="acts">${p.turns.some((t) => t.id === v.turn) ? `<button data-r="goturn" data-id="${v.turn}">${w('r_goturn')}</button>` : ''}${i ? `<button data-r="back" data-v="${v.v}">${w('r_back')}</button>` : ''}</div></div>` : ''}</li>`;
        })
        .join('')}</ol>`
    : `<p class="dim r_none">${w('r_nolog')}</p>`;
/* What is known, by who knows it: everyone, a region and its lines, or only the line itself. A region's part is the same as its file. */
export const NOTEKIND = {
  decision: 'nk_decided',
  rejected: 'nk_rejected',
  open: 'nk_open',
  fact: 'nk_found',
};
const KINDORDER = Object.keys(NOTEKIND);
const byKind = (l) => [...l].sort((a, b) => KINDORDER.indexOf(a.kind) - KINDORDER.indexOf(b.kind));
const noteRows = (l) =>
  l.length
    ? `<ul class="notes">${byKind(l)
        .map(
          (n) =>
            `<li class="k-${n.kind}"><button class="nk" data-r="notekind" data-id="${n.id}" title="${w('rg_kind')}">${w(NOTEKIND[n.kind] || 'nk_found')}</button><textarea class="bare" rows="1" data-note="${n.id}" aria-label="${w('r_notes')}">${esc(n.text)}</textarea><button class="x2" data-r="dropnote" data-id="${n.id}" aria-label="${w('remove')}: ${esc(n.text)}" title="${w('remove')}">x</button></li>`,
        )
        .join('')}</ul>`
    : '';
export const rootsOf = (p, rid) =>
  p.turns.filter((t) => !t.from && (rid ? t.region === rid : !p.regions.some((r) => r.id === t.region)));
const notesOf = (p, t) => p.notes.filter((n) => n.line === t.id);
const forAll = (p) => p.notes.filter((n) => !n.line && !n.region);

export function noteList(p) {
  const line = (t) =>
    `<p class="rgl"><button data-r="toline" data-id="${t.id}">${esc(nameOfTurn(t))}</button></p>${noteRows(notesOf(p, t)) || `<p class="dim r_none">${w('rg_noneyet')}</p>`}`;
  const all = forAll(p);
  const alone = rootsOf(p, null).filter((t) => notesOf(p, t).length);
  return (
    (all.length ? `<h3>${w('rg_all')}</h3>${noteRows(all)}` : '') +
      p.regions
        .map(
          (x) =>
            `<section class="rgsec${R.region === x.id ? ' cur' : ''}" data-rgsec="${x.id}"><h3><button data-r="toregion" data-id="${x.id}">${esc(x.name)}</button> <span class="dim">${x.file ? `prep-regions/${esc(x.file)}` : ''}</span></h3>${noteRows(p.notes.filter((n) => n.region === x.id))}${rootsOf(p, x.id).map(line).join('')}</section>`,
        )
        .join('') +
      (alone.length ? `<h3>${w('rg_alone')}</h3>${alone.map(line).join('')}` : '') ||
    `<p class="dim r_none">${w('r_nonotes')}</p>`
  );
}

export const notesText = (p) => {
  const row = (n) => `${w(NOTEKIND[n.kind] || 'nk_found')}: ${n.text}`;
  const line = (t) => [`## ${nameOfTurn(t)}`, ...byKind(notesOf(p, t)).map(row)].join('\n');
  return [
    forAll(p).map(row).join('\n'),
    ...p.regions.map((x) =>
      [
        `# ${x.name}`,
        ...p.notes.filter((n) => n.region === x.id).map(row),
        ...rootsOf(p, x.id).map(line),
      ].join('\n'),
    ),
    ...rootsOf(p, null)
      .filter((t) => notesOf(p, t).length)
      .map(line),
  ]
    .filter(Boolean)
    .join('\n\n');
};

export const findStep = (plan, id) => {
  for (const x of plan.parts) {
    const i = x.steps.findIndex((s) => s.id === id);
    if (i >= 0) return [x, i];
  }
  return [];
};

// ---------- taking a plan into Dev ----------
async function pickParts(p) {
  if (p.plan.parts.length < 2) return [];
  const v = await askFor(
    w('r_which'),
    p.plan.parts.map((x) => ({
      check: true,
      on: true,
      label: `${x.title} (${num(x.steps.length, 'stepsN')})`,
    })),
    w('import'),
  );
  return v && p.plan.parts.filter((_, i) => v[i]).map((x) => x.id);
}

export async function takePlan(prep, parts, chat = null) {
  const r = await prepDo('take', { prep, parts, chat });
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

export async function importPlan(id) {
  const p = R.preps.find((x) => x.id === id);
  const parts = await pickParts(p);
  if (!parts || (p.plan.parts.length > 1 && !parts.length)) return;
  takePlan(id, parts);
}
