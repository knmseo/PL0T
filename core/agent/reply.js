/* Takes an answer apart: the words for you, the report, and the changes to the plan. Nothing in it is trusted before it was checked here. */
import * as plans from '../../shared/plan.js';
import { id, list, str } from '../shared/values.js';
import { carry } from './messages.js';

/* The last ```report block in a reply, the plan block, and the reply without them */
export function split(text) {
  const a = parts1(text);
  const b = plans.planIn(a.text);
  return b.plan ? { ...a, text: b.text, plan: b.plan } : a;
}

function parts1(text) {
  const all = [...text.matchAll(/```report\s*\n([\s\S]*?)```/g)];
  const m = all[all.length - 1];
  if (!m) return { text, report: null };
  try {
    const r = JSON.parse(m[1]);
    return r && typeof r === 'object' && !Array.isArray(r)
      ? { text: (text.slice(0, m.index) + text.slice(m.index + m[0].length)).trim(), report: r }
      : { text, report: null };
  } catch {
    return { text, report: null };
  }
}

/* The questions of an answer, with the options you can pick */
export const tidyAsks = (asks) =>
  list(asks)
    .filter((a) => a && a.question)
    .map((a) => ({
      question: str(a.question),
      options: list(a.options)
        .map((o) => ({
          label: str(o?.label ?? o),
          ...(o?.then ? { then: str(o.then, 300) } : {}),
          changes: list(o?.changes).map((c) => str(c, 200)),
        }))
        .filter((o) => o.label),
    }));

export function tidy(r) {
  if (!r) return null;
  return {
    goal: str(r.goal),
    did: list(r.did)
      .map((x) => str(x))
      .filter(Boolean),
    found: list(r.found)
      .map((x) => str(x))
      .filter(Boolean),
    next: str(r.next),
    finished: list(r.finished)
      .map((x) => str(x, 20).trim())
      .filter(Boolean),
    decided: list(r.decided)
      .filter((d) => d && d.chose)
      .map((d) => ({ chose: str(d.chose), instead: str(d.instead), why: str(d.why) })),
    asks: tidyAsks(r.asks),
    steps: list(r.steps)
      .filter((s) => s && s.title)
      .slice(0, 80)
      .map((s) => ({
        id: id(),
        title: str(s.title, 200),
        files: list(s.files).map((f) => str(f, 300).replace(/^\.\//, '')),
        done: false,
      })),
  };
}

/* Lines from Claude or Codex -> the new plan. told: the plan as they last saw it. sure: they know exactly what it is now */
export function rewrite(plan, text, told) {
  const r = plans.read(text);
  const now = plan ? plans.full(plan) : plans.EMPTY();
  if (r.version == null && plan?.steps.length) r.change = true;
  let doc;
  let odd;
  let sure;
  if (r.change) {
    const a = plans.apply(now, r, told && plans.idsOf(told));
    ({ doc, odd } = a);
    sure = !a.renamed;
    if (!r.lines.length) return null;
  } else {
    const a = plans.apply(plans.EMPTY(), r);
    const next = plans.flat(a.doc);
    odd = a.odd;
    if (!next.steps.length) return null;
    let steps = carry(plan?.steps || [], next.steps, false);
    const lost = new Set(steps.slice(0, steps.length - next.steps.length));
    sure = !a.renamed && !lost.size;
    if (lost.size) {
      const ids = plans.idsOf(a.doc);
      const moved = plans.rename(plans.full({ steps: [...lost] }), ids);
      steps = [
        ...plans.flat(moved.doc).steps.map((s, i) => ({ ...s, design: [...lost][i].design })),
        ...next.steps,
      ];
    }
    doc = plans.full({ ...next, goal: next.goal || plan?.goal || '', steps });
  }
  const back = plans.flat(doc);
  const was = new Map((plan?.steps || []).map((s) => [s.id, s]));
  for (const s of back.steps) {
    const o = was.get(s.id);
    if (o?.design && r.change) s.design = o.design;
  }
  return {
    ...back,
    notes: plan?.notes,
    odd: plan?.odd,
    until: back.steps.some((s) => s.id === plan?.until) ? plan.until : null,
    sure,
    bad: odd.length,
    diff: plans.diff(now, doc),
  };
}
