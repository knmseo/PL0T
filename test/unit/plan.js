/* Checks the plan format, and plans as files: a teammate's plan, edits from outside, conflicts, and what Claude is told. macOS and Linux only for the second half. */
import { install } from '../fakes/install.js';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';

const testDir = fileURLToPath(new URL('..', import.meta.url));
const P = await import('../../shared/plan.js');
const WIN = process.platform === 'win32';
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pf-')));
const bin = path.join(tmp, 'bin');
const log = path.join(tmp, 'log');
fs.mkdirSync(bin);
fs.writeFileSync(log, '');
install('claude', bin);
Object.assign(process.env, {
  PATH: bin + path.delimiter + process.env.PATH,
  PL0T_HOME: path.join(tmp, 'home'),
  FAKE_LOG: log,
});
const { Agent } = await import('../../core/agent/agent.js');
const { openPrep } = await import('../../core/prep/prep.js');
const prompt = () =>
  fs
    .readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l))
    .filter((x) => x.prompt)
    .at(-1).prompt;
const shop = (n) => {
  const root = path.join(tmp, n);
  fs.cpSync(path.join(testDir, 'sample'), root, { recursive: true });
  return root;
};
const sent = [];
const start = (root) => {
  const a = new Agent(root, (m) => sent.push(m));
  a.keepPlans();
  return a;
};
const dir = (a) => path.join(a.root, '.pl0t', 'plans');
const file = (a, c) => path.join(dir(a), c.file);
const titles = (c) => c.plan.steps.map((s) => (s.done ? '*' : '') + s.title);
const T0 = `pl0t 1 | Show how many items are in the cart
part p1 | Counting
step s1 done | Count the items
about | Keep it apart.\\nSo a \\| or a \\\\ is fine
check | two items give 2
touch | notes.txt
new a1 lib/count.js | holds the counting | the page and the header need it
fn a2 lib/count.js#countItems(cart: Map<a, b>) > number | adds up | a row can hold several
test a3 npm test | proves it | easier to find here
part p2 | The page
step s2 | Show it
edit a4 page.js#draw() | prints it | the total is there
wire a1 > a4
pass a2.number > a4.count
note n1 decision | Beside the total
`;
const doc0 = () => P.parse(T0).doc;
const change = (d, t, known) => P.apply(d, P.read('change\n' + t), known);
const codes = (d, o) => P.check(d, o).map((x) => x.id + ':' + x.code);
let A;
let c;
const tests = {
  'a plan reads and writes without losing anything'() {
    const p = P.parse(T0);
    assert.equal(P.write(p.doc, { done: true, notes: p.notes }), T0);
    assert.deepEqual(p.odd, []);
    const s = p.doc.parts[0].steps[0];
    assert.equal(s.detail, 'Keep it apart.\nSo a | or a \\ is fine');
    assert.deepEqual(s.files, ['+lib/count.js', 'notes.txt']);
    assert.deepEqual(
      [s.blocks[1].target, s.blocks[1].fn, s.blocks[1].out],
      ['lib/count.js', 'countItems(cart: Map<a, b>)', 'number'],
    );
    assert.equal(P.write(P.full(P.flat(p.doc)), { done: true, notes: p.notes }), T0);
    assert.equal(P.write(P.parse(T0.replace(/\n/g, '\r\n')).doc), P.write(p.doc));
  },
  'lines it doesn’t know are kept, and text over several lines is joined'() {
    const p = P.parse(
      'pl0t 1 | g\nstep s1 | x\nabout | one\ntwo | three\nnew a1 a.js | r | w\nsomething else\nfrobnicate a | b\n',
    );
    assert.equal(p.doc.parts[0].steps[0].detail, 'one\ntwo | three');
    assert.deepEqual(p.odd, ['something else', 'frobnicate a | b']);
    assert.match(P.write(p.doc, { odd: p.odd }), /something else\nfrobnicate a \| b\n$/);
  },
  'a change touches only its own lines'() {
    const r = change(
      doc0(),
      'step s1\nfn a5 lib/count.js#clear() | empties it | tests need it\nstep s2 | Show the count\ncheck | it says 2\nstep s3 | Style it\nedit a6 look.css | makes it stand out | easy to miss\ndrop a3\nunwire a1 > a4',
    );
    const d = P.diff(doc0(), r.doc).map((x) => x.k + (x.act || '') + ' ' + x.t);
    assert.deepEqual(r.odd, []);
    assert.equal(r.renamed, false);
    assert.deepEqual(d, [
      '~ Count the items',
      '+fn lib/count.js clear()',
      '-test npm test',
      '~ Show the count',
      '+ Style it',
    ]);
    assert.deepEqual(r.doc.wires, []);
    assert(r.doc.parts[0].steps[0].done);
    const s = change(doc0(), 'edit a4\nedit a9 page.js | x | y\nmove s2 > p1\npart p3 | Later\nstep s7 | Z');
    assert.deepEqual(
      s.doc.parts.map((p) => p.title + ':' + p.steps.map((x) => x.id)),
      ['Counting:s1,s2', 'The page:', 'Later:s7'],
    );
    assert.deepEqual(
      P.actsOf(s.doc).map((b) => b.id),
      ['a1', 'a2', 'a3', 'a4', 'a9'],
    );
    const q = change(doc0(), 'drop s1');
    assert.deepEqual([q.doc.wires, q.doc.passes], [[], []]);
    assert.deepEqual(change(doc0(), 'drop s9\nstep s8').odd, ['drop s9', 'step s8']);
  },
  'an id someone else took meanwhile gets a free one, wires included'() {
    const base = doc0();
    const mine = change(base, 'step s2\nedit a5 mine.js | m | m').doc;
    const r = change(mine, 'step s2\nedit a5 theirs.js | t | t\nwire a1 > a5', P.idsOf(base));
    assert(r.renamed);
    assert.deepEqual(
      P.actsOf(r.doc)
        .slice(-2)
        .map((b) => [b.id, b.target]),
      [
        ['a5', 'mine.js'],
        ['a6', 'theirs.js'],
      ],
    );
    assert.deepEqual(r.doc.wires.at(-1), ['a1', 'a6']);
  },
  'the rules find what is wrong'() {
    const has = new Set(['page.js', 'look.css']);
    const is = (f) => has.has(f);
    const plan = (t) => P.parse('pl0t 1 | g\nstep s1 | x\n' + t).doc;
    assert.deepEqual(
      codes(
        plan('new a1 n.js | r | w\nfn a2 n.js#f() > x | r | w\nedit a3 page.js | r | w\npass a2.x > a3.x'),
        { is },
      ),
      [],
    );
    assert.deepEqual(
      codes(plan('new a1 page.js |  | w\nedit a2 no.js | r |\nfn a3 other.js#f() | r | w'), { is }),
      ['a1:role', 'a1:there', 'a2:why', 'a2:nofile', 'a3:nonew'],
    );
    assert.deepEqual(codes(plan('new a1 page.js | r | w'), { is, tried: new Set(['s1']) }), []);
    assert.deepEqual(codes(plan('edit a1 no.js | r | w')), []); // Prep has no files to compare with
    assert.deepEqual(codes(plan('edit a1 page.js | r | w\nedit a2 look.css | r | w\npass a1.x > a2.x')), [
      'a2:nomaker',
    ]);
    assert.deepEqual(codes(plan('test a1 t | r | w\ntest a2 t | r | w\nwire a2 > a1')), ['a1:loop']);
    assert.deepEqual(codes(plan('test a1 t | r | w\nwire a1 > a7')), ['a1:loose']);
  },
  'odd answers can’t break it'() {
    for (const t of [
      '',
      '```',
      'pl0t',
      'pl0t 1 |',
      'step',
      'step | ',
      'new',
      'new |',
      'wire',
      'wire a1',
      'pass a.b',
      'drop',
      'move a',
      '|||',
      'step constructor | x\nnew a1 __proto__ | a | b',
      'new a1 ../../etc/passwd | r | w',
      'x'.repeat(99999),
    ]) {
      const p = P.parse(t);
      P.check(p.doc, { is: () => false });
      P.write(p.doc);
      P.apply(doc0(), P.read('change\n' + t));
    }
    assert.equal(P.planIn('text').plan, null);
    assert.equal(P.planIn('a\n```plan\nstep s1 | x').plan, 'step s1 | x');
    assert.deepEqual(P.planIn('a\n```plan\nstep s1 | x\n```\nb'), { text: 'a\n\nb', plan: 'step s1 | x' });
  },
};
if (!WIN)
  Object.assign(tests, {
    async 'a plan becomes a file in the project, and that conversation isn’t told it again'() {
      A = start(shop('one'));
      await A.say({ mode: 'plan', text: 'show the cart count' });
      c = A.data.chats[0];
      assert.match(c.file, /^show-how-many-items-are-in-the-cart-[0-9a-f]{4}\.md$/);
      assert.match(
        fs.readFileSync(file(A, c), 'utf8'),
        /^pl0t 1 \| Show how many[\s\S]*edit a1 lib\/store\.js#Store > count \| adds up/,
      );
      assert.equal(c.turns[0].plan, fs.readFileSync(file(A, c), 'utf8'));
      assert.deepEqual(c.flags, []);
      assert.doesNotMatch(c.turns[0].full, /pl0t 1/);
      await A.say({ chat: c.id, mode: 'plan', text: 'just answer: why there?' });
      assert.equal(prompt(), 'just answer: why there?');
      assert.equal(c.plan.steps.length, 2);
    },
    async 'a change is written as lines, and the answer keeps its own plan'() {
      await A.say({ chat: c.id, mode: 'plan', text: 'change it' });
      assert.equal(prompt(), 'change it');
      assert.deepEqual(titles(c), ['Count the items', 'Style the count']);
      const t = c.turns.at(-1);
      assert.deepEqual(
        t.diff.map((d) => d.k + d.t),
        ['~Style the count', '~look.css'],
      );
      assert.match(t.plan, /Style the count/);
      assert.match(c.turns[0].plan, /Show the count/);
      await A.say({ chat: c.id, mode: 'plan', text: 'just answer' });
      assert.equal(prompt(), 'just answer');
    },
    async 'after your own change it is told once'() {
      c.plan.steps[1].title = 'Mine';
      A.setPlan(c.id, structuredClone(c.plan));
      assert.match(fs.readFileSync(file(A, c), 'utf8'), /step s2 \| Mine/);
      assert.equal(c.plan.steps[1].blocks.length, 3);
      await A.say({ chat: c.id, mode: 'plan', text: 'just answer' });
      assert.match(prompt(), /^The plan has changed[\s\S]*step s2 \| Mine[\s\S]*just answer$/);
      await A.say({ chat: c.id, mode: 'plan', text: 'just answer' });
      assert.equal(prompt(), 'just answer');
      let n = 0;
      for (let i = 0; i < 13; i++) {
        await A.say({ chat: c.id, mode: 'plan', text: 'just answer' });
        if (/```plan/.test(prompt())) n++;
      }
      assert.equal(n, 1);
    },
    async 'building sends only the step, and ticks it in the file'() {
      await A.build({ chat: c.id, until: 's1' });
      assert.match(
        prompt(),
        /^Build step 1: Count the items\n\nThis step:\nstep s1 \| Count the items\nedit a1 [^\n]+$/,
      );
      assert.match(fs.readFileSync(file(A, c), 'utf8'), /step s1 done \| Count/);
      await A.say({ chat: c.id, mode: 'plan', text: 'just answer' });
      assert.equal(prompt(), 'Built already: s1\n\njust answer');
      assert.equal(c.turns.at(-2).step.id, 's1');
      assert(!c.turns.at(-2).files.some((f) => f.path.startsWith('.pl0t')));
    },
    async 'changes made in the blueprint are the same lines, and can be taken back'() {
      const f = () => fs.readFileSync(file(A, c), 'utf8');
      const was = f();
      const r = A.lines({
        chat: c.id,
        text: 'step s2\nfn a9 count.js#hide() | hides it at zero | an empty cart needs no number\nwire a2 > a9',
      });
      assert(r.ok);
      assert.match(f(), /fn a9 count\.js#hide\(\) \| hides it at zero[\s\S]*wire a2 > a9/);
      assert(c.plan.steps[0].done);
      await A.say({ chat: c.id, mode: 'plan', text: 'just answer' });
      assert.match(prompt(), /^The plan has changed[\s\S]*hides it at zero/);
      assert.deepEqual(A.lines({ chat: c.id, text: r.before, was: 'something else' }), { moved: true });
      assert(A.lines({ chat: c.id, text: r.before, was: r.now }).ok);
      assert.equal(f(), was);
      assert.deepEqual(A.lines({ chat: c.id, text: 'nonsense here' }), { empty: true });
      assert.deepEqual(A.lines({ chat: c.id, text: 'drop a99' }), { empty: true });
      assert.equal(f(), was);
      assert.deepEqual(A.lines({ chat: 'no', text: 'drop a1' }), { empty: true });
      c.plan.steps[1].design = { screen: 'q', version: 'A1', name: 'Cart' };
      const x = A.lines({ chat: c.id, text: 'drop s2' });
      assert.equal(c.plan.steps.length, 1);
      A.lines({ chat: c.id, text: x.before, was: x.now });
      assert.equal(c.plan.steps[1].design.name, 'Cart');
      delete c.plan.steps[1].design;
      const go = A.build({ chat: c.id, until: 's2' });
      await new Promise((r2) => setTimeout(r2, 60));
      assert.deepEqual(A.lines({ chat: c.id, text: 'drop s2' }), { busy: true });
      await go;
      c.plan.steps[1].done = false;
      A.tell('chat', c);
    },
    async 'Claude hears what the check found, once, and only when planning'() {
      const x = A.lines({ chat: c.id, text: 'step s2\nedit a20 gone.js | | x' });
      assert(x.ok);
      await A.say({ chat: c.id, mode: 'code', text: 'hello' });
      assert.doesNotMatch(prompt(), /check found/);
      await A.say({ chat: c.id, mode: 'plan', text: 'just answer' });
      assert.match(
        prompt(),
        /Problems the app's check found[^\n]*\n- a20 \(gone\.js\) has no role\n\njust answer$/,
      );
      await A.say({ chat: c.id, mode: 'plan', text: 'just answer' });
      assert.doesNotMatch(prompt(), /check found/);
      A.lines({ chat: c.id, text: 'edit a20 gone.js | r | x' });
      await A.say({
        chat: c.id,
        mode: 'plan',
        text: 'just answer, fix:\n' + P.problems(P.full(c.plan), c.flags).join('\n'),
      });
      assert.doesNotMatch(prompt(), /check found/);
      assert(A.lines({ chat: c.id, text: 'drop a20' }).ok);
    },
    async 'edits from outside come in, and neither side is lost'() {
      const f = file(A, c);
      const t = fs.readFileSync(f, 'utf8');
      fs.writeFileSync(f, t.replace('| Mine', '|   By hand').replace(/\n/g, '\r\n'));
      A.readPlans();
      assert.deepEqual(titles(c), ['*Count the items', 'By hand']);
      assert.equal(sent.at(-1).quiet, true);
      A.keep(c);
      assert.match(fs.readFileSync(f, 'utf8'), /\| {3}By hand\r\n/); // its spacing stays until something changes
      fs.appendFileSync(f, 'step s9 | From a teammate\r\n');
      c.plan.steps[0].title = 'Count them';
      A.tell('chat', c);
      assert.deepEqual(titles(c), ['*Count them', 'By hand', 'From a teammate']);
      assert.match(fs.readFileSync(f, 'utf8'), /Count them\r\n[\s\S]*From a teammate/);
      const go = A.say({ chat: c.id, mode: 'plan', text: 'change it, take long' });
      await new Promise((r) => setTimeout(r, 500));
      fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('From a teammate', 'Edited meanwhile'));
      await go;
      assert.deepEqual(titles(c), ['*Count them', 'Style the count', 'Edited meanwhile']);
      await A.say({ chat: c.id, mode: 'plan', text: 'just answer' });
      assert.match(prompt(), /Edited meanwhile/);
    },
    async 'a git conflict or a newer format is left alone until it is solved'() {
      const f = file(A, c);
      const t = fs.readFileSync(f, 'utf8');
      const bad = '<<<<<<< HEAD\n' + t + '=======\n' + t + '>>>>>>> other\n';
      fs.writeFileSync(f, bad);
      A.readPlans();
      assert.equal(c.trouble, 'conflict');
      assert.deepEqual(await A.say({ chat: c.id, mode: 'plan', text: 'x' }), { trouble: 'conflict' });
      assert.deepEqual(await A.build({ chat: c.id, until: 's2' }), { trouble: 'conflict' });
      A.setPlan(c.id, c.plan);
      A.tell('chat', c);
      assert.equal(fs.readFileSync(f, 'utf8'), bad);
      fs.writeFileSync(f, t.replace('pl0t 1', 'pl0t 2'));
      A.readPlans();
      assert.equal(c.trouble, 'newer');
      fs.writeFileSync(f, t);
      A.readPlans();
      assert.equal(c.trouble, undefined);
    },
    async 'a teammate sees the plan, and a plan that is gone comes back with its branch'() {
      const B = start(shop('two'));
      fs.mkdirSync(dir(B), { recursive: true });
      fs.copyFileSync(file(A, c), path.join(dir(B), c.file));
      fs.writeFileSync(path.join(dir(B), 'readme.md'), '# hello');
      B.readPlans();
      assert.equal(B.data.chats.length, 1);
      const d = B.data.chats[0];
      assert.deepEqual(titles(d), titles(c));
      await B.say({ chat: d.id, mode: 'plan', text: 'just answer' });
      assert.match(prompt(), /^The plan \(the user/);
      const f = file(B, d);
      const t = fs.readFileSync(f, 'utf8');
      fs.rmSync(f);
      B.readPlans();
      assert.equal(d.plan, null);
      assert(!fs.existsSync(f));
      fs.writeFileSync(f, t);
      B.readPlans();
      assert.equal(d.plan.steps.length, 3);
      B.dropChat(d.id);
      assert(!fs.existsSync(f));
      B.stopAll();
      clearTimeout(B.timer);
    },
    async 'a plan that has no file yet gets one'() {
      const root = shop('three');
      const old = new Agent(root, () => {});
      old.data.chats.push({
        id: 'x1',
        title: 'Old',
        at: 1,
        session: null,
        plan: {
          goal: '카트에 몇 개인지 보여주기',
          until: 'aa',
          steps: [
            {
              id: 'aa',
              title: 'First',
              files: ['page.js', '+n.js'],
              done: true,
              design: { screen: 'q', version: 'A1', name: 'Cart' },
            },
            { id: 'bb', title: 'Second', files: [], detail: 'd', check: 'k', part: 'P', done: false },
          ],
        },
        turns: [],
      });
      old.flush();
      const B = start(root);
      const d = B.data.chats[0];
      assert.match(d.file, /^카트에-몇-개인지-보여주기-/);
      assert.equal(
        fs.readFileSync(file(B, d), 'utf8'),
        'pl0t 1 | 카트에 몇 개인지 보여주기\nstep aa done | First\ntouch | page.js, +n.js\npart p1 | P\nstep bb | Second\nabout | d\ncheck | k\n',
      );
      B.flush();
      const E = start(root);
      assert.equal(E.data.chats.length, 1);
      assert.equal(E.data.chats[0].plan.steps[0].design.name, 'Cart');
      clearTimeout(E.timer);
    },
    async 'a project can’t make it write somewhere else'() {
      const root = shop('four');
      const out = path.join(tmp, 'elsewhere');
      fs.mkdirSync(out);
      fs.symlinkSync(out, path.join(root, '.pl0t'));
      const B = start(root);
      await B.say({ mode: 'plan', text: 'show it' });
      assert.deepEqual(fs.readdirSync(out), []);
      assert.equal(B.data.chats[0].unsaved, 'outside');
      B.flush();
      const E = start(root);
      assert.equal(E.data.chats[0].plan.steps.length, 2);
      clearTimeout(E.timer);
      clearTimeout(B.timer);
    },
    async 'Prep keeps its plan and notes in a file too, and Dev never mixes up ids'() {
      const S = openPrep(() => {});
      const m = S.make({ title: 'Shop' });
      const p = S.get(m.prep);
      const go = (text) => S.say({ prep: p.id, from: p.turns.at(-1)?.id || null, text });
      const at = () => path.join(S.files.dir, p.plans[0].file);
      await go('make a plan');
      assert.doesNotMatch(fs.readFileSync(at(), 'utf8'), /^note /m);
      /* what a line noted is its own */ S.data.preps.find((x) => x === p).notes = [];
      S.note({ prep: p.id, text: 'Data lives in one JSON file', kind: 'decision' });
      assert.match(
        fs.readFileSync(at(), 'utf8'),
        /part p1 \| Foundations[\s\S]*pass a2\.cart > a4\.items\nnote \w+ decision \| Data lives in one JSON file\n$/,
      );
      await go('add a step');
      assert.doesNotMatch(prompt(), /THE PLAN NOW/);
      assert.equal(p.plans[0].log.length, 2);
      assert.deepEqual(S.view(p).plans[0].flags, []);
      fs.writeFileSync(
        at(),
        fs
          .readFileSync(at(), 'utf8')
          .replace('Show the cart count', 'By hand')
          .replace('Data lives in one JSON file', 'Data lives in SQLite'),
      );
      S.readFiles();
      assert.equal(p.plans[0].log.at(-1).message, 'Edited in the plan file');
      assert.equal(p.plans[0].plan.parts[1].steps[0].title, 'By hand');
      {
        const n = p.notes.find((x) => !x.line);
        assert.equal(n.text, 'Data lives in SQLite');
        assert.equal(n.by, 'you');
      }
      await go('ok?');
      assert.match(prompt(), /By hand[\s\S]*SQLite/);
      const e = structuredClone(p.plans[0].plan);
      e.parts[1].steps[0].title = 'On the page';
      S.edit({ prep: p.id, plan: e });
      assert.equal(p.plans[0].plan.parts[1].steps[0].blocks.length, 2);
      assert.deepEqual(p.plans[0].plan.passes, [['a2', 'cart', 'a4', 'items']]);
      fs.writeFileSync(path.join(S.files.dir, 'from-a-friend.md'), T0);
      S.readFiles();
      const q = S.data.preps.find((x) => x.plans[0]?.file === 'from-a-friend.md');
      assert.equal(q.title, 'Show how many items are in the cart');
      assert.equal(q.notes[0].text, 'Beside the total');
      S.drop({ prep: q.id });
      assert(!fs.existsSync(path.join(S.files.dir, 'from-a-friend.md')));
      const B = start(shop('five'));
      await B.say({ mode: 'plan', text: 'show it' });
      const d = B.data.chats[0];
      d.plan.steps[0].done = true;
      B.take(p, { chat: d.id });
      assert.deepEqual(titles(d), [
        '*Count the items',
        'Choose where data lives',
        'Undo the last change',
        'On the page',
      ]);
      assert.equal(new Set(d.plan.steps.map((s) => s.id)).size, 4);
      assert.equal(
        new Set(d.plan.steps.flatMap((s) => s.blocks.map((b) => b.id))).size,
        P.actsOf(p.plans[0].plan).length + 1,
      );
      assert.match(fs.readFileSync(file(B, d), 'utf8'), /note \w+ decision \| Data lives in SQLite/);
      clearTimeout(B.timer);
      S.flush();
      S.seeing?.close();
    },
  });
(async () => {
  let bad = 0;
  for (const [n, t] of Object.entries(tests))
    try {
      await t();
      console.log('ok   ' + n);
    } catch (e) {
      bad++;
      console.log(
        'FAIL ' +
          n +
          '\n     ' +
          String(e.stack || e)
            .split('\n')
            .slice(0, 24)
            .join('\n     '),
      );
    }
  clearTimeout(A?.timer);
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
})();
