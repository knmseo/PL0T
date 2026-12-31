/* Checks the files you add to a message: what is kept, what each agent gets, and who never hears of them. Claude, Codex and the page are stand-ins; the app is real. */
import { install } from '../fakes/install.js';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const testDir = fileURLToPath(new URL('..', import.meta.url));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'up-')));
const bin = path.join(tmp, 'bin');
const shop = path.join(tmp, 'shop');
fs.mkdirSync(bin);
fs.cpSync(path.join(testDir, 'sample'), shop, { recursive: true });
for (const name of ['claude', 'codex']) install(name, bin);
Object.assign(process.env, {
  PL0T_HOME: path.join(tmp, 'home'),
  CODEX_HOME: path.join(tmp, 'codex'),
  FAKE_LOG: path.join(tmp, 'log'),
  PATH: bin + path.delimiter + process.env.PATH,
});
const { Agent } = await import('../../core/agent/agent.js');
const { findUpload, keepUpload, sweepUploads } = await import('../../core/agent/attach.js');
const { MOST } = await import('../../core/config.js');
const { Prep } = await import('../../core/prep/prep.js');
const { start } = await import('../../core/server.js');

const agent = new Agent(shop, () => {});
const prep = new Prep(agent, () => {});
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n');
const runs = () => fs.readFileSync(process.env.FAKE_LOG, 'utf8').trim().split('\n').map(JSON.parse);
let read = 0;

/* What the stand-ins were started with and told since the last time */
function news() {
  const all = runs().slice(read);
  read += all.length;
  return {
    args: all.find((x) => x.args)?.args,
    prompt: all.findLast((x) => x.prompt)?.prompt,
    added: all.filter((x) => x.added).flatMap((x) => x.added),
    codex: all.find((x) => x.codex),
  };
}

const add = (name, bytes) => ({ file: keepUpload(agent, name, Buffer.from(bytes)).file });
const kept = () => fs.readdirSync(path.join(agent.dir, 'files'));

let p;
const say = (text, from, more) => prep.say({ prep: p.id, from: from?.id || null, text, ...more });
const last = () => p.turns.at(-1);

const tests = {
  'what a file is goes by what is in it, not by its name'() {
    assert.equal(keepUpload(agent, 'trick.txt', PNG).file.kind, 'image');
    assert.equal(keepUpload(agent, 'paper.png', PDF).file.kind, 'pdf');
    assert.equal(keepUpload(agent, 'a.docx', Buffer.from('PK\x03\x04\x14\0\x06\0')).why, 'kind');
    assert.equal(keepUpload(agent, 'nothing.txt', Buffer.alloc(0)).why, 'empty');
    assert.equal(keepUpload(agent, 'huge.txt', Buffer.alloc(MOST.upload + 1, 97)).why, 'big');
    assert.equal(keepUpload(agent, 'page.svg', Buffer.from('<svg onload="x()">')).file.kind, 'text');
  },
  'a text from an older Korean program can be read'() {
    const old = Buffer.from([0xb7, 0xb9, 0xbd, 0xbc]); // 레슨 in EUC-KR
    const { file } = keepUpload(agent, 'old.txt', old);
    assert.equal(fs.readFileSync(findUpload(agent, file.id).path, 'utf8'), '레슨');
    const wide = keepUpload(agent, 'wide.txt', Buffer.from('\ufeff시간', 'utf16le')).file;
    assert.match(fs.readFileSync(findUpload(agent, wide.id).path, 'utf8'), /시간/);
  },
  'a name can’t lead anywhere, and only real ids find a file'() {
    const { file } = keepUpload(agent, '../../"evil"\n.txt', Buffer.from('x'));
    assert.doesNotMatch(file.name, /["\n]/);
    assert(kept().every((name) => /^[0-9a-f]{10}\.\w{3,4}$/.test(name)));
    for (const id of ['../talk', '', null, 'zzzzzzzzzz', '..', `${file.id}/`])
      assert.equal(findUpload(agent, id), null);
  },
  async 'Chat: a picture and a PDF go inside the message, a text as words'() {
    const refs = [
      { path: 'page.js' },
      add('shot.png', PNG),
      add('offer.pdf', PDF),
      add('hours.csv', 'mon,3pm'),
    ];
    await agent.say({ mode: 'plan', text: 'make it like this', refs });
    const x = news();
    assert.equal(x.args[x.args.indexOf('--input-format') + 1], 'stream-json');
    assert.deepEqual(x.added, [
      ['image', 'image/png', '', PNG.length],
      ['document', 'application/pdf', 'offer.pdf', PDF.length],
    ]);
    assert.match(x.prompt, /<file name="hours.csv">\nmon,3pm\n<\/file>/);
    assert.match(x.prompt, /The user added: "shot.png", "offer.pdf"/);
    assert.match(x.prompt, /pointing at:\n- @page.js\n\n/);
    assert.match(x.prompt, /make it like this$/);
  },
  async 'the next message doesn’t pay for them again'() {
    await agent.say({ chat: agent.data.chats[0].id, mode: 'plan', text: 'and smaller' });
    const x = news();
    assert(!x.args.includes('--input-format'));
    assert.equal(x.added.length, 0);
    assert.doesNotMatch(x.prompt, /hours.csv|shot.png/);
  },
  async 'Codex, joining later, gets them too, and is told that it can’t open the PDF'() {
    const chat = agent.data.chats[0].id;
    await agent.say({ chat, mode: 'plan', text: 'what do you think?', options: { engine: 'codex' } });
    const { codex } = news();
    assert.deepEqual(codex.images, ['.png']);
    assert.match(codex.asked, /<file name="hours.csv">/);
    assert.match(codex.asked, /PDF "offer.pdf", but you can't open PDFs/);
  },
  async 'an inquiry has them, and a reply can bring its own'() {
    await agent.post({ title: 'What is this?', refs: [add('a.png', PNG)] });
    const idle = async () => {
      while (agent.live.size || agent.data.posts[0].comments.some((c) => c.running))
        await new Promise((r) => setTimeout(r, 25));
    };
    await idle();
    assert.equal(news().added.length, 1);
    const post = agent.data.posts[0];
    await agent.reply({
      post: post.id,
      parent: post.comments[0].id,
      text: 'and this?',
      refs: [add('b.pdf', PDF)],
    });
    await idle();
    const x = news();
    assert.deepEqual(
      x.added.map((y) => y[2]),
      ['b.pdf'],
    );
    assert.match(x.prompt, /and this\?$/);
    assert.equal(post.comments[1].refs[0].file.name, 'b.pdf');
  },
  async 'Prep: it sees the file, and still can’t open anything on your computer'() {
    p = prep.get(prep.make({ title: 'Lessons' }).prep);
    await say('What is on it?', null, { refs: [add('timetable.png', PNG), { path: '/etc/passwd' }] });
    const x = news();
    assert.equal(x.args[x.args.indexOf('--tools') + 1], 'WebSearch,WebFetch');
    assert(!x.args.some((a) => /add-dir|Read/.test(a)));
    assert.equal(x.added.length, 1);
    assert.doesNotMatch(x.prompt, /passwd/);
    assert.equal(last().refs.length, 1);
  },
  async 'its own line remembers the file, another line never hears of it'() {
    const one = last();
    await say('go on', one);
    assert.equal(news().added.length, 0);
    await say('something else');
    const x = news();
    assert.equal(x.added.length, 0);
    assert.doesNotMatch(x.prompt, /timetable/);
    /* Codex wasn't there when it was added */
    await say('and you?', one, { options: { engine: 'codex' } });
    assert.deepEqual(news().codex.images, ['.png']);
  },
  async 'a file as a box: what you ask from it knows it and goes where it goes'() {
    prep.place({ prep: p.id, regions: { region01: { pos: [0, 0], size: [900, 500], name: 'Hours' } } });
    prep.fileBox({ prep: p.id, key: 'filebox1', ...add('offer.pdf', PDF), pos: [5, 5], region: 'region01' });
    assert.deepEqual([p.files[0].id, p.files[0].region, p.files[0].pos], ['filebox1', 'region01', [5, 5]]);
    await say('Is it fair?', null, { on: 'filebox1', refs: [{ file: p.files[0].file }] });
    const t = last();
    assert.deepEqual([t.on, t.region], ['filebox1', 'region01']);
    assert.equal(news().added[0][2], 'offer.pdf');
    prep.place({ prep: p.id, files: { filebox1: { region: null, pos: [50, 60] } } });
    assert.equal(t.region, undefined);
    prep.fileBox({ prep: p.id, id: 'filebox1', drop: true });
    assert.deepEqual([p.files.length, t.on, t.refs.length], [0, undefined, 1]);
  },
  async 'a very long text is cut, and says so'() {
    await say('sum it up', null, { refs: [add('book.txt', 'a'.repeat(MOST.uploadText + 50))] });
    const { prompt } = news();
    assert.match(prompt, /only its first 100000 characters/);
    assert(prompt.length < MOST.uploadText + 2000);
  },
  'a file nothing holds any more goes after a week. One that is used, or waits in a draft, stays'() {
    const [lost, used, fresh] = ['lost', 'used', 'fresh'].map(
      (x) => keepUpload(agent, x, Buffer.from(x)).file.id,
    );
    const old = new Date(Date.now() - 9 * 24 * 3600e3);
    for (const id of [lost, used]) fs.utimesSync(findUpload(agent, id).path, old, old);
    sweepUploads(agent, { turns: [{ refs: [{ file: { id: used } }] }] });
    assert.deepEqual(
      [lost, used, fresh].map((id) => !!findUpload(agent, id)),
      [false, true, true],
    );
  },
  async 'the app takes files from its own page only, and shows them as what they are'() {
    const app = await start(shop);
    const { origin, search } = new URL(app.url);
    const send = (query, body, headers = {}) =>
      fetch(`${origin}/api/upload${query}`, { method: 'POST', body, headers });
    const ok = await (await send(`${search}&of=prep&name=a.html`, '<script>x</script>')).json();
    const shown = await fetch(`${origin}/api/file${search}&of=prep&id=${ok.file.id}`);
    assert.match(shown.headers.get('content-type'), /^text\/plain/);
    assert.equal(shown.headers.get('x-content-type-options'), 'nosniff');
    assert.equal((await send('?name=a', 'x')).status, 403);
    assert.equal((await send(`${search}&name=a`, 'x', { Origin: 'http://evil.example' })).status, 403);
    assert.equal((await fetch(`${origin}/api/file${search}&id=${ok.file.id}`)).status, 404); // Prep's, not the project's
    assert.equal((await fetch(`${origin}/api/file?of=prep&id=${ok.file.id}`)).status, 403);
    const big = await send(`${search}&of=prep&name=big`, Buffer.alloc(MOST.upload + 10, 97));
    assert.deepEqual(await big.json(), { why: 'big' });
    app.stop();
  },
};

for (const [name, fn] of Object.entries(tests)) {
  try {
    await fn();
    console.log('ok   ' + name);
  } catch (e) {
    console.log('FAIL ' + name + '\n' + e.stack);
    process.exitCode = 1;
    break;
  }
}
agent.flush();
fs.rmSync(tmp, { recursive: true, force: true });
process.exit();
