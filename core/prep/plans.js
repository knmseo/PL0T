/* The plans of a project in Prep. There can be several, and each belongs to the line or the region it was made for: the rest never hears of it.
   Where a plan belongs is kept on a question (plan: from here on, this one) or on a region (plan: every line in it). A new line starts without one. */
import { EMPTY, stepsOf } from '../../shared/plan.js';
import { str } from '../shared/values.js';
import { id } from './prep.js';

export const newPlan = (more) => ({ id: id(), name: '', at: Date.now(), plan: EMPTY(), log: [], ...more });

/** The plan with this id, or the first one when no id was given. */
export const planBy = (p, pid) => (pid ? p.plans.find((x) => x.id === pid) : p.plans[0]) || null;

/** The plan a question knows: the nearest one above it on its line, or the one of its region. line: from the first question down to this one */
export function planOn(p, line) {
  const own = line.findLast((t) => t.plan && planBy(p, t.plan));
  const region = p.regions.find((r) => r.id === line[0].region);
  return planBy(p, own?.plan || region?.plan || 'none');
}

/* With one plan the project's own name says enough */
export const nameOf = (p, x) =>
  x.name || (p.plans.length > 1 && x.plan.goal) || p.title || x.plan.goal || 'Plan';

/** The notes that go along with a plan into Dev: those for everyone, and those of the lines and the region that know it. */
export function notesWith(p, x) {
  const top = (t) => {
    const up = t.from && p.turns.find((y) => y.id === t.from);
    return up ? top(up) : t;
  };
  const with1 = p.turns.filter((t) => t.plan === x.id).map(top);
  const regions = new Set([
    ...p.regions.filter((r) => r.plan === x.id).map((r) => r.id),
    ...with1.map((t) => t.region).filter(Boolean),
  ]);
  const roots = new Set([
    ...with1.map((t) => t.id),
    ...p.turns.filter((t) => !t.from && regions.has(t.region)).map((t) => t.id),
  ]);
  return p.notes.filter((n) => (n.line ? roots.has(n.line) : !n.region || regions.has(n.region)));
}

export function renamePlan(preps, { prep, of, name }) {
  const p = preps.get(prep);
  const x = p && planBy(p, of);
  name = str(name, 120).trim();
  if (!x || !name) return;
  x.name = name;
  preps.tell(p);
}

/* Its questions stay. Plans that are in Dev already stay there too. */
export function dropPlan(preps, { prep, of }) {
  const p = preps.get(prep);
  const x = p?.plans.find((y) => y.id === of);
  if (!x) return;
  if (x.file) preps.files?.drop(x.file);
  p.plans = p.plans.filter((y) => y !== x);
  for (const y of [...p.turns, ...p.regions]) if (y.plan === of) delete y.plan;
  for (const t of p.turns) if (t.of === of) delete t.v;
  preps.tell(p);
}

/* From this question on, the line knows this plan, or none of its own */
export function knowPlan(preps, { prep, turn, region, of }) {
  const p = preps.get(prep);
  const at = region ? p?.regions.find((r) => r.id === region) : p?.turns.find((t) => t.id === turn);
  if (!at) return;
  if (of && planBy(p, of)) at.plan = of;
  else delete at.plan;
  preps.tell(p);
}

/* Until 1.12 a project had one plan that every line knew. It becomes the first of its plans, and the lines there were go on knowing it. */
export function oneToMany(p) {
  if (p.plans) return;
  const { plan, log = [], file, trouble, unsaved, odd } = p;
  p.plans = [];
  if (log.length || file || (plan && stepsOf(plan).length)) {
    const x = newPlan({ at: p.at, plan: plan || EMPTY(), log, ...(file ? { file } : {}) });
    Object.assign(x, trouble && { trouble }, unsaved && { unsaved }, odd && { odd });
    p.plans.push(x);
    for (const t of p.turns) {
      if (!t.from) t.plan = x.id;
      if (t.v) t.of = x.id;
      if (t.seen?.v) t.seen.p = x.id;
    }
  }
  for (const k of ['plan', 'log', 'file', 'trouble', 'unsaved', 'odd']) delete p[k];
}
