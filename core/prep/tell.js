/* What a question in Prep is told: only what its line hasn't heard yet, so nothing is paid for twice.
   The whole message is: the plan of its line, new notes, what the region knows, what you linked, what was said meanwhile, and then your question. Memos are never part of it. */
import { ideaIn, ideaText } from '../../shared/ideas.js';
import { MOST } from '../config.js';
import { planText, problemsOf } from './plan.js';
import { titleOf } from './regions.js';

const SAYS = { decision: 'DECIDED: ', rejected: 'REJECTED: ', open: 'STILL OPEN: ' };
const noteText = (n) => `- [${n.id}] ${SAYS[n.kind] || ''}${n.text}`;

/* The notes a question may know: those for everyone, those of its own line, and those of its region */
function notesFor(p, line) {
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

const short = (text, max) => text.slice(0, max).replace(/\s+/g, ' ');
export const versionOf = (x) => x?.log.at(-1)?.v || 0;

/** What a question brings along. line: the questions from the first one to this one. x: the plan of this line, if it has one. seen: what this conversation was told, and when.
    said: answers on this line that it didn't hear, because the other engine gave them. -> what to say, and what it knows after that */
export function whatIsNew(p, { line, x, seen, said, text = '' }) {
  const first = !seen.at;
  const v = versionOf(x);
  const all = notesFor(p, line);
  const knew = seen.n && new Set(seen.n);
  const fresh = all.filter((n) => n.at > seen.at || (knew && !knew.has(n.id)));
  const fromOthers = (n) => n.region || (n.line && n.line !== line[0].id);
  const mine = fresh.filter((n) => !fromOthers(n));
  const now = new Set(all.map((n) => n.id));
  const linked = linkedAnswers(p, line, seen);
  const parts = [
    x &&
      (seen.p !== x.id || v !== seen.v) &&
      `THE PLAN NOW (version ${v}${first ? '' : ', use these ids'}):\n${planText(x.plan)}`,
    seen.p && !x && 'THIS LINE HAS NO PLAN ANY MORE.',
    mine.length && `${first ? 'NOTES KEPT SO FAR' : 'NEW NOTES'}:\n${mine.map(noteText).join('\n')}`,
    regionNotes(p, line[0], shorten(fresh.filter(fromOthers)), first),
    !first && removedNotes(p, now, knew, seen),
    linked.length &&
      `THE USER LINKED THIS FROM ANOTHER LINE:\n${linked.map((t) => `- The user asked there: ${short(t.text, 300)}\n  The answer: ${t.full.slice(0, 3000)}`).join('\n')}`,
    saidEarlier(said),
    problemsOf(x, seen.odd, text).say.trim(),
  ].filter(Boolean);
  return {
    say: parts.length ? parts.join('\n\n') + '\n\n---\n\n' : '',
    n: [...now],
    l: [...(seen.l || []), ...linked.map((t) => t.id)],
  };
}

/* A very full region leaves out what was found first, what was decided last */
function shorten(notes) {
  const left = [...notes];
  const size = () => left.reduce((n, x) => n + x.text.length + 14, 0);
  for (const kind of ['fact', 'open', 'rejected'])
    for (let i; size() > MOST.otherNotes && (i = left.findIndex((x) => x.kind === kind)) >= 0;)
      left.splice(i, 1);
  return left;
}

/* What the other lines of the region know, line by line */
function regionNotes(p, root, notes, first) {
  if (!notes.length) return '';
  const groups = new Map();
  for (const n of notes) {
    const t = p.turns.find((x) => x.id === n.line);
    const name = t ? titleOf(t) : '';
    groups.set(name, [...(groups.get(name) || []), noteText(n)]);
  }
  const { name } = p.regions.find((x) => x.id === root.region);
  const lines = [...groups].map(([k, x]) => (k ? `(${k})\n` : '') + x.join('\n'));
  return `${first ? 'WHAT' : 'NEW:'} THE OTHER LINES IN THIS REGION KNOW ("${name}"):\n${lines.join('\n')}`;
}

function removedNotes(p, now, knew, seen) {
  const gone = p.gone || [];
  const left = knew
    ? [...knew]
        .filter((x) => !now.has(x))
        .map((x) => p.notes.find((n) => n.id === x) || gone.find((n) => n.id === x))
        .filter(Boolean)
    : gone.filter((n) => n.at > seen.at);
  return left.length
    ? `NOTES THE USER REMOVED, no longer count on them:\n${left.map((n) => '- ' + n.text).join('\n')}`
    : '';
}

/* Answers of other lines that you linked to this one, and it wasn't told about */
function linkedAnswers(p, line, seen) {
  const on = new Set(line.map((t) => t.id));
  const told = new Set(seen.l || []);
  return p.links
    .filter((x) => on.has(x.to) && !told.has(x.from))
    .map((x) => p.turns.find((t) => t.id === x.from))
    .filter((t) => t?.full);
}

function saidEarlier(said) {
  const own = said.filter((t) => t.gist || t.full).slice(-12);
  const lines = own.map(
    (t) => `- The user asked: ${short(t.text, 200)}\n  You answered: ${t.gist || t.full.slice(0, 300)}`,
  );
  return own.length ? `SAID EARLIER IN THIS CONVERSATION:\n${lines.join('\n')}` : '';
}

const quote = (text) => text.replace(/^/gm, '> ');

const MAKE = {
  line: "Write a new plan from this line up to here, whole, in a ```plan block. It becomes a plan of its own: don't change an earlier one.",
  region:
    "Write a new plan from what the lines of this region decided, whole, in a ```plan block. It becomes the region's plan.",
};

/** Your question, with what it is about: words you selected, an idea you went on from, answers you picked, or a plan to make. own: the answer above is in this conversation already */
export function questionText(p, t, own) {
  const up = p.turns.find((x) => x.id === t.from);
  const idea = up && ideaIn(up, t.idea);
  const picked = (t.about || []).map(({ turn, idea: k }) =>
    aboutText(
      p.turns.find((x) => x.id === turn),
      k,
    ),
  );
  const about = [
    t.words && `About these words from your answer:\n${quote(t.words)}`,
    idea &&
      !t.words &&
      (own
        ? `About this part of your answer: "${idea.title}"`
        : `About this part of an earlier answer:\n${quote(ideaText(up, t.idea).slice(0, 2000))}`),
    picked.length &&
      `The user picked these from different answers and asks about them together:\n${picked.filter(Boolean).join('\n')}`,
  ];
  return [...about, t.text, t.make && MAKE[t.make]].filter(Boolean).join('\n\n');
}

function aboutText(t, idea) {
  if (!t?.full) return '';
  const what = idea ? ideaText(t, idea) : t.full;
  return `- From the answer to "${short(t.text, 120)}":\n${quote(what.slice(0, 2500))}`;
}
