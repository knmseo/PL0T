/* Checks Preview and Design: serving files, running a project's own command, pointing at the right things, and keeping mockups. */
import { install } from '../fakes/install.js';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import os from 'os';
import http from 'http';
import net from 'net';
import { fileURLToPath } from 'url';

const testDir = fileURLToPath(new URL('..', import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-'));
const bin = path.join(tmp, 'bin');
const shop = path.join(tmp, 'shop');
const app = path.join(tmp, 'app');
const log = path.join(tmp, 'log');
fs.mkdirSync(bin);
install('claude', bin);
fs.cpSync(path.join(testDir, 'sample'), shop, { recursive: true });
process.env.PATH = bin + path.delimiter + process.env.PATH;
process.env.PL0T_HOME = path.join(tmp, 'home');
process.env.FAKE_LOG = log;
const { Preview } = await import('../../core/preview/preview.js');
const { addTo } = await import('../../core/preview/files.js');
const { Design, pageIn, apply } = await import('../../core/preview/design.js');
const { Agent } = await import('../../core/agent/agent.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 15000) => {
  for (const t = Date.now(); Date.now() - t < ms; await wait(40)) {
    const x = await f();
    if (x) return x;
  }
  throw Error('waited too long for ' + f);
};
/* A plain request, with the headers a browser would send */
const get = (url, headers = {}, method = 'GET') =>
  new Promise((ok, no) => {
    const u = new URL(url);
    http
      .request(
        { hostname: u.hostname, port: u.port, path: url.slice(u.origin.length) || '/', method, headers },
        (r) => {
          const c = [];
          r.on('data', (d) => c.push(d));
          r.on('end', () => ok({ code: r.statusCode, head: r.headers, body: Buffer.concat(c).toString() }));
        },
      )
      .on('error', no)
      .end();
  });
const page = (url, more) => get(url, { 'sec-fetch-dest': 'iframe', ...more });
const sent = [];
const prompts = () =>
  fs
    .readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))
    .filter((x) => x.prompt)
    .map((x) => x.prompt);
fs.writeFileSync(path.join(shop, '.env'), 'SECRET=1');
fs.mkdirSync(path.join(shop, 'sub'));
fs.writeFileSync(path.join(shop, 'sub', 'index.html'), '<p>sub');
fs.writeFileSync(path.join(tmp, 'outside.html'), 'outside');
fs.symlinkSync(path.join(tmp, 'outside.html'), path.join(shop, 'link.html'));
fs.writeFileSync(path.join(shop, 'clip.mp4'), '0123456789');
fs.mkdirSync(app);
fs.writeFileSync(
  path.join(app, 'package.json'),
  JSON.stringify({ scripts: { dev: 'node dev.js', build: 'x' } }),
);
fs.writeFileSync(
  path.join(app, 'dev.js'),
  `const http = require('http'), zlib = require('zlib'); const s = http.createServer((q, r) => { if (q.url === '/go') { r.writeHead(302, { location: 'http://localhost:' + s.address().port + '/there', 'set-cookie': 'a=1; Domain=localhost; Path=/' }); return r.end(); } if (q.url === '/zip') { r.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }); return r.end(zlib.gzipSync('<html><head><title>zip</title></head>')); } if (q.url === '/heads') return r.end(JSON.stringify(q.headers)); if (q.url === '/part') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<li>one'); } r.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'" }); r.write('<!doctype html><ht'); setTimeout(() => { r.write('ml><he'); setTimeout(() => r.end('ad><title>Dev 한글</title></head><body>hi'), 30); }, 30); });
s.on('upgrade', (q, k) => { k.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\n\\r\\n'); k.on('data', (d) => k.write('back ' + q.headers.origin + ' ' + d)); }); require('fs').writeFileSync('pid', String(process.pid)); s.listen(0, () => console.log('\\x1b[32m  Local:\\x1b[0m   http://localhost:' + s.address().port + '/'));`,
);
const tests = {
  async 'files: pages are served as they are, with PL0T’s script after the doctype'() {
    const v = new Preview(shop, path.join(tmp, 'd1'), (m) => sent.push(m));
    const s = await v.open();
    assert.equal(s.kind, 'files');
    assert.equal(s.pages[0], '/index.html');
    assert.ok(s.pages.includes('/about.html'));
    const a = await page(s.origin + '/');
    assert.equal(a.code, 200);
    assert.match(a.body, /^<!DOCTYPE html><script src="\/__pl0t\/inside\.js"/);
    const plain = await get(s.origin + '/index.html', { accept: '*/*' });
    assert.doesNotMatch(plain.body, /__pl0t/); // a script that fetches it gets the file itself
    assert.equal((await page(s.origin + '/about')).code, 200);
    assert.equal((await page(s.origin + '/sub')).head.location, '/sub/');
    assert.equal((await get(s.origin + '/look.css')).head['content-type'], 'text/css; charset=utf-8');
    const part = await get(s.origin + '/clip.mp4', { range: 'bytes=2-4' });
    assert.equal(part.code, 206);
    assert.equal(part.body, '234');
    assert.equal((await get(s.origin + '/clip.mp4', { range: 'bytes=-3' })).body, '789');
    for (const bad of [
      '/.env',
      '/.git/config',
      '/../outside.html',
      '/%2e%2e/outside.html',
      '/..%2foutside.html',
      '/link.html',
      '/nothing',
      '/%00',
      '/%',
    ])
      assert.equal((await page(s.origin + bad)).code, 404, bad);
    assert.equal((await get(s.origin + '/', { host: 'evil.example' })).code, 403);
    assert.equal((await get(s.origin + '/', {}, 'POST')).code, 405);
    /* saving */ const ev = [];
    const es = http.get(s.origin + '/__pl0t/events', (r) => r.on('data', (d) => ev.push(String(d))));
    await until(() => v.pages.size);
    v.touched('look.css');
    await wait(300);
    assert.match(ev.at(-1), /data: css/);
    v.touched('look.css');
    v.touched('page.js');
    await wait(300);
    assert.match(ev.at(-1), /data: page/);
    const n = ev.length;
    v.touched('notes.md');
    v.touched('node_modules/a/b.js');
    await wait(300);
    assert.equal(ev.length, n);
    es.destroy();
    v.close();
    const again = new Preview(shop, path.join(tmp, 'd1'), () => {});
    assert.equal((await again.open()).origin, s.origin);
    again.close(); // the same address next time
  },
  async 'a command: found, started only when asked, passed through with live connections, and stopped for good'() {
    const v = new Preview(app, path.join(tmp, 'd2'), (m) => sent.push(m));
    let s = await v.open();
    assert.equal(s.kind, 'run');
    assert.equal(s.status, 'off');
    assert.equal(s.cmd, 'npm run dev');
    assert.equal((await page(s.origin + '/')).code, 503);
    assert(!fs.existsSync(path.join(app, 'pid')));
    await v.act({ do: 'start' });
    s = await until(() => {
      const x = v.state();
      return x.status === 'running' && x;
    });
    assert.match(s.log, /^\$ npm run dev[\s\S]*Local:\s+http/);
    assert.doesNotMatch(s.log, /\x1b/);
    const O = s.origin;
    const a = await page(O + '/');
    assert.match(a.body, /<head><script src="\/__pl0t\/inside\.js" data-live="1"><\/script><title>Dev 한글/);
    assert.equal(a.head['x-frame-options'], undefined);
    assert.equal(a.head['content-security-policy'], undefined);
    const go = await page(O + '/go');
    assert.equal(go.head.location, O + '/there');
    assert.equal(go.head['set-cookie'][0], 'a=1; Path=/');
    const zip = await page(O + '/zip');
    assert.match(zip.body, /inside\.js/);
    assert.equal(zip.head['content-encoding'], undefined);
    assert.equal((await get(O + '/part', { 'sec-fetch-dest': 'empty' })).body, '<li>one');
    const h = JSON.parse((await get(O + '/heads', { origin: O, referer: O + '/x' })).body);
    assert.equal(h.origin, s.real);
    assert.equal(h.referer, s.real + '/x');
    assert.equal('http://' + h.host, s.real);
    const back = await new Promise((ok) => {
      const k = net.connect(+new URL(O).port, '127.0.0.1', () =>
        k.write(
          `GET /ws HTTP/1.1\r\nHost: ${new URL(O).host}\r\nOrigin: ${O}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n`,
        ),
      );
      let t = '';
      let said;
      k.on('data', (d) => {
        t += d;
        if (/101/.test(t) && !said) {
          said = 1;
          k.write('hello');
        }
        if (/hello/.test(t)) {
          ok(t);
          k.destroy();
        }
      });
    });
    assert.match(back, new RegExp('back ' + s.real + ' hello'));
    assert.equal(v.hot, true);
    const pid = +fs.readFileSync(path.join(app, 'pid'), 'utf8');
    process.kill(pid, 0);
    await v.act({ do: 'stop' });
    await until(() => {
      try {
        process.kill(pid, 0);
        return false;
      } catch {
        return true;
      }
    });
    assert.equal(v.state().status, 'off');
    v.close();
  },
  async 'a command that fails says so, and only addresses on this computer are shown'() {
    const v = new Preview(app, path.join(tmp, 'd3'), () => {});
    await v.open();
    assert.equal(
      (await v.act({ do: 'set', kind: 'run', cmd: `node -e "console.log('no database');process.exit(3)"` }))
        .status,
      'off',
    );
    await v.act({ do: 'start' });
    const s = await until(() => v.state().status === 'failed' && v.state());
    assert.equal(s.code, 3);
    assert.match(s.log, /no database/);
    for (const u of [
      'http://example.com',
      'https://192.168.0.1',
      'file:///etc/passwd',
      'http://localhost.evil.com',
      'http://127.0.0.1:' + v.port,
    ])
      assert.equal((await v.act({ do: 'set', kind: 'address', url: u })).why, 'badaddress', u);
    assert.equal((await v.act({ do: 'set', kind: 'run', cmd: 'x', dir: '../..' })).why, 'nofolder');
    const own = http.createServer((q, r) => r.end('mine')).listen(0, '127.0.0.1');
    await wait(50);
    const r = await v.act({ do: 'set', kind: 'address', url: 'localhost:' + own.address().port });
    assert.equal(r.kind, 'address');
    assert.equal((await get(r.origin + '/')).body, 'mine');
    own.close();
    own.closeAllConnections();
    assert.equal((await page(r.origin + '/')).code, 502);
    v.close();
    fs.writeFileSync(
      path.join(app, 'package.json'),
      JSON.stringify({ scripts: { start: 'x' }, dependencies: { a: '1' } }),
    );
    const w = new Preview(app, path.join(tmp, 'd4'), () => {});
    assert.equal((await w.open()).bare, true);
    w.close();
  },
  'reading a page or edits out of a reply'() {
    assert.equal(
      pageIn('Hi\n```html\n<!doctype html>\n<p>```</p>\n```\nbye').html,
      '<!doctype html>\n<p>```</p>',
    );
    assert.equal(pageIn('Hi\n```html\n<!doctype html>').cut, true);
    assert.deepEqual(pageIn('No block'), { text: 'No block' });
    const e = pageIn('```edits\n<<<<\na\n  b\n====\n\n>>>>\n<<<<\nc\n====\nd\ne\n>>>>\n```').edits;
    assert.deepEqual(e, [
      { find: 'a\n  b', put: '' },
      { find: 'c', put: 'd\ne' },
    ]);
    assert.equal(apply('x a\n  b c', e), 'x  d\ne');
    assert.equal(apply('c c', [e[1]]), null);
    assert.equal(apply('zzz', [e[1]]), null);
    assert.equal(
      addTo('<!doctype html>\n<html lang="ko"><header>x', '!'),
      '<!doctype html>\n<html lang="ko">!<header>x',
    );
  },
  async 'design: draw, change, another version, and nothing in the project changes'() {
    const A = new Agent(shop, (m) => sent.push(m));
    const G = (A.design = new Design(
      shop,
      A.dir,
      (m) => sent.push(m),
      () => '',
    ));
    const before = fs.readdirSync(shop, { recursive: true }).join();
    const last = () => A.data.chats[0].turns.at(-1);
    await A.draw({ text: 'a checkout page', refs: [] });
    const s = G.data.screens[0];
    assert.equal(s.name, 'Checkout page');
    assert.equal(s.now, 'A1');
    assert.equal(last().design.version, 'A1');
    assert.doesNotMatch(last().full, /doctype/);
    assert.equal(last().report.found[0], 'The prices are made up');
    const run = fs
      .readFileSync(log, 'utf8')
      .split('\n')
      .map((l) => l && JSON.parse(l))
      .find((x) => x.args);
    assert.equal(run.args[run.args.indexOf('--tools') + 1], 'Read,Grep,Glob');
    assert.equal(run.args[run.args.indexOf('--permission-mode') + 1], 'plan');
    const at = { screen: s.id, chat: A.data.chats[0].id };
    await A.draw({
      ...at,
      version: 'A1',
      text: 'say the amount',
      refs: [
        {
          path: '',
          el: { name: 'button#pay', text: 'Pay', sel: '#pay', html: '<button>', look: '100 x 20' },
        },
      ],
    });
    assert.equal(s.now, 'A2');
    assert.match(G.read(s.id, 'A2'), />Pay 51,000<\/button>/);
    assert.match(G.read(s.id, 'A1'), />Pay<\/button>/);
    const p = prompts().at(-1);
    assert.match(p, /This part of the page: button#pay "Pay"/);
    assert.match(p, /a checkout page/);
    assert.match(p, /version A1/);
    await A.draw({ ...at, version: 'A2', fresh: true, text: 'two columns' });
    assert.deepEqual(
      s.versions.map((v) => v.id),
      ['A1', 'A2', 'B1'],
    );
    await A.draw({ ...at, version: 'A1', text: 'wrong place' });
    assert.equal(s.now, 'A3');
    assert.match(prompts().at(-1), /Edits didn't fit/);
    await A.draw({ ...at, version: 'A3', text: 'why there?' });
    assert.equal(s.versions.length, 4);
    assert.equal(last().design.version, null);
    assert.match(last().full, /what people look for/);
    await A.draw({ ...at, screen: null, text: 'half a page' });
    assert.equal(last().error, 'cut');
    assert.equal(G.data.screens.length, 1);
    await A.draw({ ...at, screen: null, text: 'ask me first' });
    assert.equal(last().report.asks.length, 1);
    const q = G.data.screens[0];
    await A.draw({ ...at, screen: q.id, text: 'One column or two?\nTwo' });
    assert.equal(q.now, 'A1');
    assert.match(prompts().at(-1), /ask me first/);
    assert.equal(fs.readdirSync(shop, { recursive: true }).join(), before);
    /* the chosen one goes to a step, and Code gets it */ const u = A.use({
      chat: at.chat,
      screen: s.id,
      version: 'B1',
    });
    const c = A.data.chats[0];
    assert.equal(c.plan.steps[0].title, 'Build Checkout page');
    A.setPlan(c.id, JSON.parse(JSON.stringify(c.plan)));
    assert.equal(c.plan.steps[0].design.version, 'B1');
    await A.build({ chat: c.id, until: u.step });
    const b = prompts().at(-1);
    assert.match(b, /The user chose this mockup/);
    assert.match(b, /class="two"/);
    assert.equal(c.plan.steps[0].done, true);
    /* sealed */ const { origin } = await G.open();
    const m = await page(`${origin}/__pl0t/m/${s.id}/B1`);
    assert.match(m.head['content-security-policy'], /^sandbox allow-scripts; default-src 'none'/);
    assert.doesNotMatch(m.head['content-security-policy'], /allow-same-origin|https:|connect-src/);
    assert.equal((await get(origin + '/look.css')).code, 200);
    for (const x of [
      '/page.js',
      '/index.html',
      '/.env',
      '/../outside.html',
      `/__pl0t/m/${s.id}/Z9`,
      `/__pl0t/m/${s.id}/..%2fscreens`,
    ])
      assert.equal((await get(origin + x)).code, 404, x);
    A.flush();
    const again = new Design(shop, A.dir, () => {});
    assert.equal(again.data.screens.length, 2);
    again.drop({ screen: s.id });
    assert(!fs.existsSync(path.join(A.dir, 'design', s.id)));
    G.close();
    again.close();
  },
};
(async () => {
  let bad = 0;
  for (const [name, run] of Object.entries(tests)) {
    try {
      await run();
      console.log('ok   ' + name);
    } catch (e) {
      bad++;
      console.log('FAIL ' + name + '\n     ' + String(e.stack).split('\n').slice(0, 9).join('\n     '));
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
})();
