/* What belongs to you and not to one project: your settings, the projects you opened, and finding a folder to open. */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { WAIT, WINDOWS, home } from '../config.js';
import { SKIP } from '../project/files.js';
import { readJson, writeJson } from '../shared/disk.js';
import { mark } from '../shared/values.js';

const read = (name, none) => readJson(path.join(home(), name), none);
const write = (name, x) => writeJson(path.join(home(), name), x);

/* Settings live in a file, not in the browser: the app gets a new address on every start, and a browser keeps things by address */
let prefs = null;
let timer = null;
export const allPrefs = () => (prefs ||= new Map(Object.entries(read('settings.json', {}))));

export function setPref(k, v) {
  k = String(k);
  if (k.length > 700 || JSON.stringify(v ?? null).length > 3e5) return;
  if (v == null) allPrefs().delete(k);
  else allPrefs().set(k, v);
  clearTimeout(timer);
  timer = setTimeout(savePrefs, WAIT.settings);
}

export function savePrefs() {
  if (!timer) return;
  clearTimeout(timer);
  timer = null;
  write('settings.json', Object.fromEntries(prefs));
}

/* Where one project's chats and plans are kept */
export const dataDir = (root) =>
  path.join(home(), path.basename(root).replace(/[^\w.-]/g, '_') + '-' + mark(root, 8));
export const isDir = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};
const same = (a, b) => (WINDOWS ? a.toLowerCase() === b.toLowerCase() : a === b);
const recent = () => {
  const l = read('projects.json', []);
  return (Array.isArray(l) ? l : []).filter((x) => x && typeof x.path === 'string');
};
export const listed = () =>
  recent().map((x) => ({
    path: x.path,
    name: path.basename(x.path) || x.path,
    in: short(path.dirname(x.path)),
    at: x.at,
    gone: !isDir(x.path),
  }));
export const used = (dir) =>
  write(
    'projects.json',
    [{ path: dir, at: Date.now() }, ...recent().filter((x) => !same(x.path, dir))].slice(0, 30),
  );
export const forget = (dir) =>
  write(
    'projects.json',
    recent().filter((x) => !same(x.path, dir)),
  );
export const short = (p) => {
  const h = os.homedir();
  return same(p, h) ? '~' : p.startsWith(h + path.sep) ? '~' + p.slice(h.length) : p;
};
export const clean = (p) => {
  p = String(p || '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2');
  return path.resolve(p.replace(/^~(?=$|[\\/])/, os.homedir()) || os.homedir());
};
/* A whole disk or home folder isn't a project, and reading one would take forever */
export const tooBig = (dir) => same(dir, os.homedir()) || path.dirname(dir) === dir;

/* An empty folder for a new project */
export function make({ name, into }) {
  name = String(name || '').trim();
  if (!name || /[<>:"/\\|?*\x00-\x1f]|^\.+$|[. ]$/.test(name) || name.length > 100) return { why: 'badname' };
  const dir = clean(into);
  const full = path.join(dir, name);
  if (!isDir(dir)) return { why: 'nofolder' };
  if (fs.existsSync(full)) return { why: 'there', path: full };
  try {
    fs.mkdirSync(full);
    return { ok: true, path: full };
  } catch (e) {
    return { why: 'failed', said: e.message };
  }
}

export function browse(p) {
  let dir = clean(p);
  if (!isDir(dir) && fs.existsSync(dir)) dir = path.dirname(dir);
  if (!isDir(dir)) return { error: 'nofolder' };
  let list;
  try {
    list = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return { error: 'denied', path: dir };
  }
  const dirs = list
    .filter(
      (e) =>
        !/^[.$]/.test(e.name) &&
        !SKIP.has(e.name) &&
        (e.isDirectory() || (e.isSymbolicLink() && isDir(path.join(dir, e.name)))),
    )
    .map((e) => ({
      name: e.name,
      path: path.join(dir, e.name),
      git: fs.existsSync(path.join(dir, e.name, '.git')),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const h = os.homedir();
  const places = [
    h,
    ...['Desktop', 'Documents', 'Projects', 'OneDrive'].map((n) => path.join(h, n)),
    ...(WINDOWS ? [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => c + ':\\') : []),
  ]
    .filter(isDir)
    .map((x) => ({ name: same(x, h) ? '~' : path.basename(x) || x, path: x }));
  return {
    path: dir,
    short: short(dir),
    up: path.dirname(dir) === dir ? null : path.dirname(dir),
    dirs: dirs.slice(0, 1000),
    files: list.filter((e) => e.isFile()).length,
    git: fs.existsSync(path.join(dir, '.git')),
    big: tooBig(dir),
    places,
  };
}
