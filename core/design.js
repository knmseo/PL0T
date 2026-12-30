'use strict';

/* Mockups: screens drawn as real pages before anything is built. Each screen keeps every version.
   Claude only reads the project and answers with a page, or with small edits to the page it is changing. PL0T keeps the pages in its own folder, never in the project.
   They are shown from an address of their own, sealed: no internet, and only the project's styles, pictures and fonts. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fileIn, sendFile, addTo, listen, local, extOf, INSIDE } = require('./preview.js');
const id = () => crypto.randomBytes(5).toString('hex');
const str = (x, n) => String(x ?? '').slice(0, n);
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ASSET = /^(css|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf)$/;

/* The page in a reply, or the edits in it, or neither when Claude only answered or asked something */
function pageIn(text) {
  const h = /```html[^\n]*\n([\s\S]*)\n\s*```/.exec(text);
  const cut = !h && /```html[^\n]*\n/.test(text);
  const e = !h && /```edits[^\n]*\n([\s\S]*)\n\s*```/.exec(text);
  const rest = (m) => (text.slice(0, m.index) + text.slice(m.index + m[0].length)).trim();
  if (h)
    return /<(!doctype|html|body|main|div|section|header)\b/i.test(h[1])
      ? { html: h[1].trim(), text: rest(h) }
      : { text };
  if (cut) return { cut: true, text: '' };
  if (e) {
    const edits = [
      ...e[1]
        .replace(/\r/g, '')
        .matchAll(/^<{4,}[^\n]*\n([\s\S]*?)\n={4,}[^\n]*\n([\s\S]*?)\n?>{4,}[^\n]*$/gm),
    ].map((m) => ({ find: m[1], put: m[2] }));
    return { edits, text: rest(e) };
  }
  return { text };
}

/* Each edit has to fit exactly one place. null when one doesn't, and then the whole page is asked for instead. */
function apply(html, edits) {
  let s = html.replace(/\r/g, '');
  if (!edits.length) return null;
  for (const { find, put } of edits) {
    const i = s.indexOf(find);
    if (!find.trim() || i < 0 || s.indexOf(find, i + 1) >= 0) return null;
    s = s.slice(0, i) + put + s.slice(i + find.length);
  }
  return s;
}

class Design {
  constructor(root, dir, send, web = () => '') {
    this.root = root;
    this.dir = path.join(dir, 'design');
    this.file = path.join(this.dir, 'screens.json');
    this.send = send;
    this.web = web;
    this.data = { screens: [] };
    this.port = 0;
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (Array.isArray(d.screens)) this.data = d;
    } catch {
      /* first time here */
    }
    for (const s of this.data.screens) delete s.busy;
    this.data.screens = this.data.screens.filter((s) => s.versions.length);
  }

  save() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const tmp = this.file + '.new';
    fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  tell() {
    this.save();
    this.send({ type: 'design', design: this.state() });
  }

  state() {
    return { ...this.data, origin: `http://127.0.0.1:${this.port}` };
  }

  screen(sid) {
    return this.data.screens.find((s) => s.id === sid) || null;
  }

  version(sid, v) {
    const s = this.screen(sid);
    return s?.versions.find((x) => x.id === v) || null;
  }

  read(sid, v) {
    try {
      return this.version(sid, v) ? fs.readFileSync(path.join(this.dir, sid, v + '.html'), 'utf8') : null;
    } catch {
      return null;
    }
  }

  /* Before a run: which screen, and what Claude has to know. fresh: another take on the same screen instead of a change to it. */
  begin({ screen, version, fresh, text, chat }) {
    let s = this.screen(screen);
    if (!s) {
      s = {
        id: id(),
        name: '',
        chat,
        at: Date.now(),
        active: Date.now(),
        asked: [],
        versions: [],
        now: null,
      };
      this.data.screens.unshift(s);
    }
    const from = s.versions.find((v) => v.id === version) || s.versions.at(-1) || null;
    const html = from && this.read(s.id, from.id);
    const before = s.asked.slice(-12);
    s.busy = true;
    s.active = Date.now();
    s.asked.push(str(text, 3000));
    if (s.asked.length > 40) s.asked.shift();
    const story = before.length
      ? `What the user asked for this screen so far:\n${before.map((x) => '- ' + x.replace(/\n/g, '\n  ')).join('\n')}\n\n`
      : '';
    const page = html
      ? `The page as it is now${s.name ? ` (${s.name}, version ${from.id})` : ''}:\n\`\`\`html\n${html}\n\`\`\`\n\n${fresh ? "Draw ANOTHER VERSION of this screen: the same content and purpose, but a clearly different layout. Keep the project's own colours and fonts. Answer with the whole page.\n\n" : 'Change this page. Answer with edits unless most of it changes.\n\n'}`
      : 'This is a new screen. Answer with the whole page.\n\n';
    this.tell();
    return { s, from: html ? from : null, html, fresh: !!fresh && !!html, prompt: story + page };
  }

  /* After a run: keeps the new version. -> the version, or null when there was no new page */
  done(b, html, { name, ask }) {
    const { s, from, fresh } = b;
    delete s.busy;
    if (!html) {
      this.tell();
      return null;
    }
    const used = [...new Set(s.versions.map((v) => v.take))];
    const take =
      !from || fresh
        ? LETTERS[used.length % 26] + (used.length > 25 ? Math.floor(used.length / 26) : '')
        : from.take;
    const n = Math.max(0, ...s.versions.filter((v) => v.take === take).map((v) => v.n)) + 1;
    const v = { id: `${take}${n}`, take, n, at: Date.now(), ask: str(ask, 300), from: from?.id || null };
    fs.mkdirSync(path.join(this.dir, s.id), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(this.dir, s.id, v.id + '.html'), html, { mode: 0o600 });
    s.versions.push(v);
    s.now = v.id;
    if (!s.name) s.name = str(name, 60) || 'Screen';
    s.active = Date.now();
    this.tell();
    return v;
  }

  rename({ screen, name }) {
    const s = this.screen(screen);
    if (s && String(name || '').trim()) {
      s.name = str(name, 60).trim();
      this.tell();
    }
  }

  see({ screen, version }) {
    const s = this.screen(screen);
    if (this.version(screen, version) && s.now !== version) {
      s.now = version;
      this.tell();
    }
  }

  drop({ screen }) {
    const s = this.screen(screen);
    if (!s) return {};
    if (s.busy) return { busy: true };
    this.data.screens = this.data.screens.filter((x) => x !== s);
    if (/^[0-9a-f]{10}$/.test(s.id)) fs.rmSync(path.join(this.dir, s.id), { recursive: true, force: true });
    this.tell();
    return {};
  }

  /* What Code is told when a step has a mockup */
  brief(d) {
    const html = d && this.read(d.screen, d.version);
    return html
      ? `\n\nThe user chose this mockup for it (${this.screen(d.screen).name}, version ${d.version}). Build the real screen to match it: the same layout, sizes, colours and words. Use the project's own files, components and styles; the mockup is a picture to follow, not code to paste in. Where it shows made-up data, use the real data. Say in "decided" where you had to differ.\n\`\`\`html\n${html}\n\`\`\``
      : '';
  }

  // ---------- showing them ----------
  async open() {
    if (!this.server) {
      this.server = http.createServer((q, r) => this.serve(q, r));
      this.ready = listen(this.server).then((p) => {
        this.port = p;
      });
    }
    await this.ready;
    return this.state();
  }

  serve(req, res) {
    if (!local(req.headers.host) || !/^(GET|HEAD)$/.test(req.method)) {
      res.writeHead(403);
      return res.end();
    }
    const url = req.url.split(/[?#]/)[0];
    const m = /^\/__pl0t\/m\/([0-9a-f]{10})\/(\w{2,8})$/.exec(url);
    if (url === '/__pl0t/inside.js') return sendFile(req, res, INSIDE);
    if (m) {
      const html = this.read(m[1], m[2]);
      const O = `http://${req.headers.host}`;
      if (!html) {
        res.writeHead(404);
        return res.end();
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' ${O}/__pl0t/inside.js; style-src 'unsafe-inline' ${O}; img-src ${O} data: blob:; font-src ${O} data:; form-action 'none'; base-uri 'none'`,
      });
      return res.end(addTo(html, '<script src="/__pl0t/inside.js"></script>'));
    }
    const f =
      ASSET.test(extOf(url)) && (fileIn(this.root, url) || fileIn(path.join(this.root, this.web()), url));
    if (!f || !ASSET.test(extOf(f))) {
      res.writeHead(404);
      return res.end();
    }
    sendFile(req, res, f, /^(woff2?|ttf|otf)$/.test(extOf(f)) ? { 'Access-Control-Allow-Origin': '*' } : {}); // fonts only load in a sealed page with this
  }

  close() {
    this.server?.close();
    this.server?.closeAllConnections?.();
    this.send = () => {};
  }
}

module.exports = { Design, pageIn, apply };
