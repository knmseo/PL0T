'use strict';
/* What belongs to you and not to one project: your settings, the projects you opened, and finding a folder to open. */
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { SKIP } = require('./project.js');

/* Before it was called PL0T, the data was kept in .project-map. It's copied once, and the old folder is left as it was. */
function home() {
  if (process.env.PL0T_HOME) return process.env.PL0T_HOME; const now = path.join(os.homedir(), '.pl0t'), before = path.join(os.homedir(), '.project-map');
  if (!fs.existsSync(now) && fs.existsSync(before)) try { fs.cpSync(before, now, { recursive: true }); } catch { /* start empty */ } return now;
}
const read = (name, none) => { try { return JSON.parse(fs.readFileSync(path.join(home(), name), 'utf8')) ?? none; } catch { return none; } };
const write = (name, x) => { fs.mkdirSync(home(), { recursive: true, mode: 0o700 }); const f = path.join(home(), name), tmp = f + '.new'; fs.writeFileSync(tmp, JSON.stringify(x), { mode: 0o600 }); fs.renameSync(tmp, f); };

/* Settings live in a file, not in the browser: the app gets a new address on every start, and a browser keeps things by address */
let prefs = null, timer = null;
const allPrefs = () => (prefs ||= new Map(Object.entries(read('settings.json', {}))));
function setPref(k, v) { k = String(k); if (k.length > 700 || JSON.stringify(v ?? null).length > 3e5) return; if (v == null) allPrefs().delete(k); else allPrefs().set(k, v); clearTimeout(timer); timer = setTimeout(savePrefs, 250); }
function savePrefs() { if (!timer) return; clearTimeout(timer); timer = null; write('settings.json', Object.fromEntries(prefs)); }

/* Where one project's chats and plans are kept */
const dataDir = (root) => path.join(home(), path.basename(root).replace(/[^\w.-]/g, '_') + '-' + crypto.createHash('sha1').update(root).digest('hex').slice(0, 8));
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } }, same = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
const recent = () => { const l = read('projects.json', []); return (Array.isArray(l) ? l : []).filter((x) => x && typeof x.path === 'string'); };
/* How many plans a project has in Prep, for the start page */
const prepsOf = (root) => { try { return JSON.parse(fs.readFileSync(path.join(dataDir(root), 'prep.json'), 'utf8')).preps.filter((p) => p.log.length || p.chats.some((c) => c.turns.length)).length; } catch { return 0; } };
const listed = () => recent().map((x) => ({ path: x.path, name: path.basename(x.path) || x.path, in: short(path.dirname(x.path)), at: x.at, gone: !isDir(x.path), preps: prepsOf(x.path) }));
const used = (dir) => write('projects.json', [{ path: dir, at: Date.now() }, ...recent().filter((x) => !same(x.path, dir))].slice(0, 30));
const forget = (dir) => write('projects.json', recent().filter((x) => !same(x.path, dir)));
const short = (p) => { const h = os.homedir(); return same(p, h) ? '~' : p.startsWith(h + path.sep) ? '~' + p.slice(h.length) : p; };
const clean = (p) => { p = String(p || '').trim().replace(/^(['"])(.*)\1$/, '$2'); return path.resolve(p.replace(/^~(?=$|[\\/])/, os.homedir()) || os.homedir()); };
/* A whole disk or home folder isn't a project, and reading one would take forever */
const tooBig = (dir) => same(dir, os.homedir()) || path.dirname(dir) === dir;
/* An empty folder for a new project */
function make({ name, into }) {
  name = String(name || '').trim(); if (!name || /[<>:"/\\|?*\x00-\x1f]|^\.+$|[. ]$/.test(name) || name.length > 100) return { why: 'badname' }; const dir = clean(into), full = path.join(dir, name); if (!isDir(dir)) return { why: 'nofolder' }; if (fs.existsSync(full)) return { why: 'there', path: full };
  try { fs.mkdirSync(full); return { ok: true, path: full }; } catch (e) { return { why: 'failed', said: e.message }; }
}
function browse(p) {
  let dir = clean(p); if (!isDir(dir) && fs.existsSync(dir)) dir = path.dirname(dir); if (!isDir(dir)) return { error: 'nofolder' };
  let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return { error: 'denied', path: dir }; }
  const dirs = list.filter((e) => !/^[.$]/.test(e.name) && !SKIP.has(e.name) && (e.isDirectory() || (e.isSymbolicLink() && isDir(path.join(dir, e.name))))).map((e) => ({ name: e.name, path: path.join(dir, e.name), git: fs.existsSync(path.join(dir, e.name, '.git')) })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const h = os.homedir(), places = [h, ...['Desktop', 'Documents', 'Projects', 'OneDrive'].map((n) => path.join(h, n)), ...(process.platform === 'win32' ? [...'CDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => c + ':\\') : [])].filter(isDir).map((x) => ({ name: same(x, h) ? '~' : path.basename(x) || x, path: x }));
  return { path: dir, short: short(dir), up: path.dirname(dir) === dir ? null : path.dirname(dir), dirs: dirs.slice(0, 1000), files: list.filter((e) => e.isFile()).length, git: fs.existsSync(path.join(dir, '.git')), big: tooBig(dir), places };
}
module.exports = { home, dataDir, make, allPrefs, setPref, savePrefs, listed, used, forget, browse, clean, isDir, tooBig, short };
