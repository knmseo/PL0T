/* Reads a whole project folder and settles which file each link points to. Never writes to the project. */
import fs from 'fs';
import path from 'path';
import { MOST } from '../config.js';
import { BINARY, LANG, SECRET, gitInfo, listFiles } from './files.js';
import { readScript } from './js-reader.js';
import { Links } from './links.js';
import * as others from './other-readers.js';

/* Which reader takes which language. Any other text file is shown as plain text. */
const READERS = {
  JavaScript: readScript,
  TypeScript: readScript,
  HTML: others.html,
  CSS: others.css,
  SQL: others.sql,
  Python: others.python,
};

const cache = new Map();

function readText(out, bytes) {
  if (bytes.subarray(0, 4000).includes(0)) return; // not text after all
  const text = bytes
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n');
  out.lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
  if (text.length <= MOST.showFile && out.lang !== 'Image') out.text = text;
  try {
    Object.assign(out, READERS[out.lang]?.(out.path, text));
  } catch (e) {
    out.failed = String(e.message || e);
  }
}

function readFile(root, p) {
  const full = path.join(root, p);
  const st = fs.statSync(full);
  const key = st.size + ':' + st.mtimeMs;
  const hit = cache.get(full);
  if (hit?.key === key) return hit.value;
  const ext = p.split('.').pop().toLowerCase();
  const lang = LANG[ext] || 'Other';
  const out = { path: p, lang, size: st.size, lines: 0, ...others.base() };
  if (SECRET.test(p)) out.hidden = true;
  else if (!BINARY.has(ext) && st.size <= MOST.readFile) readText(out, fs.readFileSync(full));
  cache.set(full, { key, value: out });
  return out;
}

/* What the page gets of a function's steps: calls that lead nowhere are left out */
const slim = (flow) =>
  flow
    .filter((i) => i.k !== 'call' || i.to || i.fn != null)
    .map((i) => {
      const o = { k: i.k, t: i.t, l: i.line, d: i.d };
      if (i.of) o.of = i.of;
      if (i.what) o.what = i.what;
      if (i.to) o.to = i.to;
      else if (i.fn != null) o.to = [0, i.fn];
      return o;
    });

const slimValues = (all) =>
  all.map((x) => ({ n: x.name, k: x.k, l: x.line, r: x.refs, ...(x.value ? { v: x.value } : {}) }));

const slimFunction = (x) => ({
  id: x.id,
  name: x.name,
  on: x.on,
  kind: x.kind,
  line: x.line,
  end: x.end,
  parent: x.parent,
  params: x.params,
  note: x.note,
  vars: slimValues(x.vars),
  flow: slim(x.flow),
});

/* shared: the names of this file that others use */
const slimFile = (f, shared) => ({
  path: f.path,
  lang: f.lang,
  lines: f.lines,
  size: f.size,
  note: f.note || '',
  hidden: f.hidden,
  failed: f.failed || (f.errors ? 'syntax' : undefined),
  text: f.text,
  globals: slimValues(f.globals).map((v) => (shared?.has(v.n) ? { ...v, s: 1 } : v)),
  funcs: f.funcs.map(slimFunction),
  load: slim(f.load),
});

export function readProject(root) {
  root = path.resolve(root);
  const raw = listFiles(root).map((p) => readFile(root, p));
  const links = [...new Links(raw).all.values()];
  const shared = new Map();
  for (const l of links)
    for (const n of l.names.keys()) {
      if (!shared.has(l.to)) shared.set(l.to, new Set());
      shared.get(l.to).add(n.split('.').pop());
    }
  return {
    name: path.basename(root),
    root,
    readAt: Date.now(),
    git: gitInfo(root),
    files: raw.map((f) => slimFile(f, shared.get(f.path))),
    links: links.map((l) => ({ from: l.from, to: l.to, how: l.how, names: [...l.names].slice(0, 40) })),
  };
}
