/* PL0T's own files. Only you can read them, and a crash halfway never leaves half a file. */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

/** Whether this file is what `node` was asked to run, rather than something another file uses. */
export const startedAs = (url) =>
  !!process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(url);

const FOLDER = { recursive: true, mode: 0o700 };
const FILE = { mode: 0o600 };

export const makeDir = (dir) => fs.mkdirSync(dir, FOLDER);

/** What is in a JSON file, or `none` when it isn't there or can't be read. */
export function readJson(file, none = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) ?? none;
  } catch {
    return none;
  }
}

export function writeText(file, text) {
  makeDir(path.dirname(file));
  fs.writeFileSync(file, text, FILE);
}

/** Writes next to the old file first, then takes its place in one move. */
export function writeJson(file, value) {
  const next = `${file}.new`;
  writeText(next, JSON.stringify(value));
  fs.renameSync(next, file);
}
