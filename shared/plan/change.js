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
  const w = opened(structuredClone(doc), r, known);
  for (const line of r.lines) (line.act ? putAction : LINES[line.k])?.(w, line);
  for (const s of stepsOf(w.doc)) sum(s);
  w.doc.parts = w.doc.parts.slice(0, 60);
  return { doc: w.doc, notes: w.notes, odd: w.odd, renamed: w.renamed };
}

/* A plan while lines go into it. at: the part, step and action the last line was about. as: ids that were taken -> the ones they got instead */
function opened(doc, r, known) {
  doc.wires ||= [];
  doc.passes ||= [];
  return {
    doc,
    change: r.change,
    known,
    as: new Map(),
    used: idsOf(doc),
    mentioned: r.lines.map((x) => x.id || ''),
    at: { part: null, step: null, act: null },
    notes: [],
    odd: [...r.odd],
    renamed: false,
  };
}

const nameNow = (w, id) => w.as.get(id) || id;
/** Whether the writer can mean something that is already in the plan. */
const meant = (w, id) => w.used.has(nameNow(w, id)) && (w.as.has(id) || !w.known || w.known.has(id));
const findPart = (w, id) => w.doc.parts.find((p) => p.id === nameNow(w, id));

/** -> [the part it is in, the step], or nothing */
function findStep(w, id) {
  for (const p of w.doc.parts) {
    const s = p.steps.find((x) => x.id === nameNow(w, id));
    if (s) return [p, s];
  }
  return [];
}

/** -> [the step it is in, the action], or nothing */
function findAction(w, id) {
  for (const s of stepsOf(w.doc)) {
    const b = s.blocks.find((x) => x.id === nameNow(w, id));
    if (b) return [s, b];
  }
  return [];
}

function newId(w, id, letter) {
  let n = id;
  if (!n || w.used.has(n)) {
    n = nextId([...w.used, ...w.mentioned], letter);
    if (id) w.as.set(id, n);
    w.renamed = true;
  }
  w.used.add(n);
  return n;
}

const putAfter = (all, one, added) => all.splice(one ? all.indexOf(one) + 1 : all.length, 0, added);

/* Wires and passes of actions that are gone go too */
function forget(w, gone) {
  w.doc.wires = w.doc.wires.filter((x) => !gone.has(x[0]) && !gone.has(x[1]));
  w.doc.passes = w.doc.passes.filter((x) => !gone.has(x[0]) && !gone.has(x[2]));
}

function currentPart(w) {
  w.at.part ||= w.doc.parts.at(-1);
  if (!w.at.part) {
    w.at.part = { id: '', title: '', steps: [] };
    w.doc.parts.push(w.at.part);
  }
  return w.at.part;
}

function putPart(w, x) {
  let p = w.change && meant(w, x.id) ? findPart(w, x.id) : null;
  if (!p) {
    if (x.bare) return w.odd.push('part ' + x.id);
    p = { id: newId(w, x.id, 'p'), title: '', steps: [] };
    putAfter(w.doc.parts, w.at.part, p);
  }
  if (!x.bare) p.title = str(x.f[0], LIMIT.part);
  w.at = { part: p, step: null, act: null };
}

function putStep(w, x) {
  let [p, s] = w.change && meant(w, x.id) ? findStep(w, x.id) : [];
  if (!s) {
    if (x.bare) return w.odd.push('step ' + x.id);
    p = currentPart(w);
    s = sum({ id: newId(w, x.id, 's'), title: '', detail: '', check: '', touch: [], blocks: [] });
    if (x.done && !w.change) s.done = true;
    putAfter(p.steps, w.at.step, s);
  }
  if (!x.bare) s.title = str(x.f[0], LIMIT.title);
  w.at = { part: p, step: s, act: null };
}

/* about, check and touch belong to the step above them */
const forStep = (put) => (w, x) => (w.at.step ? put(w.at.step, x.f[0]) : w.odd.push(x.k + ' | ' + x.f[0]));

function putAction(w, x) {
  let [s, b] = w.change && meant(w, x.id) ? findAction(w, x.id) : [];
  if (!b) {
    s = w.at.step;
    if (x.bare || !s) return w.odd.push(`${x.k} ${x.id} ${x.aim || ''}`.trim());
    b = { id: newId(w, x.id, 'a') };
    putAfter(s.blocks, w.at.act, b);
  }
  if (!x.bare) {
    const { id } = b;
    for (const k of Object.keys(b)) delete b[k];
    Object.assign(b, {
      id,
      kind: x.k,
      ...aim(x.k, x.aim),
      role: str(x.f[0], LIMIT.role),
      why: str(x.f.slice(1).join(' | '), LIMIT.why),
    });
  }
  w.at = { part: w.doc.parts.find((p) => p.steps.includes(s)), step: s, act: b };
}

/* wire a1 > a2 > a3 is two wires */
const pairs = (w, x) => x.p.slice(1).map((to, i) => [nameNow(w, x.p[i]), nameNow(w, to)]);
const sameLink = (a) => (b) => a.every((v, i) => v === b[i]);
const passOf = (w, x) => [nameNow(w, x.p[0]), str(x.p[1], 80), nameNow(w, x.p[2]), str(x.p[3], 80)];

function dropOne(w, x) {
  const { at, doc } = w;
  const known = meant(w, x.id);
  const p = known && findPart(w, x.id);
  const [inPart, s] = known ? findStep(w, x.id) : [];
  const [inStep, b] = known ? findAction(w, x.id) : [];
  if (p) {
    doc.parts = doc.parts.filter((y) => y !== p);
    forget(w, new Set(p.steps.flatMap((y) => y.blocks.map((z) => z.id))));
  } else if (s) {
    inPart.steps = inPart.steps.filter((y) => y !== s);
    forget(w, new Set(s.blocks.map((y) => y.id)));
  } else if (b) {
    inStep.blocks = inStep.blocks.filter((y) => y !== b);
    forget(w, new Set([b.id]));
  } else return w.odd.push('drop ' + x.id);
  if (at.part === p) at.part = null;
  if (at.step === s || p) at.step = null;
  at.act = null;
}

/* A step goes after a step or to the end of a part, an action after an action or to the end of a step */
function moveOne(w, x) {
  const [fromPart, s] = findStep(w, x.id);
  const [fromStep, b] = findAction(w, x.id);
  const [toPart, afterStep] = findStep(w, x.to);
  const [toStep, afterAction] = findAction(w, x.to);
  const part = findPart(w, x.to);
  if (s && (afterStep || part) && s !== afterStep) {
    fromPart.steps = fromPart.steps.filter((y) => y !== s);
    if (part) part.steps.push(s);
    else putAfter(toPart.steps, afterStep, s);
  } else if (b && (afterAction || afterStep) && b !== afterAction) {
    fromStep.blocks = fromStep.blocks.filter((y) => y !== b);
    if (afterStep) afterStep.blocks.push(b);
    else putAfter(toStep.blocks, afterAction, b);
  } else w.odd.push(`move ${x.id} > ${x.to}`);
}

/* What each kind of line does. Lines about an action (fn, edit, ...) go to putAction. */
const LINES = {
  goal: (w, x) => {
    if (x.f[0]) w.doc.goal = str(x.f[0], LIMIT.goal);
  },
  part: putPart,
  step: putStep,
  about: forStep((s, text) => (s.detail = str(text, LIMIT.detail))),
  check: forStep((s, text) => (s.check = str(text, LIMIT.check))),
  touch: forStep((s, text) => (s.touch = text.split(',').map(path1).filter(Boolean))),
  wire: (w, x) => {
    for (const one of pairs(w, x)) if (!w.doc.wires.some(sameLink(one))) w.doc.wires.push(one);
  },
  unwire: (w, x) => {
    for (const one of pairs(w, x)) w.doc.wires = w.doc.wires.filter((y) => !sameLink(one)(y));
  },
  pass: (w, x) => {
    const one = passOf(w, x);
    if (!w.doc.passes.some(sameLink(one))) w.doc.passes.push(one);
  },
  unpass: (w, x) => {
    const one = passOf(w, x);
    w.doc.passes = w.doc.passes.filter((y) => !sameLink(one)(y));
  },
  drop: dropOne,
  move: moveOne,
  note: (w, x) => w.notes.push({ id: x.id, kind: x.kind, text: str(x.f[0], LIMIT.note) }),
};

/* A whole file or a whole plan -> { doc, notes, odd } */
export const parse = (text) => {
  const r = read(text);
  return { ...apply(EMPTY(), { ...r, change: false }), version: r.version, conflict: r.conflict };
};
