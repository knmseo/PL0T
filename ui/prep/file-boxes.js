/* Files as boxes on the open space: a picture, a PDF or a text you can ask several things about. */
import { newKey, dots } from './boxes.js';
import { toggleBox } from './ideas.js';
import { drawPrep } from './prep.js';
import { R, prepDo, prepNow } from './state.js';
import { chooseFiles, fileUrl, keepUploads, seeUpload, sizeText } from '../shared/attach.js';
import { esc } from '../shared/dom.js';
import { sure } from '../shared/parts.js';
import { w } from '../shared/text.js';

const FILE_WIDE = 340;
const PICTURE_HIGH = 260;
export const fileIn = (p, id) => p.files.find((f) => 'f' + f.id === id) || null;

/* As big as it will be, also before the picture is there: then nothing moves when it comes */
function pictureHtml({ w: wide, h: high, ...f }) {
  const most = FILE_WIDE - 26;
  const k = wide ? Math.min(1, most / wide, PICTURE_HIGH / high) : 0;
  const size = k ? ` width="${Math.round(wide * k)}" height="${Math.round(high * k)}"` : '';
  return `<button type="button" class="shot" data-see="${f.id}" data-kind="image" title="${w('at_open')}"><img src="${fileUrl(f)}" alt="${esc(f.name)}"${size}></button>`;
}

export function fileBox(x) {
  const f = x.file;
  const open = `<button type="button" data-see="${f.id}" data-kind="${f.kind}">${w('at_open')}</button>`;
  const start = x.start ? `<pre class="start">${esc(x.start.split('\n').slice(0, 6).join('\n'))}</pre>` : '';
  return {
    id: 'f' + x.id,
    up: null,
    at: x.pos || null,
    area: x.region || null,
    wide: FILE_WIDE,
    grab: true,
    cls: 'file2',
    name: f.name,
    head: `<b title="${esc(f.name)}">${esc(f.name)}</b><span class="gap"></span>${dots()}`,
    body: f.kind === 'image' ? pictureHtml(f) : start,
    foot: `<span class="dim">${f.kind === 'pdf' ? 'PDF, ' : ''}${sizeText(f.size)}</span> ${f.kind === 'image' ? '' : open}`,
    far: `<b>${esc(f.name)}</b>`,
  };
}

/** Puts files on the space, one box each. at: where they were dropped */
export async function putFiles(files, at = null) {
  const p = prepNow();
  const kept = await keepUploads(files);
  let last = null;
  for (const { file, start } of kept) {
    const area = at ? R.plane.areaAt(at) : R.plane.zone;
    const box = { id: newKey(), file, start, at: Date.now(), pos: R.plane.freeSpot(null, at, area) };
    if (area) box.region = area;
    p.files.push(box);
    prepDo('file', { prep: p.id, key: box.id, file, start, pos: box.pos, region: box.region });
    drawPrep();
    R.plane.lay();
    last = 'f' + box.id;
  }
  if (!last || prepNow() !== p) return;
  R.plane.choose(last);
  R.plane.show(last, 60);
  R.plane.pane.focus({ preventScroll: true });
}

export const newFiles = async () => putFiles(await chooseFiles());

export async function dropFile(p, f) {
  if (!(await sure(w('at_dropSure'), w('remove')))) return;
  p.files = p.files.filter((x) => x !== f);
  for (const t of p.turns)
    if (t.on === f.id) {
      delete t.on;
      delete t.pos;
    }
  prepDo('file', { prep: p.id, id: f.id, drop: true });
  drawPrep();
}

export const fileMenu = (p, id, f) => [
  ['at_ask', () => R.plane.ask({ from: id }), 'Enter'],
  ['at_open', () => seeUpload(f.file)],
  ['r_' + (R.shut.has(id) ? 'openBox' : 'closeBox'), () => toggleBox(id), 'C'],
  null,
  ['remove', () => dropFile(p, f), 'Del'],
];
