'use strict';

/* Shows the project's own page. Three ways:
   files    the project's HTML files, served as they are
   run      the project's own command, such as "npm run dev", started only when you press Start
   address  something you already run yourself
   The page gets an address of its own, apart from PL0T, so its code can't reach PL0T. Pages pass through here to add core/inside.js,
   which is how pointing, errors and reloading work. Nothing is written to the project. */
const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const { places } = require('./programs.js');
const { SKIP } = require('./project.js');
const { HOST, MINUTE, MOST, WAIT, WINDOWS } = require('./config.js');
const { readJson, writeText } = require('./shared/disk.js');
const INSIDE = path.join(__dirname, 'inside.js');
const TYPES = {
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  map: 'application/json',
  webmanifest: 'application/manifest+json',
  txt: 'text/plain',
  md: 'text/plain',
  xml: 'application/xml',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  wasm: 'application/wasm',
  pdf: 'application/pdf',
  glb: 'model/gltf-binary',
};
const extOf = (p) => path.extname(p).slice(1).toLowerCase();
const typeOf = (p) => {
  const t = TYPES[extOf(p)] || 'application/octet-stream';
  return /^text|json|xml/.test(t) ? t + '; charset=utf-8' : t;
};
const local = (host) => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host || '');

/* A file inside a folder, or null. Hidden files (.env, .git) are never served, and links can't lead out of the project. */
function fileIn(root, url) {
  let p;
  try {
    p = decodeURIComponent(url.split(/[?#]/)[0]);
  } catch {
    return null;
  }
  const bits = p.split(/[\\/]/).filter(Boolean);
  if (p.includes('\0') || bits.some((s) => (s.startsWith('.') && s !== '.well-known') || s.includes(':')))
    return null;
  const full = path.join(root, ...bits);
  const tries =
    p.endsWith('/') || !bits.length
      ? [path.join(full, 'index.html')]
      : [full, full + '.html', path.join(full, 'index.html')];
  for (const f of tries)
    try {
      if (!fs.statSync(f).isFile()) continue;
      const real = path.relative(fs.realpathSync(root), fs.realpathSync(f));
      if (!real.startsWith('..') && !path.isAbsolute(real)) return f;
    } catch {
      /* try the next */
    }
  return null;
}

function sendFile(req, res, file, head = {}) {
  const { size } = fs.statSync(file);
  const h = { 'Content-Type': typeOf(file), 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes', ...head };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let from = 0;
  let to = size - 1;
  let code = 200;
  if (m && (m[1] || m[2]) && size) {
    from = m[1] ? +m[1] : Math.max(0, size - +m[2]);
    to = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (from > to) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    code = 206;
    h['Content-Range'] = `bytes ${from}-${to}/${size}`;
  }
  res.writeHead(code, { ...h, 'Content-Length': size ? to - from + 1 : 0 });
  if (req.method === 'HEAD' || !size) return res.end();
  fs.createReadStream(file, { start: from, end: to })
    .on('error', () => res.destroy())
    .pipe(res);
}

/* Where the added script goes: as early as possible, but never before the doctype, which would change how the page looks */
const spot = (s) => {
  const m = /<head(?:\s[^>]*)?>/i.exec(s) || /<html(?:\s[^>]*)?>/i.exec(s) || /<!doctype[^>]*>/i.exec(s);
  return m ? m.index + m[0].length : -1;
};
const addTo = (html, tag) => {
  const i = Math.max(0, spot(html));
  return html.slice(0, i) + tag + html.slice(i);
};
const TAG = '<script src="/__pl0t/inside.js" data-live="1"></script>';
/* Listens on this computer only, on the same port as last time when it's free, so the page keeps what it saved in the browser */
const listen = (server, port) =>
  new Promise((ok, no) => {
    const go = (p) => {
      server.once('error', (e) => {
        if (p) go(0);
        else no(e);
      });
      server.listen(p, HOST, () => {
        server.removeAllListeners('error');
        server.on('error', () => {});
        ok(server.address().port);
      });
    };
    go(port || 0);
  });
const plain = (s) =>
  s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '').replace(/\r(?!\n)/g, '\n');

class Preview {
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

  // ---------- what there is to show ----------
  /* Commands that start the project: in its own folder first, then one folder down */
  commands() {
    const out = [];
    const look = (rel) => {
      const dir = path.join(this.root, rel);
      const has = (f) => fs.existsSync(path.join(dir, f));
      try {
        const p = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
        const pm = has('pnpm-lock.yaml')
          ? 'pnpm'
          : has('yarn.lock')
            ? 'yarn'
            : has('bun.lockb') || has('bun.lock')
              ? 'bun'
              : 'npm';
        const needs = Object.keys({ ...p.dependencies, ...p.devDependencies }).length > 0;
        for (const s of ['dev', 'start', 'serve'])
          if (typeof p.scripts?.[s] === 'string')
            out.push({
              cmd: `${pm} run ${s}`,
              dir: rel,
              does: p.scripts[s].slice(0, 200),
              pm,
              bare: needs && !has('node_modules') && !fs.existsSync(path.join(this.root, 'node_modules')),
            });
      } catch {
        /* not a Node project */
      }
      if (has('manage.py'))
        out.push({
          cmd: `${WINDOWS ? 'python' : 'python3'} manage.py runserver`,
          dir: rel,
          does: 'Django',
          pm: '',
          bare: false,
        });
    };
    look('');
    if (!out.length)
      try {
        for (const e of fs.readdirSync(this.root, { withFileTypes: true }))
          if (e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name)) look(e.name);
      } catch {
        /* unreadable */
      }
    return out.slice(0, 12);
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
    const found = this.commands();
    const { web, list } = this.html();
    this.web = web;
    const kind = this.set.kind || (found.length ? 'run' : list.length ? 'files' : 'none');
    const cmd = this.set.cmd || found[0]?.cmd || '';
    const dir = this.set.cmd ? this.set.dir || '' : found[0]?.dir || '';
    this.kind = kind;
    return {
      kind,
      status: kind === 'files' || kind === 'address' ? 'ready' : kind === 'none' ? 'off' : this.status,
      origin: `http://${HOST}:${this.port}`,
      real: this.target || '',
      cmd,
      dir,
      found,
      seen: this.seen,
      pages: list.slice(0, 200),
      url: this.set.url || '',
      bare: kind === 'run' && !!found.find((f) => f.cmd === cmd && f.dir === dir)?.bare,
      pm: found[0]?.pm || 'npm',
      log: this.log.slice(-200).join('\n'),
      code: this.code ?? null,
    };
  }

  async open() {
    if (!this.server) {
      this.server = http.createServer((q, r) => this.serve(q, r));
      this.server.on('upgrade', (q, s, h) => this.socket(q, s, h));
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
        this.stop();
        this.set = { ...this.set, kind: 'address', url: u };
        this.target = u;
      } else if (b.kind === 'run') {
        const cmd = String(b.cmd || '')
          .trim()
          .slice(0, 500);
        const dir = String(b.dir || '');
        if (!cmd) return { why: 'nocmd' };
        if (
          dir &&
          (path.relative(this.root, path.resolve(this.root, dir)).startsWith('..') ||
            !fs.existsSync(path.join(this.root, dir)))
        )
          return { why: 'nofolder' };
        this.stop();
        this.set = { ...this.set, kind: 'run', cmd, dir };
        this.target = null;
      } else if (b.kind === 'files') {
        this.stop();
        this.set = { ...this.set, kind: 'files' };
        this.target = null;
      }
      this.hot = false;
      this.keep();
    } else if (b.do === 'start') this.start();
    else if (b.do === 'stop') this.stop();
    else if (b.do === 'install') this.start(true);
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

  start(install = false) {
    if (this.child) return;
    const s = this.state();
    if (s.kind !== 'run' && !install) return;
    const cmd = install ? `${s.pm || 'npm'} install` : s.cmd;
    const dir = path.join(this.root, s.dir);
    this.log = ['$ ' + cmd];
    this.seen = [];
    this.target = null;
    this.hot = false;
    this.code = null;
    this.status = install ? 'installing' : 'starting';
    let rest = '';
    /* The same shell you would type it in, so Windows finds npm too. On Mac and Linux it leads its own group, so everything it starts can be stopped with it. */
    const c = (this.child = spawn(cmd, {
      shell: true,
      cwd: dir,
      detached: !WINDOWS,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        PATH: [...new Set([...places(), path.dirname(process.execPath)])].join(path.delimiter),
        BROWSER: 'none',
        FORCE_COLOR: '0',
        NO_UPDATE_NOTIFIER: '1',
      },
    }));
    const read = (d) => {
      if (this.child !== c) return;
      rest += plain(String(d));
      const l = rest.split('\n');
      rest = l.pop().slice(-2000);
      for (const x of l) if (x.trim()) this.log.push(x.trimEnd().slice(0, 500));
      if (this.log.length > MOST.previewLines) this.log.splice(0, this.log.length - MOST.previewLines * 0.8);
      if (!install) this.find(l.join('\n') + '\n' + rest, c);
      this.tell();
    };
    c.stdout.on('data', read);
    c.stderr.on('data', read);
    const over = (code) => {
      if (this.child !== c) return;
      this.child = null;
      if (rest.trim()) this.log.push(rest.trim().slice(0, 500));
      this.code = code;
      this.target = null;
      this.status = install && code === 0 ? 'off' : 'failed';
      this.tell();
    };
    c.on('error', (e) => {
      this.log.push(e.message);
      over(1);
    });
    c.on('close', over);
  }

  /* The command says where its page is. Some only mention a port. */
  find(text, c) {
    const got = [...text.matchAll(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\])(?::\d+)?/g)].map(
      (m) => m[0],
    );
    if (!got.length && !this.seen.length) {
      const m = /(?:\bport\b|listening(?: on)?)\D{0,12}(\d{4,5})\b/i.exec(text);
      if (m) got.push('http://localhost:' + m[1]);
    }
    for (const u of got) {
      const a = this.address(u);
      if (a && !this.seen.includes(a)) {
        this.seen.push(a);
        if (this.seen.length === 1) this.wait(a, c);
      }
    }
  }

  wait(a, c, n = 0) {
    if (this.child !== c || n > 300) return;
    const u = new URL(a);
    const q = (u.protocol === 'https:' ? https : http).get(
      { hostname: u.hostname, port: u.port, path: '/', timeout: MINUTE, rejectUnauthorized: false },
      (r) => {
        r.destroy();
        if (this.child !== c || this.target) return;
        this.target = a;
        this.status = 'running';
        this.tell();
      },
    );
    q.on('error', () => setTimeout(() => this.wait(a, c, n + 1), WAIT.previewTry));
  }

  stop() {
    const c = this.child;
    this.child = null;
    this.target = this.set.kind === 'address' ? this.target : null;
    this.seen = [];
    this.status = 'off';
    if (c && c.exitCode == null) Preview.end(c);
  }

  static end(c) {
    if (WINDOWS)
      spawn('taskkill', ['/pid', String(c.pid), '/T', '/F'], { windowsHide: true }).on('error', () => {});
    else {
      const hit = (s) => {
        try {
          process.kill(-c.pid, s);
        } catch {
          /* it ended */
        }
      };
      hit('SIGTERM');
      setTimeout(() => hit('SIGKILL'), WAIT.previewKill).unref();
    }
  }

  close() {
    clearTimeout(this.t);
    clearTimeout(this.soon);
    this.stop();
    for (const r of this.pages) r.end();
    this.server?.close();
    this.server?.closeAllConnections?.();
    this.send = () => {};
  }

  // ---------- a file was saved ----------
  touched(name) {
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

  // ---------- serving ----------
  serve(req, res) {
    const say = (code, text) => {
      res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(
        `<!doctype html><meta charset="utf-8">${TAG}<body style="font:15px/1.6 ui-monospace,Menlo,Consolas,monospace;padding:32px;color:#444;background:#fff">${text}`,
      );
    };
    const safe = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    if (!local(req.headers.host)) {
      res.writeHead(403);
      return res.end('Local only');
    }
    res.setHeader('Origin-Agent-Cluster', '?1'); // a page that hangs shouldn't take PL0T with it
    if (req.url.startsWith('/__pl0t/')) {
      if (req.url === '/__pl0t/inside.js') return sendFile(req, res, INSIDE);
      if (req.url === '/__pl0t/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        res.write(': hi\n\n');
        this.pages.add(res);
        req.on('close', () => this.pages.delete(res));
        return;
      }
      res.writeHead(404);
      return res.end();
    }
    if (this.kind === undefined) this.state();
    if (this.kind !== 'files') return this.target ? this.pass(req, res, say) : say(503, 'It isn’t running.');
    if (!/^(GET|HEAD)$/.test(req.method)) {
      res.writeHead(405);
      return res.end();
    }
    const base = path.join(this.root, this.web || '');
    const clean = req.url.split(/[?#]/)[0];
    const f = fileIn(base, req.url);
    if (!f) {
      const lost = this.doc(req) && fileIn(base, '/404.html');
      return lost
        ? this.page(res, 404, lost)
        : this.doc(req)
          ? say(404, `There is no page at <b>${safe(clean)}</b>`)
          : (res.writeHead(404), res.end());
    }
    if (!clean.endsWith('/') && /[\\/]index\.html$/.test(f) && !/index(\.html)?$/.test(clean)) {
      res.writeHead(302, { Location: clean + '/' });
      return res.end();
    } // so links inside that page work
    if (this.doc(req) && /^html?$/.test(extOf(f))) return this.page(res, 200, f);
    sendFile(req, res, f);
  }

  /* A page to look at, not a piece of HTML that a script fetches */
  doc(req) {
    const d = req.headers['sec-fetch-dest'];
    return (
      (req.method === 'GET' || req.method === 'POST') &&
      (d ? /^(document|iframe|frame)$/.test(d) : /text\/html/.test(req.headers.accept || ''))
    );
  }

  page(res, code, f) {
    const s = addTo(fs.readFileSync(f, 'latin1'), TAG);
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(Buffer.from(s, 'latin1'));
  } // latin1 keeps every byte as it is

  /* To the running command it looks as if the page is opened at its own address */
  heads(req) {
    const t = new URL(this.target);
    const h = { ...req.headers, host: t.host, 'accept-encoding': 'gzip, br' };
    const mine = `http://${req.headers.host}`;
    if (h.origin === mine) h.origin = t.origin;
    if (h.referer) h.referer = h.referer.replace(mine, t.origin);
    return { t, h, mine };
  }

  pass(req, res, say) {
    const { t, h, mine } = this.heads(req);
    const up = (t.protocol === 'https:' ? https : http).request(
      {
        hostname: t.hostname,
        port: t.port,
        method: req.method,
        path: req.url,
        headers: h,
        rejectUnauthorized: false,
      },
      (r) => {
        const o = { ...r.headers };
        for (const k of [
          'content-security-policy',
          'content-security-policy-report-only',
          'x-frame-options',
          'connection',
          'keep-alive',
          'transfer-encoding',
        ])
          delete o[k];
        if (o.location) o.location = o.location.replace(t.origin, mine);
        if (o['set-cookie']) o['set-cookie'] = o['set-cookie'].map((c) => c.replace(/;\s*domain=[^;]*/i, ''));
        if (/event-stream/.test(o['content-type'])) this.hot = true;
        if (!this.doc(req) || !/text\/html/.test(o['content-type'] || '')) {
          res.writeHead(r.statusCode, o);
          r.on('error', () => res.destroy());
          return r.pipe(res);
        }
        const un = {
          gzip: zlib.createGunzip,
          br: zlib.createBrotliDecompress,
          deflate: zlib.createInflate,
        }[o['content-encoding']];
        const from = un ? r.pipe(un()) : r;
        delete o['content-encoding'];
        delete o['content-length'];
        delete o.etag;
        res.writeHead(r.statusCode, o);
        /* The page may arrive in pieces. Only its beginning is held back until the place for the script is known. */
        let held = '';
        const let1 = () => {
          const s = addTo(
            held,
            req.method === 'POST' ? TAG.replace(' data-live', ' data-sent="1" data-live') : TAG,
          );
          held = null;
          res.write(Buffer.from(s, 'latin1'));
        };
        from.on('data', (d) => {
          if (held === null) return void res.write(d);
          held += d.toString('latin1');
          if (/<head(\s[^>]*)?>/i.test(held) || held.length > 65536) let1();
        });
        from.on('end', () => {
          if (held !== null) let1();
          res.end();
        });
        from.on('error', () => res.destroy());
        r.on('error', () => res.destroy());
      },
    );
    up.on('error', () => {
      if (!res.headersSent && this.doc(req))
        say(
          502,
          `Nothing answers at <b>${t.host}</b>. This page tries again by itself.<script>setTimeout(()=>location.reload(),2000)</script>`,
        );
      else if (!res.headersSent) {
        res.writeHead(502);
        res.end();
      } else res.destroy();
    });
    res.on('close', () => up.destroy());
    req.pipe(up);
  }

  /* Live connections, such as the ones dev servers use to reload the page */
  socket(req, sock, head) {
    if (!this.target || !local(req.headers.host)) return sock.destroy();
    this.hot = true;
    const { t, h } = this.heads(req);
    const port = +t.port || (t.protocol === 'https:' ? 443 : 80);
    const host = t.hostname.replace(/^\[|\]$/g, '');
    h['accept-encoding'] = req.headers['accept-encoding'] || '';
    if (!h['accept-encoding']) delete h['accept-encoding'];
    const up =
      t.protocol === 'https:'
        ? tls.connect({ host, port, rejectUnauthorized: false })
        : net.connect({ host, port });
    up.once(t.protocol === 'https:' ? 'secureConnect' : 'connect', () => {
      up.write(
        `${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(h)
          .flatMap(([k, v]) => [].concat(v).map((x) => `${k}: ${x}\r\n`))
          .join('')}\r\n`,
      );
      if (head.length) up.write(head);
      up.pipe(sock);
      sock.pipe(up);
    });
    for (const [a, b] of [
      [up, sock],
      [sock, up],
    ]) {
      a.on('error', () => b.destroy());
      a.on('close', () => b.destroy());
    }
  }
}

module.exports = { Preview, fileIn, sendFile, addTo, listen, local, extOf, INSIDE };
