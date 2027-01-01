/* Remembering where things are on the open space, and the regions on it. */
import { newKey, partsOf, turnIn } from './boxes.js';
import { planOfRegion } from './make.js';
import { lineText } from './many.js';
import { fileIn } from './file-boxes.js';
import { memoIn } from './memos.js';
import { rootsOf } from './notes.js';
import { drawPrep } from './prep.js';
import { focusBlank, regionNotes } from './space.js';
import { R, keepPrep, prepDo, prepNow } from './state.js';
import { copyOut } from '../shared/copy.js';
import { $ } from '../shared/dom.js';
import { openMenu, say } from '../shared/menu.js';
import { sure } from '../shared/parts.js';
import { w } from '../shared/text.js';

export const blankOf = (id) => R.blanks.find((b) => 'q' + b.id === id);

// ---------- remembering where things are ----------
/* Regions that were made, moved, sized or taken away: { id: { at, size, name } or null } */
function movedAreas(p, areas) {
  const out = {};
  for (const [id, a] of Object.entries(areas)) {
    let x = p.regions.find((y) => y.id === id);
    if (!a) {
      p.regions = p.regions.filter((y) => y !== x);
      out[id] = null;
      continue;
    }
    if (!x) {
      x = { id, name: a.name || `${w('rg_one')} ${p.regions.length + 1}`, pos: null, size: [0, 0] };
      p.regions.push(x);
    }
    if ('at' in a) x.pos = a.at;
    if (a.size) x.size = a.size;
    out[id] = { ...('at' in a ? { pos: a.at } : {}), ...(a.size ? { size: a.size } : {}), name: x.name };
  }
  return out;
}

const setOrDrop = (o, key, value) => {
  if (value) o[key] = value;
  else delete o[key];
};

/* A question, an answer, an idea, a memo, a file, or a box that isn't sent yet. -> what the app should remember */
function movedBox(p, id, at) {
  const { kind, idea } = partsOf(id);
  const b = blankOf(id);
  if (b) {
    if (at) b.at = at;
    return null;
  }
  const m = kind === 'm' && memoIn(p, id);
  if (m) {
    setOrDrop(m, 'pos', at);
    return { memos: { [m.id]: { pos: at } } };
  }
  const f = fileIn(p, id);
  if (f) {
    setOrDrop(f, 'pos', at);
    return { files: { [f.id]: { pos: at } } };
  }
  const t = turnIn(p, id);
  if (!t) return null;
  if (kind === 'i') setOrDrop((t.ipos ||= {}), idea, at);
  else setOrDrop(t, kind === 'a' ? 'apos' : 'pos', at);
  return { spots: { [id]: at } };
}

/* A line, a memo or a blank box that is in another region now */
function movedInto(p, id, region) {
  const b = blankOf(id);
  const m = memoIn(p, id);
  const f = fileIn(p, id);
  const x = b || m || f || turnIn(p, id);
  if (!x) return null;
  setOrDrop(x, 'region', region);
  if (f) {
    for (const t of p.turns.filter((y) => y.on === f.id)) setOrDrop(t, 'region', region); // they go along
    return { files: { [f.id]: { region } } };
  }
  return b ? null : m ? { memos: { [m.id]: { region } } } : { into: { [x.id]: region } };
}

export function moved({ spots = {}, into = {}, areas = {} }, quiet) {
  const p = prepNow();
  const all = { regions: movedAreas(p, areas), into: {}, spots: {}, memos: {}, files: {} };
  const take = (x) => {
    for (const [what, more] of Object.entries(x || {}))
      for (const [id, v] of Object.entries(more))
        all[what][id] = what === 'memos' || what === 'files' ? { ...all[what][id], ...v } : v;
  };
  for (const [id, region] of Object.entries(into)) take(movedInto(p, id, region));
  for (const [id, at] of Object.entries(spots)) take(movedBox(p, id, at));
  if (Object.values(all).some((x) => Object.keys(x).length)) prepDo('place', { prep: p.id, ...all });
  if (quiet) return;
  keepPrep();
  drawPrep();
}

/* A line from an answer to a box of another line: from there on, that line knows this answer */
export function linkTo(from, to) {
  const p = prepNow();
  const b = blankOf(to);
  const answer = 'a' + partsOf(from).turn;
  if (b) {
    b.links = [...new Set([...(b.links || []), answer])];
    keepPrep();
    drawPrep();
    focusBlank(b);
  } else prepDo('link', { prep: p.id, from: answer.slice(1), to: partsOf(to).turn });
  say(w('rg_linked'), 3500);
}

// ---------- regions ----------
const nameField = (id) => $('prep').querySelector(`.pah [data-region="${id}"]`);

export function renameArea(id) {
  const f = nameField(id);
  f?.focus({ preventScroll: true });
  f?.select();
}

export function newArea(pick, rect) {
  const id = newKey();
  const pl = R.plane;
  if (rect) pl.addArea(id, rect);
  else if (pick && pl.zoneOf(pick)) return pl.chooseArea(pl.zoneOf(pick));
  else pl.areaAround(id, pick);
  pl.chooseArea(id);
  renameArea(id);
}

export async function dropArea(id) {
  const x = prepNow().regions.find((y) => y.id === id);
  if (x && (await sure(`${w('rg_dropSure')} ${x.name}`, w('remove')))) {
    R.region = null;
    R.plane.dropArea(id);
  }
}

export function areaMenu(id, x, y) {
  const pl = R.plane;
  const p = prepNow();
  const r = p.regions.find((k) => k.id === id);
  openMenu(x, y, [
    ['rg_ask', () => pl.ask({ area: id }), 'N'],
    ['pl_ofRegion', () => planOfRegion(id)],
    ['rg_know', () => regionNotes(id)],
    [
      'r_copyAll',
      () =>
        copyOut(
          rootsOf(p, id)
            .map((t) => lineText(p, t))
            .join('\n\n---\n\n'),
        ),
    ],
    ['rg_rename', () => renameArea(id)],
    ...(r?.plan ? [['pl_forget', () => prepDo('know', { prep: p.id, region: id })]] : []),
    null,
    ['rg_drop', () => dropArea(id), 'Del'],
  ]);
}

export function pickedArea(id) {
  if (R.region === id) return;
  R.region = id;
  if (R.tab !== 'notes') return;
  drawPrep();
  if (id) $('prepPlan').querySelector(`[data-rgsec="${id}"]`)?.scrollIntoView({ block: 'nearest' });
}
