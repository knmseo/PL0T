/* Files you add from your computer: choosing them, making big pictures smaller, handing them to the app, and showing them. Where they were dropped or pasted is in shell/drop.js. */
import { R } from '../prep/state.js';
import { esc } from './dom.js';
import { say } from './menu.js';
import { ENGINE, w } from './text.js';

const MOST = { side: 2000, picture: 3.5e6, file: 2e7, files: 10 };

const place = () => (R.on ? 'prep' : 'project');
export const fileUrl = (file) => `api/file${location.search}&of=${place()}&id=${file.id}`;
export const sizeText = (n) =>
  n < 1e6 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1e6).toFixed(1)} MB`;

export const attachBtn = () =>
  `<button type="button" data-attach title="${w('at_why')}">+ ${w('at_file')}</button>`;

/* A file on a message. i: which one, when it can still be taken off */
export function uploadChip(f, i) {
  const off =
    i == null ? '' : `<button type="button" data-unref="${i}" aria-label="${w('remove')}">x</button>`;
  const picture = f.kind === 'image' ? `<img src="${fileUrl(f)}" alt="" loading="lazy">` : '';
  const kind = picture || `<small>${f.kind === 'pdf' ? 'PDF' : 'TXT'}</small> `;
  return `<span class="chip up2"><button type="button" class="seeup" data-see="${f.id}" data-kind="${f.kind}" title="${esc(f.name)}, ${sizeText(f.size)}">${kind}<span>${esc(f.name)}</span></button>${off}</span>`;
}

/** A message with only a file still says something */
export const wordsFor = (text, refs) => text.trim() || (refs?.some((r) => r.file) ? w('at_look') : '');

/** Says so when who answers can't open what is attached. true: don't send it */
export function cannotOpen(refs, options) {
  if ((options?.engine || ENGINE) !== 'codex' || !refs?.some((r) => r.file?.kind === 'pdf')) return false;
  say(w('at_codexPdf', 'claude'), 7000); // as written: it names both
  return true;
}

// ---------- making pictures smaller ----------
const toBlob = (canvas, type) => new Promise((ok) => canvas.toBlob(ok, type, 0.9));

/* A big picture costs more and shows no more to an agent. -> { blob, w, h } */
async function smaller(file) {
  if (!/^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(file.type)) return { blob: file };
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return { blob: file };
  const shrink = Math.min(1, MOST.side / Math.max(picture.width, picture.height));
  const size = { w: Math.round(picture.width * shrink), h: Math.round(picture.height * shrink) };
  const fine = shrink === 1 && file.size <= MOST.picture && !/bmp|avif/.test(file.type);
  if (fine || file.type === 'image/gif') return { blob: file, ...size };
  const canvas = Object.assign(document.createElement('canvas'), { width: size.w, height: size.h });
  canvas.getContext('2d').drawImage(picture, 0, 0, size.w, size.h);
  let blob = await toBlob(canvas, file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png');
  if (blob.size > MOST.picture) blob = await toBlob(canvas, 'image/jpeg');
  return { blob, ...size };
}

// ---------- handing them over ----------
async function upload(file) {
  const { blob, w: wide, h: high } = await smaller(file);
  if (blob.size > MOST.file) return { why: 'big' };
  const answer = await fetch(
    `api/upload${location.search}&of=${place()}&name=${encodeURIComponent(file.name || 'file')}`,
    { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: blob },
  );
  const r = answer.ok ? await answer.json() : { why: 'failed' };
  if (r.file && wide) Object.assign(r.file, { w: wide, h: high });
  return r;
}

/** Keeps files with the app. -> [{ file, start }], without those that couldn't be read. has: what is on the message already */
export async function keepUploads(files, has = []) {
  const out = [];
  const old = has.filter((r) => r.file);
  let size = old.reduce((n, r) => n + r.file.size, 0);
  for (const file of files) {
    if (old.length + out.length >= MOST.files) {
      say(w('at_most'), 6000);
      break;
    }
    const r = await upload(file).catch(() => ({ why: file.size ? 'failed' : 'empty' }));
    if (!r.file) {
      say(`${file.name}: ${w('at_' + (r.why || 'failed'))}`, 8000);
      continue;
    }
    size += r.file.size;
    if (size > MOST.file) {
      say(w('at_most'), 6000);
      break;
    }
    out.push(r);
  }
  return out;
}

/** The computer's own window to choose files with */
export function chooseFiles(how = { multiple: true }) {
  return new Promise((ok) => {
    const field = Object.assign(document.createElement('input'), { type: 'file', ...how });
    field.addEventListener('change', () => ok([...field.files]));
    field.addEventListener('cancel', () => ok([]));
    field.click();
  });
}

// ---------- looking at one ----------
/* A picture over the app, until you click or press Escape. Anything else in a window of its own */
export function seeUpload({ id, kind }) {
  if (kind !== 'image') return void open(fileUrl({ id }), '_blank', 'noopener');
  const box = document.createElement('div');
  box.className = 'viewer';
  box.innerHTML = `<img src="${fileUrl({ id })}" alt="">`;
  const end = () => {
    box.remove();
    removeEventListener('keydown', key, true);
  };
  const key = (e) => {
    if (e.code !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    end();
  };
  box.addEventListener('click', end);
  addEventListener('keydown', key, true);
  document.body.append(box);
}
