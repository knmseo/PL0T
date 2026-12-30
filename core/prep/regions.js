/* A region is a box around some lines of Prep's open space. The lines in it know each other's notes, though each stays a conversation of its own.
   What they share is one file per region, in prep-regions in the .pl0t folder of your home folder. Each line has its own part, kept short and changed in place:

     pl0t region 1 | Selling tickets

     decided 3f2a | Tickets are sold on the site        what nobody said on a line goes first
     line 9c1b2d3e | How do others sell tickets?
     rejected a01b | A separate ticket service, it takes 10 percent
     open 77c0 | Refunds after the doors open

   You can change the file by hand. A line without a word in front counts as found. */
import fs from 'fs';
import path from 'path';
import { LIMIT } from '../../shared/plan.js';
import { writeText } from '../shared/disk.js';
import { mark } from '../shared/values.js';

const WORD = { decision: 'decided', rejected: 'rejected', open: 'open', fact: 'found' };
const KIND = Object.fromEntries(Object.entries(WORD).map(([k, v]) => [v, k]));
export const kindOf = (x) => KIND[String(x || '').toLowerCase()] || (Object.hasOwn(WORD, x) ? x : 'fact');
const one = (x) =>
  String(x ?? '')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
export const shared = (n) => !n.line && !n.region; // shared: known on every line, in a region or not
const rootsIn = (p, rid) => p.turns.filter((t) => !t.from && t.region === rid);
export const titleOf = (t) => one(t.name || t.title || t.text).slice(0, 80);

export function write(p, r) {
  const put = (n) => `${WORD[n.kind] || 'found'} ${n.id} | ${one(n.text)}`;
  const l = [`pl0t region 1 | ${one(r.name)}`, '', ...p.notes.filter((n) => n.region === r.id).map(put)];
  for (const t of rootsIn(p, r.id))
    l.push(
      ...(l.at(-1) === '' ? [] : ['']),
      `line ${t.id} | ${titleOf(t)}`,
      ...p.notes.filter((n) => n.line === t.id).map(put),
    );
  return l.join('\n') + '\n';
}

export function parse(text) {
  const rows = String(text)
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/);
  const head = /^pl0t region (\d+)\s*\|\s*(.*)$/.exec(rows[0] || '');
  if (!head || +head[1] > 1) return null;
  const out = { name: head[2].trim(), notes: [] };
  let line = null;
  for (const x of rows.slice(1)) {
    const s = x.trim();
    if (!s) continue;
    const a = /^line\s+(\w+)\s*(?:\||$)/.exec(s);
    if (a) {
      line = a[1];
      continue;
    }
    const m = /^(decided|rejected|open|found)(?:\s+(\w{2,12}))?\s*\|\s*(.+)$/i.exec(s);
    out.notes.push(
      m
        ? { kind: kindOf(m[1]), id: m[2] || '', text: m[3].trim().slice(0, LIMIT.note), line }
        : { kind: 'fact', id: '', text: s.replace(/^[-*]\s+/, '').slice(0, LIMIT.note), line },
    );
  }
  return out;
}

/* Takes over what you changed in the file. Only this region's notes; the rest isn't in there. */
export function take(p, r, f, newId) {
  const now = Date.now();
  const lines = new Set(rootsIn(p, r.id).map((t) => t.id));
  const here = (n) => n.region === r.id || lines.has(n.line);
  const was = new Map(p.notes.filter(here).map((n) => [n.id, n]));
  const got = [];
  for (const x of f.notes) {
    const place = lines.has(x.line) ? { line: x.line } : { region: r.id };
    const o = was.get(x.id);
    if (o) {
      was.delete(x.id);
      const same = o.text === x.text && o.kind === x.kind && (o.line || null) === (place.line || null);
      got.push(
        same
          ? o
          : {
              id: o.id,
              by: 'you',
              at: now,
              turn: o.turn,
              ...(o.idea ? { idea: o.idea } : {}),
              text: x.text,
              kind: x.kind,
              ...place,
            },
      );
    } else got.push({ id: newId(), by: 'you', at: now, text: x.text, kind: x.kind, ...place });
  }
  p.gone = [...(p.gone || []), ...[...was.values()].map((n) => ({ id: n.id, text: n.text, at: now }))].slice(
    -60,
  );
  p.notes = [...p.notes.filter((n) => !here(n)), ...got];
  if (f.name) r.name = f.name.slice(0, 80);
}

export class RegionFiles {
  constructor(dir) {
    this.dir = dir;
  }

  at(r) {
    return path.join(this.dir, r.file);
  }

  /* The file is called after the project and the region, also when you rename them */
  name(p, r) {
    const slug = one(`${p.title || 'plan'} ${r.name}`)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    return `${slug || 'region'}-${r.id.slice(0, 4)}.md`;
  }

  /* Reads what you changed, then writes what is true now */
  sync(p, newId) {
    let news = false;
    for (const r of p.regions || []) {
      const want = this.name(p, r);
      if (r.file && r.file !== want)
        try {
          fs.renameSync(this.at(r), path.join(this.dir, want));
        } catch {
          /* it isn't there yet */
        }
      r.file = want;
      let disk = null;
      try {
        disk = fs.readFileSync(this.at(r), 'utf8');
      } catch {
        /* not written yet, or you removed it: it's made again */
      }
      if (disk != null && r.wrote && mark(disk) !== r.wrote) {
        const f = parse(disk);
        if (f) {
          take(p, r, f, newId);
          news = true;
        }
      }
      const text = write(p, r);
      if (text !== disk)
        try {
          writeText(this.at(r), text);
        } catch {
          continue;
        }
      r.wrote = mark(text);
    }
    return news;
  }

  drop(r) {
    if (r.file) fs.rmSync(this.at(r), { force: true });
  }
}
