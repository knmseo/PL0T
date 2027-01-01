/* Serves the map to a window on this computer only, and watches the folder for saves.
   Usage: node core/server.js [project folder]. Without one it opens on the list of your projects. */
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { stopSignIn } from './agent/accounts.js';
import { HOST, MOST, ROOT } from './config.js';
import { downloading } from './git/download.js';
import { openPrep } from './prep/prep.js';
import { actionFor } from './server/actions.js';
import * as desk from './server/desk.js';
import { openProject } from './server/open-project.js';
import { pageFile, startPage } from './server/page.js';
import { Pages } from './server/pages.js';
import { questionFor } from './server/questions.js';
import { giveProject, showUpload, takeProject, takeUpload } from './server/uploads.js';
import * as news from './server/update.js';
import { readJson, startedAs } from './shared/disk.js';
import { openOut } from './shared/programs.js';

const VERSION = readJson(path.join(ROOT, 'package.json')).version;

/* What is open: Prep always, and one project at most (now). questions.js and actions.js work on this. */
class App {
  constructor(restart) {
    this.restart = restart;
    this.now = null;
    this.pages = new Pages();
    this.send = (msg) => this.pages.send(msg);
    this.prep = openPrep(this.send);
  }

  get busy() {
    const { now } = this;
    return (
      downloading() ||
      this.prep.busy ||
      (!!now &&
        (!!now.git.busy ||
          now.agent.busy ||
          now.agent.data.posts.some((p) => p.comments.some((c) => c.running))))
    );
  }

  /* A project that was closed can still finish something. Its news must not reach the next one. */
  go(dir) {
    this.now?.close();
    const me = {};
    this.now = me;
    Object.assign(
      me,
      openProject(dir, (msg) => {
        if (this.now === me) this.send(msg);
      }),
    );
    desk.used(dir);
  }

  open({ path: p }) {
    const dir = desk.clean(p);
    if (!desk.isDir(dir)) return { why: 'nofolder' };
    if (desk.tooBig(dir)) return { why: 'big' };
    if (this.now?.dir !== dir) this.go(dir);
    return { ok: true };
  }

  close() {
    this.now?.close();
    this.now = null;
  }

  async update() {
    if (this.busy) return { why: 'busy' };
    const r = await news.update();
    if (r.ok && this.restart) {
      r.restarts = true;
      setTimeout(this.restart, 300);
    }
    return r;
  }

  stop() {
    this.now?.close();
    this.prep.agent.stopAll();
    this.prep.flush();
    desk.savePrefs();
    stopSignIn();
    for (const res of this.pages.listening) res.end();
  }
}

/** The ways to answer one request. */
function replies(res) {
  const reply = (code, type, body) => {
    res.writeHead(code, {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...(type === 'text/html' ? { 'Content-Security-Policy': `frame-src http://${HOST}:*` } : {}),
    });
    res.end(body);
  };
  return {
    reply,
    no: (code, why) => reply(code, 'text/plain', why),
    /** Runs something and sends what comes of it. */
    async run(fn, ...args) {
      try {
        reply(200, 'application/json', JSON.stringify((await fn(...args)) ?? null));
      } catch (e) {
        reply(500, 'text/plain', String(e.message));
      }
    },
  };
}

const ownPage = (req) => !req.headers.origin || new URL(req.headers.origin).host === req.headers.host;

/* Changes only come from this app's own page: right key, right origin, JSON body */
const fromUs = (req) => ownPage(req) && /^application\/json/.test(req.headers['content-type'] || '');

function readBody(req, done) {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (d) => {
    body += d;
    if (body.length > MOST.request) req.destroy();
  });
  req.on('end', () => done(body || '{}'));
}

function act(app, req, name, { no, run }) {
  if (!fromUs(req)) return no(403, 'Not from the app');
  readBody(req, (body) => {
    let b;
    try {
      b = JSON.parse(body);
    } catch {
      return no(400, 'Bad request');
    }
    const fn = actionFor(app, name);
    if (!fn) return no(404, 'Not found');
    if (fn === 'closed') return no(409, 'No project is open');
    run(async () => (await fn(b)) ?? {});
  });
}

/* Starts with a project, or without one: then the window opens on the list of projects.
   window: it runs behind its own window instead of a terminal (desktop/open.js); restart: starts it again after an update. */
export function start(
  root,
  { port = 0, key = crypto.randomBytes(16).toString('hex'), window = false, restart = null } = {},
) {
  if (root) {
    root = path.resolve(root);
    if (!fs.statSync(root).isDirectory()) throw Error('Not a folder: ' + root);
  }
  const app = new App(restart);
  if (root) app.go(root);

  /* A page, or a file it is made of */
  const show = (url, { reply, no }) => {
    if (url.pathname !== '/') {
      const file = pageFile(url.pathname);
      return file ? reply(200, file.type, file.text) : no(404, 'Not found');
    }
    const mine = url.searchParams.get('key') === key;
    if (mine) app.pages.loading();
    const settings = { WINDOW: window, VERSION, PREFS: Object.fromEntries(desk.allPrefs()) };
    reply(200, 'text/html', startPage(mine && settings));
  };

  const answer = (req, res) => {
    const url = new URL(req.url, 'http://x');
    const name = url.pathname.startsWith('/api/') ? url.pathname.slice(5) : null;
    const to = replies(res);
    app.pages.heard(res, name === 'events');
    const host = (req.headers.host || '').replace(/:\d+$/, '');
    if (host !== HOST && host !== 'localhost') return to.no(403, 'Local only');
    if (name === null) return show(url, to);
    if (url.searchParams.get('key') !== key) return to.no(403, 'Wrong key');
    if (name === 'events') return app.pages.listen(req, res, url.searchParams.get('me') || '');
    const what = req.method === 'POST' && /^do\/(\w+)$/.exec(name)?.[1];
    if (what) return act(app, req, what, to);
    if (name === 'file') return showUpload(app, url, res, to);
    if (name === 'upload' && req.method === 'POST')
      return ownPage(req) ? takeUpload(app, req, url, to) : to.no(403, 'Not from the app');
    if (name === 'export') return giveProject(app, url, to);
    if (name === 'import' && req.method === 'POST')
      return ownPage(req) ? takeProject(app, req, to) : to.no(403, 'Not from the app');
    const fn = questionFor(app, name);
    if (!fn) return to.no(404, 'Not found');
    if (fn === 'closed') return to.no(409, 'No project is open');
    to.run(fn, (k) => url.searchParams.get(k));
  };

  const server = http.createServer(answer);
  return new Promise((ok, no) => {
    server.on('error', no);
    server.listen(port, HOST, () =>
      ok({
        url: `http://${HOST}:${server.address().port}/?key=${key}`,
        status: () => ({
          port: server.address()?.port,
          key,
          dir: app.now?.dir,
          busy: app.busy,
          ...app.pages.status(),
        }),
        stop: () => {
          app.stop();
          server.close();
        },
      }),
    );
  });
}

if (startedAs(import.meta.url)) {
  const args = process.argv.slice(2);
  const quiet = args.includes('--no-open');
  const given = args.find((a) => !a.startsWith('--'));
  Promise.resolve()
    .then(() => start(given))
    .then(({ url, stop }) => {
      for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'])
        process.on(s, () => {
          stop();
          setTimeout(() => process.exit(0), 300);
        });
      console.log('PL0T: ' + url + '\nPress Ctrl+C to stop.');
      if (quiet) return;
      openOut(url);
    })
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
