/* Changing a plan by hand. Every change is sent as lines of the plan format, and can be taken back. */
import * as PLAN from '../../../shared/plan.js';
import { say } from '../../shared/menu.js';
import { w } from '../../shared/text.js';
import { bpAim, bpDrawFoot, bpDrawTools, bpLine, bpMark, bpPlace } from './draw.js';

const bpNew = (doc) => PLAN.nextId(PLAN.idsOf(doc), 'a');

export function bpPick(bp, sel, show = true) {
  bp.sel = sel;
  bp.edit = null;
  if (!bp.stay) bp.list = null;
  bpMark(bp);
  bpDrawTools(bp);
  bpDrawFoot(bp);
  if (sel?.t === 'act') {
    const b = bp.act;
    if (show) bp.reveal(sel.id);
    if (b && bp.todo.picked) bp.todo.picked(b);
  }
}

// ---------- changes ----------
export async function bpSend(bp, text, then) {
  if (!bp.can) return;
  const key = bp.key;
  const r = await bp.todo.send(text).catch((e) => ({ failed: e.message }));
  if (r.ok) {
    if (key === bp.key) {
      bp.undo.push([r.before, r.now]);
      if (bp.undo.length > 40) bp.undo.shift();
      if (then) bp.sel = then;
      bp.draw();
      if (document.activeElement === document.body) bp.pane.focus({ preventScroll: true });
    }
    return true;
  }
  say(r.failed || w(r.trouble ? 'pf_' + r.trouble : r.busy ? 'busy' : 'bp_cant'), 5000);
  return false;
}

export async function bpTakeBack(bp) {
  const u = bp.undo.at(-1);
  if (!u) return;
  const r = await bp.todo.send(u[0], u[1]).catch((e) => ({ failed: e.message }));
  bp.undo.pop();
  if (!r.ok) {
    bp.undo = [];
    say(r.failed || w(r.moved ? 'bp_moved' : 'busy'), 5000);
  }
  bp.draw();
}

export function bpCutPicked(bp) {
  const s = bp.sel;
  if (!s || !bp.can) return;
  if (s.t === 'act' || s.t === 'step') {
    const l = PLAN.actsOf(bp.doc);
    const i = l.findIndex((b) => b.id === s.id);
    const to = s.t === 'act' ? l[i + 1] || l[i - 1] : null;
    return bpSend(bp, 'drop ' + s.id, to ? { t: 'act', id: to.id } : null);
  }
  const y = bp.wires.find((v) => v.k === s.k && v.a === s.a && v.b === s.b);
  if (!y?.mine) return say(w('bp_auto'), 4000);
  return bpSend(
    bp,
    s.k === 'order' ? `unwire ${s.a} > ${s.b}` : `unpass ${s.a}.${s.x} > ${s.b}.${s.z}`,
    null,
  ).then((ok) => {
    if (ok) bpPick(bp, null);
  });
}

/* A wire you drew. One that would send the order round in a circle isn't made. */
export function bpWire(bp, kind, a, b) {
  if (a === b) return;
  const x = PLAN.actsOf(bp.doc).find((y) => y.id === a);
  const v = (x.out || 'value').split(/[\s,:<(]/)[0].replace(/[^\p{L}\p{N}_-]/gu, '') || 'value';
  const text = kind === 'order' ? `wire ${a} > ${b}` : `pass ${a}.${v} > ${b}.${v}`;
  if (
    kind === 'order' &&
    PLAN.check(PLAN.apply(bp.doc, PLAN.read('change\n' + text)).doc).some((f) => f.code === 'loop')
  )
    return say(w('bp_circle'), 5000);
  bpSend(bp, text, { t: 'act', id: b });
}

function bpAddAction(bp, step, after) {
  bpPick(bp, after ? { t: 'act', id: after } : { t: 'step', id: step });
  bp.edit = { t: 'act', isNew: true, step, after, for: 'new' + Date.now() };
  bpDrawFoot(bp);
}

export function bpSave(bp, f) {
  const v = Object.fromEntries(new FormData(f));
  const e = bp.edit;
  if (e.back) bp.list = 'bad';
  if (e.t === 'step') {
    const lines = `about | ${bpLine(v.about)}\ncheck | ${bpLine(v.check)}`;
    if (!v.title.trim()) return;
    if (!e.isNew) {
      const id = bp.sel.id;
      bp.edit = null;
      return bpSend(bp, `step ${id} | ${bpLine(v.title)}\n${lines}`, { t: 'step', id });
    }
    const id = PLAN.nextId(PLAN.idsOf(bp.doc), 's');
    const last = e.after || PLAN.stepsOf(bp.doc).at(-1)?.id;
    bp.edit = null;
    return bpSend(bp, `${last ? `step ${last}\n` : ''}step ${id} | ${bpLine(v.title)}\n${lines}`, {
      t: 'step',
      id,
    }).then((ok) => {
      if (ok) bp.revealFrame(id);
    });
  }
  if (!v.aim.trim()) return;
  const id = e.isNew ? bpNew(bp.doc) : bp.sel.id;
  const line = `${v.kind} ${id} ${bpAim(v.aim)} | ${bpLine(v.role)} | ${bpLine(v.why)}`;
  const a = e.after && PLAN.actsOf(bp.doc).find((b) => b.id === e.after);
  bp.edit = null;
  if (e.isNew && !e.after) (delete bp.shut[e.step], bp.quiet.delete(e.step));
  return bpSend(bp, e.isNew ? `${a ? `${a.kind} ${a.id}` : `step ${e.step}`}\n${line}` : line, {
    t: 'act',
    id,
  }).then((ok) => {
    if (ok) bp.reveal(id);
  });
}

/* What the buttons and keys of a blueprint do, by the word in data-bp */
const DO = {
  none: ({ bp }) => bpPick(bp, null),
  fit: ({ bp }) => bp.fit(),
  in: ({ bp }) => bp.zoom(1.25),
  out: ({ bp }) => bp.zoom(1 / 1.25),
  tidy: ({ bp }) => {
    bp.at = {};
    bp.keep();
    bp.cols = bp.fitCols();
    bpPlace(bp);
    bpDrawTools(bp);
  },
  undo: ({ bp }) => bpTakeBack(bp),
  cut: ({ bp }) => bpCutPicked(bp),
  edit: ({ bp }) => {
    const s = bp.sel;
    if (!bp.can || !s || s.t === 'wire') return;
    bp.edit = { t: s.t, for: s.id + Date.now() };
    bpDrawFoot(bp);
  },
  noedit: ({ bp }) => {
    if (bp.edit?.back) bp.list = 'bad';
    bp.edit = null;
    bpDrawFoot(bp);
    bpDrawTools(bp);
    bp.pane.focus({ preventScroll: true });
  },
  after: ({ bp }) => {
    if (bp.act) bpAddAction(bp, null, bp.act.id);
    else if (bp.step) bpAddAction(bp, bp.step.id);
  },
  addto: ({ bp, d }) => bpAddAction(bp, d.id),
  step: ({ bp }) => {
    const at =
      bp.step?.id ||
      (bp.act && PLAN.stepsOf(bp.doc).find((s) => s.blocks.some((b) => b.id === bp.act.id))?.id);
    bp.sel ||= { t: 'step', id: PLAN.stepsOf(bp.doc).at(-1)?.id };
    bp.edit = { t: 'step', isNew: true, after: at, for: 'new' + Date.now() };
    bpDrawFoot(bp);
  },
  ask: ({ bp }) => {
    const b = bp.act;
    const s = bp.step;
    if (b) bp.todo.ask(`${b.id} (${w('k_' + b.kind)} ${PLAN.aimText(b)}): `);
    else if (s) bp.todo.ask(`${s.id} (${s.title}): `);
  },
  layout: ({ bp, d }) => {
    const s = PLAN.stepsOf(bp.doc).find((x) => x.id === d.id);
    bp.todo.ask(`Lay out the actions of step ${s.id} (${s.title}).`);
  },
  up: ({ bp, what }) => {
    const l = PLAN.stepsOf(bp.doc);
    const i = l.findIndex((s) => s.id === bp.sel.id);
    const o = l[i + (what === 'up' ? -1 : 1)];
    if (o)
      bpSend(bp, what === 'up' ? `move ${o.id} > ${l[i].id}` : `move ${l[i].id} > ${o.id}`, {
        t: 'step',
        id: l[i].id,
      }).then(() => bp.revealFrame(bp.sel?.id));
  },
  bad: ({ bp, what }) => {
    bp.edit = null;
    bp.list = bp.list === what ? null : what;
    bpDrawFoot(bp);
    bpDrawTools(bp);
  },
  nolist: ({ bp }) => {
    bp.list = null;
    bp.sel = null;
    bpMark(bp);
    bpDrawFoot(bp);
    bpDrawTools(bp);
    bp.pane.focus({ preventScroll: true });
  },
  mend: ({ bp }) => bp.todo.mend(`${w('bp_mendSay')}\n${PLAN.problems(bp.doc, bp.s.flags).join('\n')}`),
};
DO.down = DO.up;
DO.key = DO.bad;

export function bpDo(bp, what, d = {}) {
  return DO[what]?.({ bp, d, what });
}

/* From the list: show the block, or go straight to the field that needs it */
export function bpFromList(bp, id, code) {
  if (code === 'nomaker') {
    const acts = PLAN.actsOf(bp.doc);
    const p = bp.doc.passes.find((x) => x[2] === id && acts.some((b) => b.id === x[0] && !b.out));
    if (p) id = p[0];
  }
  bp.stay = true;
  bp.goTo(id);
  bp.stay = false;
  bpDrawFoot(bp);
  if (code === undefined) return;
  bpDo(bp, 'edit');
  if (!bp.edit) return;
  bp.edit.back = true;
  bp.foot.querySelector(`[name="${{ role: 'role', why: 'why' }[code] || 'aim'}"]`)?.focus();
}
