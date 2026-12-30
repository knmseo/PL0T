/* One question in Prep: what it is told, and what comes of the answer. */
import { LIMIT, merge } from '../../shared/plan.js';
import { engineOf } from '../agent/agent.js';
import { split, tidyAsks } from '../agent/reply.js';
import { progress } from '../agent/run-agent.js';
import { MOST } from '../config.js';
import { list, str } from '../shared/values.js';
import { readFiles } from './files.js';
import { commitPlan, planText, problemsOf, rewrite, tidyPlan } from './plan.js';
import { id } from './prep.js';
import { kindOf, titleOf } from './regions.js';
import { lineTo, spot } from './space.js';

const SAYS = { decision: 'DECIDED: ', rejected: 'REJECTED: ', open: 'STILL OPEN: ' };
const noteText = (n) => `- [${n.id}] ${SAYS[n.kind] || ''}${n.text}`;

/* The notes a question may know: those for everyone, those of its own line, and those of its region */
function notesFor(preps, p, line) {
  const root = line[0];
  const rid = p.regions.some((r) => r.id === root.region) && root.region;
  const on = new Set(line.map((t) => t.id));
  const of = (n) => p.turns.find((t) => t.id === n.line);
  return p.notes.filter((n) =>
    n.region
      ? n.region === rid
      : !n.line ||
        (n.line === root.id ? !!rid || n.by === 'you' || on.has(n.turn) : !!rid && of(n)?.region === rid),
  );
}

function whatIsNew(preps, p, line, seen, said, text = '') {
  const out = [];
  const root = line[0];
  const v = p.log[p.log.length - 1]?.v || 0;
  const first = !seen.at;
  const own = said.filter((t) => t.gist || t.full).slice(-12);
  const all = notesFor(preps, p, line);
  const knew = seen.n && new Set(seen.n);
  const fresh = all.filter((n) => n.at > seen.at || (knew && !knew.has(n.id)));
  const other = (n) => n.region || (n.line && n.line !== root.id);
  const mine = fresh.filter((n) => !other(n));
  if (first || v !== seen.v)
    out.push(`THE PLAN NOW (version ${v}${first ? '' : ', use these ids'}):\n${planText(p.plan)}`);
  if (mine.length)
    out.push(`${first ? 'NOTES KEPT SO FAR' : 'NEW NOTES'}:\n${mine.map(noteText).join('\n')}`);
  const l = fresh.filter(other);
  for (const k of ['fact', 'open', 'rejected'])
    while (l.reduce((n, x) => n + x.text.length + 14, 0) > MOST.otherNotes && l.some((x) => x.kind === k))
      l.splice(
        l.findIndex((x) => x.kind === k),
        1,
      ); // a very full region leaves out what was found first, what was decided last
  if (l.length) {
    const r = p.regions.find((x) => x.id === root.region);
    const groups = new Map();
    for (const n of l) {
      const t = p.turns.find((x) => x.id === n.line);
      const k = t ? titleOf(t) : '';
      groups.set(k, [...(groups.get(k) || []), n]);
    }
    out.push(
      `${first ? 'WHAT' : 'NEW:'} THE OTHER LINES IN THIS REGION KNOW ("${r.name}"):\n${[...groups].map(([k, x]) => (k ? `(${k})\n` : '') + x.map(noteText).join('\n')).join('\n')}`,
    );
  }
  const now = new Set(all.map((n) => n.id));
  const left = first
    ? []
    : knew
      ? [...knew]
          .filter((x) => !now.has(x))
          .map((x) => p.notes.find((n) => n.id === x) || (p.gone || []).find((n) => n.id === x))
          .filter(Boolean)
      : (p.gone || []).filter((n) => n.at > seen.at);
  if (left.length)
    out.push(
      `NOTES THE USER REMOVED, no longer count on them:\n${left.map((n) => '- ' + n.text).join('\n')}`,
    );
  const on = new Set(line.map((t) => t.id));
  const told = new Set(seen.l || []);
  const linked = p.links
    .filter((x) => on.has(x.to) && !told.has(x.from))
    .map((x) => p.turns.find((t) => t.id === x.from))
    .filter((t) => t?.full);
  if (linked.length)
    out.push(
      `THE USER LINKED THIS FROM ANOTHER LINE:\n${linked.map((t) => `- The user asked there: ${t.text.slice(0, 300).replace(/\s+/g, ' ')}\n  The answer: ${t.full.slice(0, 3000)}`).join('\n')}`,
    );
  if (own.length)
    out.push(
      `SAID EARLIER IN THIS CONVERSATION:\n${own.map((t) => `- The user asked: ${t.text.slice(0, 200).replace(/\s+/g, ' ')}\n  You answered: ${t.gist || t.full.slice(0, 300)}`).join('\n')}`,
    );
  const odd = problemsOf(preps, p, seen.odd, text).say.trim();
  if (odd) out.push(odd);
  return {
    say: out.length ? out.join('\n\n') + '\n\n---\n\n' : '',
    n: [...now],
    l: [...told, ...linked.map((t) => t.id)],
  };
}

/* key: the page's own name for the box you typed in, so it stays the same box. words: what you had selected in the answer. */
export async function ask(
  preps,
  { prep, from = null, text, words, pos, key, reply, region, links, options },
) {
  const p = preps.get(prep);
  const up = from && p?.turns.find((x) => x.id === from);
  text = str(text, MOST.message).trim();
  words = str(words, MOST.quoted).trim();
  if (!p || !text || (from && !up)) return { empty: true };
  if (up?.running) return { busy: true };
  readFiles(preps);
  if (p.trouble) return { trouble: p.trouble };
  const free =
    typeof key === 'string' &&
    /^[a-z0-9]{6,16}$/.test(key) &&
    !preps.data.preps.some((x) => x.turns.some((y) => y.id === key));
  const t = {
    id: free ? key : id(),
    from: up ? up.id : null,
    text,
    at: Date.now(),
    ...(up && words ? { words } : {}),
    ...(spot(pos) ? { pos: spot(pos) } : {}),
    ...(reply ? { reply: true } : {}),
    ...(!up && p.regions.some((r) => r.id === region) ? { region } : {}),
  };
  p.turns.push(t);
  for (const x of list(links))
    if (p.turns.some((y) => y.id === x && y !== t) && !lineTo(p, t).some((y) => y.id === x))
      p.links.push({ from: x, to: t.id });
  return answerTurn(preps, p, t, options);
}

/* An answer that failed is asked again in the same place */
export async function askAgain(preps, { prep, turn, options }) {
  const p = preps.get(prep);
  const t = p?.turns.find((x) => x.id === turn);
  if (!t || t.running || !t.error) return { empty: true };
  readFiles(preps);
  if (p.trouble) return { trouble: p.trouble };
  return answerTurn(preps, p, t, options);
}

async function answerTurn(preps, p, t, options) {
  const me = engineOf(options);
  const whole1 = lineTo(p, t);
  const line = whole1.slice(0, -1);
  const i = line.findLastIndex((x) => (x.engine || 'claude') === me && x.session && !x.error);
  const base = line[i];
  const plan = structuredClone(p.plan);
  const said = t.words
    ? `About these words from your answer:\n${t.words.replace(/^/gm, '> ')}\n\n${t.text}`
    : t.text;
  const news = whatIsNew(preps, p, whole1, base?.seen || { v: 0, at: 0 }, line.slice(i + 1), said);
  const seen = {
    n: news.n,
    l: news.l,
    v: p.log[p.log.length - 1]?.v || 0,
    at: Date.now(),
    odd: problemsOf(preps, p, '', said).now,
  };
  for (const k of [
    'error',
    'detail',
    'full',
    'gist',
    'took',
    'session',
    'tokens',
    'report',
    'odd',
    'v',
    'title',
    'notes',
  ])
    delete t[k];
  Object.assign(t, { running: true, doing: null, engine: me, seen, at: Date.now() });
  preps.tell(p);
  const on = progress(t, () => preps.send({ type: 'prepDoing', prep: p.id, turn: t.id, doing: t.doing }));
  const go = (prompt, from) =>
    preps.agent.run(t.id, 'prep', prompt, { session: from, fork: !!from, options }, on);
  let r = await go(news.say + said, base?.session);
  if (r.error === 'lost' && base)
    r = await go(whatIsNew(preps, p, whole1, { v: 0, at: 0 }, line, said).say + said); // it no longer has this conversation, so it's told again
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
  if (r.session && r.error !== 'signin' && r.error !== 'missing') t.session = r.session;
  if (!preps.data.preps.includes(p) || !p.turns.includes(t)) return { gone: true };
  const gone = new Set(list(rep.drop).map((x) => str(x, 20)));
  const root = whole1[0].id;
  p.notes = p.notes.filter((n) => !gone.has(n.id) || n.by === 'you' || (n.line && n.line !== root)); // a line only takes back its own
  t.notes = list(rep.notes)
    .map((n) => ({ text: str(n?.text ?? n, LIMIT.note).trim(), kind: kindOf(n?.kind) }))
    .filter((n) => n.text && !p.notes.some((x) => x.text === n.text))
    .slice(0, MOST.notesPerAnswer)
    .map((n) => ({ id: id(2), ...n, by: 'claude', line: root, turn: t.id, at: Date.now() }));
  p.notes.push(...t.notes);
  for (let l; (l = p.notes.filter((n) => n.line === root && n.by !== 'you')).length > MOST.notesPerLine;) {
    const x = l.find((n) => n.kind === 'fact') || l.find((n) => n.kind === 'open') || l[0];
    p.notes = p.notes.filter((n) => n !== x);
  } // a line's part stays short, also when the agent forgets to
  t.notes = t.notes.map((n) => n.id);
  const same = seen.v === (p.log[p.log.length - 1]?.v || 0);
  const made =
    r.error || p.trouble
      ? null
      : s.plan
        ? rewrite(plan, p.plan, s.plan)
        : rep.plan && typeof rep.plan === 'object' && list(rep.plan.parts).length
          ? { plan: merge(plan, p.plan, tidyPlan(rep.plan, plan)) }
          : null;
  if (s.plan && !made && !r.error) t.odd = 1;
  if (made) {
    const v = commitPlan(preps, p, made.plan, { by: me, message: rep.change, turn: t.id });
    if (made.bad) t.odd = made.bad;
    if (v) {
      t.v = v.v;
      if (made.sure && same) seen.v = v.v;
    }
  } // when its own words are what's kept, it needn't hear them again. Otherwise the plan comes along with the next question
  preps.tell(p);
  return { turn: t.id };
}
