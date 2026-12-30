#!/usr/bin/env node
'use strict';

/* Serves the map to a window on this computer only, and watches the folder for saves.
   Usage: node core/server.js [project folder]. Without one it opens on the list of your projects. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { readProject, SKIP } = require('./project.js');
const { Git } = require('./git.js');
const { Hub, repos, download, stopDownload, downloading } = require('./github.js');
const { watch } = require('./watch.js');
const desk = require('./desk.js');
const { Agent, accounts, installed, signIn, stopSignIn } = require('./agent.js');
const { openPrep } = require('./prep.js');
const { Preview } = require('./preview.js');
const { Design } = require('./design.js');
const { openOut } = require('./programs.js');
const news = require('./update.js');
const VERSION = require('../package.json').version;
const UI = path.join(__dirname, '..', 'ui');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

/* The page reads and checks plans with the same code as the app */
const PLAN = `const PLAN = (() => { const module = { exports: {} };\n${fs.readFileSync(path.join(__dirname, 'plan.js'), 'utf8')}\nreturn module.exports; })();`;

/* One open project: its agent, its git and its folder watcher */
function openProject(dir, send) {
  const agent = new Agent(dir, send);
  const git = new Git(dir, agent, send);
  const hub = new Hub(git, send);
  agent.hold = () => git.touching;
  agent.keepPlans();
  const preview = new Preview(dir, agent.dir, send);
  const design = (agent.design = new Design(dir, agent.dir, send, () => preview.html().web));
  let t1;
  let t2;
  let t3;
  let unwatch = () => {};
  const poke = () => {
    clearTimeout(t1);
    t1 = setTimeout(() => {
      send({ type: 'files' });
      agent.recheck();
    }, 250);
  };
  const pokePlans = () => {
    clearTimeout(t3);
    t3 = setTimeout(() => agent.readPlans(), 200);
  };
  const pokeGit = () => {
    clearTimeout(t2);
    t2 = setTimeout(() => send({ type: 'git' }), 300);
  };
  try {
    unwatch = watch(dir, new Set([...SKIP].filter((x) => x !== '.pl0t')), (name) => {
      const p = name.split(path.sep);
      if (!name || p[0] === '.pl0t') pokePlans();
      if (p[0] === '.pl0t') return pokeGit();
      preview.touched(name);
      if (
        p[0] === '.git' &&
        /^(refs|packed-refs|FETCH_HEAD|MERGE_HEAD|CHERRY_PICK_HEAD|REVERT_HEAD|rebase-merge|rebase-apply)$/.test(
          p[1] || '',
        )
      )
        pokeGit();
      if (p[0] === '.git' ? /^(HEAD|index)$/.test(p[1] || '') : !p.some((s) => SKIP.has(s))) poke();
    });
  } catch {
    /* the map still works, without live updates */
  }
  return {
    dir,
    agent,
    git,
    hub,
    preview,
    design,
    close: () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      unwatch();
      agent.stopAll();
      agent.flush();
      preview.close();
      design.close();
    },
  };
}

/* Starts with a project, or without one: then the window opens on the list of projects.
   window: it runs behind its own window instead of a terminal (desktop/open.js); restart: starts it again after an update. */
function start(
  root,
  { port = 0, key = crypto.randomBytes(16).toString('hex'), window = false, restart = null } = {},
) {
  if (root) {
    root = path.resolve(root);
    if (!fs.statSync(root).isDirectory()) throw Error('Not a folder: ' + root);
  }
  const listeners = new Set();
  let now = null;
  let seen = Date.now();
  let flying = 0;
  let coming = Date.now() + 120000; // until then a page is expected to show up
  /* Pages that are open. One only leaves this list when it says goodbye: a lost connection is not a closed window (a sleeping laptop, a slow project).
     Panels in windows of their own close with the main one, so its goodbye counts for all: one that crashed never says its own. */
  const pages = new Set();
  let newest = ''; // their names start with the time they opened, so an older window that finds its way back can be told to close
  const busy = () =>
    downloading() ||
    prep.busy ||
    (!!now &&
      (!!now.git.busy ||
        now.agent.data.chats.some((c) => c.building || c.turns.some((t) => t.running)) ||
        now.agent.data.posts.some((p) => p.comments.some((c) => c.running))));
  const update = async () => {
    if (busy()) return { why: 'busy' };
    const r = await news.update();
    if (r.ok && restart) {
      r.restarts = true;
      setTimeout(restart, 300);
    }
    return r;
  };
  const send = (msg) => {
    const line = `data: ${JSON.stringify(msg)}\n\n`;
    for (const r of listeners) r.write(line);
  };
  const prep = openPrep(send); // open all the time, whichever project is
  /* A project that was closed can still finish something. Its news must not reach the next one. */
  const go = (dir) => {
    now?.close();
    const me = {};
    now = Object.assign(
      me,
      openProject(dir, (m) => {
        if (now === me) send(m);
      }),
    );
    desk.used(dir);
  };
  const open = ({ path: p }) => {
    const dir = desk.clean(p);
    if (!desk.isDir(dir)) return { why: 'nofolder' };
    if (desk.tooBig(dir)) return { why: 'big' };
    if (now?.dir !== dir) go(dir);
    return { ok: true };
  };
  if (root) go(root);
  const server = http.createServer((req, res) => {
    seen = Date.now();
    const url = new URL(req.url, 'http://x');
    const live = url.pathname === '/api/events';
    if (!live) {
      flying++;
      res.on('close', () => {
        flying--;
        seen = Date.now();
      });
    }
    const host = (req.headers.host || '').replace(/:\d+$/, '');
    const reply = (code, type, body) => {
      res.writeHead(code, {
        'Content-Type': type + '; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        ...(type === 'text/html' ? { 'Content-Security-Policy': 'frame-src http://127.0.0.1:*' } : {}),
      });
      res.end(body);
    };
    if (host !== '127.0.0.1' && host !== 'localhost') return reply(403, 'text/plain', 'Local only');
    if (url.pathname.startsWith('/api/')) {
      if (url.searchParams.get('key') !== key) return reply(403, 'text/plain', 'Wrong key');
      const json = (x) => reply(200, 'application/json', JSON.stringify(x));
      if (url.pathname === '/api/home')
        return json({ open: now?.dir || null, list: desk.listed(), has: installed() });
      if (url.pathname === '/api/browse') return json(desk.browse(url.searchParams.get('path')));
      if (!now && /^\/api\/(project|talk|git|hub|preview|design)/.test(url.pathname))
        return reply(409, 'text/plain', 'No project is open');
      if (url.pathname === '/api/project') {
        try {
          return reply(200, 'application/json', JSON.stringify(readProject(now.dir)));
        } catch (e) {
          return reply(500, 'text/plain', String(e.message));
        }
      }
      if (url.pathname === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        res.write(': hi\n\n');
        coming = 0;
        const me = url.searchParams.get('me') || '';
        if (newest && parseInt(me) < parseInt(newest)) {
          res.end(`data: ${JSON.stringify({ type: 'moved', to: newest })}\n\n`);
          return;
        }
        if (me) pages.add(me);
        listeners.add(res);
        req.on('close', () => {
          listeners.delete(res);
          seen = Date.now();
        });
        return;
      }
      if (url.pathname === '/api/talk') return reply(200, 'application/json', JSON.stringify(now.agent.data));
      if (url.pathname === '/api/prep') return json(prep.all());
      const wait = (p) => {
        p.then(json).catch((e) => reply(500, 'text/plain', String(e.message)));
      };
      if (url.pathname === '/api/repos') return wait(repos());
      if (url.pathname === '/api/preview') return wait(now.preview.open());
      if (url.pathname === '/api/design') return wait(now.design.open());
      const on = /^\/api\/hub\/(state|prs|issues|pr|issue|draft|people)$/.exec(url.pathname);
      if (on) {
        const v = url.searchParams.get('v') || '';
        return wait(on[1] === 'state' ? now.hub.state(v === 'again') : now.hub[on[1]](v));
      }
      const look = /^\/api\/git(?:\/(log|diff|show))?$/.exec(url.pathname);
      if (look) {
        const q = (k) => url.searchParams.get(k) || '';
        const { git } = now;
        const go =
          look[1] === 'log'
            ? git.log({ all: q('all') === '1', q: q('q').slice(0, 200), file: q('file'), n: q('n') })
            : look[1] === 'diff'
              ? git.diff(q('file'))
              : look[1] === 'show'
                ? git.show(q('hash'))
                : git.state();
        go.then((x) => reply(200, 'application/json', JSON.stringify(x))).catch((e) =>
          reply(500, 'text/plain', String(e.message)),
        );
        return;
      }
      if (url.pathname === '/api/accounts') {
        accounts(now?.dir || process.cwd()).then((a) => reply(200, 'application/json', JSON.stringify(a)));
        return;
      }
      /* Changes only come from this app's own page: right key, right origin, JSON body */
      const act = req.method === 'POST' && /^\/api\/do\/(\w+)$/.exec(url.pathname);
      if (act) {
        const from = req.headers.origin;
        if (
          (from && new URL(from).host !== req.headers.host) ||
          !/^application\/json/.test(req.headers['content-type'] || '')
        )
          return reply(403, 'text/plain', 'Not from the app');
        let body = '';
        req.setEncoding('utf8');
        req.on('data', (d) => {
          body += d;
          if (body.length > 2e6) req.destroy();
        });
        req.on('end', async () => {
          let b;
          try {
            b = JSON.parse(body || '{}');
          } catch {
            return reply(400, 'text/plain', 'Bad request');
          }
          const { agent, git, hub, preview, design } = now || {};
          const soon = (go) =>
            Promise.race([go, new Promise((ok) => setTimeout(() => ok({ started: true }), 60))]);
          const PREP = {
            make: () => prep.make(b),
            rename: () => prep.rename(b),
            drop: () => prep.drop(b),
            say: () => soon(prep.say(b)),
            again: () => soon(prep.again(b)),
            place: () => prep.place(b),
            link: () => prep.link(b),
            cut: () => prep.cut(b),
            stop: () => prep.agent.stop(b.id),
            edit: () => prep.edit(b),
            lines: () => prep.lines(b),
            back: () => prep.back(b),
            note: () => prep.note(b),
            take: () => {
              const x = prep.get(b.prep);
              return x && agent ? agent.take(x, b) : { empty: true };
            },
          };
          const MINE = {
            prep: () => (Object.hasOwn(PREP, b.do) ? PREP[b.do]() : { why: 'unknown' }),
            notes: () => news.notes(),
            make: () => desk.make(b),
            download: () => download(b, send),
            stopDownload: () => stopDownload(),
            open: () => open(b),
            close: () => {
              now?.close();
              now = null;
            },
            forget: () => {
              desk.forget(String(b.path));
              return { list: desk.listed() };
            },
            pref: () => desk.setPref(b.k, b.v),
            bye: () => {
              if (String(b.me) === newest) pages.clear();
              else pages.delete(String(b.me));
              coming = 0;
            },
            onlyMe: () => {
              newest = String(b.me);
              for (const x of pages) if (x !== String(b.me)) pages.delete(x);
              send({ type: 'moved', to: String(b.me) });
            },
            link: () => ({ ok: openOut(b.url) }),
            version: () => news.version(),
            check: () => news.check(),
            update: () => update(),
            signin: () => ({ started: signIn(b.who, send) }),
          };
          const DO = {
            preview: () => preview.act(b),
            draw: () => soon(agent.draw(b)),
            use: () => agent.use(b),
            design: () => (['rename', 'see', 'drop'].includes(b.do) ? design[b.do](b) : { why: 'unknown' }),
            say: () => soon(agent.say(b)),
            build: () => soon(agent.build(b)),
            stop: () => agent.stop(b.id),
            plan: () => agent.setPlan(b.chat, b.plan || {}),
            lines: () => agent.lines(b),
            undo: () => agent.undoTurn(b.chat, b.turn),
            dropChat: () => agent.dropChat(b.chat),
            post: () => agent.post(b),
            reply: () => agent.reply(b),
            mark: () => agent.mark(b),
            retry: () => agent.retry(b),
            dropPost: () => agent.dropPost(b.post),
            git: () => git.act(b),
            hub: () => hub.act(b),
          };
          const fn = Object.hasOwn(MINE, act[1])
            ? MINE[act[1]]
            : Object.hasOwn(DO, act[1])
              ? DO[act[1]]
              : null;
          if (!fn) return reply(404, 'text/plain', 'Not found');
          if (!now && !Object.hasOwn(MINE, act[1])) return reply(409, 'text/plain', 'No project is open');
          try {
            reply(200, 'application/json', JSON.stringify((await fn()) ?? {}));
          } catch (e) {
            reply(500, 'text/plain', String(e.message));
          }
        });
        return;
      }
      return reply(404, 'text/plain', 'Not found');
    }
    if (url.pathname === '/plan.js') return reply(200, 'text/javascript', PLAN);
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const type = TYPES[path.extname(name)];
    if (!type || !/^[\w.-]+$/.test(name) || !fs.existsSync(path.join(UI, name)))
      return reply(404, 'text/plain', 'Not found');
    if (name !== 'index.html' || url.searchParams.get('key') !== key)
      return reply(200, type, fs.readFileSync(path.join(UI, name)));
    if (name === 'index.html') coming = Date.now() + 60000;
    reply(
      200,
      type,
      fs.readFileSync(path.join(UI, name), 'utf8').replace(
        '<!-- settings -->',
        () =>
          `<script>window.WINDOW = ${window}; window.VERSION = ${JSON.stringify(VERSION)}; window.PREFS = ${JSON.stringify(
            Object.fromEntries(desk.allPrefs()),
          )
            .replace(/</g, '\\u003c')
            .replace(/[\u2028\u2029]/g, ' ')}</script>`,
      ),
    );
  });
  return new Promise((ok, no) => {
    server.on('error', no);
    server.listen(port, '127.0.0.1', () =>
      ok({
        url: `http://127.0.0.1:${server.address().port}/?key=${key}`,
        status: () => ({
          port: server.address()?.port,
          key,
          dir: now?.dir,
          watched: listeners.size,
          pages: pages.size,
          loading: flying > 0 || Date.now() < coming,
          quiet: Date.now() - seen,
          busy: busy(),
        }),
        stop: () => {
          now?.close();
          prep.agent.stopAll();
          prep.flush();
          desk.savePrefs();
          stopSignIn();
          for (const r of listeners) r.end();
          server.close();
        },
      }),
    );
  });
}

module.exports = { start };

if (require.main === module) {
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
