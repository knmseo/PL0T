/* Checks how Claude and Codex see your app: the tool they ask with, what it may do in each mode, and, on Windows and Mac, a real picture of a real window. */
import assert from 'node:assert/strict';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));
const place = process.platform === 'win32' ? os.homedir() : os.tmpdir();
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(place, 'look-')));
process.env.PL0T_HOME = path.join(tmp, 'home');
const { Preview } = await import('../../core/preview/preview.js');
const { hotHeader } = await import('../../core/preview/app.js');
const { argsFor } = await import('../../core/agent/codex.js');
const { find } = await import('../../core/shared/programs.js');

const copy = (name) => {
  const to = path.join(tmp, name);
  fs.cpSync(path.join(here, '..', name), to, { recursive: true });
  return to;
};
const open = async (dir) => {
  const preview = new Preview(dir, path.join(tmp, 'data-' + path.basename(dir)), () => {});
  await preview.open();
  return preview;
};

/* Talks to the tool the way Claude Code does */
function talk({ command, args, env }) {
  const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'inherit'] });
  const waiting = new Map();
  let rest = '';
  let n = 0;
  child.stdout.setEncoding('utf8').on('data', (d) => {
    const lines = (rest + d).split('\n');
    rest = lines.pop();
    for (const l of lines.map((x) => JSON.parse(x))) waiting.get(l.id)?.(l);
  });
  const ask = (method, params) =>
    new Promise((ok) => {
      waiting.set(++n, ok);
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
    });
  const look = async (seconds = 0.5) => {
    const { result } = await ask('tools/call', { name: 'see_app', arguments: { seconds } });
    return { text: result.content[0].text, png: result.content[1]?.data, error: result.isError };
  };
  return { ask, look, end: () => child.kill() };
}

/* The colour at a place from 0 to 1 */
function colourAt(png, fx, fy) {
  const wide = png.readUInt32BE(16);
  const high = png.readUInt32BE(20);
  assert.equal(png[24], 8);
  const step = { 2: 3, 6: 4 }[png[25]];
  const parts = [];
  for (let at = 8; at < png.length;) {
    const size = png.readUInt32BE(at);
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(parts));
  const row = wide * step;
  let up = Buffer.alloc(row);
  for (let y = 0; y <= Math.floor(fy * (high - 1)); y++) {
    const how = raw[y * (row + 1)];
    const now = Buffer.from(raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1)));
    for (let i = 0; i < row; i++) {
      const a = i < step ? 0 : now[i - step];
      const b = up[i];
      const c = i < step ? 0 : up[i - step];
      const p = a + b - c;
      const near = [a, b, c].sort((x, z) => Math.abs(p - x) - Math.abs(p - z))[0];
      now[i] += [0, a, b, (a + b) >> 1, near][how];
    }
    up = now;
  }
  const at = Math.floor(fx * (wide - 1)) * step;
  return [...up.subarray(at, at + 3)];
}

const tests = {
  async 'only a project with an app gets the tool, and only Code may build'() {
    const site = path.join(tmp, 'site');
    fs.mkdirSync(site);
    fs.writeFileSync(path.join(site, 'index.html'), 'hi');
    const web = await open(site);
    assert.equal(await web.tool('code'), null);
    web.close();
    const p = await open(copy('sample-app'));
    assert.equal(await p.tool('design'), null);
    assert.match((await p.tool('code')).env.PL0T_LOOK, /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{32}\/build$/);
    assert.match((await p.tool('plan')).env.PL0T_LOOK, /\/look$/);
    const at = new URL((await p.tool('code')).env.PL0T_LOOK);
    const post = (url, headers) => fetch(url, { method: 'POST', headers }).then((r) => r.status);
    assert.equal(await post(`${at.origin}/0000/build`), 403, 'without the key');
    assert.equal(await post(at.href, { origin: 'https://example.com' }), 403, 'from a web page');
    p.close();
  },
  async 'Codex gets it in its own settings'() {
    const look = { command: 'C:\\node.exe', args: ['C:\\a b\\x.js'], env: { PL0T_LOOK: 'http://x' } };
    const args = argsFor('/p', 'code', { look });
    assert(args.includes('mcp_servers.pl0t.command="C:\\\\node.exe"'));
    assert(args.includes('mcp_servers.pl0t.env={PL0T_LOOK="http://x"}'));
    assert(!argsFor('/p', 'code', {}).some((x) => x.includes('mcp_servers')));
  },
};

const real = {
  async 'it waits for you to start the app once, then builds, swaps and says what went wrong'() {
    const dir = path.join(tmp, 'sample-app');
    fs.writeFileSync(path.join(dir, 'pl0t_hot.h'), hotHeader());
    const p = await open(dir);
    const tool = talk(await p.tool('code'));
    const { result } = await tool.ask('initialize', { protocolVersion: '2025-06-18' });
    assert.equal(result.serverInfo.name, 'pl0t');
    assert.equal((await tool.ask('tools/list')).result.tools[0].name, 'see_app');
    assert.match((await tool.look()).text, /has not started this app yet/);
    assert.equal(p.state().app.status, 'off');
    await p.act({ do: 'app', what: 'start' });
    assert.match((await tool.look()).text, /one \d+/);
    const code = path.join(dir, 'code.cpp');
    const change = (a, b) => fs.writeFileSync(code, fs.readFileSync(code, 'utf8').replace(a, b));
    p.coding = () => true; // it asks while it is at work
    change('one %d', 'two %d');
    assert.match((await tool.look(1)).text, /took the new code[\s\S]*two \d+/);
    change('s->frames++;', 's->frames++; nonsense;');
    const bad = await tool.look();
    assert.match(bad.text, /The build failed\. The app still runs[\s\S]*code\.cpp:5: /);
    assert.equal(bad.png, undefined);
    change(' nonsense;', ' std::_Exit(4);');
    assert.match((await tool.look(1)).text, /not running: it crashed \(4\)/);
    change(' std::_Exit(4);', '');
    assert.match((await tool.look(1)).text, /two \d+/);
    await p.act({ do: 'app', what: 'stop' });
    const eyes = talk(await p.tool('plan'));
    assert.match((await eyes.look()).text, /not running/, 'Plan only looks');
    tool.end();
    eyes.end();
    p.close();
  },
};

const windows = {
  async 'a real picture of a real window'() {
    const p = await open(copy('sample-window'));
    await p.act({ do: 'app', what: 'start' });
    const tool = talk(await p.tool('code'));
    const from = Date.now();
    const { text, png } = await tool.look(2);
    console.log(`     ${text.replace(/\n/g, ' | ')} (${Date.now() - from} ms)`);
    tool.end();
    p.close();
    if (/Screen Recording/.test(text))
      return console.log('     this Mac does not allow pictures, so none was checked');
    assert(png, text);
    const picture = Buffer.from(png, 'base64');
    const [left, right] = [colourAt(picture, 0.25, 0.7), colourAt(picture, 0.75, 0.7)];
    assert(left[0] > 180 && left[2] < 90, `left is red: ${left}`);
    assert(right[2] > 180 && right[0] < 90, `right is blue: ${right}`);
    console.log('ok   and it shows what the window shows');
  },
};

if (find('cmake')) Object.assign(tests, real, process.platform === 'linux' ? {} : windows);
for (const [name, run] of Object.entries(tests))
  try {
    await run();
    console.log('ok   ' + name);
  } catch (e) {
    console.log('FAIL ' + name);
    console.log(e);
    process.exitCode = 1;
  }
await new Promise((r) => setTimeout(r, 500));
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
process.exit();
