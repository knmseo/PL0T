'use strict';

/* Reads a whole project folder and settles which file each link points to. Never writes to the project. */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { readScript } = require('./js-reader.js');
const others = require('./other-readers.js');
const posix = path.posix;

const SKIP = new Set([
  '.git',
  '.pl0t',
  'node_modules',
  '__pycache__',
  '.next',
  '.nuxt',
  'dist',
  'build',
  'out',
  'coverage',
  'vendor',
  '.venv',
  'venv',
  '.idea',
  '.vscode',
  '.DS_Store',
  '.cache',
  'target',
  'Pods',
]);
const LANG = {
  js: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  jsx: 'JavaScript',
  ts: 'TypeScript',
  tsx: 'TypeScript',
  mts: 'TypeScript',
  html: 'HTML',
  htm: 'HTML',
  css: 'CSS',
  sql: 'SQL',
  py: 'Python',
  md: 'Text',
  txt: 'Text',
  json: 'Data',
  webmanifest: 'Data',
  yml: 'Data',
  yaml: 'Data',
  xml: 'Data',
  toml: 'Data',
  csv: 'Data',
  svg: 'Image',
  png: 'Image',
  jpg: 'Image',
  jpeg: 'Image',
  gif: 'Image',
  webp: 'Image',
  ico: 'Image',
  woff: 'Font',
  woff2: 'Font',
  ttf: 'Font',
  otf: 'Font',
};
const BINARY = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'ico',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'pdf',
  'zip',
  'mp4',
  'mp3',
  'bin',
  'pyc',
  'wasm',
]);
const SECRET = /(^|\/)(\.env(\..*)?|.*\.(pem|key|p12|pfx)|id_(rsa|ed25519).*|credentials.*\.json)$/i;
const { MOST } = require('./config.js');

const git = (root, ...args) => {
  try {
    return execFileSync(
      'git',
      ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=off', '-C', root, ...args],
      {
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
        maxBuffer: MOST.output,
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
      },
    );
  } catch {
    return null;
  }
};

function listFiles(root) {
  const g = git(root, 'ls-files', '-co', '--exclude-standard', '-z');
  let list = g != null ? [...new Set(g.split('\0').filter(Boolean))] : null;
  if (!list) {
    list = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        if (SKIP.has(e.name)) continue;
        const p = dir ? dir + '/' + e.name : e.name;
        if (e.isDirectory()) walk(p);
        else if (e.isFile()) list.push(p);
      }
    };
    walk('');
  }
  return list
    .filter((p) => !p.split('/').some((s) => SKIP.has(s)) && !/\.pyc$/.test(p))
    .filter((p) => {
      try {
        return fs.lstatSync(path.join(root, p)).isFile();
      } catch {
        return false;
      }
    })
    .sort();
}

function gitInfo(root) {
  const branch = git(root, 'rev-parse', '--abbrev-ref', 'HEAD');
  if (branch == null) return null;
  const st = (git(root, 'status', '--porcelain', '-z', '-uall') || '').split('\0').filter(Boolean);
  const changed = {};
  for (let i = 0; i < st.length; i++) {
    const c = st[i].slice(0, 2);
    const p = st[i].slice(3);
    changed[p] = /\?|A/.test(c) ? 'new' : /D/.test(c) ? 'gone' : 'changed';
    if (/R|C/.test(c)) i++;
  }
  const log = (
    git(
      root,
      'log',
      '-n',
      '12',
      '--no-merges',
      '--format=%x01%h%x02%s%x02%an%x02%ad',
      '--date=short',
      '--name-only',
    ) || ''
  )
    .split('\x01')
    .filter(Boolean)
    .map((b) => {
      const [head, ...files] = b.split('\n').filter(Boolean);
      const [id, title, who, date] = head.split('\x02');
      return { id, title, who, date, files };
    });
  return { branch: branch.trim(), changed, log };
}

/* Things the browser or Node provides: setting a field on them doesn't make them part of the project */
const BUILT_IN = new Set(
  'location document history navigator localStorage sessionStorage console Math JSON Object Array String Number Promise Reflect performance screen process Deno Intl Date Symbol CSS crypto indexedDB caches event name status length parent open close print module exports require'.split(
    ' ',
  ),
);

const cache = new Map();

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
  else if (!BINARY.has(ext) && st.size <= MOST.readFile) {
    const buf = fs.readFileSync(full);
    if (!buf.subarray(0, 4000).includes(0)) {
      const text = buf
        .toString('utf8')
        .replace(/^\uFEFF/, '')
        .replace(/\r\n?/g, '\n');
      out.lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
      if (text.length <= MOST.showFile && lang !== 'Image') out.text = text;
      try {
        if (lang === 'JavaScript' || lang === 'TypeScript') Object.assign(out, readScript(p, text));
        else if (lang === 'HTML') Object.assign(out, others.html(p, text));
        else if (lang === 'CSS') Object.assign(out, others.css(p, text));
        else if (lang === 'SQL') Object.assign(out, others.sql(p, text));
        else if (lang === 'Python') Object.assign(out, others.python(p, text));
      } catch (e) {
        out.failed = String(e.message || e);
      }
    }
  }
  cache.set(full, { key, value: out });
  return out;
}

function readProject(root) {
  root = path.resolve(root);
  const raw = listFiles(root).map((p) => readFile(root, p));
  const files = new Map(raw.map((f) => [f.path, f]));
  const EXT = [
    '',
    '.js',
    '.ts',
    '.tsx',
    '.jsx',
    '.mjs',
    '.cjs',
    '.json',
    '/index.js',
    '/index.ts',
    '/index.tsx',
  ];
  const find = (from, spec) => {
    spec = spec.replace(/[?#].*$/, '');
    if (!spec || /^(\w+:)?\/\//.test(spec)) return [];
    const bases =
      spec[0] === '/'
        ? [posix.normalize(spec.slice(1))]
        : [posix.normalize(posix.join(posix.dirname(from), spec))];
    if (spec.startsWith('@/')) bases.push('src/' + spec.slice(2), spec.slice(2));
    if (spec.includes('*')) {
      const re = new RegExp('^' + bases[0].replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace('*', '[^/]*') + '$');
      return raw.filter((f) => f.path !== from && re.test(f.path)).map((f) => f.path);
    }
    for (const b of bases) for (const e of EXT) if (files.has(b + e)) return [b + e];
    return [];
  };
  // links: from -> to -> { how -> names }
  const links = new Map();
  const link = (from, to, how, name, line) => {
    if (!to || from === to || !files.has(to)) return;
    const key = from + '\0' + to;
    if (!links.has(key)) links.set(key, { from, to, how: {}, names: new Map() });
    const l = links.get(key);
    l.how[how] = (l.how[how] || 0) + 1;
    if (name && !l.names.has(name)) l.names.set(name, line);
  };

  // Which scripts run together: every page and every worker is one room
  const rooms = new Map();
  const join = (room, file) => {
    if (!rooms.has(file)) rooms.set(file, new Set());
    rooms.get(file).add(room);
  };
  for (const f of raw) {
    if (f.lang === 'HTML') {
      join(f.path, f.path);
      for (const s of f.scripts || []) for (const t of find(f.path, s.src)) join(f.path, t);
    }
    const loads = f.wants.filter((w) => w.load && w.how === 'loads' && f.lang === 'JavaScript');
    if (loads.length) {
      join(f.path, f.path);
      for (const w of loads) for (const t of find(f.path, w.load)) join(f.path, t);
    }
  }
  const together = (a, b) => {
    const x = rooms.get(a);
    const y = rooms.get(b);
    if (!x || !y) return false;
    for (const r of x) if (y.has(r)) return true;
    return false;
  };
  const defs = new Map();
  for (const f of raw)
    for (const d of f.defs) {
      if (BUILT_IN.has(d.g)) continue;
      const k = d.g + (d.m ? '.' + d.m : '');
      if (!defs.has(k)) defs.set(k, []);
      defs.get(k).push({ ...d, file: f.path });
    }
  const own = (f, k) => (defs.get(k) || []).some((d) => d.file === f && !d.weak);
  const pick = (from, k) => {
    const all = (defs.get(k) || []).filter((d) => d.file !== from && together(from, d.file));
    const strong = all.filter((d) => !d.weak);
    return strong.length ? strong : all;
  };
  const settle = (from, r) => {
    // -> [{file, fn, name}]
    if (r.spec) {
      const t = find(from, r.spec);
      if (!t.length && r.alt) return settle(from, r.alt);
      return t.map((file) => {
        const x = files.get(file);
        const e = r.m && x.exportsOf[r.m];
        return { file, fn: e ? e.fn : r.m ? undefined : (x.exportSelf ?? undefined), name: r.m };
      });
    }
    if (r.g) {
      if (r.m) {
        if (own(from, r.g + '.' + r.m)) return [];
        const m = pick(from, r.g + '.' + r.m);
        if (m.length) return m.map((d) => ({ file: d.file, fn: d.fn, name: r.g + '.' + r.m }));
      }
      if (own(from, r.g)) return [];
      const g = pick(from, r.g).filter((d) => !d.weak);
      return g.map((d) => ({ file: d.file, fn: r.m ? undefined : d.fn, name: r.g + (r.m ? '.' + r.m : '') }));
    }
    return [];
  };
  const sqlDefs = new Map();
  for (const f of raw)
    for (const d of f.sqlDefs || [])
      if (!sqlDefs.has(d.name)) sqlDefs.set(d.name, { file: f.path, fn: d.fn });
  const byBase = new Map();
  for (const f of raw) {
    const b = posix.basename(f.path);
    byBase.set(b, byBase.has(b) ? null : f.path);
  }

  for (const f of raw) {
    for (const w of f.wants) {
      if (w.load) for (const t of find(f.path, w.load)) link(f.path, t, w.how, '', w.line);
      else if (w.py) {
        const p = w.py.replace(/\./g, '/');
        const t = [posix.join(posix.dirname(f.path), p + '.py'), p + '.py', p + '/__init__.py'].find((x) =>
          files.has(x),
        );
        if (t) {
          link(f.path, t, 'imports', w.names ? w.names.trim() : '', w.line);
          (f.pyFrom ||= {})[w.py.split('.').pop()] = t;
          for (const n of (w.names || '').split(',')) f.pyFrom[n.trim()] = t;
        }
      } else
        for (const t of settle(f.path, w))
          link(f.path, t.file, w.spec && !w.g ? 'imports' : 'uses', t.name || '', w.line);
    }
    const homes = [...(rooms.get(f.path) || [])].filter((r) => files.get(r)?.lang === 'HTML');
    for (const s of f.strings || []) {
      if (/^\.(rpc|from)$/.test(s.call) && sqlDefs.has(s.t))
        link(f.path, sqlDefs.get(s.t).file, 'uses', s.t, s.line);
      const fnUrl = /functions\/v1\/([\w-]+)/.exec(s.t);
      if (fnUrl) link(f.path, `supabase/functions/${fnUrl[1]}/index.ts`, 'uses', fnUrl[1], s.line);
      if (!/^[\w./@-]+\.[a-z]{2,11}([?#].*)?$/i.test(s.t)) continue;
      const how = /Worker$/.test(s.call) ? 'starts' : /\.html?([?#]|$)/.test(s.t) ? 'opens' : 'names';
      const t = [...new Set([f.path, ...homes, 'x'])].map((b) => find(b, s.t)[0]).find(Boolean);
      if (
        t &&
        files.get(t).lang !== 'Image' &&
        !(how === 'names' && /^(require|importScripts)$/.test(s.call))
      )
        link(f.path, t, how, '', s.line);
    }
    const lists = [[null, f.load], ...f.funcs.map((x) => [x.id, x.flow])];
    for (const [, flow] of lists)
      for (const it of flow) {
        if (it.ask) {
          const all = settle(f.path, it.ask);
          const t = all[0];
          /* a name built while running could mean any of them, so claim none */ if (
            t &&
            new Set(all.map((x) => x.file)).size === 1
          )
            it.to = [t.file, t.fn ?? null];
        }
        if (it.py && f.pyFrom) {
          const t = f.pyFrom[it.py.split('.')[0]];
          const fn = t && files.get(t).exportsOf[it.py.split('.').pop()]?.fn;
          if (fn != null) it.to = [t, fn];
        }
        if (it.table) {
          const t = sqlDefs.get(it.table.replace(/^\w+\./, ''));
          if (t) {
            it.to = [t.file, t.fn];
            link(f.path, t.file, 'uses', it.table, it.line);
          }
        }
      }
  }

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
  const vars = (v) =>
    v.map((x) => ({ n: x.name, k: x.k, l: x.line, r: x.refs, ...(x.value ? { v: x.value } : {}) }));
  const shared = new Map();
  for (const l of links.values())
    for (const n of l.names.keys()) {
      const k = l.to;
      if (!shared.has(k)) shared.set(k, new Set());
      shared.get(k).add(n.split('.').pop());
    }
  const list = raw.map((f) => ({
    path: f.path,
    lang: f.lang,
    lines: f.lines,
    size: f.size,
    note: f.note || '',
    hidden: f.hidden,
    failed: f.failed || (f.errors ? 'syntax' : undefined),
    text: f.text,
    globals: vars(f.globals).map((v) => (shared.get(f.path)?.has(v.n) ? { ...v, s: 1 } : v)),
    funcs: f.funcs.map((x) => ({
      id: x.id,
      name: x.name,
      on: x.on,
      kind: x.kind,
      line: x.line,
      end: x.end,
      parent: x.parent,
      params: x.params,
      note: x.note,
      vars: vars(x.vars),
      flow: slim(x.flow),
    })),
    load: slim(f.load),
  }));
  return {
    name: path.basename(root),
    root,
    readAt: Date.now(),
    git: gitInfo(root),
    files: list,
    links: [...links.values()].map((l) => ({
      from: l.from,
      to: l.to,
      how: l.how,
      names: [...l.names].slice(0, 40),
    })),
  };
}

module.exports = { readProject, SKIP, SECRET };
