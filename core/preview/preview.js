/* Shows the project's own page. Four ways:
   files    the project's HTML files, served as they are
   run      the project's own command, such as "npm run dev", started only when you press Start
   address  something you already run yourself
   app      a program with a window of its own, built first (app.js)
   The page gets an address of its own, apart from PL0T, so its code can't reach PL0T. Pages pass through here (serve.js) to add inside.js,
   which is how pointing, errors and reloading work. Nothing is written to the project. */
import fs from 'fs';
import http from 'http';
import path from 'path';
import { HOST, MOST, WAIT } from '../config.js';
import { SKIP } from '../project/files.js';
import { readJson, writeText } from '../shared/disk.js';
import { App, hotHeader } from './app.js';
import { commandsOf, startPage, stopPage } from './command.js';
import { listen } from './files.js';
import { passSocket, serve } from './serve.js';

export class Preview {
  constructor(root, dir, send) {
    this.root = root;
    this.file = path.join(dir, 'preview.json');
    this.send = send;
    this.pages = new Set();
    this.log = [];
    this.seen = [];
    this.status = 'off';
    this.child = null;
    this.target = null;
    this.hot = false;
    this.port = 0;
    this.set = readJson(this.file, {});
    this.app = new App(this);
    if (this.set.kind === 'address') this.target = this.set.url;
  }

  keep() {
    try {
      writeText(this.file, JSON.stringify(this.set));
    } catch {
      /* asked again next time */
    }
  }

  tell() {
    clearTimeout(this.soon);
    this.soon = setTimeout(() => {
      this.soon = null;
      if (this.port) this.send({ type: 'preview', preview: this.state() });
    }, 80);
  }

  /* HTML files, and the folder they are served from: the one with the topmost index.html */
  html() {
    if (this.had && Date.now() - this.had.t < 1500) return this.had.v;
    const all = [];
    const walk = (rel, deep) => {
      let l;
      try {
        l = fs.readdirSync(path.join(this.root, rel), { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of l) {
        const p = rel ? rel + '/' + e.name : e.name;
        if (e.isDirectory()) {
          if (deep < 6 && !e.name.startsWith('.') && !SKIP.has(e.name)) walk(p, deep + 1);
        } else if (/\.html?$/i.test(e.name) && all.length < MOST.previewPages) all.push(p);
      }
    };
    walk('', 0);
    const depth = (p) => p.split('/').length;
    const first = all
      .filter((p) => /(^|\/)index\.html$/i.test(p))
      .sort((a, b) => depth(a) - depth(b) || a.localeCompare(b))[0];
    const web = first ? path.posix.dirname(first).replace(/^\.$/, '') : '';
    const v = {
      web,
      list: all
        .filter((p) => !web || p.startsWith(web + '/'))
        .map((p) => '/' + (web ? p.slice(web.length + 1) : p))
        .sort(
          (a, b) =>
            depth(a) - depth(b) ||
            (/\/index\.html$/.test(b) ? 1 : 0) - (/\/index\.html$/.test(a) ? 1 : 0) ||
            a.localeCompare(b),
        ),
    };
    this.had = { t: Date.now(), v };
    return v;
  }

  state() {
    const found = commandsOf(this);
    const { web, list } = this.html();
    this.web = web;
    const [first] = found;
    const app = this.app.state();
    this.kind = this.set.kind || (first ? 'run' : app.found ? 'app' : list.length ? 'files' : 'none');
    const running = this.kind === 'run';
    const { cmd = '', dir = '' } = (this.set.cmd ? this.set : first) || {};
    return {
      kind: this.kind,
      status: running ? this.status : this.kind === 'none' ? 'off' : 'ready',
      origin: `http://${HOST}:${this.port}`,
      real: this.target || '',
      cmd,
      dir,
      found,
      seen: this.seen,
      pages: list.slice(0, 200),
      url: this.set.url || '',
      bare: running && !!found.find((f) => f.cmd === cmd && f.dir === dir)?.bare,
      pm: first?.pm || 'npm',
      log: this.log.slice(-200).join('\n'),
      code: this.code ?? null,
      app,
    };
  }

  async open() {
    if (!this.server) {
      this.server = http.createServer((q, r) => serve(this, q, r));
      this.server.on('upgrade', (q, s, h) => passSocket(this, q, s, h));
      this.ready = listen(this.server, this.set.port).then((p) => {
        this.port = p;
        if (p !== this.set.port) {
          this.set.port = p;
          this.keep();
        }
      });
    }
    await this.ready;
    return this.state();
  }

  // ---------- running the project's own command ----------
  async act(b) {
    await this.open();
    if (b.do === 'set') {
      if (b.kind === 'address') {
        const u = this.address(b.url);
        if (!u) return { why: 'badaddress' };
        stopPage(this);
        this.set = { ...this.set, kind: 'address', url: u };
        this.target = u;
      } else if (b.kind === 'run') {
        const cmd = String(b.cmd || '')
          .trim()
          .slice(0, 500);
        const dir = String(b.dir || '');
        if (!cmd) return { why: 'nocmd' };
        if (!this.holds(dir)) return { why: 'nofolder' };
        stopPage(this);
        this.set = { ...this.set, kind: 'run', cmd, dir };
        this.target = null;
      } else if (b.kind === 'files') {
        stopPage(this);
        this.set = { ...this.set, kind: 'files' };
        this.target = null;
      } else if (b.kind === 'app') {
        const why = this.app.choose(b);
        if (why) return { why };
        stopPage(this);
        this.target = null;
      }
      if (this.set.kind !== 'app') this.app.stop();
      this.hot = false;
      this.keep();
    } else if (b.do === 'app') this.app.act(b);
    else if (b.do === 'hot') return { code: hotHeader() };
    else if (b.do === 'start') startPage(this);
    else if (b.do === 'stop') stopPage(this);
    else if (b.do === 'install') startPage(this, true);
    else if (b.do === 'other') {
      const u = this.address(b.url);
      if (u && this.seen.includes(b.url)) {
        this.target = u;
        this.hot = false;
        this.status = 'running';
      }
    }
    this.tell();
    return this.state();
  }

  /** The tool an agent sees your app with. null when this project has no app with a window. */
  async tool(mode) {
    const has = ['code', 'plan', 'ask'].includes(mode) && this.state().kind === 'app';
    return has ? this.app.lookOut.tool(mode).catch(() => null) : null;
  }

  /* Whether that is a folder of this project */
  holds(dir) {
    const away = path.relative(this.root, path.resolve(this.root, dir));
    return !dir || (!/^\.\.|^[A-Za-z]:|^\//.test(away) && fs.existsSync(path.join(this.root, dir)));
  }

  /* Only addresses on this computer: PL0T never becomes a way to reach other machines */
  address(u) {
    try {
      const x = new URL(/^https?:\/\//.test(u) ? u : 'http://' + String(u).trim());
      if (!/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])$/.test(x.hostname) || +x.port === this.port)
        return null;
      if (/^(0\.0\.0\.0|\[::\])$/.test(x.hostname)) x.hostname = 'localhost';
      return x.origin;
    } catch {
      return null;
    }
  }

  close() {
    clearTimeout(this.t);
    clearTimeout(this.soon);
    this.app.stop();
    this.app.lookOut.close();
    stopPage(this);
    for (const r of this.pages) r.end();
    this.server?.close();
    this.server?.closeAllConnections?.();
    this.send = () => {};
  }

  // ---------- a file was saved ----------
  touched(name) {
    this.app.touched(name);
    if (/\.html?$|(^|[\\/])package\.json$/i.test(name)) this.tell(); // the list of pages or commands may have changed
    if (
      !this.pages.size ||
      /(^|[\\/])(node_modules|\.git|\.next|\.cache)([\\/]|$)|\.(md|log|lock|tmp|swp)$|~$/.test(name) ||
      (this.kind !== 'files' && this.hot)
    )
      return; // a dev server with its own reloading is left to it
    (this.names ||= new Set()).add(name);
    clearTimeout(this.t);
    this.t = setTimeout(
      () => {
        const css = [...this.names].every((n) => /\.css$/i.test(n));
        this.names = null;
        for (const r of this.pages) r.write(`data: ${css ? 'css' : 'page'}\n\n`);
      },
      this.kind === 'files' ? WAIT.previewReload.files : WAIT.previewReload.server,
    );
  }
}
