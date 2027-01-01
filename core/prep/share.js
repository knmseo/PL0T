/* A project in Prep as one file, to open in PL0T on another computer: GET /api/export makes it, POST /api/import opens it.

     { "pl0t": "prep", "version": 2, "project": { ... }, "files": { id: { name, data } } }

   It holds the questions and answers, plans with every version, notes, regions, where everything is, and the files you added. Your memos only when you ask for it.
   It never holds what belongs to this computer: conversations with Claude or Codex, or where files are. The first new question on a line is told what was said above it, so any account can go on from there.
   The file may come from anyone. So nothing in it is taken as it is: only what is known here is read, each text and number is checked, and everything gets a new id. */
import fs from 'fs';
import { EMPTY, LIMIT, parse, write } from '../../shared/plan.js';
import { ideaIn } from '../../shared/ideas.js';
import { filesOf, findUpload, keepUpload } from '../agent/attach.js';
import { tidyAsks } from '../agent/reply.js';
import { MOST } from '../config.js';
import { list, str } from '../shared/values.js';
import { housed } from './plan.js';
import { newPlan } from './plans.js';
import { id, newPrep } from './prep.js';
import { kindOf } from './regions.js';
import { fromTheEdge, spot } from './space.js';

const VERSION = 2; // 1: from before boxes had their own width
const pick = (x, names) =>
  Object.fromEntries(names.split(' ').flatMap((k) => (x[k] === undefined ? [] : [[k, x[k]]])));

// ---------- making the file ----------
const TURN =
  'id from at text words idea about refs on pos apos region reply plan make full took error tokens title gist report name engine v of odd split out ipos notes';

const planOut = (x) => ({
  ...pick(x, 'id name at odd'),
  plan: write(x.plan),
  log: x.log.map((v) => ({ ...pick(v, 'v at by turn message back'), plan: write(v.plan) })),
});

/** -> { text } the whole file, or { why } */
export function shareOut(preps, { prep, memos }) {
  const p = preps.get(prep);
  if (!p) return { why: 'gone' };
  if (p.turns.some((t) => t.running)) return { why: 'busy' };
  const files = {};
  let size = 0;
  for (const { id: key, name } of [...filesOf(p.turns), ...p.files.map((f) => f.file)]) {
    const known = !files[key] && findUpload(preps.agent, key);
    if (!known) continue;
    const bytes = fs.readFileSync(known.path);
    if ((size += bytes.length) > MOST.share) return { why: 'big' };
    files[key] = { name, data: bytes.toString('base64') };
  }
  const project = {
    title: p.title,
    at: p.at,
    plans: p.plans.map(planOut),
    notes: p.notes,
    memos: memos ? p.memos : [],
    files: p.files,
    turns: p.turns.map((t) => pick(t, TURN)),
    regions: p.regions.map((r) => pick(r, 'id name pos size plan')),
    links: p.links,
  };
  return { text: JSON.stringify({ pl0t: 'prep', version: VERSION, project, files }) };
}

// ---------- opening one ----------
/* Things with an id, each id once */
const named = (x, most) => {
  const met = new Set();
  return objects(x, most).filter((y) => y.id && !met.has(String(y.id)) && met.add(String(y.id)));
};
const objects = (x, most) =>
  list(x)
    .filter((y) => y && typeof y === 'object')
    .slice(0, most);
const number = (x, most = 1e15) => (Number.isFinite(x) && x >= 0 && x <= most ? x : 0);
const when = (x) => number(x) || Date.now();
const whose = (x) => (x === 'you' || x === 'codex' ? x : 'claude');
const IDEA = /^\d{1,3}(\.\d{1,3}){0,5}$/;

/* Everything gets a new id. -> what an old id is called now */
function rename(rows, bytes) {
  const names = new Map();
  const used = new Set();
  for (const x of rows) {
    let now = id(bytes);
    while (used.has(now)) now = id(bytes);
    used.add(now);
    names.set(String(x.id), now);
  }
  return (old) => names.get(String(old));
}

/* Leaves out what is empty */
const some = (x) => Object.fromEntries(Object.entries(x).filter(([, v]) => v));
const filled = (l) => (l.length ? l : null);

function planText(text) {
  const made = parse(str(text, MOST.plan));
  return made.version === 1 ? housed(made.doc) : EMPTY();
}

function planIn(x, to) {
  const log = objects(x.log, MOST.versions).map((v, i) =>
    some({
      v: Math.round(number(v.v, 1e6)) || i + 1,
      at: when(v.at),
      by: whose(v.by),
      turn: to.turn(v.turn),
      message: str(v.message, 160) || 'Change',
      back: v.back === true,
      plan: planText(v.plan),
    }),
  );
  return newPlan({
    id: to.plan(x.id),
    name: str(x.name, 120).trim(),
    at: when(x.at),
    plan: planText(x.plan),
    log,
    ...some({ odd: filled(list(x.odd).slice(0, 200).map((y) => str(y, 2000)).filter(Boolean)) }), // prettier-ignore
  });
}

const tokensIn = (u) =>
  u && {
    fresh: number(u.fresh),
    again: number(u.again),
    out: number(u.out),
    ...(/^[\w.[\]-]{1,60}$/.test(u.model) ? { model: u.model } : {}),
  };

/* What a question was about. known: the questions before this one */
const aboutIn = (about, to, known) =>
  objects(about, MOST.picked)
    .map((x) => ({ turn: to.turn(x.turn), ...(IDEA.test(x.idea) ? { idea: x.idea } : {}) }))
    .filter((x) => known.has(x.turn));

/* The ideas that are boxes of their own, and where those are */
function outIn(t, full) {
  const out = list(t.out).filter((x) => /^\d{1,3}$/.test(x) && ideaIn({ full }, x));
  const at = out.flatMap((x) => (spot(t.ipos?.[x]) ? [[x, spot(t.ipos[x])]] : []));
  return some({ out: filled(out), ipos: at.length ? Object.fromEntries(at) : null });
}

function answerIn(t, to) {
  const full = str(t.full, MOST.plan);
  const error = ['signin', 'missing', 'failed', 'stopped', 'budget', 'lost'].includes(t.error) && t.error;
  return {
    running: false,
    engine: t.engine === 'codex' ? 'codex' : 'claude',
    ...some({
      full,
      error: error || (full ? null : 'stopped'),
      took: number(t.took),
      tokens: tokensIn(t.tokens),
      title: str(t.title, 60).trim(),
      gist: str(t.gist, 500),
      name: str(t.name, 120),
      v: number(t.v, 1e6),
      of: to.plan(t.of),
      odd: number(t.odd, 1e4),
      split: t.split === true,
      ...outIn(t, full),
    }),
    report: { asks: tidyAsks(t.report?.asks) },
    notes: list(t.notes).map(to.note).filter(Boolean),
  };
}

/* known: the questions before this one, by their new id. A question always comes after the one it goes on from, so no line can run in a circle */
function turnIn(t, to, known) {
  const up = known.get(to.turn(t.from));
  const idea = up && IDEA.test(t.idea) && ideaIn(up, t.idea) ? t.idea : null;
  const box = up ? null : to.box(t.on);
  return {
    id: to.turn(t.id),
    from: up ? up.id : null,
    text: str(t.text, MOST.message),
    at: when(t.at),
    ...some({
      words: str(t.words, MOST.quoted),
      idea,
      about: filled(aboutIn(t.about, to, known)),
      refs: filled(
        objects(t.refs, MOST.refs)
          .map((r) => to.file(r.file))
          .filter(Boolean)
          .map((file) => ({ file })),
      ),
      on: box,
      pos: spot(t.pos),
      apos: spot(t.apos),
      region: up ? null : to.region(t.region),
      reply: t.reply === true,
      plan: to.plan(t.plan),
      make: t.make === 'line' || t.make === 'region' ? t.make : null,
    }),
    ...answerIn(t, to),
  };
}

function noteIn(n, to, turns) {
  const line = turns.get(to.turn(n.line));
  return {
    id: to.note(n.id),
    text: str(n.text, LIMIT.note).replace(/\s*\n\s*/g, ' ').trim(), // prettier-ignore
    kind: kindOf(n.kind),
    by: whose(n.by),
    at: when(n.at),
    ...some({
      line: line && !line.from ? line.id : null,
      region: line ? null : to.region(n.region),
      turn: to.turn(n.turn),
      idea: IDEA.test(n.idea) ? n.idea : null,
    }),
  };
}

/* The box a memo hangs on: a question, an answer, an idea or a file */
function boxIn(up, to) {
  const [, letter, old, idea] = /^([qaif])(\w{1,20})(?:\.([\d.]{1,20}))?$/.exec(up || '') || [];
  const now = letter === 'f' ? to.box(old) : to.turn(old);
  if (!now || (letter === 'i') !== IDEA.test(idea)) return null;
  return letter + now + (idea ? '.' + idea : '');
}

const regionIn = (r, to, i) => ({
  id: to.region(r.id),
  name: str(r.name, 80).trim() || `Region ${i + 1}`,
  pos: spot(r.pos),
  size: (spot(r.size) || [0, 0]).map((n) => Math.max(0, Math.min(20000, n))),
  ...some({ plan: to.plan(r.plan) }),
});

/* Keeps the files that came along, each as what it really is. -> an old file -> as it is kept here */
function filesIn(agent, files) {
  const kept = new Map();
  return (old) => {
    const key = String(old?.id);
    const x = files && Object.hasOwn(files, key) ? files[key] : null;
    if (!kept.has(key)) {
      const r = x ? keepUpload(agent, x.name, Buffer.from(str(x.data, 2 * MOST.upload), 'base64')) : {};
      kept.set(key, r.file || null);
    }
    const file = kept.get(key);
    const [w, h] = [old?.w, old?.h].map((n) => Math.round(number(n, 1e5)));
    return file && { ...file, ...(w && h ? { w, h } : {}) };
  };
}

function projectIn(agent, x, files) {
  const turns = named(x.turns, MOST.turns);
  const regions = named(x.regions, 60);
  const plans = named(x.plans, 100);
  const boxes = named(x.files, MOST.files);
  const notes = named(x.notes, 5000);
  const to = {
    turn: rename(turns),
    region: rename(regions),
    plan: rename(plans),
    box: rename(boxes),
    note: rename(notes, 2),
    file: filesIn(agent, files),
  };
  const known = new Map();
  for (const t of turns) known.set(to.turn(t.id), turnIn(t, to, known));
  return newPrep({
    title: str(x.title, 120).trim(),
    plans: plans.map((y) => planIn(y, to)),
    regions: regions.map((r, i) => regionIn(r, to, i)),
    turns: [...known.values()],
    notes: notes.map((n) => noteIn(n, to, known)).filter((n) => n.text),
    memos: objects(x.memos, MOST.memos).map((m) => {
      const up = boxIn(m.up, to);
      return {
        id: id(),
        text: str(m.text, MOST.message),
        at: when(m.at),
        ...some({ up, pos: spot(m.pos), region: up ? null : to.region(m.region) }),
      };
    }),
    files: boxes.flatMap((f) => {
      const file = to.file(f.file);
      const place = some({ pos: spot(f.pos), region: to.region(f.region), start: str(f.start, 400) });
      return file ? [{ id: to.box(f.id), file, at: when(f.at), ...place }] : [];
    }),
    links: objects(x.links, 2000)
      .map((l) => ({ from: to.turn(l.from), to: to.turn(l.to) }))
      .filter((l) => known.has(l.from) && known.has(l.to) && l.from !== l.to),
  });
}

/** Opens a file somebody made with shareOut. -> { prep } the new project, or { why } */
export function shareIn(preps, text) {
  let x;
  try {
    x = JSON.parse(text);
  } catch {
    return { why: 'kind' };
  }
  if (x?.pl0t !== 'prep' || !x.project || typeof x.project !== 'object') return { why: 'kind' };
  if (x.version !== 1 && x.version !== VERSION) return { why: x.version > VERSION ? 'newer' : 'kind' };
  const p = projectIn(preps.agent, x.project, x.files);
  if (x.version === 1) fromTheEdge(p);
  /* What hung on a file that didn't come along stands on its own */
  for (const t of p.turns) if (t.on && !p.files.some((f) => f.id === t.on)) delete t.on;
  preps.data.preps.unshift(p);
  preps.tell(p);
  return { prep: p.id };
}
