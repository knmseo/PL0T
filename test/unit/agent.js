/* Checks the Claude Code runner, undo and inquiries with a stand-in for Claude Code. */
import { install } from '../fakes/install.js';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const testDir = fileURLToPath(new URL('..', import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-'));
const bin = path.join(tmp, 'bin');
const root = path.join(tmp, 'shop');
const log = path.join(tmp, 'log');
fs.mkdirSync(bin);
install('claude', bin);
fs.cpSync(path.join(testDir, 'sample'), root, { recursive: true });
process.env.PATH = bin + path.delimiter + process.env.PATH;
process.env.PL0T_HOME = path.join(tmp, 'home');
process.env.FAKE_LOG = log;
const git = (...a) =>
  execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
git('init', '-q');
git('add', '-A');
git('commit', '-qm', 'start');
fs.writeFileSync(path.join(root, 'look.css'), 'body{}/* mine */');
git('add', 'look.css');
const { Agent } = await import('../../core/agent/agent.js');
const { split, tidy } = await import('../../core/agent/reply.js');
const sent = [];
const A = new Agent(root, (m) => sent.push(m));
const runs = () =>
  fs
    .readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
const idle = async () => {
  for (let i = 0; i < 200 && A.live.size; i++) await new Promise((r) => setTimeout(r, 30));
  await new Promise((r) => setTimeout(r, 60));
};
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const tests = {
  async 'plan mode can only read, and gives steps with files'() {
    await A.say({
      mode: 'plan',
      text: 'show the cart count',
      refs: [{ path: 'page.js', fn: 'draw', line: 4 }],
    });
    const c = A.data.chats[0];
    const r = runs();
    assert.equal(r[0].args[r[0].args.indexOf('--tools') + 1], 'Read,Grep,Glob');
    assert.match(r[1].prompt, /@page\.js \(draw, line 4\)/);
    assert.deepEqual(
      c.plan.steps.map((s) => s.title),
      ['Count the items', 'Show the count'],
    );
    assert.equal(c.turns[0].report.asks[0].options[1].changes[0], 'index.html');
    assert(!c.turns[0].full.includes('report'));
  },
  async 'code mode continues the same conversation, marks steps and flags files outside the plan'() {
    const c = A.data.chats[0];
    await A.say({ chat: c.id, mode: 'code', text: 'do step 1' });
    const r = runs().at(-1);
    const t = c.turns[1];
    assert.equal(r.resumed, c.session);
    assert.doesNotMatch(r.prompt, /```plan/);
    assert.equal(r.prompt, 'do step 1');
    assert(c.plan.steps[0].done && !c.plan.steps[1].done);
    assert.deepEqual(
      t.files.map((f) => [f.path, f.how, !!f.off]),
      [
        ['extra.js', 'new', true],
        ['page.js', 'changed', false],
      ],
    );
    assert.equal(t.denied[0].command, 'npm install left-pad');
    const a = runs().at(-2).args;
    assert(a.includes('Bash(git push *)') && a.indexOf('Bash(git push *)') > a.indexOf('--disallowedTools'));
  },
  async 'git is read again once it is known which files a turn changed'() {
    const at = sent.findLastIndex(
      (m) => m.type === 'chat' && m.chat.turns.at(-1)?.mode === 'code' && m.chat.turns.at(-1).files?.length,
    );
    assert(at >= 0);
    assert.equal(sent[at + 1].type, 'git');
  },
  async 'the snapshot leaves your staged files alone'() {
    assert.match(git('diff', '--cached', '--name-only'), /^look\.css\n$/);
  },
  async 'undo puts the turn back, and keeps files you changed since'() {
    const c = A.data.chats[0];
    const t = c.turns[1];
    fs.appendFileSync(path.join(root, 'extra.js'), '// mine\n');
    const r = await A.undoTurn(c.id, t.id);
    assert.deepEqual(r, { done: ['page.js'], kept: ['extra.js'] });
    assert(!read('page.js').includes('edited'));
    assert.match(read('extra.js'), /mine/);
    assert.match(read('look.css'), /mine/);
  },
  async 'Allow says yes to exactly the commands you saw, also joined ones'() {
    const c = A.data.chats[0];
    await A.say({ chat: c.id, mode: 'code', text: 'go on', allow: c.turns[1].id });
    assert.equal(c.turns[2].denied.length, 0);
    const a = runs().at(-2).args;
    assert(a.includes('--settings') && !a.some((x) => /left-pad/.test(x)) && a.includes('Bash(git push *)'));
    const hook = (tool, command) =>
      execFileSync(
        process.execPath,
        [path.join(testDir, '../core/agent/allow.js'), path.join(A.dir, 'allowed.json')],
        { input: JSON.stringify({ tool_name: tool, tool_input: { command } }), encoding: 'utf8' },
      );
    assert.match(hook('Bash', 'npm install left-pad'), /"allow"/);
    for (const [t, x] of [
      ['Bash', 'npm install left-pad2'],
      ['Bash', 'npm install left-pad; rm -rf /'],
      ['PowerShell', 'npm install left-pad'],
      ['Bash', undefined],
    ])
      assert.equal(hook(t, x), '', x);
    assert.equal(
      execFileSync(process.execPath, [path.join(testDir, '../core/agent/allow.js'), 'nowhere'], {
        input: 'not json',
        encoding: 'utf8',
      }),
      '',
    );
    const other = path.join(tmp, 'other shop');
    fs.cpSync(path.join(testDir, 'sample'), other, { recursive: true });
    const B = new Agent(other, () => {});
    await B.say({ mode: 'code', text: 'joined' });
    const d = B.data.chats[0];
    const t = d.turns[0];
    assert.equal(t.denied[0].command, 'which psql node; ls 2>/dev/null | tail -1');
    await B.say({ chat: d.id, mode: 'code', text: 'yes, joined', allow: t.id });
    assert.equal(d.turns[1].denied.length, 0);
    await B.say({ chat: d.id, mode: 'code', text: 'joined again' });
    assert.equal(d.turns[2].denied.length, 1);
    assert(!runs().at(-2).args.includes('--settings'));
    await B.say({ chat: d.id, mode: 'code', text: 'joined', allow: ['Bash(rm -rf /)'] });
    assert(!runs().at(-2).args.includes('--settings'));
    clearTimeout(B.timer);
  },
  async 'a plan is built one run per step, up to the step you chose'() {
    await A.say({ mode: 'plan', text: 'another plan' });
    const c = A.data.chats[0];
    const add = (title) => ({
      id: title.replace(/\W/g, ''),
      title,
      files: ['page.js', 'extra.js'],
      done: false,
    });
    assert.equal(A.data.chats.filter((x) => x.plan).length, 2);
    A.setPlan(c.id, { goal: 'Many steps', steps: ['One', 'Two', 'Three', 'Four tricky', 'Five'].map(add) });
    const before = c.turns.length;
    assert.deepEqual(await A.build({ chat: c.id, until: 'Three' }), { chat: c.id, why: null });
    assert.deepEqual(
      c.plan.steps.map((s) => s.done),
      [true, true, true, false, false],
    );
    assert.deepEqual(
      c.turns.slice(before).map((t) => [t.step.n, t.step.of]),
      [
        [1, 3],
        [2, 3],
        [3, 3],
      ],
    );
    assert(c.turns.slice(before).every((t) => t.undo));
    assert.equal((await A.build({ chat: c.id, until: 'Five' })).why, 'asks');
    assert.deepEqual(
      c.plan.steps.map((s) => s.done),
      [true, true, true, true, false],
    );
    assert.equal(c.building, undefined);
    A.setPlan(c.id, { goal: 'x', steps: [add('One unsure'), add('Two blocked')] });
    assert.equal((await A.build({ chat: c.id, until: 'Twoblocked' })).why, 'unsure');
    c.plan.steps[0].done = true;
    assert.equal((await A.build({ chat: c.id, until: 'Twoblocked' })).why, 'blocked');
  },
  async 'stopping ends the whole build, and nothing else can start meanwhile'() {
    const c = A.data.chats[0];
    A.setPlan(c.id, {
      goal: 'x',
      steps: ['slow one', 'two'].map((t) => ({ id: t.slice(0, 3), title: t, files: [] })),
    });
    const go = A.build({ chat: c.id, until: 'two' });
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual(await A.say({ mode: 'code', text: 'x' }), { busy: true });
    assert.deepEqual(await A.build({ chat: c.id, until: 'two' }), { busy: true });
    A.stop(c.turns.at(-1).id);
    await go;
    assert.equal(c.turns.at(-1).error, 'stopped');
    assert(!c.plan.steps[1].done && !c.building);
  },
  async 'changing a plan keeps finished steps'() {
    const c = A.data.chats[0];
    A.setPlan(c.id, {
      goal: 'x',
      steps: [
        { id: 'k1', title: 'Count the items', files: [], done: true },
        { id: 'k2', title: 'Something finished', files: [], done: true },
        { id: 'k3', title: 'Old idea', files: [], done: false },
      ],
    });
    await A.say({ chat: c.id, mode: 'plan', text: 'change it, whole plan' });
    assert.deepEqual(
      c.plan.steps.map((s) => [s.title, s.done]),
      [
        ['Something finished', true],
        ['Count the items', true],
        ['Style the count', false],
      ],
    );
  },
  async 'an inquiry is answered, and each reply branch forks from its own parent'() {
    const { post } = await A.post({ title: 'How is the page drawn?', refs: [{ path: 'page.js' }] });
    await idle();
    const p = A.data.posts.find((x) => x.id === post);
    const a1 = p.comments[0];
    assert.match(a1.text, /page\.js/);
    await A.reply({ post, parent: a1.id, text: 'And the total?' });
    await A.reply({ post, parent: a1.id, text: 'What is Store?' });
    await idle();
    const kids = p.comments.filter((x) => x.parent === a1.id);
    assert.equal(kids.length, 2);
    for (const k of kids)
      assert.equal(p.comments.filter((x) => x.parent === k.id && x.by === 'claude').length, 1);
    const last = runs()
      .filter((r) => r.prompt)
      .slice(-2);
    assert(last.every((r) => r.resumed === a1.session));
    assert.equal(new Set(p.comments.filter((x) => x.by === 'claude').map((x) => x.session)).size, 3);
  },
  async 'a new inquiry gets the plan, and a reply only hears what changed'() {
    const said = () =>
      runs()
        .filter((r) => r.prompt)
        .at(-1).prompt;
    const c = A.data.chats.find((x) => x.plan);
    c.plan.steps = [
      { id: 'q1', title: 'Paint it', files: ['look.css'], blocks: [], done: true },
      { id: 'q2', title: 'Hang the sign', files: ['page.js'], blocks: [], done: false },
    ];
    const { post } = await A.post({
      title: 'What does Store keep?',
      refs: [{ path: 'page.js' }],
      chat: c.id,
    });
    await idle();
    const p = A.data.posts.find((x) => x.id === post);
    const a1 = p.comments[0];
    const first = said();
    assert.match(first, /1 of 2 steps built\. Not built yet, next: Hang the sign \(page\.js\)/);
    assert(first.trimEnd().endsWith('What does Store keep?'));
    await A.reply({ post, parent: a1.id, text: 'And why?', chat: c.id });
    await idle();
    assert.doesNotMatch(said(), /THE PLAN/);
    c.plan.steps[1].done = true;
    await A.reply({ post, parent: a1.id, text: 'And now?', chat: c.id });
    await idle();
    assert.match(said(), /WORKING ON NOW[\s\S]*All 2 steps are built/);
    await A.post({ title: 'Plain', chat: c.id });
    await idle();
    assert.match(said(), /^THE PLAN[\s\S]*Plain\s*$/);
    assert.deepEqual(a1.tokens, { fresh: 1200, again: 8000, out: 300 });
    assert.deepEqual(A.data.chats[0].turns[0].tokens, a1.tokens);
  },
  async 'the exact model is asked for, and the one that answered is remembered'() {
    const ask = async (model) => {
      const { post } = await A.post({ title: 'Which', options: { model } });
      await idle();
      return [
        runs()
          .filter((r) => r.args)
          .at(-1).args,
        A.data.posts.find((x) => x.id === post).comments[0].tokens.model,
      ];
    };
    let [a, m] = await ask('claude-opus-5-5');
    assert.equal(a[a.indexOf('--model') + 1], 'claude-opus-5-5');
    assert.equal(m, 'claude-opus-5-5');
    [a, m] = await ask('opus');
    assert.equal(m, 'claude-opus-5-6');
    [a, m] = await ask('--dangerously-skip-permissions');
    assert(!a.includes('--model') && !a.includes('--dangerously-skip-permissions'));
    assert.equal(m, undefined);
    [a] = await ask('opus[1m]');
    assert(a.includes('opus[1m]'));
  },
  async 'signed out, crashed and stopped are told apart'() {
    await A.say({ mode: 'plan', text: 'signed out' });
    assert.equal(A.data.chats[0].turns[0].error, 'signin');
    await A.say({ mode: 'plan', text: 'crash' });
    assert.equal(A.data.chats[0].turns[0].error, 'failed');
    assert.match(A.data.chats[0].turns[0].detail, /something broke/);
    const go = A.say({ mode: 'plan', text: 'slow' });
    await new Promise((r) => setTimeout(r, 400));
    assert.deepEqual(await A.say({ mode: 'code', text: 'x' }), { busy: true });
    A.stop(A.data.chats[0].turns[0].id);
    await go;
    assert.equal(A.data.chats[0].turns[0].error, 'stopped');
  },
  async 'stopping right after sending counts, before there is a program to stop'() {
    const before = runs().length;
    const go = A.say({ mode: 'code', text: 'slow start' });
    const turn = () => A.data.chats[0].turns.at(-1);
    while (!turn()?.running || turn().text !== 'slow start') await new Promise((r) => setImmediate(r));
    assert.equal(A.live.size, 0); // still saving the project for undo
    A.stop(turn().id);
    await go;
    assert.equal(turn().error, 'stopped');
    assert.equal(runs().length, before); // it never started
    assert.equal(A.halted.size, 0);
  },
  async 'an answer in the older shape still gives a plan'() {
    await A.say({ mode: 'plan', text: 'the old way' });
    const c = A.data.chats[0];
    assert.deepEqual(
      c.plan.steps.map((s) => [s.title, s.files]),
      [
        ['Count the items', ['lib/store.js']],
        ['Style the count', ['look.css']],
      ],
    );
  },
  async 'everything is still there after a restart'() {
    A.flush();
    const B = new Agent(root, () => {});
    assert.equal(B.data.posts.length, A.data.posts.length);
    assert.equal(B.data.chats.length, A.data.chats.length);
    if (process.platform !== 'win32') assert.equal(fs.statSync(B.file).mode & 0o777, 0o600);
  },
  async 'a reply without a proper report is shown as it is'() {
    assert.deepEqual(split('hello\n```report\n{bad\n```'), {
      text: 'hello\n```report\n{bad\n```',
      report: null,
    });
    assert.equal(
      tidy({ steps: 'no', asks: [{ question: 'q', options: ['a'] }] }).asks[0].options[0].label,
      'a',
    );
  },
};
(async () => {
  let bad = 0;
  for (const [n, t] of Object.entries(tests))
    try {
      await t();
      console.log('ok   ' + n);
    } catch (e) {
      bad++;
      console.log('FAIL ' + n + '\n     ' + (e.stack || e).split('\n').slice(0, 14).join('\n     '));
    }
  A.stopAll();
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
})();
