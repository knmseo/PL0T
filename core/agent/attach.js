/* Files you add to a message: pictures, PDFs and texts. They are kept in PL0T's own folder, never in your project.
   They go to the agent inside the message, so it needs no permission to open anything: in Prep it still can't see your computer.
   Once told, a conversation remembers them. They only go along again to a conversation that hasn't seen them. */
import fs from 'fs';
import path from 'path';
import { MOST, WAIT } from '../config.js';
import { allPrefs } from '../server/desk.js';
import { makeDir } from '../shared/disk.js';
import { id as newId, list, str } from '../shared/values.js';

const TYPES = {
  png: ['image', 'image/png'],
  jpg: ['image', 'image/jpeg'],
  gif: ['image', 'image/gif'],
  webp: ['image', 'image/webp'],
  pdf: ['pdf', 'application/pdf'],
  txt: ['text', 'text/plain'],
};
const folder = (agent) => path.join(agent.dir, 'files');

/* What a file really is, by how it begins. Its name can say anything. */
function kindOf(bytes) {
  const begins = bytes.subarray(0, 16).toString('latin1');
  if (begins.startsWith('\x89PNG')) return 'png';
  if (begins.startsWith('\xff\xd8\xff')) return 'jpg';
  if (begins.startsWith('GIF8')) return 'gif';
  if (begins.startsWith('RIFF') && begins.slice(8, 12) === 'WEBP') return 'webp';
  if (begins.startsWith('%PDF-')) return 'pdf';
  return null;
}

const decode = (bytes, name) => {
  try {
    return new TextDecoder(name, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
};
const CONTROL = /[\0-\x08\x0e-\x1a\x1c-\x1f]/; // a text has none of these

/* Also a text from an older Korean program, which isn't written in UTF-8. null: this isn't a text */
function textIn(bytes) {
  const wide = { '\xff\xfe': 'utf-16le', '\xfe\xff': 'utf-16be' }[bytes.subarray(0, 2).toString('latin1')];
  const names = wide ? [wide] : ['utf-8', 'euc-kr', 'windows-1252'];
  for (const name of names) {
    const text = decode(bytes, name);
    if (text != null && !CONTROL.test(text)) return text;
  }
  return null;
}

const safeName = (name) =>
  str(name, 120)
    .replace(/[\r\n"<>]/g, ' ')
    .trim() || 'file';

/** Keeps a file. -> { file } to hang on a message, or { why } */
export function keepUpload(agent, name, bytes) {
  if (!bytes.length) return { why: 'empty' };
  if (bytes.length > MOST.upload) return { why: 'big' };
  const known = kindOf(bytes);
  const text = known ? null : textIn(bytes);
  if (!known && text == null) return { why: 'kind' };
  if (TYPES[known]?.[0] === 'image' && bytes.length > MOST.image) return { why: 'big' };
  const id = newId();
  const ending = known || 'txt';
  makeDir(folder(agent));
  fs.writeFileSync(path.join(folder(agent), `${id}.${ending}`), known ? bytes : text, { mode: 0o600 });
  const file = { id, name: safeName(name), kind: TYPES[ending][0], size: bytes.length };
  return { file, ...(text ? { start: text.slice(0, 400) } : {}) };
}

/** Where a kept file is, and what kind. null when there is no such file */
export function findUpload(agent, id) {
  if (!/^[0-9a-f]{10}$/.test(id || '')) return null;
  for (const [ending, [kind, type]] of Object.entries(TYPES)) {
    const file = path.join(folder(agent), `${id}.${ending}`);
    if (fs.existsSync(file)) return { path: file, kind, type };
  }
  return null;
}

/** What hangs on a message, as the page sent it. A file that isn't here is left out. */
export const tidyRefs = (agent, refs) =>
  list(refs)
    .map((r) => {
      if (!r?.file) return r;
      const known = findUpload(agent, r.file.id);
      if (!known) return null;
      const { id, name, size } = r.file;
      const [w, h] = [r.file.w, r.file.h].map((n) => (n > 0 && n < 1e5 ? Math.round(n) : 0));
      return {
        file: { id, name: safeName(name), kind: known.kind, size: +size || 0, ...(w && h ? { w, h } : {}) },
      };
    })
    .filter(Boolean);

export const filesOf = (messages) =>
  messages.flatMap((t) =>
    list(t.refs)
      .map((r) => r?.file)
      .filter(Boolean),
  );

async function textOf(known, name) {
  const text = await fs.promises.readFile(known.path, 'utf8');
  const cut = text.length > MOST.uploadText;
  const note = cut ? `, only its first ${MOST.uploadText} characters` : '';
  return `The user added the file "${name}"${note}:\n<file name="${name}">\n${text.slice(0, MOST.uploadText)}\n</file>`;
}

/** Makes files ready to send: texts as words in front of the message, pictures and PDFs apart.
    The newest go first when they are too much together. codex: it can't open PDFs. */
export async function readyToSend(agent, files, codex) {
  const once = [...new Map(files.map((f) => [f.id, f])).values()];
  const words = [];
  const media = [];
  let size = 0;
  for (const { id, name } of once.reverse()) {
    const known = findUpload(agent, id);
    if (!known) words.push(`The file "${name}" that the user added earlier is gone.`);
    else if (known.kind === 'text') words.push(await textOf(known, name));
    else if (codex && known.kind === 'pdf')
      words.push(`The user added the PDF "${name}", but you can't open PDFs here. Say so when you need it.`);
    else {
      const bytes = await fs.promises.readFile(known.path);
      size += bytes.length;
      if (size > MOST.upload)
        words.push(`"${name}", which the user added earlier, is too big to send again.`);
      else media.push({ ...known, name, bytes });
    }
  }
  media.reverse();
  if (media.length) words.push(`The user added: ${media.map((x) => `"${x.name}"`).join(', ')}.`);
  return { words: words.reverse().join('\n\n'), media };
}

/** Throws away files that no message, box or draft holds any more. data: the conversations they may hang on */
export function sweepUploads(agent, data) {
  const used = JSON.stringify([data, ...allPrefs()]); // drafts and waiting messages are kept with the settings
  let names = [];
  try {
    names = fs.readdirSync(folder(agent));
  } catch {
    return; // none yet
  }
  for (const name of names) {
    const file = path.join(folder(agent), name);
    if (used.includes(name.split('.')[0]) || Date.now() - fs.statSync(file).mtimeMs < WAIT.sweep) continue;
    fs.rmSync(file, { force: true });
  }
}
