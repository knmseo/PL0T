#!/usr/bin/env node
'use strict';
/* Serves the map to a window on this computer only, and watches the folder for saves.
   Usage: node core/server.js <project folder> */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');
const { readProject, SKIP } = require('./project.js');
const { Git } = require('./git.js'), { watch } = require('./watch.js');
const { Agent, accounts, signIn, stopSignIn } = require('./agent.js');
const UI = path.join(__dirname, '..', 'ui'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

function start(root, port = 0) {
  root = path.resolve(root); if (!fs.statSync(root).isDirectory()) throw Error('Not a folder: ' + root);
  const key = crypto.randomBytes(16).toString('hex'), listeners = new Set();
  const send = (msg) => { const line = `data: ${JSON.stringify(msg)}\n\n`; for (const r of listeners) r.write(line); }, agent = new Agent(root, send), git = new Git(root, agent, send); agent.hold = () => git.touching;
  let gitTimer; const pokeGit = () => { clearTimeout(gitTimer); gitTimer = setTimeout(() => send({ type: 'git' }), 300); };
  let timer; const poke = () => { clearTimeout(timer); timer = setTimeout(() => send({ type: 'files' }), 250); };
  let unwatch = () => {};
  try { unwatch = watch(root, SKIP, (name) => { const p = name.split(path.sep); if (p[0] === '.git' && /^(refs|packed-refs|FETCH_HEAD|MERGE_HEAD|CHERRY_PICK_HEAD|REVERT_HEAD|rebase-merge|rebase-apply)$/.test(p[1] || '')) pokeGit(); if (p[0] === '.git' ? /^(HEAD|index)$/.test(p[1] || '') : !p.some((s) => SKIP.has(s))) poke(); }); } catch { /* the map still works, without live updates */ }
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x'), host = (req.headers.host || '').replace(/:\d+$/, '');
    const reply = (code, type, body) => { res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }); res.end(body); };
    if (host !== '127.0.0.1' && host !== 'localhost') return reply(403, 'text/plain', 'Local only');
    if (url.pathname.startsWith('/api/')) {
      if (url.searchParams.get('key') !== key) return reply(403, 'text/plain', 'Wrong key');
      if (url.pathname === '/api/project') { try { return reply(200, 'application/json', JSON.stringify(readProject(root))); } catch (e) { return reply(500, 'text/plain', String(e.message)); } }
      if (url.pathname === '/api/events') { res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }); res.write(': hi\n\n'); listeners.add(res); req.on('close', () => listeners.delete(res)); return; }
      if (url.pathname === '/api/talk') return reply(200, 'application/json', JSON.stringify(agent.data));
      const look = /^\/api\/git(?:\/(log|diff|show))?$/.exec(url.pathname);
      if (look) { const q = (k) => url.searchParams.get(k) || '', go = look[1] === 'log' ? git.log({ all: q('all') === '1', q: q('q').slice(0, 200), file: q('file'), n: q('n') }) : look[1] === 'diff' ? git.diff(q('file')) : look[1] === 'show' ? git.show(q('hash')) : git.state(); go.then((x) => reply(200, 'application/json', JSON.stringify(x))).catch((e) => reply(500, 'text/plain', String(e.message))); return; }
      if (url.pathname === '/api/accounts') { accounts(root).then((a) => reply(200, 'application/json', JSON.stringify(a))); return; }
      /* Changes only come from this app's own page: right key, right origin, JSON body */
      const act = req.method === 'POST' && /^\/api\/do\/(\w+)$/.exec(url.pathname);
      if (act) {
        const from = req.headers.origin; if ((from && new URL(from).host !== req.headers.host) || !/^application\/json/.test(req.headers['content-type'] || '')) return reply(403, 'text/plain', 'Not from the app');
        let body = ''; req.setEncoding('utf8'); req.on('data', (d) => { body += d; if (body.length > 2e6) req.destroy(); });
        req.on('end', async () => {
          let b; try { b = JSON.parse(body || '{}'); } catch { return reply(400, 'text/plain', 'Bad request'); }
          const DO = { say: () => { const go = agent.say(b); return Promise.race([go, new Promise((ok) => setTimeout(() => ok({ started: true }), 60))]); }, build: () => Promise.race([agent.build(b), new Promise((ok) => setTimeout(() => ok({ started: true }), 60))]), stop: () => agent.stop(b.id), plan: () => agent.setPlan(b.chat, b.plan || {}), undo: () => agent.undoTurn(b.chat, b.turn), dropChat: () => agent.dropChat(b.chat), post: () => agent.post(b), reply: () => agent.reply(b), mark: () => agent.mark(b), retry: () => agent.retry(b), dropPost: () => agent.dropPost(b.post), git: () => git.act(b), signin: () => ({ started: signIn(b.who, send) }) };
          if (!Object.hasOwn(DO, act[1])) return reply(404, 'text/plain', 'Not found');
          try { reply(200, 'application/json', JSON.stringify((await DO[act[1]]()) ?? {})); } catch (e) { reply(500, 'text/plain', String(e.message)); }
        }); return;
      }
      return reply(404, 'text/plain', 'Not found');
    }
    const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1), type = TYPES[path.extname(name)];
    if (!type || !/^[\w.-]+$/.test(name) || !fs.existsSync(path.join(UI, name))) return reply(404, 'text/plain', 'Not found');
    reply(200, type, fs.readFileSync(path.join(UI, name)));
  });
  return new Promise((ok, no) => { server.on('error', no); server.listen(port, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}/?key=${key}`, stop: () => { agent.stopAll(); agent.flush(); stopSignIn(); unwatch(); for (const r of listeners) r.end(); server.close(); } })); });
}
module.exports = { start };

if (require.main === module) {
  const args = process.argv.slice(2), quiet = args.includes('--no-open'), given = args.find((a) => !a.startsWith('--'));
  const ask = () => new Promise((ok) => { const rl = require('readline').createInterface({ input: process.stdin, output: process.stdout }); rl.question('Project folder (you can drag it here): ', (a) => { rl.close(); a = a.trim().replace(/^(['"])(.*)\1$/, '$2'); if (process.platform !== 'win32') a = a.replace(/\\(.)/g, '$1'); ok(a.replace(/^~(?=$|[\\/])/, require('os').homedir()) || '.'); }); });
  (given || !process.stdin.isTTY ? Promise.resolve(given || '.') : ask()).then((dir) => start(dir)).then(({ url, stop }) => {
    for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { stop(); setTimeout(() => process.exit(0), 300); });
    console.log('PL0T: ' + url + '\nPress Ctrl+C to stop.'); if (quiet) return;
    const [cmd, ...a] = process.platform === 'darwin' ? ['open', url] : process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', url] : ['xdg-open', url];
    spawn(cmd, a, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  }).catch((e) => { console.error(e.message); process.exit(1); });
}
