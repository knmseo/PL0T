/* The plan of each project in Prep as a file, so other tools can read and change it. */
import fs from 'fs';
import path from 'path';
import { PlanFiles } from '../agent/plan-files.js';
import { WAIT } from '../config.js';
import { commitPlan, housed } from './plan.js';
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

export function readFiles(preps, quiet = false) {
  if (!preps.files) return;
  for (const p of preps.data.preps) if (preps.spaces.sync(p, () => id(2)) && !quiet) preps.tell(p);
  const names = preps.files.names();
  for (const p of preps.data.preps)
    if (p.file && !p.unsaved) {
      const f = preps.files.look(p.file);
      if (!f || f.same) {
        delete p.trouble;
        continue;
      }
      if (f.trouble) {
        if (p.trouble !== f.trouble) {
          p.trouble = f.trouble;
          if (!quiet) preps.tell(p);
        }
        continue;
      }
      delete p.trouble;
      takeFile(preps, p, f);
      if (!quiet) preps.tell(p);
    }
  for (const n of names)
    if (!preps.data.preps.some((p) => p.file && preps.files.has([n], p.file))) {
      const f = preps.files.look(n, true);
      if (!f || f.trouble) continue;
      const p = newPrep({ title: f.doc.goal.slice(0, 80), file: n });
      takeFile(preps, p, f);
      preps.data.preps.unshift(p);
      if (!quiet) preps.tell(p);
    }
}

function takeFile(preps, p, f) {
  p.odd = f.odd;
  commitPlan(preps, p, housed(f.doc), {
    by: 'you',
    message: p.log.length ? 'Edited in the plan file' : 'Read from a file',
    alone: true,
  });
  const now = Date.now();
  const left = new Set(f.notes.map((n) => n.id));
  for (const n of p.notes.filter(shared))
    if (!left.has(n.id)) (p.gone ||= []).push({ id: n.id, text: n.text, at: now });
  p.notes = [
    ...p.notes.filter((n) => !shared(n)),
    ...f.notes
      .filter((n) => n.text)
      .map((n) => {
        const o = n.id && p.notes.find((y) => y.id === n.id);
        return o
          ? o.text === n.text && o.kind === n.kind
            ? o
            : { ...o, text: n.text, kind: n.kind, at: now }
          : { id: n.id || id(2), text: n.text, kind: n.kind, by: 'you', at: now };
      }),
  ];
}

export function keepPlan(preps, p) {
  if (!preps.files || p.trouble || !(p.plan.parts.length || p.notes.length)) return;
  const name = p.file || preps.files.name(p.title || p.plan.goal);
  const bare = (l) => l.map((n) => ({ id: n.id, kind: n.kind, text: n.text }));
  const notes = bare(p.notes.filter(shared));
  const join = (base, now) => {
    const has = (l, n) => l.some((x) => x.text === n.text);
    return {
      notes: [
        ...notes.filter((n) => !has(base.notes, n) || has(now.notes, n)),
        ...now.notes.filter((n) => !has(base.notes, n) && !has(notes, n)),
      ],
      odd: now.odd,
    };
  };
  const r = preps.files.save(name, p.plan, { notes, odd: p.odd || [], join });
  if (r.trouble) p.trouble = r.trouble;
  if (r.joined) takeFile(preps, p, { ...r.joined, ...join(r.joined.base, r.joined) });
  if (r.failed) p.unsaved = String(r.failed);
  else {
    p.file = name;
    delete p.unsaved;
  }
}
