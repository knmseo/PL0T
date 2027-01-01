/* The ideas in an answer: a closed list of titles under what it comes down to. You open the ones you want, go on from them, decide on them, or take one out as a box of its own.
   An idea has an id like a box ('i', the answer, '.', the idea), also while it's a row in its answer. */
import { ideaText, ideaTree, piecesOf, shownIdeas } from '../../shared/ideas.js';
import { esc } from '../shared/dom.js';
import { bareText, mdOnce } from '../shared/markdown.js';
import { w } from '../shared/text.js';
import { toBox } from '../space/layout.js';
import { dots, partsOf, prepBoxes } from './boxes.js';
import { drawPrep } from './prep.js';
import { moved } from './place.js';
import { wideFor } from './shape.js';
import { R, keepPrep, prepDo, prepNow } from './state.js';

export const ideaBoxId = (turn, idea) => `i${turn}.${idea}`;
/* What belongs to an idea is never anywhere else than in that idea */
const topOf = (idea) => idea.split('.')[0];

/** The box that something is in: an idea is in its answer, unless it was taken out. */
export function boxOf(p, id) {
  const { kind, turn, idea } = partsOf(id);
  if (kind !== 'i') return id;
  const t = p.turns.find((x) => x.id === turn);
  const shown = t && shownIdeas(t).ideas.length;
  return shown && t.out?.includes(topOf(idea)) ? ideaBoxId(turn, topOf(idea)) : 'a' + turn;
}

/** The row in that box, when it is one. Nothing for a whole box. */
export function rowOf(p, id) {
  const { kind, turn, idea } = partsOf(id);
  if (kind !== 'i' || boxOf(p, id)[0] === 'i') return null;
  return ideaBoxId(turn, topOf(idea));
}

/** A free place beside something, level with its row */
export const spotBeside = (id) => {
  const p = prepNow();
  return R.plane.freeSpot(boxOf(p, id), null, undefined, rowOf(p, id));
};

/** What you are at: the row you opened last in the box you picked, or that box */
export const pickedHere = () => (R.row && boxOf(prepNow(), R.row) === R.plane.pick ? R.row : R.plane.pick);

// ---------- how it looks ----------
/* Each idea of an answer. What you decided about it is one of the line's notes. */
export const markOf = (p, turn, idea) =>
  p.notes.find((n) => n.turn === turn && n.idea === idea && /decision|rejected/.test(n.kind))?.kind || '';

const markBtn = (id, now, as, word, why) =>
  `<button class="mk ${as}" data-r="mark" data-id="${id}" data-as="${as}" aria-pressed="${now === as}" title="${w(why)}">${w(word)}</button>`;
const markBtns = (id, now) =>
  markBtn(id, now, 'decision', now === 'decision' ? 'nk_decided' : 'ik_decide', 'ik_yes') +
  markBtn(id, now, 'rejected', now === 'rejected' ? 'nk_rejected' : 'ik_drop', 'ik_no');
const kindTag = (x) => `<span class="ik ik-${x.kind}">${w('ik_' + x.kind)}</span>`;
const titleHtml = (x) => mdOnce(x.title).replace(/^<p>|<\/p>$/g, '');

/* The words of an idea, and what belongs to it under that */
function insideHtml(p, t, x) {
  const under = x.under.map((y) => {
    const id = ideaBoxId(t.id, y.id);
    const now = markOf(p, t.id, y.id);
    return `<div class="sub${now ? ' is-' + now : ''}" data-part="${id}"><div class="subh">${kindTag(y)}<b class="it">${titleHtml(y)}</b><span class="gap"></span>${markBtns(id, now)}</div>${insideHtml(p, t, y)}</div>`;
  });
  return (x.text ? `<div class="md">${mdOnce(x.text)}</div>` : '') + under.join('');
}

function rowHtml(p, t, x) {
  const id = ideaBoxId(t.id, x.id);
  const now = markOf(p, t.id, x.id);
  const out = t.out?.includes(x.id);
  const open = !out && R.rows.has(id);
  const cls = `${open ? ' open' : ''}${now ? ' is-' + now : ''}${R.picked.has(id) ? ' many' : ''}`;
  const tag = now
    ? `<span class="mkd">${w(`nk_${now === 'decision' ? 'decided' : now}`)}</span>`
    : kindTag(x);
  const head = `<button class="ih" ${out ? 'data-r="toidea"' : 'data-r="idea" data-pull'} data-id="${id}" ${out ? `title="${w('ik_isOut')}"` : `aria-expanded="${open}"`}><span class="sg">${out ? '&gt;' : open ? '-' : '+'}</span><span class="it">${esc(bareText(x.title))}</span><span class="gap"></span>${tag}</button>`;
  const acts = `<div class="acts"><button data-r="askidea" data-id="${id}">${w('ik_ask')}</button>${markBtns(id, now)}<button data-r="ideamenu" data-id="${id}" aria-label="${w('r_more')}" title="${w('r_more')}">...</button></div>`;
  return `<section class="idea${cls}" data-part="${id}">${head}${open ? `<div class="ib">${insideHtml(p, t, x)}${acts}</div>` : ''}</section>`;
}

export function ideaList(p, t) {
  const l = ideaTree(shownIdeas(t).ideas);
  return l.length ? `<div class="ideas">${l.map((x) => rowHtml(p, t, x)).join('')}</div>` : '';
}

/** The ideas you took out, as boxes */
export function ideaBoxes(p, t) {
  if (!t.out?.length) return [];
  return ideaTree(shownIdeas(t).ideas)
    .filter((x) => t.out.includes(x.id))
    .map((x) => {
      const id = ideaBoxId(t.id, x.id);
      const now = markOf(p, t.id, x.id);
      return {
        id,
        up: 'a' + t.id,
        part: id,
        side: 'beside',
        at: t.ipos?.[x.id] || null,
        wide: wideFor(ideaText(t, x.id), { least: 36, more: 3 }),
        grab: true,
        cls: `i ik-${x.kind}${now ? ' is-' + now : ''}`,
        name: bareText(x.title),
        head: `${kindTag(x)}<span class="gap"></span>${markBtns(id, now)}${dots()}`,
        body: `<div class="it">${titleHtml(x)}</div>${insideHtml(p, t, x)}`,
        far: `<b>${esc(bareText(x.title))}</b>`,
      };
    });
}

// ---------- opening and closing ----------
const redraw = () => {
  keepPrep();
  drawPrep();
};

export function toggleIdea(id, open = !R.rows.has(id)) {
  open ? R.rows.add(id) : R.rows.delete(id);
  R.plane.choose(boxOf(prepNow(), id));
  R.row = open ? id : null;
  redraw();
  R.plane.pane.focus({ preventScroll: true });
}

const rowsIn = (t) =>
  ideaTree(shownIdeas(t).ideas)
    .filter((x) => !t.out?.includes(x.id))
    .map((x) => ideaBoxId(t.id, x.id));

/** All ideas of one answer. Closes them when all are open already. */
export function toggleAllIdeas(t) {
  const l = rowsIn(t);
  const open = !l.every((id) => R.rows.has(id));
  for (const id of l) open ? R.rows.add(id) : R.rows.delete(id);
  redraw();
}

/** The keys 1 to 9: that idea of the answer you're at */
export function toggleNth(n) {
  const { kind, turn } = partsOf(R.plane.pick);
  const t = /[qa]/.test(kind || '') && prepNow().turns.find((x) => x.id === turn);
  const id = t && !R.shut.has('a' + t.id) && rowsIn(t)[n - 1];
  if (id) toggleIdea(id);
}

/** Closes a box to its title, or opens it again */
export function toggleBox(id) {
  const b = id && R.plane.get(id);
  if (!b || b.keepOpen) return;
  R.shut.has(id) ? R.shut.delete(id) : R.shut.add(id);
  redraw();
}

/** Also counts what is folded away, but not a box you are typing in or one that is being written */
export const everyBoxShut = (boxes) => boxes.every((b) => b.keepOpen || R.shut.has(b.id));

/** Closes every box, or opens them all when every one is closed */
export function toggleAllBoxes() {
  const l = prepBoxes(prepNow()).filter((b) => !b.keepOpen);
  const shut = !everyBoxShut(l);
  for (const { id } of l) shut ? R.shut.add(id) : R.shut.delete(id);
  redraw();
}

/** Opens what something is in, so it can be seen */
export function openFor(id) {
  const p = prepNow();
  const box = boxOf(p, id);
  const row = rowOf(p, id);
  const changed = R.shut.delete(box) || (row && !R.rows.has(row));
  if (row) R.rows.add(row);
  if (changed) redraw();
  return box;
}

// ---------- a box of its own ----------
/* Where everything is that you put beside this idea. It stays there when the idea gets a box, or goes back into its answer. */
function kidsOf(p, turn, top) {
  const mine = (up) => {
    const at = partsOf(up);
    return at.kind === 'i' && at.turn === turn && topOf(at.idea) === top;
  };
  const ids = [
    ...p.turns
      .filter((t) => t.pos && t.from === turn && t.idea && mine(ideaBoxId(turn, t.idea)))
      .map((t) => 'q' + t.id),
    ...p.memos.filter((m) => m.pos && mine(m.up)).map((m) => 'm' + m.id),
  ];
  return ids.filter((id) => R.plane.box.has(id)).map((id) => [id, R.plane.box.get(id)]);
}

/* After drawing, as only then it's known how broad the box is that they hang on now */
function keepKids(kids, box) {
  const up = R.plane.box.get(box);
  if (up && kids.length)
    moved({ spots: Object.fromEntries(kids.map(([id, r]) => [id, toBox(up, r.x, r.y)])) });
}

/** at: where, counted from the answer */
export function takeOut(id, at = spotBeside(id)) {
  const p = prepNow();
  const { turn, idea } = partsOf(id);
  const t = p.turns.find((x) => x.id === turn);
  const top = topOf(idea);
  if (!t || t.out?.includes(top)) return;
  const kids = kidsOf(p, turn, top);
  const box = ideaBoxId(turn, top);
  t.out = [...(t.out || []), top];
  (t.ipos ||= {})[top] = at;
  prepDo('place', { prep: p.id, out: { [turn]: t.out }, spots: { [box]: at } });
  R.row = null;
  R.folded.delete('a' + turn); // or it would be put away at once
  redraw();
  keepKids(kids, box);
  R.plane.choose(box);
  R.plane.show(box);
}

export function putBack(id) {
  const p = prepNow();
  const { turn, idea } = partsOf(id);
  const t = p.turns.find((x) => x.id === turn);
  const kids = kidsOf(p, turn, idea);
  t.out = t.out.filter((x) => x !== idea);
  prepDo('place', { prep: p.id, out: { [turn]: t.out } });
  R.shut.delete(id);
  drawPrep();
  keepKids(kids, 'a' + turn);
  R.plane.choose('a' + turn);
}

/** An idea's title, also when its answer is shown as one text */
export const ideaTitle = (t, idea) => piecesOf(t.full || '').ideas.find((x) => x.id === idea)?.title || '';
