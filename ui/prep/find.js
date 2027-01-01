/* Finding something on the open space: a question, an answer, an idea, a memo, a note or a step of a plan. */
import { shownIdeas } from '../../shared/ideas.js';
import { esc } from '../shared/dom.js';
import { bareText } from '../shared/markdown.js';
import { w } from '../shared/text.js';
import { boxOf, ideaBoxId, openFor, rowOf } from './ideas.js';
import { drawPrep } from './prep.js';
import { seePlan } from './space.js';
import { R, nameOfTurn, planTitle, prepNow, keepPrep } from './state.js';

/* Opens whatever it is folded away in, then goes there */
export function goBox(id) {
  const pl = R.plane;
  if (!pl) return;
  const box = boxOf(prepNow(), id);
  if (!pl.box.has(box) && R.folded.size) {
    R.folded.clear();
    keepPrep();
    drawPrep();
  }
  openFor(id);
  pl.choose(box);
  R.row = rowOf(prepNow(), id);
  pl.show(box, 120);
  pl.pane.focus({ preventScroll: true });
}

/* The words around what you typed */
function around(text, q) {
  const s = bareText(text);
  const i = s.toLowerCase().indexOf(q);
  const from = Math.max(0, i - 24);
  return (from ? '\u2026' : '') + s.slice(from, from + 90);
}

/* An answer in pieces is found by its own words only: its ideas are places of their own */
function wordsOf(t) {
  const { lead, ideas } = shownIdeas(t);
  return ideas.length ? lead || '' : t.full;
}

const placesIn = (p) => [
  ...p.turns.flatMap((t) => [
    [t.text, t.text, 'fi_question', () => goBox('q' + t.id)],
    ...(t.full
      ? [[`${t.title || ''} ${wordsOf(t)}`, t.title || nameOfTurn(t), 'fi_answer', () => goBox('a' + t.id)]]
      : []),
    ...shownIdeas(t).ideas.map((x) => [
      `${x.title} ${x.text}`,
      x.title,
      'ik_' + x.kind,
      () => goBox(ideaBoxId(t.id, x.id)),
    ]),
  ]),
  ...p.files.map((f) => [`${f.file.name} ${f.start || ''}`, f.file.name, 'at_file', () => goBox('f' + f.id)]),
  ...p.memos.map((m) => [m.text, m.text, 'mm_one', () => goBox('m' + m.id)]),
  ...p.plans.flatMap((x) =>
    x.plan.parts.flatMap((y) =>
      y.steps.map((s) => [
        `${s.title} ${s.detail}`,
        `${s.title} (${planTitle(p, x)})`,
        'step',
        () => seePlan(x.id, s.id),
      ]),
    ),
  ),
];

/** -> [how good, what it says, what it is, go there], best first when sorted by the first */
export function findInPrep(q) {
  const p = prepNow();
  if (!p || !q) return [];
  return placesIn(p).flatMap(([all, name, kind, go]) => {
    const at = all.toLowerCase().indexOf(q);
    if (at < 0) return [];
    const inName = name.toLowerCase().includes(q);
    return [[(inName ? 0 : 2) + Math.min(at, 900) / 1000, esc(around(inName ? name : all, q)), w(kind), go]];
  });
}
