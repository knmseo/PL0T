/* What you do with the plan of a chat: build it step by step, change it, take one from Prep, or take a turn back. */
import * as plans from '../../shared/plan.js';
import { MOST } from '../config.js';
import * as snaps from '../git/snapshots.js';
import { nameOf, notesWith, planBy } from '../prep/plans.js';
import { id, list, str } from '../shared/values.js';
import { say } from './chat.js';
import { MORE, drawnIn, notesText } from './messages.js';
import { readPlans } from './plan-store.js';
import { rewrite } from './reply.js';

/* The chat with this plan, or what to answer when nothing can be done with it */
function planOf(agent, cid) {
  const c = agent.data.chats.find((x) => x.id === cid);
  if (!c?.plan) return { no: { empty: true } };
  return c.trouble ? { no: { trouble: c.trouble } } : { c };
}

/* What keeps the next step from starting: an error, a question, a blocked command, or a step that wasn't reported as finished */
function whyStop(t, step) {
  if (t.error) return 'error';
  if (t.report?.asks.length) return 'asks';
  if (t.denied?.length) return 'blocked';
  return step && !step.done ? 'unsure' : null;
}

/* Builds from the next unfinished step up to and including the chosen one: one run per step, so each can be checked and undone.
   Stops early on an error, a question, a blocked command, or a step Claude doesn't report as finished. */
export async function buildPlan(agent, { chat: cid, until, options }) {
  const { c, no } = planOf(agent, cid);
  if (no) return no;
  if (agent.busy) return { busy: true };
  const last = c.plan.steps.findIndex((s) => s.id === until);
  const run = {};
  if (last < 0 || c.plan.steps.slice(0, last + 1).every((s) => s.done)) return { empty: true };
  c.plan.until = until;
  delete c.paused;
  c.building = run;
  let why = null;
  while (c.building === run) {
    const end = c.plan.steps.findIndex((s) => s.id === (c.plan.until || until));
    const n = c.plan.steps.findIndex((s) => !s.done);
    if (n < 0 || end < 0 || n > end) break;
    const s = c.plan.steps[n];
    const { turn: t } = await say(
      agent,
      { chat: cid, mode: 'code', text: `Build step ${n + 1}: ${s.title}`, options },
      { n: n + 1, of: end + 1, id: s.id },
    );
    if (!t || !c.plan) {
      why = 'error';
      break;
    }
    why = whyStop(
      t,
      c.plan.steps.find((x) => x.id === s.id),
    );
    if (why) break;
  }
  if (c.building === run) delete c.building;
  if (why) c.paused = why;
  agent.tell('chat', c);
  return { chat: c.id, why };
}

/* Your own changes. The actions of a step stay as they are: only its line, its order and its ticks are edited here. */
export function setPlan(agent, cid, plan) {
  const c = agent.data.chats.find((x) => x.id === cid);
  if (!c || !c.plan || c.trouble) return;
  readPlans(agent);
  if (!c.plan) return;
  const was = new Map(c.plan.steps.map((s) => [s.id, s]));
  const had = new Set(c.plan.steps.flatMap((s) => (s.blocks || []).map((b) => b.id)));
  c.plan.goal = str(plan.goal, plans.LIMIT.goal) || c.plan.goal;
  c.plan.steps = list(plan.steps)
    .slice(0, 200)
    .map((s) => {
      const o = was.get(s.id);
      const blocks = o?.blocks || [];
      return plans.sum({
        id: str(s.id, 20) || id(),
        title: str(s.title, plans.LIMIT.title),
        blocks,
        ...(blocks.length
          ? { touch: o.touch }
          : { files: list(s.files).map((f) => str(f, plans.LIMIT.target)) }),
        done: !!s.done,
        ...Object.fromEntries(MORE.filter((k) => s[k]).map((k) => [k, str(s[k], plans.LIMIT.detail)])),
        ...(s.design
          ? {
              design: {
                screen: str(s.design.screen, 20),
                version: str(s.design.version, 10),
                name: str(s.design.name, 60),
              },
            }
          : {}),
      });
    });
  const now = new Set(c.plan.steps.flatMap((s) => s.blocks.map((b) => b.id)));
  const gone = (x) => had.has(x) && !now.has(x);
  c.plan.wires = list(c.plan.wires).filter((x) => !gone(x[0]) && !gone(x[1]));
  c.plan.passes = list(c.plan.passes).filter((x) => !gone(x[0]) && !gone(x[2]));
  c.plan.until = c.plan.steps.some((s) => s.id === plan.until) ? plan.until : null;
  delete c.paused;
  agent.tell('chat', c);
}

/* Your changes in the blueprint. They are the same lines Claude writes: a change, or the whole plan as it was, to take one back (was: what the plan has to be right now for that). */
export function editPlan(agent, { chat: cid, text, was }) {
  const { c, no } = planOf(agent, cid);
  if (no) return no;
  if (c.building || c.turns.some((t) => t.running && t.mode === 'code')) return { busy: true };
  readPlans(agent);
  if (!c.plan) return { empty: true };
  const say = () => plans.write(plans.full(c.plan), { done: true });
  const before = say();
  text = str(text, MOST.plan);
  if (was != null) {
    if (was !== before) return { moved: true };
    const p = plans.parse(text);
    const old = new Map(c.plan.steps.map((s) => [s.id, s]));
    const drawn = agent.kept.get(c.id) || {};
    if (p.version !== 1) return { empty: true };
    const { notes, odd, until } = c.plan;
    c.plan = { ...plans.flat(p.doc), notes, odd, until };
    for (const s of c.plan.steps) {
      const d = old.get(s.id)?.design || drawn[s.id];
      if (d) s.design = d;
    }
  } else {
    const p = rewrite(c.plan, 'change\n' + text);
    if (!p || p.bad) return { empty: true };
    const { sure, bad, diff, ...plan } = p;
    agent.kept.set(c.id, {
      ...agent.kept.get(c.id),
      ...drawnIn(c.plan),
    });
    c.plan = plan;
  }
  if (!c.plan.steps.some((s) => s.id === c.plan.until)) c.plan.until = null;
  delete c.paused;
  agent.tell('chat', c);
  return { ok: true, before, now: say() };
}

/* A plan from Prep becomes a chat here, whole or only some of its parts. Taking it again later keeps what is finished. */
export function takePlan(agent, prep, { plan: of, parts, chat: cid }) {
  const x = planBy(prep, of);
  if (!x) return { empty: true };
  const { plan } = x;
  const from = plan.parts.filter((y) => !list(parts).length || parts.includes(y.id));
  if (!from.some((y) => y.steps.length)) return { empty: true };
  let c = cid && agent.data.chats.find((x) => x.id === cid);
  if (c && (c.building || c.turns.some((t) => t.running))) return { busy: true };
  if (!c) c = agent.chat(null);
  if (c.trouble) return { trouble: c.trouble };
  const was = c.plan?.steps || [];
  const part = plans.flat({ goal: '', parts: structuredClone(from), wires: [], passes: [] }).steps;
  const same = (o, s) =>
    o.id === s.id &&
    c.from?.prep === prep.id &&
    (c.from.plan || prep.plans[0]?.id) === x.id &&
    (!c.from.ids || c.from.ids.includes(o.id)); // both sides number their steps s1, s2, so the same id isn't enough
  for (const s of part) {
    const o = was.find((x) => same(x, s));
    s.done = !!o?.done;
    if (o?.design) s.design = o.design;
  }
  const ids = plans.idsOf(plans.full({ steps: part }));
  const left = was.filter((o) => o.done && !part.some((s) => same(o, s)));
  const kept = left.length ? plans.flat(plans.rename(plans.full({ steps: left }), ids).doc).steps : [];
  const acts = new Set(from.flatMap((x) => x.steps.flatMap((s) => list(s.blocks).map((b) => b.id))));
  const notes = notesWith(prep, x);
  c.plan = {
    goal: plan.goal || nameOf(prep, x),
    steps: [...kept, ...part],
    wires: list(plan.wires).filter((y) => acts.has(y[0]) && acts.has(y[1])),
    passes: list(plan.passes).filter((y) => acts.has(y[0]) && acts.has(y[2])),
    notes: notes.map((n) => ({ id: n.id, kind: n.kind, text: n.text })),
    odd: c.plan?.odd,
    until: null,
  };
  c.title = c.plan.goal;
  delete c.paused;
  c.active = Date.now();
  c.from = {
    prep: prep.id,
    plan: x.id,
    ids: part.map((s) => s.id),
    title: nameOf(prep, x),
    v: x.log.at(-1)?.v || 0,
    parts: list(parts),
    notes: notesText(notes),
  };
  agent.tell('chat', c);
  return { chat: c.id };
}

export async function undoTurn(agent, cid, tid) {
  const c = agent.data.chats.find((x) => x.id === cid);
  const t = c?.turns.find((x) => x.id === tid);
  if (!t?.undo || (agent.live.size && c.turns.some((x) => x.running))) return null;
  const r = await snaps.undo(agent.root, t.undo.before, t.undo.after);
  if (r.done.length || !r.kept.length) {
    t.undone = r;
    if (!r.kept.length) delete t.undo;
  }
  agent.tell('chat', c);
  return r;
}

export function dropChat(agent, cid) {
  const c = agent.data.chats.find((x) => x.id === cid);
  if (!c) return;
  for (const t of c.turns) agent.stop(t.id);
  if (c.file) agent.files?.drop(c.file);
  agent.data.chats = agent.data.chats.filter((x) => x !== c);
  agent.send({ type: 'gone', gone: cid });
  agent.save();
}
