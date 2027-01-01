/* The open space of Prep: what happens when you ask, move, link, write a memo or draw a region on it. The space itself is in ui/space. */
import { T } from '../panels/chat/state.js';
import { dropBox, pressKey } from './box-menu.js';
import { blankKey, newKey, partsOf, prepAreas, prepBoxes, typed } from './boxes.js';
import { manyTools, pickBoxes } from './many.js';
import { fileIn } from './file-boxes.js';
import { boxOf, everyBoxShut, openFor, takeOut, toggleBox } from './ideas.js';
import { keepMemo, memoIn, writeMemo } from './memos.js';
import { dropArea, linkTo, moved, newArea, pickedArea } from './place.js';
import { drawPrep } from './prep.js';
import { showRing } from './ring.js';
import { R, keepPrep, prepNow } from './state.js';
import { seeUpload } from '../shared/attach.js';
import { $ } from '../shared/dom.js';
import { hideMenu, say } from '../shared/menu.js';
import { put } from '../shared/parts.js';
import { SOLO, bus, store } from '../shared/store.js';
import { w } from '../shared/text.js';
import { smallLogo } from '../shell/home.js';
import { HEAR } from '../shell/window-talk.js';
import { OUT, PREP, elsewhere, prepWhat } from '../shell/windows.js';
import { Plane } from '../space/plane.js';

const sideBtn = (what, id, sign, why) =>
  `<button class="x2" data-r="${what}"${id ? ` data-id="${id}"` : ''} aria-label="${w(why)}" title="${w(why)}">${sign}</button>`;

/* The row under the space. With several boxes picked it is about those. */
function spaceTools(p, boxes) {
  if (R.picked.size) return manyTools();
  const roots = p.turns.filter((t) => !t.from).length;
  const alone = OUT.has(prepWhat('plan'));
  const moved =
    p.turns.some((t) => t.apos || t.ipos || (t.from && t.pos)) || p.memos.some((m) => m.up && m.pos);
  const own = !bus
    ? ''
    : SOLO
      ? sideBtn('comeback', '', '&lt;-', 'w_back')
      : alone
        ? ''
        : sideBtn('popout', 'space', '-&gt;', 'w_out');
  return [
    alone ? `<button data-r="showplan" title="${w('w_elsewhere')}">${w('plan1')} -&gt;</button>` : '',
    `<button data-r="newask" class="hi">+ ${w('r_newask')}</button>`,
    `<button data-r="newmemo" title="${w('mm_why')}">+ ${w('mm_one')}</button>`,
    `<button data-r="newfile" title="${w('at_boxWhy')}">+ ${w('at_file')}</button>`,
    `<button data-r="newregion" aria-pressed="${!!R.plane?.sketching}" title="${w('rg_why')}">+ ${w('rg_one')}</button>`,
    p.turns.some((t) => t.full)
      ? `<button data-r="planhere" title="${w('pl_why')}">+ ${w('plan1')}</button>`
      : '',
    `<button data-r="zout" aria-label="${w('c_zoomOut')}" title="${w('c_zoomOut')}">-</button><button data-r="zin" aria-label="${w('c_zoomIn')}" title="${w('c_zoomIn')}">+</button><button data-r="fit">${w('fit')}</button>`,
    p.turns.length + p.memos.length > 1
      ? `<button data-r="shutall" title="${w('r_shutAllWhy')}">${w(everyBoxShut(boxes) ? 'r_openAll' : 'r_shutAll')}</button>`
      : '',
    p.turns.length + p.memos.length > 1 ? `<button data-r="find" title="Ctrl F">${w('find')}</button>` : '',
    roots > 1 ? `<button data-r="lines">${w('r_lines')} ${roots} v</button>` : '',
    moved || p.regions.length > 1
      ? `<button data-r="tidy" title="${w('r_tidyWhy')}">${w('tidy')}</button>`
      : '',
    '<span class="gap"></span>',
    own,
  ].join('');
}

// ---------- what the space tells us ----------
const words = {
  get more() {
    return w('r_all');
  },
  get less() {
    return w('r_less');
  },
  get ask() {
    return w('r_about');
  },
};

function askFrom({ from, at, words: quoted, area, part }) {
  const { turn = null, idea } = partsOf(part || from);
  const file = fileIn(prepNow(), from);
  const same =
    !quoted &&
    turn &&
    R.blanks.find((b) => (file ? b.on === turn : b.from === turn && b.idea === idea) && !b.words && !b.sent);
  if (same) return focusBlank(same); // you were already typing beside this answer
  const b = {
    id: newKey(),
    from: turn,
    at,
    ...(idea ? { idea } : {}),
    ...(quoted ? { words: quoted } : {}),
    ...(file ? { from: null, on: file.id, refs: [{ file: file.file }] } : {}),
    ...(area ? { region: area } : {}),
  };
  R.blanks = [...R.blanks.filter(typed), b];
  drawPrep();
  focusBlank(b);
}

/* You pressed somewhere else: a memo is kept, and blank boxes with nothing in them go. true when one went */
function leaveBox(id) {
  if (!$('menu').hidden) {
    hideMenu();
    return true;
  }
  const memo = R.memo && 'm' + R.memo !== id;
  if (memo) keepMemo();
  const l = R.blanks.filter((b) => typed(b) || 'q' + b.id === id);
  if (l.length === R.blanks.length) return memo;
  R.blanks = l;
  drawPrep();
  return true;
}

const prepSpace = () => ({
  put,
  words,
  wheel: () => store.get('wheel'),
  kept: (k) => store.get('prepat:' + k),
  keep: (x) => {
    if (R.plane?.key) store.set('prepat:' + R.plane.key, x);
  },
  pick: (id) => {
    R.at = id;
    if (R.row && boxOf(prepNow(), R.row) !== id) R.row = null;
  },
  /* A double click opens a box, writes in a memo and shows a file. In an answer it selects a word. */
  open(id, where) {
    const m = memoIn(prepNow(), id);
    const f = fileIn(prepNow(), id);
    if (R.shut.has(id) || where === 'box') toggleBox(id);
    else if (m) writeMemo(m.id);
    else if (f) seeUpload(f.file);
  },
  many: pickBoxes,
  chosen: () => R.picked,
  ring: showRing,
  pullOut: (part, id, at) => takeOut(part, at),
  press: pressKey,
  ask: askFrom,
  leave: leaveBox,
  moved,
  link: linkTo,
  area: pickedArea,
  sketch(on) {
    drawPrep();
    if (on) say(w('rg_draw'), 4000);
  },
  newArea,
  dropArea,
  drop: dropBox,
});

/* Shows a plan on the left, in whichever window that is. step: opens that one */
export function seePlan(of, step) {
  const m = { do: 'prepsee', tab: 'plan', plan: of, step };
  if (!elsewhere(prepWhat('plan'), m)) HEAR.prepsee(m);
}

export const regionNotes = (id) => {
  R.region = id;
  const m = { do: 'prepsee', tab: 'notes', region: id };
  if (!elsewhere(prepWhat('plan'), m)) HEAR.prepsee(m);
};
export const focusBlank = (b) => {
  R.plane.lay();
  const f = $('prep').querySelector(`[data-keep="${blankKey(b)}"]`);
  f?.focus({ preventScroll: true });
  R.plane.show('q' + b.id, 60);
};
export const dropBlank = (b) => {
  R.blanks = R.blanks.filter((x) => x !== b);
  delete T.draft[blankKey(b)];
  keepPrep();
  drawPrep();
  R.plane?.pane.focus({ preventScroll: true });
};

export const focusSpace = () => {
  const b = R.blanks.findLast((x) => !x.sent);
  if (b && $('prep').querySelector(`[data-keep="${blankKey(b)}"]`)) focusBlank(b);
  else R.plane?.pane.focus({ preventScroll: true });
};

export function drawSpace(el, p) {
  R.blanks = R.blanks.filter(
    (b) => !p.turns.some((t) => t.id === b.id) && (!b.from || p.turns.some((t) => t.id === b.from)),
  );
  const [box, none, tools] = el.children;
  if (!R.plane || R.plane.host !== box) R.plane = new Plane(box, prepSpace());
  put(
    none,
    p.turns.length || p.memos.length || p.files.length
      ? ''
      : `<div class="blank">${smallLogo()}<p class="hi">${w('r_blank')}</p><ul class="how">${[1, 2, 3, 4].map((k) => `<li>${w('r_how' + k)}</li>`).join('')}</ul></div>`,
  );
  const boxes = prepBoxes(p);
  put(tools, spaceTools(p, boxes));
  const last = [...p.turns].sort((a, b) => b.at - a.at)[0];
  R.plane.draw(boxes, { key: p.id, areas: prepAreas(p), start: last && 'q' + last.id });
  if (R.next && R.plane.box.has(R.next)) {
    const id = R.next;
    R.next = null;
    R.plane.choose(id);
    R.plane.show('q' + id.slice(1), 320);
  }
}

export const addTo = (p) => {
  const x = p.regions.find((y) => y.id === R.region);
  return x ? `${w('rg_addto')} ${x.name}` : w('r_addnote');
};

export function seeTurn(id) {
  if (PREP?.part === 'plan') return void elsewhere('main', { do: 'prepturn', id });
  if (!SOLO && elsewhere(prepWhat('space'), { do: 'prepturn', id })) return;
  if (!R.plane) return;
  openFor('a' + id);
  R.plane.choose('a' + id);
  R.plane.show('a' + id);
}
