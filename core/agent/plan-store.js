/* Plans as files in the project: .pl0t/plans, one for each. They travel with git, so teammates and other tools can change them too. */
import fs from 'fs';
import path from 'path';
import * as plans from '../../shared/plan.js';
import { REMIND_EVERY } from '../config.js';
import { id, mark } from '../shared/values.js';
import { SLOT, drawnIn } from './messages.js';
import { PlanFiles } from './plan-files.js';

// ---------- plans as files in the project: .pl0t/plans, one for each ----------
/* Plans that couldn't be saved last time get another try. Files without a chat, such as a teammate's, get one here. */
export function keepPlans(agent) {
  agent.files = new PlanFiles(path.join(agent.root, '.pl0t', 'plans'), agent.root);
  const loose = agent.data.chats.filter((c) => c.plan && !c.file);
  readPlans(agent, true);
  for (const c of loose) keepPlan(agent, c);
  agent.save();
}

export function readPlans(agent, quiet = false) {
  if (!agent.files) return;
  const names = agent.files.names();
  const tell = (c) => {
    if (!quiet) agent.send({ type: 'chat', chat: c, quiet: true });
  };
  for (const c of [...agent.data.chats])
    if (c.file && !(c.unsaved && c.plan)) readPlan(agent, c, quiet, tell); // what couldn't be written yet is newer than the file
  for (const n of names)
    if (!agent.data.chats.some((c) => c.file && agent.files.has([n], c.file))) chatForFile(agent, n, tell);
  agent.save();
}

/* The file of a chat that has one: the same as before, broken, gone, or changed */
function readPlan(agent, c, quiet, tell) {
  const p = agent.files.look(c.file, quiet);
  if (p?.same || p?.trouble) {
    if ((c.trouble || undefined) === p.trouble) return;
    if (p.trouble) c.trouble = p.trouble;
    else delete c.trouble;
    return tell(c);
  }
  delete c.trouble;
  if (!p) return planGone(agent, c, quiet, tell);
  planToChat(agent, c, p);
  tell(c);
}

/* For example on another branch. A chat that was only there for the plan goes too. */
function planGone(agent, c, quiet, tell) {
  if (!c.plan || c.building || c.turns.some((t) => t.running)) return;
  agent.files.was.delete(c.file);
  if (c.turns.length) {
    c.plan = null;
    return tell(c);
  }
  agent.data.chats = agent.data.chats.filter((x) => x !== c);
  if (!quiet) agent.send({ type: 'gone', gone: c.id });
}

/* A plan without a chat, such as a teammate's, gets one */
function chatForFile(agent, n, tell) {
  const p = agent.files.look(n, true);
  if (!p || p.trouble) return;
  let at = Date.now();
  try {
    at = fs.statSync(agent.files.at(n)).mtimeMs;
  } catch {
    /* now */
  }
  const c = {
    id: id(),
    title: p.doc.goal,
    at,
    active: at,
    session: null,
    plan: null,
    file: n,
    found: true,
    turns: [],
  };
  planToChat(agent, c, p);
  agent.data.chats.push(c);
  tell(c);
}

/* What the file says becomes the plan. Mockups and the step to stop after are yours alone, so they aren't in the file. */
function planToChat(agent, c, p) {
  const until = c.plan?.until;
  c.plan = { ...plans.flat(p.doc), notes: p.notes, odd: p.odd, until: null };
  for (const s of c.plan.steps) if (c.drawn?.[s.id]) s.design = c.drawn[s.id];
  if (c.plan.steps.some((s) => s.id === until)) c.plan.until = until;
  c.flags = flagsNow(agent, c);
}

export function keepPlan(agent, c) {
  if (!c.plan) return;
  const drawn = drawnIn(c.plan);
  if (Object.keys(drawn).length) c.drawn = drawn;
  else delete c.drawn;
  c.flags = flagsNow(agent, c);
  if (!agent.files || c.trouble) return;
  const name = c.file || agent.files.name(c.plan.goal);
  const r = agent.files.save(name, plans.full(c.plan), { notes: c.plan.notes || [], odd: c.plan.odd || [] });
  if (r.trouble) c.trouble = r.trouble;
  if (r.joined) planToChat(agent, c, r.joined);
  if (r.failed) c.unsaved = String(r.failed);
  else {
    c.file = name;
    delete c.unsaved;
  }
}

function flagsNow(agent, c) {
  const is = (f) => {
    const full = path.resolve(agent.root, f);
    return !path.relative(agent.root, full).startsWith('..') && fs.existsSync(full);
  };
  return plans.check(plans.full(c.plan), {
    is,
    tried: new Set(c.turns.map((t) => t.step?.id).filter(Boolean)),
    odd: c.plan.odd || [],
  });
}

/* A file came or went, so a step that pointed at it may be right or wrong now */
export function recheckPlans(agent) {
  for (const c of agent.data.chats)
    if (c.plan && !c.turns.some((t) => t.running)) {
      const now = flagsNow(agent, c);
      if (JSON.stringify(now) !== JSON.stringify(c.flags)) {
        c.flags = now;
        agent.send({ type: 'chat', chat: c, quiet: true });
      }
    }
}

/* The plan goes along when this conversation doesn't know it, when it changed since, and now and then because long conversations get shortened.
   Otherwise only what is built already, in one line. */
export function planFor(agent, c, me, mode, said) {
  if (!c.plan) return '';
  const text = plans.write(plans.full(c.plan));
  const h = mark(text);
  const k = c[SLOT[me]] && c.knows?.[me];
  const again = !k || k.h !== h || k.n >= REMIND_EVERY;
  const done = c.plan.steps.filter((s) => s.done).map((s) => s.id);
  const odd =
    mode === 'plan'
      ? plans.found(plans.full(c.plan), flagsNow(agent, c), again ? '' : k.odd || '', said)
      : { now: k?.odd || '', say: '' };
  agent.sent.set(c.id, { me, h, n: again ? 1 : k.n + 1, doc: plans.full(c.plan), odd: odd.now });
  return `${again ? `${k ? 'The plan has changed. It is now' : 'The plan'} (the user may have edited it):\n\`\`\`plan\n${text}\`\`\`\n` : ''}${done.length ? `Built already: ${done.join(', ')}\n` : ''}${again || done.length ? '\n' : ''}${odd.say}`;
}
