/* Checks Prep with a stand-in for Claude Code: branches and what each one knows, versions, merging and taking a plan into Dev. */
import { install } from '../fakes/install.js';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';

const testDir = fileURLToPath(new URL('..', import.meta.url));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pp-')));
const bin = path.join(tmp, 'bin');
const shop = path.join(tmp, 'shop');
fs.mkdirSync(bin);
fs.cpSync(path.join(testDir, 'sample'), shop, { recursive: true });
install('claude', bin);
process.env.PL0T_HOME = path.join(tmp, 'home');
process.env.FAKE_LOG = path.join(tmp, 'log');
process.env.PATH = bin + path.delimiter + process.env.PATH;
const { Agent } = await import('../../core/agent/agent.js');
const { Prep } = await import('../../core/prep/prep.js');
const { tidyPlan } = await import('../../core/prep/plan.js');
const { planOn } = await import('../../core/prep/plans.js');
const { ideaLine, ideasOf, piecesOf } = await import('../../shared/ideas.js');
const { diff, merge } = await import('../../shared/plan/compare.js');
const desk = await import('../../core/server/desk.js');
const heard = [];
const send = (m) => heard.push(m);
const A = new Agent(shop, send);
const R = new Prep(A, send);
const runs = () => fs.readFileSync(process.env.FAKE_LOG, 'utf8').trim().split('\n').map(JSON.parse);
const lastPrompt = () =>
  runs()
    .filter((x) => x.prompt)
    .pop();
const plan = (goal, ...parts) => ({
  goal,
  parts: parts.map(([id, title, ...s]) => ({
    id,
    title,
    steps: s.map(([i, t, d = '']) => ({ id: i, title: t, detail: d, check: '', files: [] })),
  })),
});
const names = (p) => p.parts.map((x) => x.title + ':' + x.steps.map((s) => s.title).join(',')).join(' | ');
let p;
let one;
let two;
const say = (text, from, more) => R.say({ prep: p.id, from: from?.id || null, text, ...more });
const last = () => p.turns.at(-1);
const X = () => p.plans[0]; // the first plan
const tests = {
  async 'a general question: no files, may search the web, keeps a note and leaves the plan alone'() {
    p = R.get(R.make({ title: '' }).prep);
    await say('How are game files usually structured?', null, { key: 'mykey123', pos: [10, 20.4] });
    one = p.turns[0];
    assert.equal(one.id, 'mykey123');
    assert.deepEqual(one.pos, [10, 20]);
    const a = runs().find((x) => x.args).args;
    assert.equal(a[a.indexOf('--tools') + 1], 'WebSearch,WebFetch');
    assert.equal(a[a.indexOf('--permission-mode') + 1], 'plan');
    assert(!a.includes('acceptEdits'));
    assert(a.indexOf('WebSearch') > 0);
    assert.equal(one.title, 'File structure');
    assert.match(one.full, /one folder per kind/);
    assert.doesNotMatch(one.full, /```report/);
    assert.equal(p.notes[0].text, 'Folders by kind: src, assets, levels');
    assert(one.notes.length && one.notes.every((n) => p.notes.some((x) => x.id === n))); // the box counts these
    assert.equal(p.plans.length, 0);
  },
  async 'a question on its own knows the notes for everyone, and nothing of other lines'() {
    assert.equal(p.notes[0].line, one.id);
    R.note({ prep: p.id, text: 'Two players at most', kind: 'decided' });
    await say('make a plan');
    two = last();
    const q = lastPrompt();
    assert.equal(two.from, null);
    assert.equal(q.resumed, null);
    assert.match(q.prompt, /NOTES KEPT SO FAR:\n- \[\w+\] DECIDED: Two players/);
    assert.doesNotMatch(q.prompt, /Folders by kind|How are game files|SAID/);
    assert.match(q.prompt, /make a plan$/);
  },
  async 'the plan becomes version 1, with parts, details and checks'() {
    assert.equal(p.plans.length, 1);
    assert.equal(two.plan, X().id);
    assert.equal(X().log.length, 1);
    assert.deepEqual(
      [X().log[0].v, X().log[0].by, X().log[0].message, X().log[0].turn],
      [1, 'claude', 'First plan, in two parts', two.id],
    );
    assert.equal(
      names(X().plan),
      'Foundations:Choose where data lives,Load it on start | The page:Show the cart count',
    );
    assert.equal(X().plan.parts[0].steps[0].check, 'Reloading keeps the cart');
    assert.equal(two.v, 1);
    assert.equal(p.title, 'A shop that remembers the cart');
  },
  async 'the other line never hears of that plan, until you say it knows it. Then once'() {
    await say('and sounds?', one);
    let q = lastPrompt();
    assert.equal(q.resumed, one.session);
    assert.doesNotMatch(q.prompt, /THE PLAN/);
    assert.match(q.prompt, /DECIDED: Two players/);
    R.know({ prep: p.id, turn: one.id, of: X().id });
    await say('and drums?', last());
    q = lastPrompt();
    assert.match(q.prompt, /THE PLAN NOW \(version 1, use these ids/);
    assert.match(q.prompt, /check \| Reloading keeps the cart\nnew a1 data.json/);
    assert.doesNotMatch(q.prompt, /DECIDED: Data lives/);
    await say('and music?', last());
    q = lastPrompt();
    assert.equal(q.prompt, 'and music?');
  },
  async 'branches from one answer share what is above, and never hear each other'() {
    const [, , a, b] = p.turns;
    assert.equal(b.from, a.id);
    await say('what about levels?', one);
    const c = last();
    const q = lastPrompt();
    assert.equal(q.resumed, one.session);
    assert.notEqual(c.session, a.session);
    assert.match(q.prompt, /THE PLAN NOW/);
    assert.doesNotMatch(q.prompt, /sounds|music/);
    assert(
      runs()
        .findLast((x) => x.args)
        .args.includes('--fork-session'),
    );
  },
  async 'words picked from an answer come along'() {
    await say('why?', one, { words: 'one folder\nper kind' });
    assert.match(
      lastPrompt().prompt,
      /About these words from your answer:\n> one folder\n> per kind\n\nwhy\?$/,
    );
    assert.equal(last().words, 'one folder\nper kind');
  },
  async 'a line whose conversation was lost is told again, only what is above'() {
    const from = p.turns.find((t) => t.text === 'and sounds?');
    const keep = [one.session, from.session];
    delete one.session;
    delete from.session;
    await say('go on', from);
    const q = lastPrompt();
    assert.equal(q.resumed, null);
    assert.match(
      q.prompt,
      /SAID EARLIER IN THIS CONVERSATION:\n- The user asked: How are game files[\s\S]*- The user asked: and sounds\?/,
    );
    assert.doesNotMatch(q.prompt, /levels\?|music\?/);
    [one.session, from.session] = keep;
  },
  async 'a failed answer is asked again in the same place, and can’t be gone on from half'() {
    await say('crash', one, { pos: [5, 6] });
    const t = last();
    const n = p.turns.length;
    assert.equal(t.error, 'failed');
    t.text = 'fine now';
    await R.again({ prep: p.id, turn: t.id });
    assert.equal(p.turns.length, n);
    assert.equal(last(), t);
    assert(!t.error && t.full);
    assert.deepEqual(t.pos, [5, 6]);
    assert.equal(lastPrompt().resumed, one.session);
    assert.deepEqual(await R.again({ prep: p.id, turn: t.id }), { empty: true });
  },
  async 'spots are kept, odd ones aren’t'() {
    R.place({
      prep: p.id,
      spots: { ['q' + two.id]: [1, 2], ['a' + two.id]: [3, 4], qnope: [1, 1], ['q' + one.id]: ['x', 2] },
    });
    assert.deepEqual([two.pos, two.apos, one.pos], [[1, 2], [3, 4], undefined]);
    R.place({ prep: p.id, spots: { ['a' + two.id]: null } });
    assert.equal('apos' in two, false);
  },
  async 'removing a question takes everything after it, not the plan'() {
    const n = p.turns.length;
    const from = p.turns.find((t) => t.text === 'and sounds?');
    const r = R.cut({ prep: p.id, turn: from.id });
    assert.equal(r.gone, 4);
    assert.equal(p.turns.length, n - 4);
    assert(p.turns.every((t) => !t.from || p.turns.some((x) => x.id === t.from)));
    assert.equal(X().log.length, 1);
  },
  async 'a change is a new version, and steps keep their identity'() {
    const id = X().plan.parts[0].steps[0].id;
    await say('add a step', two);
    two = last();
    assert.equal(X().log.length, 2);
    assert.equal(X().plan.parts[0].steps[0].id, id);
    const d = R.view(p).plans[0].log[1].diff.map((x) => x.k + x.t);
    assert.deepEqual(d, ['+Undo the last change', '-Load it on start']);
  },
  async 'your own edits count as one version until an answer has seen them'() {
    const e = structuredClone(X().plan);
    e.parts[1].title = 'The cart page';
    R.edit({ prep: p.id, plan: e });
    const f = structuredClone(X().plan);
    f.parts[1].steps[0].title = 'Show the count';
    R.edit({ prep: p.id, plan: f });
    assert.equal(X().log.length, 3);
    assert.equal(X().log[2].by, 'you');
    await say('ok?', two);
    assert.match(lastPrompt().prompt, /part p2 \| The cart page/);
    f.parts[1].title = 'Cart';
    R.edit({ prep: p.id, plan: f });
    assert.equal(X().log.length, 4);
  },
  async 'any version can come back, as a new one'() {
    R.back({ prep: p.id, v: 1 });
    assert.equal(
      names(X().plan),
      'Foundations:Choose where data lives,Load it on start | The page:Show the cart count',
    );
    assert.equal(X().log.at(-1).message, 'Go back to version 1');
    assert.equal(X().log.length, 5);
  },
  async 'you and an answer at once: neither change is lost'() {
    const go = say('add a step, take long', one);
    await new Promise((r) => setTimeout(r, 250));
    assert.equal(R.busy, true);
    assert.deepEqual(await say('too soon', last()), { busy: true });
    const e = structuredClone(X().plan);
    e.parts[1].steps.push({ title: 'Mine', files: [] });
    R.edit({ prep: p.id, plan: e });
    await go;
    assert.equal(
      names(X().plan),
      'Foundations:Choose where data lives,Undo the last change | The page:Show the cart count,Mine',
    );
    assert.equal(R.busy, false);
  },
  async 'merging keeps what you changed yourself'() {
    const b = plan('g', ['p', 'P', ['a', 'A'], ['b', 'B']]);
    const mine = plan('g', ['p', 'P', ['a', 'A mine'], ['b', 'B'], ['m', 'M']]);
    const theirs = plan('new', ['p', 'T', ['b', 'B2'], ['t', 'T']], ['q', 'Q', ['x', 'X']]);
    const r = merge(b, mine, theirs);
    assert.equal(r.goal, 'new');
    assert.equal(names(r), 'T:A mine,B2,T,M | Q:X');
    assert.deepEqual(diff(b, b), []);
  },
  async 'odd answers from Claude can’t break a plan'() {
    const t = tidyPlan(
      {
        parts: [
          { title: 'x', steps: [null, { title: 'ok', files: 'no', id: 'fake' }, { detail: 'no title' }] },
          5,
          { title: '' },
        ],
      },
      plan('keep', ['p', 'P', ['a', 'A']]),
    );
    assert.equal(t.goal, 'keep');
    assert.equal(names(t), 'x:ok');
    assert.notEqual(t.parts[0].steps[0].id, 'fake');
    const u = tidyPlan(
      {
        parts: [
          {
            id: 'p',
            title: 'P',
            steps: [
              { id: 'a', title: 'A' },
              { id: 'a', title: 'copy' },
            ],
          },
        ],
      },
      plan('k', ['p', 'P', ['a', 'A']]),
    );
    assert.equal(new Set(u.parts[0].steps.map((s) => s.id)).size, 2);
  },
  async 'removing a note is told to the next question'() {
    const n = p.notes.find((x) => x.kind === 'decision');
    R.note({ prep: p.id, id: n.id, drop: true });
    R.note({ prep: p.id, text: 'Use tabs' });
    await say('next?', two);
    const q = lastPrompt().prompt;
    assert.match(q, /NOTES THE USER REMOVED[^\n]*\n- Two players at most/);
    assert.match(q, /NEW NOTES:[\s\S]*Use tabs/);
  },
  async 'Dev takes a part of the plan, with its details'() {
    const r = A.take(p, { parts: [X().plan.parts[0].id] });
    const c = A.data.chats.find((x) => x.id === r.chat);
    assert.deepEqual(
      c.plan.steps.map((s) => [s.title, s.part, s.done]),
      [
        ['Choose where data lives', 'Foundations', false],
        ['Undo the last change', 'Foundations', false],
      ],
    );
    assert.equal(c.from.prep, p.id);
    await A.build({ chat: c.id, until: c.plan.steps[0].id });
    const q = lastPrompt().prompt;
    assert.match(q, /What was decided and learned then:[\s\S]*Use tabs/);
    assert.match(
      q,
      /This step:\nstep s1 \| Choose[\s\S]*about \| Keep it in one JSON file[\s\S]*check \| Reloading/,
    );
    assert.equal(c.turns[0].text, 'Build step 1: Choose where data lives');
    assert.equal(c.plan.steps[0].done, true);
  },
  async 'taking it again brings changes and keeps what is done'() {
    const c = A.data.chats[0];
    const e = structuredClone(X().plan);
    e.parts[0].steps[1].title = 'Undo ten times';
    R.edit({ prep: p.id, plan: e });
    A.take(p, { chat: c.id, parts: [] });
    assert.deepEqual(
      c.plan.steps.map((s) => [s.title, s.done]),
      [
        ['Choose where data lives', true],
        ['Undo ten times', false],
        ['Show the cart count', false],
        ['Mine', false],
      ],
    );
    A.setPlan(c.id, c.plan);
    assert.equal(c.plan.steps[1].detail, 'Keep ten.');
  },
  async 'it is all there after a restart, without session numbers on the page'() {
    R.flush();
    const B = new Prep(new Agent(shop, () => {}), () => {});
    assert.equal(B.data.preps[0].turns.length, p.turns.length);
    assert.equal(B.data.preps[0].plans[0].log.length, X().log.length);
    assert.equal(JSON.stringify(B.all()).includes('session'), false);
    assert.equal('plan' in B.all().preps[0].plans[0].log[0], false);
  },
  async 'a project from before regions still opens, and its notes find their line'() {
    const turn = (n, more) => ({
      id: 'old' + n,
      text: 'question ' + n,
      at: n,
      gist: 'answer ' + n,
      full: 'answer ' + n,
      engine: 'claude',
      from: null,
      ...more,
    });
    const old = {
      id: 'op',
      title: 'Old shop',
      at: 1,
      active: 1,
      plan: structuredClone(X().plan),
      notes: [{ id: 'n1', kind: 'fact', text: 'Tickets sell out', by: 'claude' }],
      log: [{ v: 1, at: 1, by: 'claude', turn: 'old2', message: 'First', plan: structuredClone(X().plan) }],
      turns: [turn(1), turn(2, { from: 'old1', notes: ['n1'], v: 1 }), turn(3)],
    };
    const elsewhere = path.join(tmp, 'elsewhere');
    fs.mkdirSync(elsewhere);
    const B = new Agent(elsewhere, () => {});
    fs.mkdirSync(B.dir, { recursive: true });
    fs.writeFileSync(path.join(B.dir, 'prep.json'), JSON.stringify({ preps: [old] }));
    const o = new Prep(B, () => {}).data.preps[0];
    assert.deepEqual([o.regions, o.links], [[], []]);
    assert.deepEqual([o.notes[0].turn, o.notes[0].line], ['old2', 'old1']);
    /* Its plan is the first of several now. The lines there were still know it; one you start now doesn't. */
    const [x] = o.plans;
    assert.equal('plan' in o || 'log' in o, false);
    assert.deepEqual([x.log.length, o.turns[0].plan, o.turns[2].plan], [1, x.id, x.id]);
    assert.equal(planOn(o, [o.turns[0], o.turns[1]]), x);
    assert.equal(planOn(o, [turn(4)]), null);
  },
  async 'a project from when every idea was a box: nothing is lost, and what hung on an idea goes beside the answer'() {
    const where = path.join(tmp, 'boxes');
    fs.mkdirSync(where);
    const A = new Agent(where, () => {});
    fs.mkdirSync(A.dir, { recursive: true });
    const old = {
      id: 'ob',
      title: 'Boxes',
      plans: [],
      notes: [{ id: 'n1', kind: 'decision', text: 'One', by: 'you', line: 't1', turn: 't1', idea: '1' }],
      memos: [
        { id: 'm1', text: 'mine', up: 'it1.1', pos: [9, 9] },
        { id: 'm2', text: 'free', pos: [1, 2] },
      ],
      turns: [
        {
          id: 't1',
          from: null,
          text: 'a',
          full: 'x\n## One\n## Two',
          split: true,
          pos: [3, 4],
          ipos: { 1: [5, 6] },
        },
        { id: 't2', from: 't1', idea: '1', text: 'b', full: 'plain', pos: [7, 8] },
        { id: 't3', from: 't2', text: 'c', full: 'plain', pos: [7, 8] },
      ],
    };
    fs.writeFileSync(path.join(A.dir, 'prep.json'), JSON.stringify({ preps: [old] }));
    const B = new Prep(A, () => {});
    const [o] = B.data.preps;
    assert.deepEqual(
      o.turns.map((t) => [t.pos, t.ipos, t.idea]),
      [
        [[3, 4], undefined, undefined],
        [undefined, undefined, '1'],
        [[7, 8], undefined, undefined],
      ],
    );
    assert.deepEqual(
      [o.notes.length, o.memos[0].up, o.memos[0].pos, o.memos[1].pos],
      [1, 'it1.1', undefined, [1, 2]],
    );
    /* only once: a place you choose after that is kept */
    o.turns[1].pos = [11, 12];
    B.flush();
    assert.deepEqual(new Prep(A, () => {}).data.preps[0].turns[1].pos, [11, 12]);
  },
  async 'a region is one file, and its lines know each other’s notes'() {
    const root = path.join(tmp, 'g');
    fs.mkdirSync(root);
    const G = new Prep(new Agent(root, () => {}), () => {});
    G.keepFiles(path.join(tmp, 'g-plans'));
    const q = G.get(G.make({ title: 'Tickets' }).prep);
    const ask = async (text, from, more) => {
      await G.say({ prep: q.id, from: from?.id || null, text, ...more });
      return q.turns.at(-1);
    };
    const heard = () => lastPrompt().prompt;
    const a = await ask('How are game files usually structured?');
    const b = await ask('make a plan');
    assert.doesNotMatch(heard(), /Folders by kind/);
    G.place({
      prep: q.id,
      regions: { region01: { pos: [0, 0], size: [900, 500], name: 'Selling' } },
      into: { [a.id]: 'region01', [b.id]: 'region01', nope: 'region01' },
      spots: { ['q' + a.id]: [30, 60] },
    });
    const r1 = q.regions[0];
    const file = () => path.join(tmp, 'prep-regions', r1.file);
    assert.equal(a.region, 'region01');
    assert.deepEqual(a.pos, [30, 60]);
    assert.match(
      fs.readFileSync(file(), 'utf8'),
      new RegExp(
        `^pl0t region 1 \\| Selling\n\nline ${a.id} \\| File structure\nfound \\w+ \\| Folders by kind[^\n]*\n\nline ${b.id} \\| First plan\ndecided \\w+ \\| Data lives in one JSON file\n$`,
      ),
    );
    const c = await ask('a new line', null, { region: 'region01' });
    assert.match(
      heard(),
      /WHAT THE OTHER LINES IN THIS REGION KNOW \("Selling"\):\n\(File structure\)\n- \[\w+\] Folders by kind[^\n]*\n\(First plan\)\n- \[\w+\] DECIDED: Data lives/,
    );
    assert.doesNotMatch(heard(), /How are game files/); // the notes, never the talk
    await ask('go on', a);
    assert.match(heard(), /NEW: THE OTHER LINES IN THIS REGION KNOW[\s\S]*DECIDED: Data lives/);
    assert.doesNotMatch(heard(), /- \[\w+\] Folders by kind[\s\S]*Folders by kind/);
    const a2 = q.turns.at(-1);
    await ask('and then', a2);
    assert.equal(heard(), 'and then'); // once
    const out = await ask('outside');
    assert.doesNotMatch(heard(), /Data lives|Folders|REGION/);
    /* by hand, in the file */ fs.writeFileSync(
      file(),
      fs
        .readFileSync(file(), 'utf8')
        .replace('Data lives in one JSON file', 'Data lives in SQLite')
        .replace(
          '\n\nline',
          '\n\nWe sell at most 300\nrejected | A ticket service, it takes 10 percent\n\nline',
        ),
    );
    G.readFiles();
    assert.deepEqual(
      q.notes.filter((n) => n.region).map((n) => [n.kind, n.text, n.by]),
      [
        ['fact', 'We sell at most 300', 'you'],
        ['rejected', 'A ticket service, it takes 10 percent', 'you'],
      ],
    );
    assert.match(fs.readFileSync(file(), 'utf8'), /\nfound \w+ \| We sell at most 300\n/);
    await ask(
      'what now',
      q.turns.find((t) => t.text === 'and then'),
    );
    assert.match(
      heard(),
      /We sell at most 300\n- \[\w+\] REJECTED: A ticket service[\s\S]*DECIDED: Data lives in SQLite/,
    );
    assert.doesNotMatch(heard(), /Folders by kind/);
    /* a line taken out takes its part along */ G.place({ prep: q.id, into: { [b.id]: null } });
    assert.doesNotMatch(fs.readFileSync(file(), 'utf8'), /First plan|SQLite/);
    await ask('still there?', c);
    assert.match(heard(), /NOTES THE USER REMOVED[^\n]*\n- Data lives in SQLite/);
    await ask('b goes on', b);
    assert.doesNotMatch(heard(), /300|ticket service/);
    /* taking the region away keeps the lines and what you wrote in it */ G.place({
      prep: q.id,
      regions: { region01: null },
    });
    assert.equal(q.regions.length, 0);
    assert.equal(fs.existsSync(file()), false);
    assert(!q.turns.some((t) => t.region));
    assert(q.notes.some((n) => n.text === 'We sell at most 300' && !n.region));
    assert(q.notes.some((n) => n.line === a.id));
    assert(out);
    clearTimeout(G.timer);
    G.seeing?.close();
  },
  async 'an answer you link is known on the other line, once'() {
    const m = R.get(R.make({ title: 'Links' }).prep);
    const ask = async (text, from, more) => {
      await R.say({ prep: m.id, from: from?.id || null, text, ...more });
      return m.turns.at(-1);
    };
    const a = await ask('How are game files usually structured?');
    const b = await ask('other');
    R.link({ prep: m.id, from: a.id, to: b.id });
    assert.deepEqual(m.links, [{ from: a.id, to: b.id }]);
    const c = await ask('so?', b);
    assert.match(
      lastPrompt().prompt,
      /THE USER LINKED THIS FROM ANOTHER LINE:\n- The user asked there: How are game files[^\n]*\n {2}The answer: Most small games/,
    );
    await ask('and?', c);
    assert.doesNotMatch(lastPrompt().prompt, /LINKED/);
    await ask('at once', null, { links: [a.id, 'nope'] });
    assert.match(lastPrompt().prompt, /LINKED/);
    R.link({ prep: m.id, from: a.id, to: c.id });
    R.link({ prep: m.id, from: b.id, to: c.id });
    assert.equal(m.links.filter((l) => l.from === b.id).length, 0);
    /* its own line already knows it */ R.link({ prep: m.id, from: a.id, to: b.id, off: true });
    assert(!m.links.some((l) => l.to === b.id));
    R.cut({ prep: m.id, turn: a.id });
    assert.equal(m.links.length, 0);
    assert(!m.notes.some((n) => n.line === a.id));
    R.drop({ prep: m.id });
  },
  async 'a plan belongs to the line that made it: branches and other lines have their own'() {
    const m = R.get(R.make({ title: 'Plans' }).prep);
    const ask = async (text, from, more) => {
      await R.say({ prep: m.id, from: from?.id || null, text, ...more });
      return m.turns.at(-1);
    };
    const heard = () => lastPrompt().prompt;
    const a = await ask('How are game files usually structured?');
    const made = await ask('Please make a plan from this', a, { make: 'line' });
    assert.match(
      heard(),
      /Please make a plan from this\n\nWrite a new plan from this line up to here, whole/,
    );
    assert.equal(m.plans.length, 1);
    assert.deepEqual([made.plan, made.of, made.v], [m.plans[0].id, m.plans[0].id, 1]);
    await ask('go on', made);
    assert.doesNotMatch(heard(), /THE PLAN/); // it wrote it itself
    await ask('another direction', a);
    assert.doesNotMatch(heard(), /THE PLAN/);
    const other = await ask('Now make a plan too');
    assert.equal(m.plans.length, 2);
    assert.notEqual(other.plan, made.plan);
    await ask('add a step', other);
    assert.deepEqual([m.plans[0].log.length, m.plans[1].log.length], [1, 2]);
    /* a second plan from a line that has one leaves the first alone */
    const again = await ask('make a plan again', made, { make: 'line' });
    assert.doesNotMatch(heard(), /THE PLAN/);
    assert.equal(m.plans.length, 3);
    assert.equal(again.plan, m.plans[2].id);
    /* a new line can start with one */
    await ask('about this plan', null, { plan: m.plans[0].id });
    assert.match(heard(), /THE PLAN NOW \(version 1\)/);
    R.renamePlan({ prep: m.id, of: m.plans[1].id, name: 'The other' });
    assert.equal(m.plans[1].name, 'The other');
    R.dropPlan({ prep: m.id, of: made.plan });
    assert.equal(m.plans.length, 2);
    await ask(
      'still?',
      m.turns.find((t) => t.text === 'go on'),
    );
    assert.match(heard(), /THIS LINE HAS NO PLAN ANY MORE/);
    R.drop({ prep: m.id });
  },
  async 'a region’s plan is known by every line in it, and Dev gets the notes that belong to it'() {
    const m = R.get(R.make({ title: 'Region plan' }).prep);
    const ask = async (text, from, more) => {
      await R.say({ prep: m.id, from: from?.id || null, text, ...more });
      return m.turns.at(-1);
    };
    const a = await ask('How are game files usually structured?');
    const far = await ask('how to sell tickets');
    R.place({
      prep: m.id,
      regions: { region02: { pos: [0, 0], size: [900, 500], name: 'Files' } },
      into: { [a.id]: 'region02' },
    });
    const made = await ask('make a plan from this region', null, { region: 'region02', make: 'region' });
    assert.match(lastPrompt().prompt, /Folders by kind[\s\S]*the lines of this region decided, whole/);
    assert.equal(m.regions[0].plan, m.plans[0].id);
    assert.equal(made.plan, undefined);
    await ask('and now?', a);
    assert.match(lastPrompt().prompt, /THE PLAN NOW/);
    await ask('and there?', far);
    assert.doesNotMatch(lastPrompt().prompt, /THE PLAN|Folders by kind/);
    const { chat } = A.take(m, { plan: m.plans[0].id });
    const c = A.data.chats.find((x) => x.id === chat);
    assert.deepEqual(c.plan.notes.map((n) => n.text).sort(), [
      'Data lives in one JSON file',
      'Folders by kind: src, assets, levels',
    ]);
    assert.equal(c.from.plan, m.plans[0].id);
    R.drop({ prep: m.id });
  },
  async 'an answer comes in ideas: each can be gone on from, decided on or dropped'() {
    const m = R.get(R.make({ title: 'Ideas' }).prep);
    const ask = async (text, from, more) => {
      await R.say({ prep: m.id, from: from?.id || null, text, ...more });
      return m.turns.at(-1);
    };
    const heard = () => lastPrompt().prompt;
    const t = await ask('how to sell tickets');
    assert.equal(t.split, true);
    const { lead, ideas } = ideasOf(t.full);
    assert.match(lead, /^Sell them on your own page/);
    assert.deepEqual(
      ideas.map((x) => [x.id, x.kind, x.title, x.up]),
      [
        ['1', 'option', 'Your own page', null],
        ['1.1', 'worry', 'Refunds are yours', '1'],
        ['2', 'option', 'A ticket service', null],
        ['3', 'reason', 'People buy on a phone', null],
        ['4', 'todo', 'Ask the hall about the door', null],
      ],
    );
    const go = await ask('how much is that?', t, { idea: '2' });
    assert.equal(go.idea, '2');
    assert.match(heard(), /About this part of your answer: "A ticket service"\n\nhow much is that\?$/);
    R.mark({ prep: m.id, turn: t.id, idea: '1', as: 'decision' });
    R.mark({ prep: m.id, turn: t.id, idea: '2', as: 'rejected' });
    R.mark({ prep: m.id, turn: t.id, idea: 'nope', as: 'rejected' });
    await ask('so?', go);
    assert.match(
      heard(),
      /DECIDED: Your own page: You keep the price of the ticket, and the list of who comes\./,
    );
    assert.match(heard(), /REJECTED: A ticket service: Ready in an hour\./);
    R.mark({ prep: m.id, turn: t.id, idea: '2', as: null });
    await ask('and?', m.turns.at(-1));
    assert.match(heard(), /NOTES THE USER REMOVED[^\n]*\n- A ticket service/);
    /* several at once, from different lines */
    const b = await ask('How are game files usually structured?');
    const both = await ask('do these fit?', null, {
      about: [{ turn: t.id, idea: '1' }, { turn: b.id }, { turn: 'nope' }, { turn: t.id, idea: '9' }],
    });
    assert.equal(both.about.length, 2);
    assert.match(
      heard(),
      /asks about them together:\n- From the answer to "how to sell tickets":\n> Your own page\n> You keep[^\n]*\n> \n> Refunds are yours[\s\S]*- From the answer to "How are game files[\s\S]*do these fit\?$/,
    );
    /* an idea can be taken out as a box of its own, with what belongs to it, and put back */
    R.place({
      prep: m.id,
      spots: { ['i' + t.id + '.1']: [5, 6] },
      out: { [t.id]: ['1', '1', '1.1', '9', 7] },
    });
    assert.deepEqual([t.out, t.ipos], [['1'], { 1: [5, 6] }]);
    R.place({ prep: m.id, out: { [t.id]: [] }, show: { [t.id]: false } });
    assert.deepEqual([t.out, t.ipos, t.split], [undefined, undefined, undefined]);
    R.drop({ prep: m.id });
  },
  async 'answers without headings can still be taken apart, and code never counts as a heading'() {
    assert.deepEqual(
      piecesOf('Two ways.\n\n- **SQL**: for tables\n- Files: for one shop\n\nI would start small.').ideas.map(
        (x) => [x.title, x.text],
      ),
      [
        ['SQL', 'for tables'],
        ['Files', 'for one shop'],
        ['I would start small.', ''],
      ],
    );
    const x = ideasOf('Lead\n\n## 이유: 사람이 본다\n```\n# not a heading\n```\n## Risk: It breaks');
    assert.deepEqual(
      x.ideas.map((y) => [y.kind, y.title]),
      [
        ['point', '이유: 사람이 본다'],
        ['worry', 'It breaks'],
      ],
    );
    assert.equal(
      ideaLine({ title: '**Files**', text: 'One is `enough`. More later.' }),
      'Files: One is enough.',
    );
    assert.deepEqual(ideasOf('').ideas, []);
    assert.deepEqual(piecesOf('Just this.').ideas, []);
  },
  async 'memos are yours alone: nothing an agent is told ever holds one'() {
    const m = R.get(R.make({ title: 'Memos' }).prep);
    R.memo({ prep: m.id, key: 'memo12345', text: 'SECRET before' });
    await R.say({ prep: m.id, text: 'How are game files usually structured?' });
    const t = m.turns[0];
    R.memo({ prep: m.id, text: 'SECRET beside', up: 'a' + t.id });
    R.memo({ prep: m.id, id: 'memo12345', text: 'SECRET changed' });
    R.place({
      prep: m.id,
      regions: { region03: { pos: [0, 0], size: [900, 500], name: 'R' } },
      into: { [t.id]: 'region03' },
      memos: { memo12345: { pos: [3, 4], region: 'region03' } },
    });
    assert.deepEqual([m.memos[0].pos, m.memos[0].region, m.memos[1].up], [[3, 4], 'region03', 'a' + t.id]);
    await R.say({ prep: m.id, from: t.id, text: 'go on' });
    await R.say({ prep: m.id, text: 'make a plan', region: 'region03', make: 'region' });
    A.take(m, { plan: m.plans[0].id });
    const everything = [
      fs.readFileSync(process.env.FAKE_LOG, 'utf8'),
      JSON.stringify(m.plans),
      JSON.stringify(m.notes),
      JSON.stringify(A.data.chats),
    ].join('');
    assert.doesNotMatch(everything, /SECRET/);
    R.cut({ prep: m.id, turn: t.id });
    assert.equal(m.memos.length, 2);
    assert.equal(m.memos[1].up, undefined); // your words stay when the answer goes
    R.memo({ prep: m.id, id: 'memo12345', drop: true });
    assert.equal(m.memos.length, 1);
    R.drop({ prep: m.id });
  },
  async 'an answer can be read while it is written, without its report'() {
    const m = R.get(R.make({ title: 'Live' }).prep);
    heard.length = 0;
    await R.say({ prep: m.id, text: 'how to sell tickets, take long' });
    const live = heard.filter((x) => x.type === 'prepDoing' && x.doing?.live).map((x) => x.doing.live);
    assert(live.length > 3);
    assert(live.at(-1).includes('## todo: Ask the hall'));
    assert(live.every((x) => !/```|gist/.test(x)));
    assert(live[0].length < live.at(-1).length);
    R.drop({ prep: m.id });
  },
  async 'Try again still works after a plan file was saved'() {
    const T = new Prep(new Agent(shop, () => {}), () => {});
    const dir = path.join(tmp, 'again-plans');
    fs.mkdirSync(dir);
    T.keepFiles(dir);
    fs.writeFileSync(path.join(dir, 'seen.txt'), 'x');
    await new Promise((r) => setTimeout(r, 500)); // the folder is watched
    assert.deepEqual(await T.again({ prep: 'none', turn: 'none' }), { empty: true });
    T.seeing?.close();
  },
  async 'a line’s part stays short'() {
    const m = R.get(R.make({ title: 'Long' }).prep);
    await R.say({ prep: m.id, text: 'How are game files usually structured?' });
    const t = m.turns[0];
    for (let i = 0; i < 20; i++)
      m.notes.push({
        id: 'x' + i,
        kind: i < 3 ? 'decision' : 'fact',
        text: 'n' + i,
        by: 'claude',
        line: t.id,
        turn: t.id,
        at: 1,
      });
    await R.say({ prep: m.id, from: t.id, text: 'go on' });
    const l = m.notes.filter((n) => n.line === t.id);
    assert.equal(l.length, 12);
    assert.equal(l.filter((n) => n.kind === 'decision').length, 3);
    R.drop({ prep: m.id });
  },
  async 'a new project is an empty folder with a sensible name'() {
    assert.deepEqual(desk.make({ name: 'my game', into: tmp }), {
      ok: true,
      path: path.join(tmp, 'my game'),
    });
    assert.equal(desk.make({ name: 'my game', into: tmp }).why, 'there');
    for (const n of ['', '..', 'a/b', 'a\\b', 'x:y', 'dot.'])
      assert.equal(desk.make({ name: n, into: tmp }).why, 'badname', n);
    assert.equal(desk.make({ name: 'x', into: path.join(tmp, 'no') }).why, 'nofolder');
  },
};
(async () => {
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
  A.flush();
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit();
})();
