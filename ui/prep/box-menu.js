/* What you can do with one box: its menu, its keys, and what you decided about an idea. */
import { piecesOf } from '../../shared/ideas.js';
import { prepAsk } from './ask.js';
import { markOf, partsOf, turnIn, typed } from './boxes.js';
import { planFrom, planOfRegion, sayFrom } from './make.js';
import { askMany, boxText, lineText, pickMany, pickNone } from './many.js';
import { dropFile, fileIn, fileMenu, newFiles } from './file-boxes.js';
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
  ['mm_ask', () => prepAsk(m.text)],
  ['r_copy', () => copyOut(m.text)],
  ...(m.up && m.pos ? [['r_usual', () => R.plane.remember({ spots: { [id]: null } })]] : []),
  null,
  ['remove', () => dropBox(id), 'Del'],
];

const ideaMenu = (id) => [
  ['nk_decided', () => markIdea(id, 'decision'), 'D'],
  ['nk_rejected', () => markIdea(id, 'rejected'), 'X'],
  ['r_deeper', () => sayFrom(id, w('r_deeperText'))],
];

/* An answer as a box for each idea, or as one text */
function piecesLine(p, t) {
  if (piecesOf(t.full || '').ideas.length < 2) return [];
  const on = !t.split;
  return [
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
  KeyM: (pl) => newMemo(pl.pick),
  KeyP: (pl) => (pl.zone ? planOfRegion(pl.zone) : planFrom(pl.pick)),
  KeyF: (pl) => pl.pick && foldBox(pl.pick),
  KeyS: (pl) => pl.pick && pickMany(pl.pick),
  KeyD: (pl) => partsOf(pl.pick).idea && markIdea(pl.pick, 'decision'),
  KeyX: (pl) => partsOf(pl.pick).idea && markIdea(pl.pick, 'rejected'),
};

export function pressKey(combo, pl) {
  if (combo === 'Escape') return pickNone();
  const m = combo === 'Enter' && memoIn(prepNow(), pl.pick || '');
  if (m) writeMemo(m.id);
  else if (combo === 'Enter' && R.picked.size) askMany();
  else if (Object.hasOwn(KEYS, combo)) KEYS[combo](pl);
  else return false;
  return true;
}
