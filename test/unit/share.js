/* Checks a project in Prep as one file: what goes into it, what stays here, and that a bad file can do no harm. Claude is a stand-in. */
import { install } from '../fakes/install.js';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'share-')));
const bin = path.join(tmp, 'bin');
for (const name of ['bin', 'mine', 'theirs']) fs.mkdirSync(path.join(tmp, name));
install('claude', bin);
Object.assign(process.env, {
  PL0T_HOME: path.join(tmp, 'home'),
  FAKE_LOG: path.join(tmp, 'log'),
  PATH: bin + path.delimiter + process.env.PATH,
});
const { Agent } = await import('../../core/agent/agent.js');
const { findUpload, keepUpload } = await import('../../core/agent/attach.js');
const { Prep } = await import('../../core/prep/prep.js');
const { shareIn, shareOut } = await import('../../core/prep/share.js');
const { start } = await import('../../core/server.js');

const open = (name) => new Prep(new Agent(path.join(tmp, name), () => {}), () => {});
const mine = open('mine');
const theirs = open('theirs');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const lastPrompt = () =>
  fs.readFileSync(process.env.FAKE_LOG, 'utf8').trim().split('\n').map(JSON.parse).findLast((x) => x.prompt).prompt; // prettier-ignore

let p;
let text;
let got;

/* A file with this project in it, as somebody could write it by hand */
const made = (project, more) => JSON.stringify({ pl0t: 'prep', version: 1, project, files: {}, ...more });

const tests = {
  async 'a whole project goes into one file'() {
    p = mine.get(mine.make({ title: 'Tickets / 공연' }).prep);
    const ask = async (words, from, more) => {
      await mine.say({ prep: p.id, from: from?.id || null, text: words, pos: [10, 20], ...more });
      return p.turns.at(-1);
    };
    const { file } = keepUpload(mine.agent, 'hall.png', PNG);
    const t1 = await ask('how to sell tickets', null, { refs: [{ file }] });
    const t2 = await ask('what does it cost?', t1, { idea: '1' });
    await ask('make a plan', t2);
    mine.mark({ prep: p.id, turn: t1.id, idea: '2', as: 'rejected' });
    mine.place({
      prep: p.id,
      regions: { selling01: { pos: [1, 2], size: [300, 400], name: 'Selling' } },
      into: { [t1.id]: 'selling01' },
      out: { [t1.id]: ['1'] },
      spots: { ['i' + t1.id + '.1']: [30, 40] },
    });
    mine.fileBox({ prep: p.id, key: 'filebox1', file, start: '', pos: [5, 6] });
    const t4 = await ask('what is this?', null, { on: 'filebox1' });
    mine.link({ prep: p.id, from: t2.id, to: t4.id });
    mine.memo({ prep: p.id, key: 'memo00001', text: 'SECRET', up: 'i' + t1.id + '.1', pos: [7, 8] });
    text = shareOut(mine, { prep: p.id }).text;
    assert(text.length > 1000);
  },
  'it holds nothing that belongs to this computer, and no memos unless you ask'() {
    assert.doesNotMatch(text, /SECRET|"session"|"seen"|"cost"|"detail"|"wrote"/);
    assert(!text.includes(tmp));
    assert.match(shareOut(mine, { prep: p.id, memos: true }).text, /SECRET/);
    assert.equal(shareOut(mine, { prep: 'nope' }).why, 'gone');
  },
  'elsewhere it is the same project, with everything in its place'() {
    got = theirs.get(shareIn(theirs, shareOut(mine, { prep: p.id, memos: true }).text).prep);
    const name = new Map(p.turns.map((t, i) => [got.turns[i].id, t.id]));
    assert.equal(got.title, 'Tickets / 공연');
    for (const [i, t] of got.turns.entries()) {
      const was = p.turns[i];
      assert.notEqual(t.id, was.id);
      assert.equal(t.from && name.get(t.from), was.from);
      for (const k of 'text idea pos out ipos split full title gist at'.split(' '))
        assert.deepEqual(t[k], was[k], k);
    }
    assert.deepEqual(
      got.plans.map((x) => [x.plan, x.log.map((v) => [v.v, v.message, v.plan])]),
      p.plans.map((x) => [x.plan, x.log.map((v) => [v.v, v.message, v.plan])]),
    );
    assert.equal(got.turns[2].plan, got.plans[0].id);
    assert.deepEqual(
      got.notes.map((n) => [n.text, n.kind, n.idea, name.get(n.line)]),
      p.notes.map((n) => [n.text, n.kind, n.idea, n.line]),
    );
    const [r] = got.regions;
    assert.deepEqual([r.name, r.pos, r.size, got.turns[0].region], ['Selling', [1, 2], [300, 400], r.id]);
    assert.deepEqual([got.memos[0].text, got.memos[0].up], ['SECRET', `i${got.turns[0].id}.1`]);
    assert.equal(got.turns[3].on, got.files[0].id);
    assert.deepEqual(got.links, [{ from: got.turns[1].id, to: got.turns[3].id }]);
    const known = findUpload(theirs.agent, got.turns[0].refs[0].file.id);
    assert.deepEqual(fs.readFileSync(known.path), PNG);
  },
  async 'a line can be gone on from there: the agent is told what was said, and never the memo'() {
    await theirs.say({ prep: got.id, from: got.turns[1].id, text: 'and then?' });
    assert.match(lastPrompt(), /how to sell tickets[\s\S]*what does it cost\?[\s\S]*and then\?$/);
    assert.match(lastPrompt(), /REJECTED: A ticket service/);
    assert.doesNotMatch(lastPrompt(), /SECRET/);
  },
  'opening it twice gives two projects that have nothing to do with each other'() {
    const again = theirs.get(shareIn(theirs, text).prep);
    const ids = (x) => [x.id, ...x.turns.map((t) => t.id), ...x.plans.map((y) => y.id)];
    assert.equal(new Set([...ids(got), ...ids(again)]).size, ids(got).length + ids(again).length);
    assert.equal(again.memos.length, 0);
  },
  'in a file from before 1.16, what stood beside a box stays beside it, whatever its width is now'() {
    const old = {
      title: 'Old',
      turns: [
        { id: 'a1', from: null, text: 'one', full: 'x', pos: [10, 20] },
        { id: 'a2', from: 'a1', text: 'two', full: 'x', pos: [536, 30] },
        { id: 'a3', from: 'a1', text: 'three', full: 'x', pos: [-500, 30] },
      ],
      memos: [
        { id: 'm1', text: 'beside', up: 'aa1', pos: [500, 0] },
        { id: 'm2', text: 'by an idea', up: 'ia1.1', pos: [470, 0] },
        { id: 'm3', text: 'alone', pos: [900, 0] },
      ],
    };
    const places = (version) => {
      const x = theirs.get(shareIn(theirs, made(old, { version })).prep);
      return [...x.turns, ...x.memos].map((y) => y.pos);
    };
    const moved = [
      [10, 20],
      [76, 30, 1],
      [-500, 30],
      [40, 0, 1],
      [10, 0, 1],
      [900, 0],
    ];
    assert.deepEqual(places(1), moved);
    assert.deepEqual(
      places(2),
      [...old.turns, ...old.memos].map((y) => y.pos),
    );
  },
  'something else is refused, and changes nothing'() {
    const n = theirs.data.preps.length;
    for (const x of ['', 'hello', '[]', 'null', '{"pl0t":"prep","version":1}', made({}, { version: 0 })])
      assert.equal(shareIn(theirs, x).why, 'kind');
    assert.equal(shareIn(theirs, made({}, { version: 3 })).why, 'newer');
    assert.equal(theirs.data.preps.length, n);
  },
  'a file made to do harm only leaves odd words behind'() {
    const evil = '"><img src=x onerror=alert(1)>';
    const x = theirs.get(
      shareIn(
        theirs,
        made(
          {
            title: evil,
            turns: [
              {
                id: evil,
                from: 'b',
                text: 'a',
                full: '## One\n## Two',
                engine: evil,
                error: evil,
                out: [evil, '1'],
                split: 1,
              },
              {
                id: 'b',
                from: evil,
                text: 'b',
                session: 'stolen',
                running: true,
                tokens: { fresh: evil, model: evil },
              },
              { id: 'b', from: 'b', text: 'the same again' },
              { id: '__proto__', from: 'nobody', text: {}, pos: ['x', 1], idea: '../..' },
              'not a question',
            ],
            plans: [{ id: 'p', file: '../../evil.md', plan: 'step ../x | no', log: [{ v: evil, plan: 7 }] }],
            regions: [{ id: 'r', name: evil, pos: [1e99, 0], file: '../../evil.md', wrote: 'x' }],
            notes: [{ id: evil, text: 'a\nb', kind: evil, by: evil, line: 'b' }, { id: 'n' }],
            memos: [{ id: 'm', text: 'x', up: evil }],
            files: [{ id: 'f', file: { id: '../../etc/passwd', name: evil } }],
            links: [
              { from: 'b', to: 'b' },
              { from: evil, to: 'gone' },
            ],
          },
          { files: { f1: { name: 'x', data: 5 } } },
        ),
      ).prep,
    );
    assert.equal(x.turns.length, 3);
    assert.deepEqual(
      x.turns.map((t) => [t.from, t.engine, t.error, t.session, t.running]),
      [
        [null, 'claude', undefined, undefined, false],
        [x.turns[0].id, 'claude', 'stopped', undefined, false],
        [null, 'claude', 'stopped', undefined, false],
      ],
    );
    assert.deepEqual(x.turns[1].tokens, { fresh: 0, again: 0, out: 0 });
    assert.deepEqual([x.files, x.links, x.memos[0].up], [[], [], undefined]);
    assert.deepEqual([x.notes.length, x.notes[0].text, x.notes[0].kind, x.notes[0].by], [1, 'a b', 'fact', 'claude']); // prettier-ignore
    assert.deepEqual([x.regions[0].pos, x.regions[0].file, x.plans[0].file], [null, undefined, undefined]);
    /* A mark of html may only be left where words are, which the page shows as words */
    const { title, regions, ...rest } = theirs.view(x);
    assert.deepEqual([title, regions[0].name], [evil, evil]);
    assert(!JSON.stringify(rest).includes('onerror'));
  },
  async 'only the app’s own page can make one or open one'() {
    const app = await start(path.join(tmp, 'mine'));
    const { origin, search } = new URL(app.url);
    const send = (query, headers = {}) =>
      fetch(`${origin}/api/import${query}`, { method: 'POST', body: text, headers });
    assert.equal((await send('')).status, 403);
    assert.equal((await send(search, { Origin: 'http://evil.example' })).status, 403);
    const { prep } = await (await send(search)).json();
    assert.equal((await fetch(`${origin}/api/export?prep=${prep}`)).status, 403);
    const out = await (await fetch(`${origin}/api/export${search}&prep=${prep}`)).json();
    assert.equal(out.project.turns.length, p.turns.length);
    assert.deepEqual(await (await fetch(`${origin}/api/export${search}&prep=nope`)).json(), { why: 'gone' });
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
for (const x of [mine, theirs]) x.flush();
fs.rmSync(tmp, { recursive: true, force: true });
process.exit();
