/* One message in Chat, from what you typed to what came of it. Also drawing a mockup. */
import * as plans from '../../shared/plan.js';
import { MOST } from '../config.js';
import * as snaps from '../git/snapshots.js';
import { apply, pageIn } from '../preview/design.js';
import { id, list, mark, str } from '../shared/values.js';
import { engineOf } from './agent.js';
import * as claude from './claude.js';
import { SLOT, carry, missed, notesText, refsText, titleFrom } from './messages.js';
import { planFor, readPlans } from './plan-store.js';
import { rewrite, split, tidy } from './reply.js';
import { progress } from './run-agent.js';

export async function say(agent, { chat: cid, mode, text, refs, allow, options, issue }, step = null) {
  if (
    agent.data.chats.some((c) => c.turns.some((t) => t.running) || (c.building && !step)) ||
    (mode === 'code' && agent.hold?.())
  )
    return { busy: true };
  mode = mode === 'plan' ? 'plan' : 'code';
  {
    const x = agent.data.chats.find((y) => y.id === cid);
    if (x?.trouble) return { trouble: x.trouble };
  }
  const c = agent.chat(cid);
  text = str(text, MOST.message).trim();
  if (!text) return { empty: true };
  const t = {
    id: id(),
    mode,
    text,
    refs: list(refs),
    at: Date.now(),
    running: true,
    doing: null,
    engine: engineOf(options),
    ...(step ? { step } : {}),
  };
  const me = t.engine;
  const slot = SLOT[me];
  c.turns.push(t);
  c.active = Date.now();
  if (!step) delete c.paused;
  if (!c.title) c.title = titleFrom(text);
  if (Number.isInteger(issue?.n)) c.issue = { n: issue.n, title: str(issue.title, 200) };
  agent.tell('chat', c);
  let prompt = refsText(refs) + text;
  /* A step brings its own lines, and the first message brings what was decided in Prep */
  const now = step && c.plan?.steps[step.n - 1];
  const notes = c.plan?.notes?.length ? notesText(c.plan.notes) : c.from?.notes;
  if (now && (now.blocks?.length || now.detail || now.check))
    prompt += `\n\nThis step:\n${plans.stepText(plans.full({ steps: [now] }).parts[0].steps[0])}`;
  if (now?.design && agent.design) prompt += agent.design.brief(now.design);
  const allowed = list(c.turns.find((x) => x.id === allow)?.denied).map(({ tool, command }) => ({
    tool,
    command,
  })); // allow: the turn whose commands you said yes to
  const body = prompt;
  const full = () =>
    (!c[slot] && notes
      ? `This plan was prepared earlier. What was decided and learned then:\n${notes}\n\n`
      : '') +
    missed(c, me, t) +
    planFor(agent, c, me, mode, body) +
    body;
  const before = mode === 'code' ? await snaps.snap(agent.root) : null;
  const on = progress(t, () => agent.send({ type: 'chat', chat: c }));
  const go = () => agent.run(t.id, mode, full(), { session: c[slot], allow: allowed, options }, on);
  let r = await go();
  if (r.error === 'lost' && c[slot]) {
    c[slot] = null;
    r = await go();
  } // it no longer has this conversation, so it's told again
  const s = split(r.text);
  const rep = tidy(s.report);
  Object.assign(t, {
    running: false,
    doing: null,
    took: Date.now() - t.at,
    full: s.text,
    report: rep,
    error: r.error,
    detail: r.detail,
    denied: r.denied,
    cost: r.cost,
    tokens: r.tokens,
  });
  if (r.session && r.error !== 'signin' && r.error !== 'missing') c[slot] = r.session;
  const sent = agent.sent.get(c.id);
  agent.sent.delete(c.id);
  if (sent) {
    if (r.error) delete c.knows?.[me];
    else (c.knows ||= {})[me] = { h: sent.h, n: sent.n, odd: sent.odd };
  }
  if (mode === 'code') {
    const after = before && (await snaps.snap(agent.root));
    t.files = before
      ? await snaps.changes(agent.root, before, after)
      : [...new Set(r.touched)].map((p) => ({ path: p, how: 'changed' }));
    if (before && t.files.length) t.undo = { before, after };
  }
  if (mode === 'plan' && s.plan && !r.error) {
    readPlans(agent);
    const as = sent && c.plan && mark(plans.write(plans.full(c.plan))) === sent.h;
    const p = rewrite(c.plan, s.plan, sent?.doc);
    t.report ||= tidy({});
    if (p) {
      const { sure, bad, diff, ...plan } = p;
      if (!plan.goal) plan.goal = text.slice(0, 200);
      c.plan = plan;
      t.report.steps = plan.steps.map((x) => ({ title: x.title, files: x.files }));
      if (sent && diff.length) t.diff = diff;
      if (bad) t.odd = bad;
      const now = plans.write(plans.full(plan));
      t.plan = now;
      if (sure && (as || !sent))
        (c.knows ||= {})[me] = { h: mark(now), n: sent?.n || 1, odd: sent?.odd || '' };
    } else t.odd = 1; // it wrote these lines itself, so it needn't be told
  } else if (mode === 'plan' && rep?.steps.length)
    c.plan = {
      goal: rep.goal || c.plan?.goal || text.slice(0, 200),
      steps: carry(c.plan?.steps || [], rep.steps),
      notes: c.plan?.notes,
      until: null,
    };
  if (mode === 'code' && c.plan) {
    for (const n of rep?.finished || []) {
      const x = c.plan.steps.find((y) => y.id === n) || (/^\d+$/.test(n) && c.plan.steps[n - 1]);
      if (x) x.done = true;
    }
    const expected = new Set(c.plan.steps.flatMap((x) => x.files.map((f) => f.replace(/^\+\s*/, ''))));
    if (expected.size)
      for (const f of t.files)
        if (![...expected].some((e) => e === f.path || (e.endsWith('/') && f.path.startsWith(e))))
          f.off = true;
  }
  c.active = Date.now();
  agent.tell('chat', c);
  if (t.files?.length) agent.send({ type: 'git' }); // which files belong to this turn is only known now
  return { chat: c.id, turn: t };
}

/* Draws or changes one screen. It doesn't join the chat's own conversation: a page is long, and everything it needs comes along each time. */
export async function drawScreen(agent, { chat: cid, text, refs, options, screen, version, fresh }) {
  text = str(text, MOST.message).trim();
  if (!text || !agent.design) return { empty: true };
  await agent.design.open();
  if (agent.busy) return { busy: true };
  const c = agent.chat(cid);
  const b = agent.design.begin({ screen, version, fresh, text, chat: c.id });
  const t = {
    id: id(),
    mode: 'design',
    text,
    refs: list(refs),
    at: Date.now(),
    running: true,
    doing: null,
    engine: engineOf(options),
    design: { screen: b.s.id, name: b.s.name, from: b.from?.id || null, fresh: b.fresh },
  };
  c.turns.push(t);
  c.active = Date.now();
  if (!c.title) c.title = titleFrom(text);
  agent.tell('chat', c);
  const plan = c.plan
    ? `The plan this belongs to: ${c.plan.goal}\n${c.plan.steps
        .slice(0, 20)
        .map((s, i) => `${i + 1}. ${s.title}`)
        .join('\n')}\n\n`
    : '';
  const on = progress(t, () => agent.send({ type: 'chat', chat: c }));
  let r = await agent.run(t.id, 'design', plan + b.prompt + refsText(refs) + text, { options }, on);
  let got = pageIn(split(r.text).text);
  if (!got.html && !got.edits && !got.cut) {
    const all = pageIn(split(r.all).text);
    if (all.html || all.edits) got = { ...all, text: got.text };
  }
  let html = got.html || (got.edits && b.html ? apply(b.html, got.edits) : null);
  let rep = tidy(split(r.text).report);
  const title = split(r.text).report?.title;
  if (!html && got.edits && !r.error) {
    on({ k: 'draw', t: '' });
    const again = await agent.run(
      t.id,
      'design',
      `${b.prompt}${refsText(refs)}${text}\n\nEdits didn't fit the page. Answer with the whole page in one html block.`,
      { options },
      on,
    );
    got = pageIn(split(again.text).text);
    html = got.html || null;
    rep = tidy(split(again.text).report) || rep;
    r = { ...again, cost: (r.cost || 0) + (again.cost || 0), tokens: claude.plus(r.tokens, again.tokens) };
  }
  if (!html && !r.error && (got.cut || got.edits)) r.error = 'cut';
  const v = agent.design.done(b, r.error ? null : html, { name: title, ask: text });
  if (r.error && !b.s.versions.length) agent.design.drop({ screen: b.s.id }); // nothing came of it
  Object.assign(t, {
    running: false,
    doing: null,
    took: Date.now() - t.at,
    full: got.text,
    report: rep,
    error: r.error,
    detail: r.detail,
    denied: [],
    cost: r.cost,
    tokens: r.tokens,
  });
  t.design = { ...t.design, name: b.s.name, version: v?.id || null };
  c.active = Date.now();
  agent.tell('chat', c);
  return { chat: c.id, turn: t, screen: b.s.id };
}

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
