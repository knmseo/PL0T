/* The plans of each project in Prep as files, so other tools can read and change them. */
import fs from 'fs';
import path from 'path';
import { PlanFiles } from '../agent/plan-files.js';
import { WAIT } from '../config.js';
import { commitPlan, housed } from './plan.js';
import { nameOf, newPlan } from './plans.js';
import { id, newPrep } from './prep.js';
import { RegionFiles, shared } from './regions.js';

/* Each plan is also a file, with its notes. A change made there counts as yours. A file you put there becomes a project. */
export function keepFiles(preps, dir) {
  preps.files = new PlanFiles(dir);
  preps.spaces = new RegionFiles(path.join(path.dirname(dir), 'prep-regions'));
  for (const p of preps.data.preps) preps.spaces.sync(p, () => id(2));
  readFiles(preps, true);
  for (const p of preps.data.preps) keepPlan(preps, p);
  preps.save();
  clearTimeout(preps.retry);
  try {
    preps.seeing = fs.watch(dir, () => {
      clearTimeout(preps.retry);
      preps.retry = setTimeout(() => readFiles(preps), WAIT.plans);
    });
    preps.seeing.on('error', () => {});
    preps.seeing.unref();
  } catch {
    /* read again when a chat speaks */
  }
}

/* What changed in one plan's file. True when something is different now */
function readPlan(preps, p, x) {
  const f = preps.files.look(x.file);
  if (!f || f.same) {
    delete x.trouble;
    return false;
  }
  if (f.trouble) {
    const news = x.trouble !== f.trouble;
    x.trouble = f.trouble;
    return news;
  }
  delete x.trouble;
  takeFile(preps, p, x, f);
  return true;
}

export function readFiles(preps, quiet = false) {
  if (!preps.files) return;
  const tell = (p) => quiet || preps.tell(p);
  const { preps: all } = preps.data;
  for (const p of all) if (preps.spaces.sync(p, () => id(2))) tell(p);
  const names = preps.files.names();
  for (const p of all) {
    const news = p.plans.filter((x) => x.file && !x.unsaved && readPlan(preps, p, x));
    if (news.length) tell(p);
  }
  const known = (n) => all.some((p) => p.plans.some((x) => x.file && preps.files.has([n], x.file)));
  for (const n of names) {
    const f = !known(n) && preps.files.look(n, true);
    if (!f || f.trouble) continue;
    const x = newPlan({ file: n });
    const p = newPrep({ title: f.doc.goal.slice(0, 80), plans: [x] });
    takeFile(preps, p, x, f);
    all.unshift(p);
    tell(p);
  }
}

/* The notes for everyone are in the file of the first plan */
const holdsNotes = (p, x) => p.plans[0] === x;

function takeFile(preps, p, x, f) {
  x.odd = f.odd;
  commitPlan(preps, p, x, housed(f.doc), {
    by: 'you',
    message: x.log.length ? 'Edited in the plan file' : 'Read from a file',
    alone: true,
  });
  if (holdsNotes(p, x)) takeNotes(p, f.notes);
}

function takeNotes(p, notes) {
  const now = Date.now();
  const left = new Set(notes.map((n) => n.id));
  for (const n of p.notes.filter(shared))
    if (!left.has(n.id)) (p.gone ||= []).push({ id: n.id, text: n.text, at: now });
  const taken = (n) => {
    const o = n.id && p.notes.find((y) => y.id === n.id);
    if (!o) return { id: n.id || id(2), text: n.text, kind: n.kind, by: 'you', at: now };
    return o.text === n.text && o.kind === n.kind ? o : { ...o, text: n.text, kind: n.kind, at: now };
  };
  p.notes = [...p.notes.filter((n) => !shared(n)), ...notes.filter((n) => n.text).map(taken)];
}

/* Writes every plan of a project to its file, with the notes for everyone in the first one */
export function keepPlan(preps, p) {
  if (!preps.files) return;
  for (const x of p.plans) if (!x.trouble) keepOne(preps, p, x);
}

function keepOne(preps, p, x) {
  const bare = (l) => l.map((n) => ({ id: n.id, kind: n.kind, text: n.text }));
  const notes = holdsNotes(p, x) ? bare(p.notes.filter(shared)) : [];
  if (!x.plan.parts.length && !notes.length) return;
  const name = x.file || preps.files.name(nameOf(p, x));
  const join = (base, now) => {
    const has = (l, n) => l.some((y) => y.text === n.text);
    return {
      notes: [
        ...notes.filter((n) => !has(base.notes, n) || has(now.notes, n)),
        ...now.notes.filter((n) => !has(base.notes, n) && !has(notes, n)),
      ],
      odd: now.odd,
    };
  };
  const r = preps.files.save(name, x.plan, { notes, odd: x.odd || [], join });
  if (r.trouble) x.trouble = r.trouble;
  if (r.joined) takeFile(preps, p, x, { ...r.joined, ...join(r.joined.base, r.joined) });
  if (r.failed) x.unsaved = String(r.failed);
  else {
    x.file = name;
    delete x.unsaved;
  }
}
