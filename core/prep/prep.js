/* Prep: thinking a project through before building it. These projects are apart from the code projects in Dev: each has an open space of questions and answers, notes, memos of your own, and any number of plans.
   Dev can import a plan from here; nothing goes the other way.
   A question belongs to the answer it was asked from (from), or starts a line of its own. Every answer keeps the conversation as it was right then, so it can be continued in any number of directions:
   a question knows what is above it on its own line and the notes for everyone. It also knows the notes of the other lines when they sit in one region (regions.js), an answer you linked to its line, and the plan of its line or region (plans.js).
   Every change to the plan is kept as a version, like a commit, so any of them can be looked at and brought back. */
import path from 'path';
import { EMPTY, check, diff, whole } from '../../shared/plan.js';
import { Agent } from '../agent/agent.js';
import { WAIT, home } from '../config.js';
import { sweepUploads } from '../agent/attach.js';
import { makeDir, readJson, writeJson } from '../shared/disk.js';
import { id as newId, str } from '../shared/values.js';
import { ask, askAgain } from './answers.js';
import { keepFiles, keepPlan, readFiles } from './files.js';
import { changeFile } from './file-boxes.js';
import { changeMemo } from './memos.js';
import { changeNote, editLines, editPlan, goBack, markIdea } from './plan.js';
import { dropPlan, knowPlan, oneToMany, renamePlan } from './plans.js';
import { cutTurn, fromTheEdge, lineTo, linkTurns, placeAll } from './space.js';

export const id = (bytes = 4) => newId(bytes);

/* Projects from before 1.11 have no regions yet, and their notes don't say which line they came from. Before 1.12 they had one plan and no memos. */
function complete(p) {
  p.turns ||= [];
  p.regions ||= [];
  p.links ||= [];
  p.memos ||= [];
  p.files ||= [];
  oneToMany(p);
  for (const x of p.plans) {
    whole(x.plan);
    for (const v of x.log) whole(v.plan);
  }
  if (!p.rows) ideasInside(p);
  if (!p.edges) fromTheEdge(p);
  for (const t of p.turns) if (t.notes) t.notes = t.notes.map((n) => n.id ?? n); // 1.11.0 to 1.11.3 kept the whole note here
  for (const n of p.notes)
    if (n.by !== 'you' && !n.line && !n.region) {
      const t = p.turns.find((x) => x.notes?.includes(n.id));
      if (t) {
        n.turn = t.id;
        n.line = lineTo(p, t)[0].id;
      }
    }
}

/* Before 1.14 every idea was a box of its own, and what hung on one counted its place from there. Now ideas are rows in their answer, so that goes back to its usual place. */
function ideasInside(p) {
  const split = new Set(p.turns.filter((t) => t.split).map((t) => t.id));
  for (const t of p.turns) {
    delete t.ipos;
    if (split.has(t.from)) delete t.pos;
  }
  for (const m of p.memos) if (/^i/.test(m.up) || split.has(m.up?.slice(1))) delete m.pos;
  p.rows = true;
}

/* A project with nothing in it yet */
export const newPrep = (more) => ({
  id: id(),
  title: '',
  at: Date.now(),
  active: Date.now(),
  plans: [],
  notes: [],
  memos: [],
  files: [],
  turns: [],
  regions: [],
  links: [],
  rows: true, // ideas are rows in their answer
  edges: true, // places on the right of a box count from its edge
  ...more,
});

export class Prep {
  constructor(agent, send) {
    this.agent = agent;
    this.send = send;
    this.file = path.join(agent.dir, 'prep.json');
    const kept = readJson(this.file);
    this.data = Array.isArray(kept?.preps) ? kept : { preps: [] };
    if (this.data.preps.some((p) => !p.plans))
      writeJson(path.join(agent.dir, 'prep-before-1.12.json'), this.data); // 1.12 keeps plans in another way
    for (const p of this.data.preps) complete(p);
    for (const t of this.data.preps.flatMap((p) => p.turns))
      if (t.running) {
        t.running = false;
        t.error = 'stopped';
      }
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), WAIT.save);
  }

  flush() {
    clearTimeout(this.timer);
    writeJson(this.file, this.data);
  }

  keepFiles(dir) {
    return keepFiles(this, dir);
  }

  readFiles(quiet) {
    return readFiles(this, quiet);
  }

  tell(p) {
    p.active = Date.now();
    keepPlan(this, p);
    this.spaces?.sync(p, () => id(2));
    this.send({ type: 'prep', prep: this.view(p) });
    this.save();
  }

  /* The page gets each version's differences, not a copy of every plan */
  view(p) {
    const { gone, ...q } = p;
    return {
      ...q,
      plans: p.plans.map((x) => ({
        ...x,
        flags: check(x.plan, { odd: x.odd || [] }),
        log: x.log.map((v, i) => ({
          v: v.v,
          at: v.at,
          by: v.by,
          turn: v.turn,
          message: v.message,
          diff: diff(i ? x.log[i - 1].plan : EMPTY(), v.plan),
        })),
      })),
      turns: p.turns.map(({ session, seen, ...t }) => t),
    };
  }

  all() {
    return { preps: this.data.preps.map((p) => this.view(p)) };
  }

  get(pid) {
    return this.data.preps.find((p) => p.id === pid) || null;
  }

  get busy() {
    return this.data.preps.some((p) => p.turns.some((t) => t.running));
  }

  make({ title } = {}) {
    const p = newPrep({ title: str(title, 120).trim() });
    this.data.preps.unshift(p);
    this.tell(p);
    return { prep: p.id };
  }

  rename({ prep, title }) {
    const p = this.get(prep);
    const t = str(title, 120).trim();
    if (!p || !t) return;
    p.title = t;
    this.tell(p);
  }

  /* Stops one answer. The agent doesn't know Prep's answers, so it's told whether this one is being made. */
  stop({ id }) {
    const t = this.data.preps.flatMap((p) => p.turns).find((x) => x.id === id);
    if (t?.running) this.agent.stop(id, true);
  }

  drop({ prep }) {
    const p = this.get(prep);
    if (!p) return;
    for (const t of p.turns) this.stop(t);
    for (const x of p.plans) if (x.file) this.files?.drop(x.file);
    for (const r of p.regions) this.spaces?.drop(r);
    this.data.preps = this.data.preps.filter((x) => x !== p);
    this.send({ type: 'prepGone', gone: prep });
    this.save();
  }

  place(options) {
    return placeAll(this, options);
  }

  link(options) {
    return linkTurns(this, options);
  }

  cut(options) {
    return cutTurn(this, options);
  }

  edit(options) {
    return editPlan(this, options);
  }

  lines(options) {
    return editLines(this, options);
  }

  back(options) {
    return goBack(this, options);
  }

  note(options) {
    return changeNote(this, options);
  }

  mark(options) {
    return markIdea(this, options);
  }

  memo(options) {
    return changeMemo(this, options);
  }

  fileBox(options) {
    return changeFile(this, options);
  }

  know(options) {
    return knowPlan(this, options);
  }

  renamePlan(options) {
    return renamePlan(this, options);
  }

  dropPlan(options) {
    return dropPlan(this, options);
  }

  say(options) {
    return ask(this, options);
  }

  again(options) {
    return askAgain(this, options);
  }
}

/* Prep has one agent of its own, working in an empty folder */
export function openPrep(send) {
  const root = path.join(home(), 'prep');
  makeDir(root);
  const prep = new Prep(new Agent(root, send), send);
  prep.keepFiles(path.join(home(), 'prep-plans'));
  sweepUploads(prep.agent, prep.data);
  return prep;
}
