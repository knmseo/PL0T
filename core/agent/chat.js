/* One message in Chat, from what you typed to what came of it. Also drawing a mockup. */
import * as plans from '../../shared/plan.js';
import { MOST } from '../config.js';
import * as snaps from '../git/snapshots.js';
import { apply, pageIn } from '../preview/design.js';
import { id, list, mark, str } from '../shared/values.js';
import { engineOf } from './agent.js';
import { filesOf, tidyRefs } from './attach.js';
import * as claude from './claude.js';
import { SLOT, carry, missed, missedTurns, notesText, refsText, titleFrom } from './messages.js';
import { planFor, readPlans } from './plan-store.js';
import { rewrite, split, tidy } from './reply.js';
import { progress } from './run-agent.js';

/* The parts of an answer that every mode keeps the same way */
const outcome = (t, r, full, report) => ({
  running: false,
  doing: null,
  took: Date.now() - t.at,
  full,
  report,
  error: r.error,
  detail: r.detail,
  denied: r.denied,
  cost: r.cost,
  tokens: r.tokens,
});

function newTurn(agent, c, { mode, text, refs, options }, more) {
  const t = {
    id: id(),
    mode,
    text,
    refs: tidyRefs(agent, refs).slice(0, MOST.refs),
    at: Date.now(),
    running: true,
    doing: null,
    engine: engineOf(options),
    ...more,
  };
  c.turns.push(t);
  c.active = Date.now();
  if (!c.title) c.title = titleFrom(text);
  return t;
}

/* One thing at a time, and not while git changes files or the plan's file is broken */
function whyNot(agent, cid, mode, step) {
  const { chats } = agent.data;
  if (chats.some((c) => c.turns.some((t) => t.running) || (c.building && !step))) return { busy: true };
  if (mode === 'code' && agent.hold?.()) return { busy: true };
  const trouble = chats.find((x) => x.id === cid)?.trouble;
  return trouble ? { trouble } : null;
}

/* step: when a plan is being built, which step this message is for */
export async function say(agent, { chat: cid, mode, text, refs, allow, options, issue }, step = null) {
  mode = mode === 'plan' ? 'plan' : 'code';
  const no = whyNot(agent, cid, mode, step);
  if (no) return no;
  const c = agent.chat(cid);
  text = str(text, MOST.message).trim();
  if (!text) return { empty: true };
  const t = newTurn(agent, c, { mode, text, refs, options }, step ? { step } : {});
  if (!step) delete c.paused;
  if (Number.isInteger(issue?.n)) c.issue = { n: issue.n, title: str(issue.title, 200) };
  agent.tell('chat', c);

  const body = messageFor(agent, c, refsText(refs) + text, step);
  const before = mode === 'code' ? await snaps.snap(agent.root) : null;
  const r = await send(agent, c, t, body, { allow, options });
  const s = split(r.text);
  const rep = tidy(s.report);
  Object.assign(t, outcome(t, r, s.text, rep));
  const sent = remember(agent, c, t.engine, r);
  if (mode === 'code') {
    await keepChanges(agent, t, before, r.touched);
    if (c.plan) markSteps(c.plan, t, rep?.finished || []);
  } else if (s.plan && !r.error) {
    readPlans(agent);
    t.report ||= tidy({});
    takeLines(c, t, s.plan, sent);
  } else if (rep?.steps.length) takeSteps(c, t, rep);
  c.active = Date.now();
  agent.tell('chat', c);
  if (t.files?.length) agent.send({ type: 'git' }); // which files belong to this turn is only known now
  return { chat: c.id, turn: t };
}

/* What you typed, and when a step is being built, what the plan says about it */
function messageFor(agent, c, text, step) {
  const now = step && c.plan?.steps[step.n - 1];
  if (!now) return text;
  if (now.blocks?.length || now.detail || now.check)
    text += `\n\nThis step:\n${plans.stepText(plans.full({ steps: [now] }).parts[0].steps[0])}`;
  if (now.design && agent.design) text += agent.design.brief(now.design);
  return text;
}

/* Hands it to Claude or Codex, along with what they don't know yet. allow: the turn whose commands you said yes to */
async function send(agent, c, t, body, { allow, options }) {
  const me = t.engine;
  const slot = SLOT[me]; // where this chat keeps the conversation with this one
  const allowed = list(c.turns.find((x) => x.id === allow)?.denied).map(({ tool, command }) => ({
    tool,
    command,
  }));
  const notes = c.plan?.notes?.length ? notesText(c.plan.notes) : c.from?.notes;
  /* The first message brings what was decided in Prep */
  const full = () =>
    (!c[slot] && notes
      ? `This plan was prepared earlier. What was decided and learned then:\n${notes}\n\n`
      : '') +
    missed(c, me, t) +
    planFor(agent, c, me, t.mode, body) +
    body;
  const on = progress(t, () => agent.send({ type: 'doing', turn: t.id, doing: t.doing }));
  const files = () => filesOf([...missedTurns(c, me, t), t]);
  const go = () =>
    agent.run(t.id, t.mode, full(), { session: c[slot], allow: allowed, options, files: files() }, on);
  let r = await go();
  if (r.error === 'lost' && c[slot]) {
    c[slot] = null; // it no longer has this conversation, so it's told again
    r = await go();
  }
  if (r.session && r.error !== 'signin' && r.error !== 'missing') c[slot] = r.session;
  return r;
}

/* What it now knows of the plan: what was sent along, unless something went wrong. -> what was sent */
function remember(agent, c, me, r) {
  const sent = agent.sent.get(c.id);
  agent.sent.delete(c.id);
  if (sent && r.error) delete c.knows?.[me];
  else if (sent) (c.knows ||= {})[me] = { h: sent.h, n: sent.n, odd: sent.odd };
  return sent;
}

/* Which files changed, and how to take that back */
async function keepChanges(agent, t, before, touched) {
  if (!before) {
    t.files = [...new Set(touched)].map((p) => ({ path: p, how: 'changed' }));
    return;
  }
  const after = await snaps.snap(agent.root);
  t.files = await snaps.changes(agent.root, before, after);
  if (t.files.length) t.undo = { before, after };
}

/* Ticks off what is finished, and flags files that no step mentions */
function markSteps(plan, t, finished) {
  for (const n of finished) {
    const x = plan.steps.find((y) => y.id === n) || (/^\d+$/.test(n) && plan.steps[n - 1]);
    if (x) x.done = true;
  }
  const expected = plan.steps.flatMap((x) => x.files.map((f) => f.replace(/^\+\s*/, '')));
  if (!expected.length) return;
  for (const f of t.files)
    if (!expected.some((e) => e === f.path || (e.endsWith('/') && f.path.startsWith(e)))) f.off = true;
}

/* The answer holds a plan, or lines that change it. sent: the plan as it was when it was asked */
function takeLines(c, t, lines, sent) {
  const same = sent && c.plan && mark(plans.write(plans.full(c.plan))) === sent.h;
  const p = rewrite(c.plan, lines, sent?.doc);
  if (!p) {
    t.odd = 1; // it wrote these lines itself, so it needn't be told
    return;
  }
  const { sure, bad, diff, ...plan } = p;
  if (!plan.goal) plan.goal = t.text.slice(0, 200);
  c.plan = plan;
  t.report.steps = plan.steps.map((x) => ({ title: x.title, files: x.files }));
  if (sent && diff.length) t.diff = diff;
  if (bad) t.odd = bad;
  t.plan = plans.write(plans.full(plan));
  if (sure && (same || !sent))
    (c.knows ||= {})[t.engine] = { h: mark(t.plan), n: sent?.n || 1, odd: sent?.odd || '' };
}

/* The older shape: a list of steps in the report */
function takeSteps(c, t, rep) {
  c.plan = {
    goal: rep.goal || c.plan?.goal || t.text.slice(0, 200),
    steps: carry(c.plan?.steps || [], rep.steps),
    notes: c.plan?.notes,
    until: null,
  };
}

/* Draws or changes one screen. It doesn't join the chat's own conversation: a page is long, and everything it needs comes along each time. */
export async function drawScreen(agent, { chat: cid, text, refs, options, screen, version, fresh }) {
  text = str(text, MOST.message).trim();
  if (!text || !agent.design) return { empty: true };
  await agent.design.open();
  if (agent.busy) return { busy: true };
  const c = agent.chat(cid);
  const b = agent.design.begin({ screen, version, fresh, text, chat: c.id });
  const design = { screen: b.s.id, name: b.s.name, from: b.from?.id || null, fresh: b.fresh };
  const t = newTurn(agent, c, { mode: 'design', text, refs, options }, { design });
  agent.tell('chat', c);
  const on = progress(t, () => agent.send({ type: 'doing', turn: t.id, doing: t.doing }));
  const { r, html, words, report } = await drawPage(
    (prompt) => agent.run(t.id, 'design', prompt, { options, files: filesOf([t]) }, on),
    { b, plan: planInShort(c.plan), body: refsText(refs) + text, again: () => on({ k: 'draw', t: '' }) },
  );
  const v = agent.design.done(b, r.error ? null : html, { name: report?.title, ask: text });
  if (r.error && !b.s.versions.length) agent.design.drop({ screen: b.s.id }); // nothing came of it
  Object.assign(t, outcome(t, { ...r, denied: [] }, words, tidy(report)));
  t.design = { ...t.design, name: b.s.name, version: v?.id || null };
  c.active = Date.now();
  agent.tell('chat', c);
  return { chat: c.id, turn: t, screen: b.s.id };
}

const planInShort = (plan) =>
  plan
    ? `The plan this belongs to: ${plan.goal}\n${plan.steps
        .slice(0, 20)
        .map((s, i) => `${i + 1}. ${s.title}`)
        .join('\n')}\n\n`
    : '';

/* Asks for a page, or for edits to the page there is. Edits that don't fit are asked for again, as a whole page. */
async function drawPage(run, { b, plan, body, again }) {
  let r = await run(plan + b.prompt + body);
  const { report } = split(r.text);
  let got = pageIn(split(r.text).text);
  if (!got.html && !got.edits && !got.cut) {
    const all = pageIn(split(r.all).text); // it may have said something after the page
    if (all.html || all.edits) got = { ...all, text: got.text };
  }
  let html = got.html || (got.edits && b.html ? apply(b.html, got.edits) : null);
  if (!html && got.edits && !r.error) {
    again();
    const next = await run(
      `${b.prompt}${body}\n\nEdits didn't fit the page. Answer with the whole page in one html block.`,
    );
    const second = split(next.text).report;
    got = pageIn(split(next.text).text);
    html = got.html || null;
    r = { ...next, cost: (r.cost || 0) + (next.cost || 0), tokens: claude.plus(r.tokens, next.tokens) };
    if (second)
      return {
        r: cutShort(r, html, got),
        html,
        words: got.text,
        report: { ...second, title: report?.title },
      };
  }
  return { r: cutShort(r, html, got), html, words: got.text, report };
}

/* A page that stops halfway is an error of its own */
const cutShort = (r, html, got) => (!html && !r.error && (got.cut || got.edits) ? { ...r, error: 'cut' } : r);

/* The chosen mockup goes to a step of the plan. Without a plan, or with step 'new', it gets a step of its own. */
export function useScreen(agent, { chat: cid, screen, version, step }) {
  const s = agent.design?.screen(screen);
  if (!s || !agent.design.version(screen, version)) return { empty: true };
  const c =
    agent.data.chats.find((x) => x.id === cid) ||
    agent.data.chats.find((x) => x.id === s.chat) ||
    agent.chat(null);
  if (c.building || c.turns.some((t) => t.running)) return { busy: true };
  const design = { screen, version, name: s.name };
  if (!c.plan) {
    c.plan = { goal: `Build ${s.name}`, steps: [], until: null };
    if (!c.title) c.title = c.plan.goal;
  }
  let to = c.plan.steps.find((x) => x.id === step && !x.done);
  if (!to) {
    to = { id: id(), title: `Build ${s.name}`, files: [], done: false };
    c.plan.steps.push(to);
  }
  to.design = design;
  delete c.paused;
  c.active = Date.now();
  agent.tell('chat', c);
  return { chat: c.id, step: to.id };
}
