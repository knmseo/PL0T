/* Several boxes at once: Shift-click them, then ask about them together, make one plan from them, or copy them. */
import { ideaIn, ideaText } from '../../shared/ideas.js';
import { prepSay } from './ask.js';
import { newKey, partsOf, turnIn } from './boxes.js';
import { fileIn } from './file-boxes.js';
import { boxOf } from './ideas.js';
import { memoIn } from './memos.js';
import { drawPrep } from './prep.js';
import { focusBlank } from './space.js';
import { R, keepPrep, prepNow } from './state.js';
import { copyOut } from '../shared/copy.js';
import { say } from '../shared/menu.js';
import { num, w } from '../shared/text.js';

/* A question stands for its answer */
export function pickMany(id) {
  const box = id[0] === 'q' ? R.plane.source(id) : id;
  if (!box) return;
  R.picked.has(box) ? R.picked.delete(box) : R.picked.add(box);
  getSelection()?.removeAllRanges();
  drawPrep();
}

export function pickNone() {
  if (!R.picked.size) return false;
  R.picked.clear();
  drawPrep();
  return true;
}

/* The answers and ideas among them. Memos are never sent. */
const about = () =>
  [...R.picked]
    .map(partsOf)
    .filter((x) => /[ai]/.test(x.kind))
    .map(({ turn, idea }) => ({ turn, ...(idea ? { idea } : {}) }));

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
