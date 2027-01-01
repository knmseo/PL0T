/* Memos: your own notes on the open space. Nothing here is ever sent to an agent. */
import { T } from '../panels/chat/state.js';
import { $, esc } from '../shared/dom.js';
import { bareLines, mdOnce } from '../shared/markdown.js';
import { tall } from '../shared/parts.js';
import { w } from '../shared/text.js';
import { dots, newKey } from './boxes.js';
import { boxOf, rowOf, spotBeside } from './ideas.js';
import { drawPrep } from './prep.js';
import { wideFor } from './shape.js';
import { R, prepDo, prepNow } from './state.js';

export const memoKey = (id) => 'memo:' + id;
export const memoIn = (p, id) => p.memos.find((m) => 'm' + m.id === id) || null;

export function memoBox(p, m) {
  const writing = R.memo === m.id;
  return {
    id: 'm' + m.id,
    up: m.up ? boxOf(p, m.up) : null,
    part: m.up && rowOf(p, m.up),
    keepOpen: writing,
    name: bareLines(m.text).split('\n')[0],
    side: 'beside',
    at: m.pos || null,
    area: m.up ? null : m.region || null,
    wide: wideFor(writing ? T.draft[memoKey(m.id)] || '' : bareLines(m.text), { least: writing ? 40 : 36 }),
    cls: `memo${writing ? ' writing' : ''}`,
    head: `<b>${w('mm_one')}</b><span class="dim">${w('mm_only')}</span><span class="gap"></span>${dots()}`,
    body: writing
      ? `<textarea rows="3" data-keep="${memoKey(m.id)}" placeholder="${w('mm_hint')}" aria-label="${w('mm_one')}"></textarea>`
      : `<div class="md">${mdOnce(m.text)}</div>`,
    far: esc(bareLines(m.text).slice(0, 160)),
  };
}

/* A new memo: beside a box, at a spot, or where you are looking. The app hears of it once there is something in it. */
export function newMemo(from = null, at = null) {
  const id = newKey();
  const area = from ? null : at ? R.plane.areaAt(at) : R.plane.zone;
  const pos = from ? spotBeside(from) : R.plane.freeSpot(null, at, area);
  const where = from ? { up: from } : area ? { region: area } : {};
  prepNow().memos.push({ id, text: '', at: Date.now(), pos, ...where, blank: true });
  writeMemo(id);
}

export function writeMemo(id) {
  const m = prepNow().memos.find((x) => x.id === id);
  if (!m) return;
  R.shut.delete('m' + id);
  R.memo = id;
  T.draft[memoKey(id)] = m.text;
  drawPrep();
  const f = $('prep').querySelector(`[data-keep="${memoKey(id)}"]`);
  if (!f) return;
  f.focus({ preventScroll: true });
  f.setSelectionRange(f.value.length, f.value.length);
  tall(f);
  R.plane.show('m' + id);
}

/* Sends what is in it now, also while you are still writing */
export function saveMemo() {
  const p = prepNow();
  const m = p?.memos.find((x) => x.id === R.memo);
  const text = (T.draft[memoKey(R.memo)] || '').trimEnd();
  if (!m || !text.trim() || text === m.text) return;
  const { up, pos, region } = m;
  prepDo('memo', m.blank ? { prep: p.id, key: m.id, text, up, pos, region } : { prep: p.id, id: m.id, text });
  m.text = text;
  delete m.blank;
}

/* When you leave a memo it is kept. An empty one goes. */
export function keepMemo() {
  const id = R.memo;
  if (!id) return;
  const p = prepNow();
  const m = p?.memos.find((x) => x.id === id);
  const empty = !(T.draft[memoKey(id)] || '').trim();
  if (!empty) saveMemo();
  R.memo = null;
  delete T.draft[memoKey(id)];
  if (m && empty) dropMemo(p, m);
  else drawPrep();
}

export function dropMemo(p, m) {
  p.memos = p.memos.filter((x) => x !== m);
  if (!m.blank) prepDo('memo', { prep: p.id, id: m.id, drop: true });
  drawPrep();
}
