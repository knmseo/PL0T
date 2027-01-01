/* One question in Prep, and what comes of the answer. What it is told is in tell.js. */
import { LIMIT, EMPTY, merge } from '../../shared/plan.js';
import { ideaIn, ideasOf } from '../../shared/ideas.js';
import { engineOf } from '../agent/agent.js';
import { filesOf, tidyRefs } from '../agent/attach.js';
import { split, tidyAsks } from '../agent/reply.js';
import { progress } from '../agent/run-agent.js';
import { MOST } from '../config.js';
import { list, str } from '../shared/values.js';
import { readFiles } from './files.js';
import { commitPlan, problemsOf, rewrite, tidyPlan } from './plan.js';
import { newPlan, planBy, planOn } from './plans.js';
import { id } from './prep.js';
import { kindOf } from './regions.js';
import { lineTo, spot } from './space.js';
import { questionText, versionOf, whatIsNew } from './tell.js';

const freeKey = (preps, key) =>
  typeof key === 'string' &&
  /^[a-z0-9]{6,16}$/.test(key) &&
  !preps.data.preps.some((x) => x.turns.some((y) => y.id === key));

/* What you picked on the space, each answer or idea once */
const pickedIn = (p, about) =>
  list(about)
    .map((x) => ({ turn: str(x?.turn, 20), ...(x?.idea ? { idea: str(x.idea, 20) } : {}) }))
    .filter((x) => {
      const t = p.turns.find((y) => y.id === x.turn);
      return t?.full && (!x.idea || ideaIn(t, x.idea));
    })
    .slice(0, MOST.picked);

/* key: the page's own name for the box you typed in, so it stays the same box. words: what you had selected in the answer. idea: the part of the answer you went on from.
   about: answers and ideas you picked. refs: files you added. on: the box of a file this line hangs on. plan: the plan a new line starts with. make: 'line' or 'region', when this question makes a plan of its own */
function newQuestion(
  preps,
  p,
  up,
  { text, words, idea, about, refs, on, pos, key, reply, region, plan, make },
) {
  const t = { id: freeKey(preps, key) ? key : id(), from: up ? up.id : null, text, at: Date.now() };
  const picked = pickedIn(p, about);
  if (up && words) t.words = words;
  if (up && ideaIn(up, idea)) t.idea = idea;
  if (picked.length) t.about = picked;
  if (refs.length) t.refs = refs;
  if (spot(pos)) t.pos = spot(pos);
  if (reply) t.reply = true;
  const box = !up && p.files.find((f) => f.id === on);
  if (box) t.on = box.id;
  if (box) region = box.region; // what hangs on a file is where the file is
  if (!up && p.regions.some((r) => r.id === region)) t.region = region;
  if (!up && plan && planBy(p, plan)) t.plan = plan;
  if (make === 'line' || (make === 'region' && t.region)) t.make = make;
  return t;
}

/* up: the answer it is asked from. Without one it starts a line of its own. */
export async function ask(preps, { prep, from = null, links, options, ...more }) {
  const p = preps.get(prep);
  const up = from && p?.turns.find((x) => x.id === from);
  const text = str(more.text, MOST.message).trim();
  const words = str(more.words, MOST.quoted).trim();
  if (!p || !text || (from && !up)) return { empty: true };
  if (up?.running) return { busy: true };
  readFiles(preps);
  const refs = tidyRefs(preps.agent, more.refs)
    .filter((r) => r.file)
    .slice(0, MOST.refs);
  const t = newQuestion(preps, p, up, { ...more, refs, text, words });
  const line = lineTo(p, t);
  const trouble = !t.make && planOn(p, line)?.trouble;
  if (trouble) return { trouble };
  p.turns.push(t);
  for (const x of list(links))
    if (p.turns.some((y) => y.id === x && y !== t) && !line.some((y) => y.id === x))
      p.links.push({ from: x, to: t.id });
  return answerTurn(preps, p, t, options);
}

/* An answer that failed is asked again in the same place */
export async function askAgain(preps, { prep, turn, options }) {
  const p = preps.get(prep);
  const t = p?.turns.find((x) => x.id === turn);
  if (!t || t.running || !t.error) return { empty: true };
  readFiles(preps);
  const trouble = !t.make && planOn(p, lineTo(p, t))?.trouble;
  if (trouble) return { trouble };
  return answerTurn(preps, p, t, options);
}

/* What is left of an earlier try, when a question is asked again */
const TRIED = 'error detail full gist took session tokens report odd v of title notes split out ipos'.split(
  ' ',
);

async function answerTurn(preps, p, t, options) {
  const me = engineOf(options);
  const line = lineTo(p, t);
  const x = t.make ? null : planOn(p, line);
  const plan = structuredClone(x?.plan || EMPTY()); // as it is now: it may change while we wait
  for (const k of TRIED) delete t[k];
  const { seen, go } = conversation(preps, p, t, line, { me, x, options });
  Object.assign(t, { running: true, doing: null, engine: me, seen, at: Date.now() });
  preps.tell(p);
  const r = await go();
  const s = split(r.text);
  const rep = s.report || {};
  Object.assign(t, {
    running: false,
    doing: null,
    took: Date.now() - t.at,
    full: s.text,
    error: r.error,
    detail: r.detail,
    cost: r.cost,
    tokens: r.tokens,
    title: str(rep.title, 60).trim(),
    gist: str(rep.gist, 500) || s.text.slice(0, 300),
    report: { asks: tidyAsks(rep.asks) },
  });
  if (r.error) delete t.gist;
  else if (ideasOf(s.text).ideas.length > 1) t.split = true; // shown as a list of ideas
  if (r.session && r.error !== 'signin' && r.error !== 'missing') t.session = r.session;
  if (!preps.data.preps.includes(p) || !p.turns.includes(t)) return { gone: true };
  takeNotes(p, t, line[0].id, rep);
  if (!r.error) takePlan(preps, p, t, { x: x && planBy(p, x.id), plan, lines: s.plan, rep });
  preps.tell(p);
  return { turn: t.id };
}

/* An answer goes on from the nearest answer above it that the same engine gave. -> seen: what it knows after this; go(): asks */
function conversation(preps, p, t, line, { me, x, options }) {
  const above = line.slice(0, -1);
  const i = above.findLastIndex((y) => (y.engine || 'claude') === me && y.session && !y.error);
  const base = above[i];
  const said = questionText(p, t, !!base && base.id === t.from);
  const tell = (seen, missed) => whatIsNew(p, { line, x, seen, said: missed, text: said });
  const news = tell(base?.seen || { v: 0, at: 0 }, above.slice(i + 1));
  const seen = {
    n: news.n,
    l: news.l,
    v: versionOf(x),
    p: x?.id,
    at: Date.now(),
    odd: problemsOf(x, '', said).now,
  };
  const on = progress(t, () => preps.send({ type: 'prepDoing', prep: p.id, turn: t.id, doing: t.doing }));
  /* The files of this question, and of those above it that this conversation didn't hear */
  const run = (prompt, from, missed) =>
    preps.agent.run(
      t.id,
      'prep',
      prompt,
      { session: from, fork: !!from, options, files: filesOf([...missed, t]) },
      on,
    );
  const go = async () => {
    const r = await run(news.say + said, base?.session, above.slice(i + 1));
    if (r.error !== 'lost' || !base) return r;
    return run(tell({ v: 0, at: 0 }, above).say + said, undefined, above); // it no longer has this conversation, so it's told again
  };
  return { seen, go };
}

/* What the answer noted down, for this line. root: the first question of the line */
function takeNotes(p, t, root, rep) {
  const drop = new Set(list(rep.drop).map((x) => str(x, 20)));
  p.notes = p.notes.filter((n) => !drop.has(n.id) || n.by === 'you' || (n.line && n.line !== root)); // a line only takes back its own
  const added = list(rep.notes)
    .map((n) => ({ text: str(n?.text ?? n, LIMIT.note).trim(), kind: kindOf(n?.kind) }))
    .filter((n) => n.text && !p.notes.some((x) => x.text === n.text))
    .slice(0, MOST.notesPerAnswer)
    .map((n) => ({ id: id(2), ...n, by: 'claude', line: root, turn: t.id, at: Date.now() }));
  p.notes.push(...added);
  t.notes = added.map((n) => n.id);
  /* A line's part stays short, also when the agent forgets to */
  for (let l; (l = p.notes.filter((n) => n.line === root && n.by !== 'you')).length > MOST.notesPerLine;) {
    const x = l.find((n) => n.kind === 'fact') || l.find((n) => n.kind === 'open') || l[0];
    p.notes = p.notes.filter((n) => n !== x);
  }
}

/* The answer holds a plan, or lines that change it. x: the plan of this line; without one, a plan in the answer is a new one. plan: as it was when the question was asked */
function takePlan(preps, p, t, { x, plan, lines, rep }) {
  if (x?.trouble) {
    if (lines) t.odd = 1;
    return;
  }
  const same = !!x && t.seen.v === versionOf(x);
  const now = x?.plan || EMPTY();
  const older = rep.plan && typeof rep.plan === 'object' && list(rep.plan.parts).length > 0;
  const made = lines
    ? rewrite(plan, now, lines)
    : older && { plan: merge(plan, now, tidyPlan(rep.plan, plan)) };
  if (!made) {
    if (lines) t.odd = 1;
    return;
  }
  if (made.bad) t.odd = made.bad;
  const to = x || newPlan();
  const v = commitPlan(preps, p, to, made.plan, { by: t.engine, message: rep.change, turn: t.id });
  if (!v) return;
  if (!x) {
    p.plans.push(to);
    if (t.make === 'region') p.regions.find((r) => r.id === t.region).plan = to.id;
    else t.plan = to.id;
    t.seen.p = to.id;
  }
  t.v = v.v;
  t.of = to.id;
  if (made.sure && (same || !x)) t.seen.v = v.v; // when its own words are what's kept, it needn't hear them again. Otherwise the plan comes along with the next question
}
