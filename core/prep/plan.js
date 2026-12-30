/* Changes to the plan and the notes, whoever makes them. Each change of the plan is a version. */
import {
  EMPTY,
  KINDS,
  LIMIT,
  apply,
  check,
  diff,
  found,
  idsOf,
  merge,
  nextId,
  parse,
  read,
  rename,
  stepsOf,
  sum,
  write,
} from '../../shared/plan.js';
import { MOST } from '../config.js';
import { list, str } from '../shared/values.js';
import { readFiles } from './files.js';
import { id } from './prep.js';
import { kindOf } from './regions.js';

/* Your plan from the page, or one in the older shape, in the shape kept here. An id is only trusted when the plan already has it. */
export function tidyPlan(x, was = EMPTY()) {
  const known = idsOf(was);
  const used = new Set();
  const keep = (v, letter) => {
    v = str(v, 20);
    if (!known.has(v) || used.has(v)) v = nextId([...known, ...used], letter);
    used.add(v);
    return v;
  };
  const act = (b) => ({
    id: keep(b.id, 'a'),
    kind: Object.hasOwn(KINDS, b.kind) ? b.kind : 'edit',
    target: str(b.target, LIMIT.target),
    ...(b.fn ? { fn: str(b.fn, LIMIT.fn) } : {}),
    ...(b.out ? { out: str(b.out, LIMIT.out) } : {}),
    role: str(b.role, LIMIT.role),
    why: str(b.why, LIMIT.why),
  });
  const plan = {
    goal: str(x?.goal, LIMIT.goal) || was.goal,
    parts: list(x?.parts)
      .filter((p) => p && (p.title || list(p.steps).length))
      .slice(0, 30)
      .map((p) => ({
        id: keep(p.id, 'p'),
        title: str(p.title, LIMIT.part) || 'Part',
        steps: list(p.steps)
          .filter((s) => s && s.title)
          .slice(0, 40)
          .map((s) =>
            sum({
              id: keep(s.id, 's'),
              title: str(s.title, LIMIT.title),
              detail: str(s.detail, LIMIT.detail),
              check: str(s.check, LIMIT.check),
              files: list(s.files),
              ...(s.touch ? { touch: s.touch } : {}),
              blocks: list(s.blocks)
                .filter((b) => b && b.target)
                .slice(0, 60)
                .map(act),
            }),
          ),
      })),
  };
  const now = idsOf(plan);
  const stays = (k, a, b) =>
    list(x?.[k] || was[k])
      .filter((w) => Array.isArray(w) && now.has(w[a]) && now.has(w[b]))
      .map((w) => w.map((y) => str(y, 80)));
  return { ...plan, wires: stays('wires', 0, 1), passes: stays('passes', 0, 2) };
}

/* In Prep every step sits in a part */
export const housed = (doc) => {
  for (const p of doc.parts)
    if (!p.id) {
      p.id = nextId(idsOf(doc), 'p');
      p.title ||= doc.parts.length > 1 ? 'Start' : 'Plan';
    }
  return doc;
};

/* Lines from an answer -> the new plan. base: the plan when it started. sure: the agent knows exactly what the plan is now, ids too */
export function rewrite(base, now, text) {
  const r = read(text);
  const seen = write(base) === write(now);
  if (r.version == null && stepsOf(base).length) r.change = true;
  if (!r.lines.length) return null;
  if (r.change) {
    const a = apply(now, r, idsOf(base));
    const loose = a.doc.parts.some((p) => !p.id);
    return { plan: housed(a.doc), bad: a.odd.length, sure: seen && !a.renamed && !loose };
  }
  const a = apply(EMPTY(), r);
  if (!stepsOf(a.doc).length) return null;
  const loose = a.doc.parts.some((p) => !p.id);
  const mine = idsOf(base);
  const taken = new Set([...idsOf(now)].filter((x) => !mine.has(x)));
  const n = rename(housed(a.doc), taken);
  return {
    plan: merge(base, now, n.doc),
    bad: a.odd.length,
    sure: seen && !a.renamed && !n.renamed && !loose,
  };
}

export const planText = (p) => (!p.parts.length && !p.goal ? '(empty)' : '```plan\n' + write(p) + '```');

/* A new version of the plan. Your own small edits in a row count as one. */
export function commitPlan(preps, p, plan, { by, message, turn = null, alone = false }) {
  const d = diff(p.plan, plan);
  if (!d.length) return null;
  const last = p.log[p.log.length - 1];
  if (
    by === 'you' &&
    !alone &&
    last?.by === 'you' &&
    !last.back &&
    Date.now() - last.at < 120000 &&
    !p.turns.some((t) => t.seen?.v >= last.v)
  ) {
    Object.assign(last, { plan, at: Date.now() });
    p.plan = plan;
    return last;
  }
  const one = d.length === 1 && d[0];
  const auto = one
    ? `${{ '+': 'Add', '-': 'Remove', '~': 'Change' }[one.k]} ${one.t || 'the order'}`
    : ['+', '-', '~']
        .map((k) => [k, d.filter((x) => x.k === k).length])
        .filter((x) => x[1])
        .map(([k, n]) => `${{ '+': 'Add', '-': 'Remove', '~': 'Change' }[k]} ${n}`)
        .join(', ');
  const v = {
    v: (last?.v || 0) + 1,
    at: Date.now(),
    by,
    turn,
    message: str(message, 160).trim() || auto,
    plan,
  };
  p.log.push(v);
  if (p.log.length > MOST.versions) p.log.shift();
  p.plan = plan;
  if (!p.title && plan.goal) p.title = plan.goal.slice(0, 80);
  return v;
}

export function editPlan(preps, { prep, plan }) {
  readFiles(preps);
  const p = preps.get(prep);
  if (!p || p.trouble) return;
  commitPlan(preps, p, tidyPlan(plan, p.plan), { by: 'you' });
  preps.tell(p);
}

/* Your changes in the blueprint, as lines. was: see editPlan() in core/agent/building.js */
export function editLines(preps, { prep, text, was }) {
  readFiles(preps);
  const p = preps.get(prep);
  if (!p) return { empty: true };
  if (p.trouble) return { trouble: p.trouble };
  const before = write(p.plan);
  let plan;
  text = str(text, MOST.plan);
  if (was != null) {
    if (was !== before) return { moved: true };
    const a = parse(text);
    if (a.version !== 1) return { empty: true };
    plan = housed(a.doc);
  } else {
    const made = rewrite(p.plan, p.plan, 'change\n' + text);
    if (!made || made.bad) return { empty: true };
    plan = made.plan;
  }
  commitPlan(preps, p, plan, { by: 'you' });
  preps.tell(p);
  return { ok: true, before, now: write(p.plan) };
}

export function goBack(preps, { prep, v }) {
  const p = preps.get(prep);
  const x = p?.log.find((y) => y.v === v);
  if (!x) return;
  const made = commitPlan(preps, p, structuredClone(x.plan), {
    by: 'you',
    message: `Go back to version ${v}`,
    alone: true,
  });
  if (made) made.back = true;
  preps.tell(p);
}

export function changeNote(preps, { prep, id: nid, text, kind, region, line, drop }) {
  const p = preps.get(prep);
  if (!p) return;
  const n = p.notes.find((x) => x.id === nid);
  text = str(text, LIMIT.note).trim();
  if (drop) {
    if (n) {
      p.notes = p.notes.filter((x) => x !== n);
      (p.gone ||= []).push({ id: n.id, text: n.text, at: Date.now() });
      p.gone = p.gone.slice(-60);
    }
  } else if (n) {
    if (text) n.text = text;
    if (kind) n.kind = kindOf(kind);
    n.at = Date.now();
  } else if (text)
    p.notes.push({
      id: id(2),
      text,
      kind: kindOf(kind),
      by: 'you',
      at: Date.now(),
      ...(p.turns.some((t) => t.id === line && !t.from)
        ? { line }
        : p.regions.some((r) => r.id === region)
          ? { region }
          : {}),
    });
  preps.tell(p);
}

/* What this line hasn't heard yet: the plan if it changed, new notes, and what was said on the line since this agent last spoke on it */
export function problemsOf(preps, p, was, text) {
  return found(p.plan, check(p.plan, { odd: p.odd || [] }), was || '', text);
}
