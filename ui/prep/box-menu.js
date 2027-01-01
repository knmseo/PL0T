/* What you can do with one box: its menu, its keys, and what you decided about an idea. */
import { piecesOf } from '../../shared/ideas.js';
import { prepAsk } from './ask.js';
import { partsOf, turnIn, typed } from './boxes.js';
import { planFrom, planOfRegion, sayFrom } from './make.js';
import {
  askMany,
  boxText,
  lineText,
  pickAll,
  pickMany,
  pickNone,
  planFromMany,
  regionAroundMany,
  shutMany,
} from './many.js';
import {
  boxOf,
  markOf,
  pickedHere,
  putBack,
  rowOf,
  takeOut,
  toggleAllBoxes,
  toggleAllIdeas,
  toggleBox,
  toggleNth,
} from './ideas.js';
import { dropFile, fileIn, fileMenu, newFiles, removeFile } from './file-boxes.js';
import { dropMemo, memoIn, newMemo, writeMemo } from './memos.js';
import { blankOf, newArea } from './place.js';
import { drawPrep } from './prep.js';
import { dropBlank } from './space.js';
import { R, keepPrep, nameOfTurn, planNow, planTitle, prepDo, prepNow } from './state.js';
import { copyOut } from '../shared/copy.js';
import { esc } from '../shared/dom.js';
import { openMenu } from '../shared/menu.js';
import { sure } from '../shared/parts.js';
import { num, w } from '../shared/text.js';

// ---------- one box ----------
/* Everything asked from here on, and from there */
function after(p, t) {
  const all = new Set([t.id]);
  for (let n = 0; n !== all.size;) {
    n = all.size;
    for (const x of p.turns) if (all.has(x.from)) all.add(x.id);
  }
  return all.size - 1;
}

export async function dropBox(id) {
  const p = prepNow();
  const b = blankOf(id);
  if (b) {
    if (typed(b) && !(await sure(w('r_dropBlank'), w('remove')))) return;
    return dropBlank(b);
  }
  const m = memoIn(p, id);
  if (m) {
    if (await sure(w('mm_dropSure'), w('remove'))) dropMemo(p, m);
    return;
  }
  const f = fileIn(p, id);
  if (f) return dropFile(p, f);
  const { idea } = partsOf(id);
  const t = turnIn(p, id);
  if (!t) return;
  if (idea) return markIdea(id, 'rejected'); // a part of an answer can't go by itself, but you can say no to it
  const n = after(p, t);
  const text = n ? `${w('r_cutMany')} ${num(n, 'r_after')}` : w('r_cutOne');
  if (!(await sure(text, w('remove')))) return;
  prepDo('cut', { prep: p.id, turn: t.id });
  R.plane.pane.focus({ preventScroll: true });
}

/* All that are picked. A question takes what was asked from it along, so only the first of each line has to be said. */
export async function dropMany() {
  const p = prepNow();
  const ids = [...R.picked].filter((id) => !rowOf(p, id));
  if (!ids.length || !(await sure(`${w('r_cutPicked')} ${num(ids.length, 'rn_boxesN')}`, w('remove'))))
    return;
  const gone = new Set(ids.map((id) => turnIn(p, id)?.id).filter(Boolean));
  const inside = (t) => {
    for (let x = t, n = 0; x?.from && n < 999; n++) {
      if (gone.has(x.from)) return true;
      x = p.turns.find((y) => y.id === x.from);
    }
    return false;
  };
  R.picked.clear();
  for (const id of ids) {
    const m = memoIn(p, id);
    const f = fileIn(p, id);
    if (m) dropMemo(p, m);
    if (f) removeFile(p, f);
  }
  for (const turn of gone)
    if (!inside(p.turns.find((t) => t.id === turn))) prepDo('cut', { prep: p.id, turn });
  drawPrep();
  R.plane.pane.focus({ preventScroll: true });
}

/* What you decided about an idea. The same again takes it back. */
export function markIdea(id, as) {
  const p = prepNow();
  const { turn, idea } = partsOf(id);
  const now = markOf(p, turn, idea);
  prepDo('mark', { prep: p.id, turn, idea, as: now === as ? null : as });
}

export function foldBox(id) {
  R.folded.has(id) ? R.folded.delete(id) : R.folded.add(id);
  keepPrep();
  drawPrep();
}

const memoMenu = (p, id, m) => [
  ['mm_edit', () => writeMemo(m.id), 'Enter'],
  ['r_' + (R.shut.has(id) ? 'openBox' : 'closeBox'), () => toggleBox(id), 'C'],
  ['mm_ask', () => prepAsk(m.text)],
  ['r_copy', () => copyOut(m.text)],
  ...(m.up && m.pos ? [['r_usual', () => R.plane.remember({ spots: { [id]: null } })]] : []),
  null,
  ['remove', () => dropBox(id), 'Del'],
];

/* What you can do with an idea, wherever it is */
const ideaMenu = (id) => [
  ['nk_decided', () => markIdea(id, 'decision'), 'D'],
  ['nk_rejected', () => markIdea(id, 'rejected'), 'X'],
  ['r_deeper', () => sayFrom(id, w('r_deeperText'))],
];

/* An idea that is a row in its answer */
export function rowMenu(id, x, y) {
  const p = prepNow();
  const t = turnIn(p, id);
  openMenu(x, y, [
    ['r_beside', () => R.plane.ask({ from: boxOf(p, id), part: id }), 'Enter'],
    ...ideaMenu(id),
    ['pl_from', () => planFrom(id), 'P'],
    ['mm_beside', () => newMemo(id), 'M'],
    null,
    ['ik_out', () => takeOut(id)],
    ['r_copy', () => copyOut(boxText(p, id))],
    ['r_copyLine', () => copyOut(lineText(p, t))],
  ]);
}

/* An answer as a list of ideas, or as one text */
function piecesLine(p, t) {
  if (piecesOf(t.full || '').ideas.length < 2) return [];
  const on = !t.split;
  return [
    ...(on ? [] : [['r_allIdeas', () => toggleAllIdeas(t)]]),
    [
      on ? 'r_pieces' : 'r_whole',
      () => {
        t.split = on;
        prepDo('place', { prep: p.id, show: { [t.id]: on } });
        drawPrep();
      },
    ],
  ];
}

/* Which plan this line knows. It can be told about the one on the left, or forget its own. */
function planLines(p, t) {
  const x = planNow(p);
  const root = !t.from;
  return [
    ...(root && x && t.plan !== x.id
      ? [
          [
            '',
            () => prepDo('know', { prep: p.id, turn: t.id, of: x.id }),
            '',
            `${w('pl_tell')} ${esc(planTitle(p, x).slice(0, 40))}`,
          ],
        ]
      : []),
    ...(t.plan ? [['pl_forget', () => prepDo('know', { prep: p.id, turn: t.id })]] : []),
  ];
}

export function boxMenu(id, x, y) {
  const p = prepNow();
  const pl = R.plane;
  const { kind, idea } = partsOf(id);
  const t = turnIn(p, id);
  const m = memoIn(p, id);
  if (m) return openMenu(x, y, memoMenu(p, id, m));
  const f = fileIn(p, id);
  if (f) return openMenu(x, y, fileMenu(p, id, f));
  if (!t) return openMenu(x, y, [['remove', () => dropBox(id), 'Del']]);
  const from = pl.source(id);
  const root = pl.rootOf(id);
  const own = kind === 'i' ? t.ipos?.[idea] : kind === 'a' ? t.apos : t.from && t.pos;
  const long = pl.el.get(id)?.matches('.cut,.open');
  const folded = R.folded.has(id);
  openMenu(x, y, [
    ['r_beside', from ? () => pl.ask({ from }) : null, 'Enter'],
    ...(idea ? ideaMenu(id) : []),
    ['pl_from', from ? () => planFrom(id) : null, 'P'],
    ['mm_beside', () => newMemo(id), 'M'],
    null,
    ['r_' + (R.shut.has(id) ? 'openBox' : 'closeBox'), () => toggleBox(id), 'C'],
    ...(kind === 'i' ? [['ik_back', () => putBack(id)]] : []),
    ...(long ? [[pl.open.has(id) ? 'r_less' : 'r_all', () => pl.more(id), 'Space']] : []),
    ...(kind === 'a' ? piecesLine(p, t) : []),
    ...(folded || pl.kids.get(id)?.length ? [[folded ? 'r_unfold' : 'r_fold', () => foldBox(id), 'F']] : []),
    ['r_copy', () => copyOut(boxText(p, id))],
    ['r_copyLine', () => copyOut(lineText(p, t))],
    ...(own ? [['r_usual', () => pl.remember({ spots: { [id]: null } })]] : []),
    null,
    ...(kind === 'i' ? [] : planLines(p, t)),
    pl.zoneOf(id)
      ? ['rg_out', () => pl.shift(root, 0, 0, false, null)]
      : ['rg_around', () => newArea(root), 'G'],
    ...p.links
      .filter((l) => l.to === t.id)
      .map((l) => [
        '',
        () => prepDo('link', { prep: p.id, from: l.from, to: l.to, off: true }),
        '',
        `${w('rg_unlink')} ${esc(nameOfTurn(p.turns.find((k) => k.id === l.from)))}`,
      ]),
    ...(kind === 'i' ? [] : [null, ['remove', () => dropBox(id), 'Del']]),
  ]);
}

/* Keys that only mean something here. true: it was one of them */
const KEYS = {
  KeyA: () => newFiles(),
  KeyC: (pl) => toggleBox(pl.pick),
  'Shift+KeyC': () => toggleAllBoxes(),
  KeyM: () => newMemo(pickedHere()),
  KeyP: (pl) => (pl.zone ? planOfRegion(pl.zone) : planFrom(pickedHere())),
  KeyF: (pl) => pl.pick && foldBox(pl.pick),
  KeyS: (pl) => pl.pick && pickMany(pickedHere()),
  KeyD: () => partsOf(pickedHere()).idea && markIdea(pickedHere(), 'decision'),
  KeyX: () => partsOf(pickedHere()).idea && markIdea(pickedHere(), 'rejected'),
};

/* The same, when several boxes are picked */
const MANY_KEYS = {
  Enter: () => askMany(),
  KeyP: () => planFromMany(),
  KeyG: () => regionAroundMany(),
  KeyC: () => shutMany([...R.picked].filter((id) => R.plane.box.has(id))),
  Delete: () => dropMany(),
  Backspace: () => dropMany(),
};

export function pressKey(combo, pl) {
  if (combo === 'Escape') return pickNone();
  if (combo === 'Mod+KeyA') return (pickAll(), true);
  if (R.picked.size && Object.hasOwn(MANY_KEYS, combo)) return (MANY_KEYS[combo](), true);
  const m = combo === 'Enter' && memoIn(prepNow(), pl.pick || '');
  if (m) writeMemo(m.id);
  else if (combo === 'Enter' && R.row && pickedHere() === R.row) pl.ask({ from: pl.pick, part: R.row });
  else if (/^Digit[1-9]$/.test(combo)) toggleNth(+combo.slice(5));
  else if (Object.hasOwn(KEYS, combo)) KEYS[combo](pl);
  else return false;
  return true;
}
