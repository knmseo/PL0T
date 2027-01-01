/* Checks everything Codex does in PL0T, and switching between Claude and Codex, with stand-ins for both. macOS and Linux only. */
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const testDir = fileURLToPath(new URL('..', import.meta.url));
if (process.platform === 'win32') {
  console.log('skipped on Windows');
  process.exit(0);
}
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cx-')));
const bin = path.join(tmp, 'bin');
const root = path.join(tmp, 'shop');
const log = path.join(tmp, 'log');
const CH = path.join(tmp, 'codex');
fs.mkdirSync(bin);
fs.mkdirSync(CH);
fs.writeFileSync(log, '');
for (const [n, f] of [
  ['claude', 'fakes/claude.cjs'],
  ['codex', 'fakes/codex.cjs'],
]) {
  fs.copyFileSync(path.join(testDir, f), path.join(bin, n));
  fs.chmodSync(path.join(bin, n), 0o755);
}
fs.cpSync(path.join(testDir, 'sample'), root, { recursive: true });
Object.assign(process.env, {
  PATH: bin + path.delimiter + process.env.PATH,
  PL0T_HOME: path.join(tmp, 'home'),
  FAKE_LOG: log,
  CODEX_HOME: CH,
});
const git = (...a) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]);
git('init', '-q');
git('add', '-A');
git('commit', '-qm', 'start');
const { Agent } = await import('../../core/agent/agent.js');
const { accounts, signIn, installed } = await import('../../core/agent/accounts.js');
const { Prep } = await import('../../core/prep/prep.js');
const { Design } = await import('../../core/preview/design.js');
const { bare, argsFor } = await import('../../core/agent/codex.js');
const sent = [];
const A = new Agent(root, (m) => sent.push(m));
const runs = () =>
  fs
    .readFileSync(log, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
const last = () =>
  runs()
    .filter((x) => x.codex)
    .at(-1);
const lastC = () =>
  runs()
    .filter((x) => x.prompt)
    .at(-1);
const X = { engine: 'codex' };
const C = { engine: 'claude' };
A.design = new Design(root, A.dir, () => {});
const idle = async () => {
  for (let i = 0; i < 300 && A.live.size; i++) await new Promise((r) => setTimeout(r, 30));
  await new Promise((r) => setTimeout(r, 60));
};
let c;
const tests = {
  'commands are shown without the shell around them'() {
    assert.equal(bare(`/bin/zsh -lc 'npm test'`), 'npm test');
    assert.equal(bare(`bash -lc "rg \\"a b\\" src"`), 'rg "a b" src');
    assert.equal(
      bare('"C:\\\\WINDOWS\\\\powershell.exe" -NoProfile -Command \'Get-Content a.js\''),
      'Get-Content a.js',
    );
    assert.equal(bare('ls -la'), 'ls -la');
    const a = argsFor('/x', 'plan', { model: 'bad; rm', effort: 'high' });
    assert(!a.includes('-m'));
    assert(a.includes('model_reasoning_effort="high"'));
  },
  async 'plan: reads only, no internet, and gives the same kind of plan'() {
    await A.say({
      mode: 'plan',
      text: 'show the cart count',
      refs: [{ path: 'page.js' }],
      options: { ...X, cxModel: 'gpt-x', cxEffort: 'low', model: 'opus' },
    });
    c = A.data.chats[0];
    const r = last();
    assert.equal(r.sandbox, 'read-only');
    assert.equal(r.set.approval_policy, 'never');
    assert.equal(r.set.web_search, 'disabled');
    assert.equal(r.model, 'gpt-x');
    assert.equal(r.set.model_reasoning_effort, 'low');
    assert.match(r.how, /PLAN mode/);
    assert.match(r.asked, /@page\.js/);
    assert.equal(r.kind, 'start');
    assert.deepEqual(
      c.plan.steps.map((s) => s.title),
      ['Count the items', 'Show the count'],
    );
    const t = c.turns[0];
    assert.equal(t.engine, 'codex');
    assert.equal(t.report.asks.length, 1);
    assert.doesNotMatch(t.full, /Let me look|report/);
    assert.equal(c.codex, r.sid);
    assert.equal(c.session, null);
  },
  async 'code: changes files here only, without internet, and can be undone'() {
    const before = fs.readFileSync(path.join(root, 'page.js'), 'utf8');
    await A.say({ chat: c.id, mode: 'code', text: 'do it', options: X });
    const r = last();
    const t = c.turns.at(-1);
    assert.equal(r.kind, 'resume');
    assert.equal(r.session, c.codex);
    assert.equal(r.sandbox, 'workspace-write');
    assert.equal(r.set['sandbox_workspace_write.network_access'], false);
    assert.doesNotMatch(r.asked, /Said earlier/);
    assert.match(r.how, /no internet access/);
    assert.deepEqual(t.files.map((f) => f.path).sort(), ['extra.js', 'page.js']);
    assert.deepEqual(t.denied, [{ tool: 'Bash', command: 'npm install left-pad', net: true }]); // the failing test run isn't one of these
    await A.undoTurn(c.id, t.id);
    assert.equal(fs.readFileSync(path.join(root, 'page.js'), 'utf8'), before);
    await A.say({
      chat: c.id,
      mode: 'code',
      text: 'go on',
      allow: c.turns.findLast((t) => t.denied?.length).id,
      options: X,
    });
    const y = last();
    assert.equal(y.set['sandbox_workspace_write.network_access'], true);
    assert.match(y.how, /internet access, only to run[\s\S]*- npm install left-pad/);
    assert.equal(c.turns.at(-1).denied.length, 0);
  },
  async 'switching: the other one is told what it missed, once'() {
    await A.say({ chat: c.id, mode: 'plan', text: 'what about prices?', options: C });
    const q = lastC();
    assert.equal(q.resumed, null);
    assert.match(
      q.prompt,
      /Said earlier in this chat, before you joined:\n- The user: show the cart count[\s\S]*Files changed: [\s\S]*The plan \(the user[\s\S]*```plan\npl0t 1/,
    );
    assert.equal(c.turns.at(-1).engine, 'claude');
    await A.say({ chat: c.id, mode: 'plan', text: 'and names?', options: C });
    assert.doesNotMatch(lastC().prompt, /Said earlier/);
    await A.say({ chat: c.id, mode: 'plan', text: 'back to you', options: X });
    const r = last();
    assert.equal(r.kind, 'resume');
    assert.match(
      r.asked,
      /before you joined again:\n- The user: what about prices\?[\s\S]*- The user: and names\?/,
    );
    assert.doesNotMatch(r.asked, /show the cart count/);
    await A.say({ chat: c.id, mode: 'plan', text: 'fine', options: X });
    assert.doesNotMatch(last().asked, /Said earlier/);
    fs.rmSync(path.join(CH, 'sessions', c.codex));
    await A.say({ chat: c.id, mode: 'plan', text: 'still there?', options: X });
    const z = last();
    assert.equal(z.kind, 'start');
    assert.match(z.asked, /Said earlier in this chat/);
    assert.equal(c.turns.at(-1).error, null);
    assert.equal(c.codex, z.sid); // Codex had lost it
  },
  async 'the rules go along once, and come back when they are needed'() {
    const say = async (mode, text, more = {}) => {
      await A.say({ chat: k?.id, mode, text, options: X, ...more });
      k = A.data.chats[0];
      return last().how;
    };
    let k = null;
    const FULL = /You are in (PLAN|CODE) mode/;
    assert.match(await say('plan', 'one'), FULL);
    const short = await say('plan', 'two');
    assert.doesNotMatch(short, FULL);
    assert.match(short, /^Still PLAN mode/);
    assert(short.length < 160, String(short.length));
    assert.match(await say('code', 'three'), FULL);
    assert.match(await say('code', 'four'), /^Still CODE mode/);
    assert.match(
      await say('code', 'five', { allow: k.turns.findLast((t) => t.denied?.length)?.id }),
      /internet access, only to run/,
    );
    assert.match(await say('code', 'six'), /You have no internet access here/);
    assert.match(await say('code', 'seven'), /^Still CODE/);
    await say('code', 'forget the rules');
    assert.match(await say('code', 'eight'), FULL);
    let n = 0;
    for (let i = 0; i < 13; i++) if (FULL.test(await say('code', 'more ' + i))) n++;
    assert.equal(n, 1); // the 12th
    const p = A.data.posts.length;
    await A.post({ title: 'Q', text: '', refs: [], options: X });
    await idle();
    assert.equal(A.data.posts.length, p + 1);
    const q = A.data.posts[0];
    await A.reply({ post: q.id, parent: q.comments[0].id, text: 'and?', options: X });
    await idle();
    assert.match(last().how, /^Same rules as before/);
    assert(!FULL.test(last().how));
  },
  async 'building a plan step by step, stopping at the one that needs an install'() {
    c.plan.steps.forEach((s) => {
      s.done = false;
    });
    await A.build({ chat: c.id, until: c.plan.steps[1].id, options: X });
    assert(c.plan.steps.every((s) => s.done));
    assert.equal(c.paused, undefined);
    c.plan.steps[0].done = false;
    c.plan.steps[0].title = 'blocked thing';
    await A.build({ chat: c.id, until: c.plan.steps[0].id, options: X });
    assert.equal(c.paused, 'blocked');
  },
  async 'design and inquiries, with branches'() {
    await A.draw({ text: 'a checkout page', options: X });
    assert.equal(last().sandbox, 'read-only');
    assert.equal(A.design.data.screens[0].now, 'A1');
    await A.draw({
      chat: A.data.chats[0].id,
      screen: A.design.data.screens[0].id,
      version: 'A1',
      text: 'say the amount',
      options: X,
    });
    assert.equal(A.design.data.screens[0].now, 'A2');
    const { post } = await A.post({ title: 'How does it draw?', text: '', refs: [], options: X });
    await idle();
    const p = A.data.posts.find((x) => x.id === post);
    const one = p.comments[0];
    assert.match(one.text, /draws itself/);
    assert.equal(one.engine, 'codex');
    await A.reply({ post, parent: one.id, text: 'why?', options: X });
    await idle();
    let r = last();
    assert.equal(r.kind, 'fork');
    assert.equal(r.session, one.session);
    assert.equal(r.asked, 'why?');
    assert.notEqual(p.comments.at(-1).session, one.session);
    process.env.OLD_CODEX = '1';
    await A.reply({ post, parent: one.id, text: 'and how?', options: X });
    await idle();
    delete process.env.OLD_CODEX;
    r = last();
    assert.equal(r.kind, 'start');
    assert.match(
      r.asked,
      /The post: How does it draw\?[\s\S]*An earlier answer: The page draws[\s\S]*and how\?/,
    );
    assert(!p.comments.at(-1).error);
    await A.reply({ post, parent: one.id, text: 'Claude?', options: C });
    await idle();
    assert.match(lastC().prompt, /The post: How does it draw\?/);
  },
  async 'Prep: looks things up, sees no files, and both know the same plan'() {
    const S = new Prep(A, () => {});
    const m = S.make({ title: 'Game' });
    const p = S.get(m.prep);
    const go = (text, options) => S.say({ prep: p.id, from: p.turns.at(-1)?.id || null, text, options });
    await go('make a plan', X);
    let r = last();
    assert.equal(r.set['features.shell_tool'], false);
    assert.equal(r.set.web_search, 'live');
    assert.equal(p.plans[0].log[0].by, 'codex');
    assert.equal(JSON.stringify(S.view(p).turns).includes('session'), false);
    await go('and sounds?', C);
    const q = lastC();
    assert.equal(q.resumed, null);
    assert.match(
      q.prompt,
      /THE PLAN NOW \(version 1\)[\s\S]*SAID EARLIER IN THIS CONVERSATION:\n- The user asked: make a plan/,
    );
    assert.doesNotMatch(q.prompt, /and sounds\?[\s\S]*and sounds\?/);
    await go('music?', X);
    r = last();
    assert.equal(r.kind, 'fork');
    assert.equal(r.session, p.turns[0].session);
    assert.match(r.asked, /SAID EARLIER IN THIS CONVERSATION:\n- The user asked: and sounds\?/);
    assert.doesNotMatch(r.asked, /make a plan/);
    p.turns.at(-1).session = 'gone-401-login'; // a name that looks like trouble with signing in
    await go('hello?', X);
    r = last();
    assert.equal(r.kind, 'start');
    assert.match(r.asked, /THE PLAN NOW[\s\S]*make a plan[\s\S]*hello\?$/);
    clearTimeout(S.timer);
  },
  async 'the models come from the list Codex keeps, without the hidden ones'() {
    const { models } = await import('../../core/agent/codex.js');
    const f = path.join(CH, 'models_cache.json');
    assert.deepEqual(models(), []);
    fs.writeFileSync(
      f,
      JSON.stringify({
        models: [
          { slug: 'gpt-6-sol', display_name: 'GPT-6-Sol', visibility: 'list' },
          { slug: 'secret', visibility: 'hide' },
          { slug: '-c evil', visibility: 'list' },
        ],
      }),
    );
    assert.deepEqual(models(), [['gpt-6-sol', 'GPT-6-Sol']]);
    assert.deepEqual((await accounts(root)).codex.models, [['gpt-6-sol', 'GPT-6-Sol']]);
    fs.writeFileSync(f, 'half');
    assert.deepEqual(models(), []);
    fs.rmSync(f);
    await A.say({ mode: 'plan', text: 'one', options: { ...X, cxModel: 'gpt-6-sol' } });
    assert.equal(A.data.chats[0].turns[0].tokens.model, 'gpt-6-sol');
  },
  async 'tokens: each answer shows its own, though Codex counts the whole conversation'() {
    await A.say({ mode: 'plan', text: 'one', options: X });
    const c = A.data.chats[0];
    await A.say({ chat: c.id, mode: 'plan', text: 'two', options: X });
    await A.say({ chat: c.id, mode: 'plan', text: 'three', options: X });
    for (const t of c.turns) assert.deepEqual(t.tokens, { fresh: 600, again: 400, out: 50 });
    const { post } = await A.post({ title: 'why', options: X });
    await idle();
    const p = A.data.posts.find((x) => x.id === post);
    await A.reply({ post, parent: p.comments[0].id, text: 'and', options: X });
    await idle();
    for (const x of p.comments.filter((y) => y.by === 'claude'))
      assert.deepEqual(x.tokens, { fresh: 600, again: 400, out: 50 });
  },
  async 'signed out, out of usage, stopped, and not installed are told apart'() {
    fs.writeFileSync(path.join(CH, 'signed-out'), '');
    await A.say({ mode: 'plan', text: 'x', options: X });
    let t = A.data.chats[0].turns[0];
    assert.equal(t.error, 'signin');
    assert.equal((await accounts(root)).codex.signedIn, false);
    fs.rmSync(path.join(CH, 'signed-out'));
    const a = (await accounts(root)).codex;
    assert.deepEqual([a.installed, a.version, a.signedIn, a.plan], [true, '0.150.0', true, 'ChatGPT']);
    fs.writeFileSync(path.join(CH, 'key'), '');
    assert.doesNotMatch(JSON.stringify((await accounts(root)).codex), /sk-/);
    await A.say({ mode: 'plan', text: 'usage limit', options: X });
    t = A.data.chats[0].turns[0];
    assert.equal(t.error, 'failed');
    assert.match(t.detail, /Try again at 5:00/);
    A.say({ mode: 'plan', text: 'slow', options: X });
    await new Promise((r) => setTimeout(r, 500));
    A.stopAll();
    await idle();
    assert.equal(A.data.chats[0].turns[0].error, 'stopped');
    const heard = [];
    assert.equal(
      signIn('codex', (m) => heard.push(m.signin)),
      true,
    );
    await new Promise((r) => setTimeout(r, 1300));
    assert.equal(heard[0].url, 'https://auth.openai.com/oauth/authorize?x=1');
    assert.equal(heard.at(-1).ok, true);
    assert.deepEqual(installed(), { claude: true, codex: true });
    fs.renameSync(path.join(bin, 'codex'), path.join(bin, 'x'));
    await A.say({ mode: 'plan', text: 'x', options: X });
    assert.equal(A.data.chats[0].turns[0].error, 'missing');
    assert.equal(installed().codex, false);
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
  A.design.close();
  clearTimeout(A.timer);
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
})();
