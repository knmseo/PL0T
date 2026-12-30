/* Applies a change to a plan, line by line. Ids that are already taken get new ones. */
import { EMPTY, LIMIT, actsOf, aim, path1, read, stepsOf, str, sum } from './format.js';

/* The numbers go on from the highest one there is */
export function nextId(used, letter) {
  let n = 0;
  for (const x of used) {
    const m = /^([a-z]+)(\d{1,5})$/.exec(x);
    if (m && m[1] === letter) n = Math.max(n, +m[2]);
  }
  return letter + (n + 1);
}

export const idsOf = (doc) =>
  new Set(
    [...doc.parts.map((p) => p.id), ...stepsOf(doc).map((s) => s.id), ...actsOf(doc).map((b) => b.id)].filter(
      Boolean,
    ),
  );

/* Puts lines into a plan. A whole plan goes into an empty one. In a change:
     a known id with new text replaces it      a new id goes after the line above it      a known id alone says where
     drop s3 / drop a4      move s3 > s5 (after it)      unwire a1 > a2, unpass a1.x > a2.x
   known: the ids the writer was told about. An id that is in the plan but not in there was made by someone else meanwhile, so the new thing gets another one. */
export function apply(doc, r, known = null) {
  const out = structuredClone(doc);
  const as = new Map();
  const used = idsOf(out);
  const odd = [...r.odd];
  const at = { part: null, step: null, act: null };
  let renamed = false;
  out.wires ||= [];
  out.passes ||= [];
  const notes = [];
  const is = (id) => as.get(id) || id;
  const theirs = (id) => used.has(is(id)) && (as.has(id) || !known || known.has(id));
  const part = (id) => out.parts.find((p) => p.id === is(id));
  const home = (id) => {
    for (const p of out.parts) {
      const s = p.steps.find((x) => x.id === is(id));
      if (s) return [p, s];
    }
    return [];
  };
  const act = (id) => {
    for (const s of stepsOf(out)) {
      const b = s.blocks.find((x) => x.id === is(id));
      if (b) return [s, b];
    }
    return [];
  };
  const make = (id, letter) => {
    let n = id;
    if (!n || used.has(n)) {
      n = nextId([...used, ...r.lines.map((x) => x.id || '')], letter);
      if (id) as.set(id, n);
      renamed = true;
    }
    used.add(n);
    return n;
  };
  const after = (l, x, y) => l.splice(x ? l.indexOf(x) + 1 : l.length, 0, y);
  const forget = (gone) => {
    out.wires = out.wires.filter((x) => !gone.has(x[0]) && !gone.has(x[1]));
    out.passes = out.passes.filter((x) => !gone.has(x[0]) && !gone.has(x[2]));
  };
  const here = () => {
    if (!at.part) {
      at.part = out.parts.at(-1);
      if (!at.part) {
        at.part = { id: '', title: '', steps: [] };
        out.parts.push(at.part);
      }
    }
    return at.part;
  };
  for (const x of r.lines) {
    if (x.k === 'goal') {
      if (x.f[0]) out.goal = str(x.f[0], LIMIT.goal);
    } else if (x.k === 'part') {
      let p = r.change && theirs(x.id) ? part(x.id) : null;
      if (!p) {
        if (x.bare) {
          odd.push('part ' + x.id);
          continue;
        }
        p = { id: make(x.id, 'p'), title: '', steps: [] };
        after(out.parts, at.part, p);
      }
      if (!x.bare) p.title = str(x.f[0], LIMIT.part);
      Object.assign(at, { part: p, step: null, act: null });
    } else if (x.k === 'step') {
      let [p, s] = r.change && theirs(x.id) ? home(x.id) : [];
      if (!s) {
        if (x.bare) {
          odd.push('step ' + x.id);
          continue;
        }
        p = here();
        s = sum({ id: make(x.id, 's'), title: '', detail: '', check: '', touch: [], blocks: [] });
        if (x.done && !r.change) s.done = true;
        after(p.steps, at.step, s);
      }
      if (!x.bare) s.title = str(x.f[0], LIMIT.title);
      Object.assign(at, { part: p, step: s, act: null });
    } else if (/^(about|check|touch)$/.test(x.k)) {
      if (!at.step) {
        odd.push(x.k + ' | ' + x.f[0]);
        continue;
      }
      if (x.k === 'about') at.step.detail = str(x.f[0], LIMIT.detail);
      else if (x.k === 'check') at.step.check = str(x.f[0], LIMIT.check);
      else at.step.touch = x.f[0].split(',').map(path1).filter(Boolean);
    } else if (x.act) {
      let [s, b] = r.change && theirs(x.id) ? act(x.id) : [];
      if (!b) {
        s = at.step;
        if (x.bare || !s) {
          odd.push(`${x.k} ${x.id} ${x.aim || ''}`.trim());
          continue;
        }
        b = { id: make(x.id, 'a') };
        after(s.blocks, at.act, b);
      }
      if (!x.bare) {
        const id = b.id;
        for (const k of Object.keys(b)) delete b[k];
        Object.assign(b, {
          id,
          kind: x.k,
          ...aim(x.k, x.aim),
          role: str(x.f[0], LIMIT.role),
          why: str(x.f.slice(1).join(' | '), LIMIT.why),
        });
      }
      Object.assign(at, { part: out.parts.find((p) => p.steps.includes(s)), step: s, act: b });
    } else if (x.k === 'wire')
      x.p.slice(1).forEach((to, i) => {
        const w = [is(x.p[i]), is(to)];
        if (!out.wires.some((y) => y[0] === w[0] && y[1] === w[1])) out.wires.push(w);
      });
    else if (x.k === 'unwire') {
      for (let i = 1; i < x.p.length; i++)
        out.wires = out.wires.filter((y) => !(y[0] === is(x.p[i - 1]) && y[1] === is(x.p[i])));
    } else if (x.k === 'pass' || x.k === 'unpass') {
      const w = [is(x.p[0]), str(x.p[1], 80), is(x.p[2]), str(x.p[3], 80)];
      const same = (y) => w.every((v, i) => v === y[i]);
      if (x.k === 'unpass') out.passes = out.passes.filter((y) => !same(y));
      else if (!out.passes.some(same)) out.passes.push(w);
    } else if (x.k === 'drop') {
      const id = is(x.id);
      const p = theirs(x.id) && part(x.id);
      const [ps, s] = theirs(x.id) ? home(x.id) : [];
      const [bs, b] = theirs(x.id) ? act(x.id) : [];
      if (p) {
        out.parts = out.parts.filter((y) => y !== p);
        forget(new Set(p.steps.flatMap((y) => y.blocks.map((z) => z.id))));
      } else if (s) {
        ps.steps = ps.steps.filter((y) => y !== s);
        forget(new Set(s.blocks.map((y) => y.id)));
      } else if (b) {
        bs.blocks = bs.blocks.filter((y) => y !== b);
        forget(new Set([id]));
      } else {
        odd.push('drop ' + x.id);
        continue;
      }
      if (at.part === p) at.part = null;
      if (at.step === s || p) at.step = null;
      at.act = null;
    } else if (x.k === 'move') {
      const [ps, s] = home(x.id);
      const [bs, b] = act(x.id);
      const [pt, st] = home(x.to);
      const [bt, to] = act(x.to);
      const pp = part(x.to);
      if (s && (st || pp) && s !== st) {
        ps.steps = ps.steps.filter((y) => y !== s);
        if (pp) pp.steps.push(s);
        else after(pt.steps, st, s);
      } else if (b && (to || st) && b !== to) {
        bs.blocks = bs.blocks.filter((y) => y !== b);
        if (st) st.blocks.push(b);
        else after(bt.blocks, to, b);
      } else odd.push(`move ${x.id} > ${x.to}`);
    } else if (x.k === 'note') notes.push({ id: x.id, kind: x.kind, text: str(x.f[0], LIMIT.note) });
  }
  for (const s of stepsOf(out)) sum(s);
  out.parts = out.parts.slice(0, 60);
  return { doc: out, notes, odd, renamed };
}

/* A whole file or a whole plan -> { doc, notes, odd } */
export const parse = (text) => {
  const r = read(text);
  return { ...apply(EMPTY(), { ...r, change: false }), version: r.version, conflict: r.conflict };
};
