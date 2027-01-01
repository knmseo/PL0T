/* Several boxes at once: drag a frame around them or Shift-click them, then move them, ask about them together, make one plan from them, and so on. */
import { ideaIn, ideaText } from '../../shared/ideas.js';
import { prepSay } from './ask.js';
import { newKey, partsOf, turnIn } from './boxes.js';
import { fileIn } from './file-boxes.js';
import { boxOf } from './ideas.js';
import { memoIn } from './memos.js';
import { drawPrep } from './prep.js';
import { newArea } from './place.js';
import { focusBlank } from './space.js';
import { R, keepPrep, prepNow } from './state.js';
import { copyOut } from '../shared/copy.js';
import { say } from '../shared/menu.js';
import { num, w } from '../shared/text.js';
import { PLANE } from '../space/layout.js';

/* Adds one, or takes it out again. Also an idea that is a row in its answer. The box you were at is the first of them. */
export function pickMany(id) {
  const first = R.plane.pick;
  if (!R.picked.size && first && first !== boxOf(prepNow(), id)) R.picked.add(first);
  R.picked.has(id) ? R.picked.delete(id) : R.picked.add(id);
  pickedNow();
}

function pickedNow() {
  getSelection()?.removeAllRanges();
  R.plane.choose(null);
  drawPrep();
}

/** What the space says you picked. how: true adds them, 'flip' adds or takes away, nothing starts over */
export function pickBoxes(ids, how) {
  if (how === 'flip') return ids.forEach(pickMany);
  if (!how && ids.length < 2) {
    pickNone();
    if (ids.length) R.plane.choose(ids[0]);
    return;
  }
  const before = how ? [...R.picked, ...(R.plane.pick ? [R.plane.pick] : [])] : [];
  R.picked = new Set([...before, ...ids]);
  pickedNow();
}

export const pickAll = () => pickBoxes(R.plane.boxes.filter((b) => !b.fresh).map((b) => b.id));

/** Closes them all to their title, or opens them when they all are */
export function shutMany(ids) {
  const shut = !ids.every((id) => R.shut.has(id));
  for (const id of ids) if (!R.plane.get(id)?.keepOpen) shut ? R.shut.add(id) : R.shut.delete(id);
  keepPrep();
  drawPrep();
}

/** A region around the lines they belong to */
export function regionAroundMany() {
  const pl = R.plane;
  const roots = new Set([...R.picked].map((id) => pl.rootOf(boxOf(prepNow(), id))));
  const l = pl.boxes.filter((b) => roots.has(pl.rootOf(b.id))).map((b) => pl.box.get(b.id));
  if (!l.length) return;
  const x = Math.min(...l.map((r) => r.x)) - PLANE.side;
  const y = Math.min(...l.map((r) => r.y)) - PLANE.top;
  pickNone();
  newArea(null, {
    x,
    y,
    w: Math.max(...l.map((r) => r.x + r.w)) + PLANE.side - x,
    h: Math.max(...l.map((r) => r.y + r.h)) + PLANE.side - y,
  });
}

export function pickNone() {
  if (!R.picked.size) return false;
  R.picked.clear();
  drawPrep();
  return true;
}

/* The answers and ideas among them, each once. A question stands for its answer. Memos are never sent. */
function about() {
  const all = new Map();
  for (const id of R.picked) {
    const { kind, turn, idea } = partsOf(id);
    if (/[qai]/.test(kind) && turnIn(prepNow(), id)?.full)
      all.set(`${turn}.${idea || ''}`, { turn, ...(idea ? { idea } : {}) });
  }
  return [...all.values()];
}

/* When all of them sit in one region, the question goes in there too */
function regionOfAll() {
  const all = new Set([...R.picked].map((id) => R.plane.zoneOf(boxOf(prepNow(), id))));
  return all.size === 1 ? [...all][0] : null;
}

export function askMany() {
  const what = about();
  const refs = [...R.picked]
    .map((id) => fileIn(prepNow(), id))
    .filter(Boolean)
    .map(({ file }) => ({ file }));
  if (!what.length && !refs.length) return say(w('mm_never'), 5000);
  const area = regionOfAll();
  const b = {
    id: newKey(),
    from: null,
    ...(what.length ? { about: what } : {}),
    ...(refs.length ? { refs } : {}),
    at: R.plane.freeSpot(null, null, area),
    ...(area ? { region: area } : {}),
  };
  R.blanks.push(b);
  R.picked.clear();
  keepPrep();
  drawPrep();
  focusBlank(b);
}

export function planFromMany() {
  const what = about();
  if (!what.length) return say(w('mm_never'), 5000);
  const area = regionOfAll();
  const at = R.plane.freeSpot(null, null, area);
  R.picked.clear();
  return prepSay(prepNow(), w('pl_sayPicked'), {
    about: what,
    make: 'line',
    pos: at,
    ...(area ? { region: area } : {}),
  });
}

/* One box as Markdown */
export function boxText(p, id) {
  const { kind, idea } = partsOf(id);
  if (kind === 'm') return memoIn(p, id)?.text || '';
  if (kind === 'f') return fileIn(p, id)?.file.name || '';
  const t = turnIn(p, id);
  if (!t) return '';
  if (kind === 'q') return t.text;
  return idea && ideaIn(t, idea) ? ideaText(t, idea) : t.full || '';
}

export const copyMany = () => {
  copyOut(
    [...R.picked]
      .map((id) => boxText(prepNow(), id))
      .filter(Boolean)
      .join('\n\n---\n\n'),
  );
  pickNone();
};

export const manyTools = () =>
  `<span class="hi">${num(R.picked.size, 'r_pickedN')}</span><button data-r="askmany" class="main">${w('r_askMany')}</button><button data-r="planmany">+ ${w('plan1')}</button><button data-r="copymany">${w('cp')}</button><button class="x2" data-r="nomany" aria-label="${w('close')}" title="${w('close')}">x</button>`;

/* A whole line as Markdown: what was asked and answered from its start down to here */
export function lineText(p, t) {
  const up = [];
  for (let x = t; x; x = p.turns.find((y) => y.id === x.from)) up.unshift(x);
  return up
    .map((x) => {
      const idea =
        x.idea &&
        ideaIn(
          p.turns.find((y) => y.id === x.from),
          x.idea,
        );
      const about = x.words || idea?.title;
      return `**${w('you')}:** ${about ? `(“${about}”) ` : ''}${x.text}\n\n${x.full || ''}`.trim();
    })
    .join('\n\n');
}
