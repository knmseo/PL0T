/* What the right button offers in Prep: on open ground, on a box, on an idea in an answer, on a region, or on several boxes at once. The most used things stand at the top. Everything else is behind More. */
import { boxMenu, dropBox, dropMany, foldBox, markIdea, rowMenu } from './box-menu.js';
import { partsOf, turnIn } from './boxes.js';
import { fileIn, newFiles } from './file-boxes.js';
import { boxOf, everyBoxShut, rowOf, toggleAllBoxes, toggleBox } from './ideas.js';
import { planFrom, planOfRegion } from './make.js';
import { askMany, boxText, copyMany, pickAll, planFromMany, regionAroundMany, shutMany } from './many.js';
import { memoIn, newMemo, writeMemo } from './memos.js';
import { prepAsk } from './ask.js';
import { areaMenu, blankOf, dropArea, newArea, renameArea } from './place.js';
import { regionNotes } from './space.js';
import { R, prepNow } from './state.js';
import { seeUpload } from '../shared/attach.js';
import { copyOut } from '../shared/copy.js';
import { openRing } from '../shared/ring.js';
import { num, w } from '../shared/text.js';
import { showFinder } from '../shell/finder.js';
import { PLANE } from '../space/layout.js';

const shutWord = (id) => (R.shut.has(id) ? 'rn_open' : 'rn_close');

/* New things come where you pressed */
function groundRing({ at: [x, y], zone }, more) {
  const pl = R.plane;
  const spot = [x, y - 18];
  const some = pl.boxes.length > 0;
  return [
    ['r_newask', () => pl.ask({ at: spot }), 'N'],
    ['mm_one', () => newMemo(null, spot), 'M'],
    ['at_file', () => newFiles(spot), 'A'],
    zone
      ? ['rn_region', more]
      : ['rg_one', () => newArea(null, { x: x - 30, y: y - 20, w: PLANE.w * 1.5, h: 360 }), 'G'],
    ['fit', some ? () => pl.fit() : null, '0'],
    ['find', some ? () => showFinder() : null, 'Ctrl F'],
    [everyBoxShut(pl.boxes) ? 'r_openAll' : 'r_shutAll', some ? () => toggleAllBoxes() : null, 'Shift C'],
    ['rn_all', some ? () => pickAll() : null, 'Ctrl A'],
  ];
}

const regionRing = (id, more) => [
  ['r_newask', () => R.plane.ask({ area: id }), 'N'],
  ['plan1', () => planOfRegion(id), 'P'],
  ['rn_notes', () => regionNotes(id)],
  ['rn_more', more],
  ['rn_remove', () => dropArea(id), 'Del'],
  ['rn_name', () => renameArea(id)],
];

function turnRing(id, more) {
  const pl = R.plane;
  const from = pl.source(id);
  const kids = R.folded.has(id) || pl.kids.get(id)?.length;
  return [
    ['rn_goOn', from ? () => pl.ask({ from }) : null, 'Enter'],
    ['plan1', from ? () => planFrom(id) : null, 'P'],
    ['mm_one', () => newMemo(id), 'M'],
    ['rn_copy', () => copyOut(boxText(prepNow(), id))],
    ['rn_more', more],
    ['rn_remove', () => dropBox(id), 'Del'],
    [R.folded.has(id) ? 'rn_unfold' : 'rn_fold', kids ? () => foldBox(id) : null, 'F'],
    [shutWord(id), pl.get(id).keepOpen ? null : () => toggleBox(id), 'C'],
  ];
}

const ideaRing = (id, more) => [
  ['rn_goOn', () => R.plane.ask({ from: boxOf(prepNow(), id), part: id }), 'Enter'],
  ['rn_decide', () => markIdea(id, 'decision'), 'D'],
  ['plan1', () => planFrom(id), 'P'],
  ['rn_copy', () => copyOut(boxText(prepNow(), id))],
  ['rn_more', more],
  ['mm_one', () => newMemo(id), 'M'],
  ['rn_drop', () => markIdea(id, 'rejected'), 'X'],
];

const memoRing = (id, m) => [
  ['rn_edit', () => writeMemo(m.id), 'Enter'],
  ['rn_askIt', () => prepAsk(m.text)],
  ['rn_copy', () => copyOut(m.text)],
  ['rn_remove', () => dropBox(id), 'Del'],
  [shutWord(id), () => toggleBox(id), 'C'],
];

const fileRing = (id, f) => [
  ['rn_goOn', () => R.plane.ask({ from: id }), 'Enter'],
  ['at_open', () => seeUpload(f.file)],
  ['rn_remove', () => dropBox(id), 'Del'],
  [shutWord(id), () => toggleBox(id), 'C'],
];

const manyRing = (ids) => [
  ['rn_askMany', () => askMany(), 'Enter'],
  ['plan1', () => planFromMany(), 'P'],
  ['rg_one', () => regionAroundMany(), 'G'],
  ['rn_copy', () => copyMany()],
  ['rn_remove', () => dropMany(), 'Del'],
  [ids.every((id) => R.shut.has(id)) ? 'rn_open' : 'rn_close', () => shutMany(ids), 'C'],
];

/* -> [what it is about, what you can do] */
function ringFor(g, x, y) {
  const { id, zone, many, onName } = g;
  const p = prepNow();
  if (many) return [num(many.length, 'rn_boxesN'), manyRing(many)];
  if (!id) {
    const more = () => areaMenu(zone, x, y);
    if (zone && onName) return [w('rg_one'), regionRing(zone, more)];
    return [w('rn_here'), groundRing(g, more)];
  }
  const m = memoIn(p, id);
  if (m) return [w('mm_one'), memoRing(id, m)];
  const f = fileIn(p, id);
  if (f) return [w('at_file'), fileRing(id, f)];
  const row = (g.part && rowOf(p, g.part)) || (id[0] === 'i' ? id : null);
  if (row) return [w('rn_idea'), ideaRing(row, () => (row === id ? boxMenu : rowMenu)(row, x, y))];
  return [w(partsOf(id).kind === 'q' ? 'r_newask' : 'rn_answer'), turnRing(id, () => boxMenu(id, x, y))];
}

export function showRing(g) {
  const { id, x, y } = g;
  const b = id && blankOf(id);
  if (b || (id && R.memo && id === 'm' + R.memo)) return; // you are writing in it
  if (id && !turnIn(prepNow(), id) && !memoIn(prepNow(), id) && !fileIn(prepNow(), id)) return;
  openRing(x, y, ...ringFor(g, x, y));
}
