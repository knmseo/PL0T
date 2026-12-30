/* Settles which file each link points to. A reader only knows what a file wants ("./cart.js", a shared name, a table); here every file has been read. */
import path from 'path';

const { posix } = path;
const ENDINGS = [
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

/* Things the browser or Node provides: setting a field on them doesn't make them part of the project */
const BUILT_IN = new Set(
  'location document history navigator localStorage sessionStorage console Math JSON Object Array String Number Promise Reflect performance screen process Deno Intl Date Symbol CSS crypto indexedDB caches event name status length parent open close print module exports require'.split(
    ' ',
  ),
);

export class Links {
  constructor(raw) {
    this.raw = raw;
    this.files = new Map(raw.map((f) => [f.path, f]));
    this.all = new Map(); // from + to -> { from, to, how, names }
    this.rooms = new Map(); // file -> the pages and workers it runs in
    this.defs = new Map(); // shared name -> where it is made
    this.tables = new Map(); // SQL
    this.enterRooms();
    for (const f of raw) {
      for (const d of f.defs) if (!BUILT_IN.has(d.g)) this.define(f, d);
      for (const d of f.sqlDefs || [])
        if (!this.tables.has(d.name)) this.tables.set(d.name, { file: f.path, fn: d.fn });
    }
    for (const f of raw) this.settleFile(f);
  }

  add(from, to, how, name, line) {
    if (!to || from === to || !this.files.has(to)) return;
    const key = from + '\0' + to;
    if (!this.all.has(key)) this.all.set(key, { from, to, how: {}, names: new Map() });
    const l = this.all.get(key);
    l.how[how] = (l.how[how] || 0) + 1;
    if (name && !l.names.has(name)) l.names.set(name, line);
  }

  /** The files an address means, seen from one file. More than one only when it holds a *. */
  find(from, spec) {
    spec = spec.replace(/[?#].*$/, '');
    if (!spec || /^(\w+:)?\/\//.test(spec)) return [];
    const bases =
      spec[0] === '/'
        ? [posix.normalize(spec.slice(1))]
        : [posix.normalize(posix.join(posix.dirname(from), spec))];
    if (spec.startsWith('@/')) bases.push('src/' + spec.slice(2), spec.slice(2));
    if (spec.includes('*')) {
      const re = new RegExp('^' + bases[0].replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace('*', '[^/]*') + '$');
      return this.raw.filter((f) => f.path !== from && re.test(f.path)).map((f) => f.path);
    }
    for (const b of bases) for (const e of ENDINGS) if (this.files.has(b + e)) return [b + e];
    return [];
  }

  /* Which scripts run together, and so share names: every page and every worker is one room */
  enterRooms() {
    const join = (room, file) => {
      if (!this.rooms.has(file)) this.rooms.set(file, new Set());
      this.rooms.get(file).add(room);
    };
    for (const f of this.raw) {
      if (f.lang === 'HTML') {
        join(f.path, f.path);
        for (const s of f.scripts || []) for (const t of this.find(f.path, s.src)) join(f.path, t);
      }
      const loads = f.wants.filter((w) => w.load && w.how === 'loads' && f.lang === 'JavaScript');
      if (loads.length) join(f.path, f.path);
      for (const w of loads) for (const t of this.find(f.path, w.load)) join(f.path, t);
    }
  }

  together(a, b) {
    const x = this.rooms.get(a);
    const y = this.rooms.get(b);
    return !!x && !!y && [...x].some((r) => y.has(r));
  }

  define(f, d) {
    const k = d.g + (d.m ? '.' + d.m : '');
    if (!this.defs.has(k)) this.defs.set(k, []);
    this.defs.get(k).push({ ...d, file: f.path });
  }

  makesItself(file, name) {
    return (this.defs.get(name) || []).some((d) => d.file === file && !d.weak);
  }

  /** Where a shared name comes from, seen from one file. weak: it's changed there, not made. */
  makers(from, name) {
    const all = (this.defs.get(name) || []).filter((d) => d.file !== from && this.together(from, d.file));
    const strong = all.filter((d) => !d.weak);
    return strong.length ? strong : all;
  }

  /** What a file asks for -> [{ file, fn, name }] */
  settle(from, r) {
    if (r.spec) return this.settleImport(from, r);
    return r.g ? this.settleShared(from, r) : [];
  }

  settleImport(from, r) {
    const t = this.find(from, r.spec);
    if (!t.length && r.alt) return this.settle(from, r.alt);
    return t.map((file) => {
      const x = this.files.get(file);
      const e = r.m && x.exportsOf[r.m];
      return { file, fn: e ? e.fn : r.m ? undefined : (x.exportSelf ?? undefined), name: r.m };
    });
  }

  settleShared(from, r) {
    const full = r.g + (r.m ? '.' + r.m : '');
    if (r.m) {
      if (this.makesItself(from, full)) return [];
      const m = this.makers(from, full);
      if (m.length) return m.map((d) => ({ file: d.file, fn: d.fn, name: full }));
    }
    if (this.makesItself(from, r.g)) return [];
    return this.makers(from, r.g)
      .filter((d) => !d.weak)
      .map((d) => ({ file: d.file, fn: r.m ? undefined : d.fn, name: full }));
  }

  settleFile(f) {
    for (const w of f.wants) {
      if (w.load) for (const t of this.find(f.path, w.load)) this.add(f.path, t, w.how, '', w.line);
      else if (w.py) this.settlePython(f, w);
      else
        for (const t of this.settle(f.path, w))
          this.add(f.path, t.file, w.spec && !w.g ? 'imports' : 'uses', t.name || '', w.line);
    }
    const pages = [...(this.rooms.get(f.path) || [])].filter((r) => this.files.get(r)?.lang === 'HTML');
    for (const s of f.strings || []) this.settleString(f, s, pages);
    for (const flow of [f.load, ...f.funcs.map((x) => x.flow)]) for (const it of flow) this.settleStep(f, it);
  }

  settlePython(f, w) {
    const p = w.py.replace(/\./g, '/');
    const t = [posix.join(posix.dirname(f.path), p + '.py'), p + '.py', p + '/__init__.py'].find((x) =>
      this.files.has(x),
    );
    if (!t) return;
    this.add(f.path, t, 'imports', w.names ? w.names.trim() : '', w.line);
    f.pyFrom ||= {};
    f.pyFrom[w.py.split('.').pop()] = t;
    for (const n of (w.names || '').split(',')) f.pyFrom[n.trim()] = t;
  }

  /* A text that names a file, a table or a function on the server. pages: where the script runs, because addresses count from there */
  settleString(f, s, pages) {
    if (/^\.(rpc|from)$/.test(s.call) && this.tables.has(s.t))
      this.add(f.path, this.tables.get(s.t).file, 'uses', s.t, s.line);
    const fnUrl = /functions\/v1\/([\w-]+)/.exec(s.t);
    if (fnUrl) this.add(f.path, `supabase/functions/${fnUrl[1]}/index.ts`, 'uses', fnUrl[1], s.line);
    if (!/^[\w./@-]+\.[a-z]{2,11}([?#].*)?$/i.test(s.t)) return;
    const how = /Worker$/.test(s.call) ? 'starts' : /\.html?([?#]|$)/.test(s.t) ? 'opens' : 'names';
    const t = [...new Set([f.path, ...pages, 'x'])].map((b) => this.find(b, s.t)[0]).find(Boolean);
    const loaded = how === 'names' && /^(require|importScripts)$/.test(s.call); // that one is a want already
    if (t && !loaded && this.files.get(t).lang !== 'Image') this.add(f.path, t, how, '', s.line);
  }

  /* One step of a function: where does the call go? */
  settleStep(f, it) {
    if (it.ask) {
      const all = this.settle(f.path, it.ask);
      const [t] = all;
      /* a name built while running could mean any of them, so claim none */
      if (t && new Set(all.map((x) => x.file)).size === 1) it.to = [t.file, t.fn ?? null];
    }
    if (it.py && f.pyFrom) {
      const t = f.pyFrom[it.py.split('.')[0]];
      const fn = t && this.files.get(t).exportsOf[it.py.split('.').pop()]?.fn;
      if (fn != null) it.to = [t, fn];
    }
    const t = it.table && this.tables.get(it.table.replace(/^\w+\./, ''));
    if (t) {
      it.to = [t.file, t.fn];
      this.add(f.path, t.file, 'uses', it.table, it.line);
    }
  }
}
