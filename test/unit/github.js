/* Checks pull requests, issues, forks and downloads against a stand-in for GitHub (test/fakes/gh.cjs). */
import { install } from '../fakes/install.js';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const testDir = fileURLToPath(new URL('..', import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ph-'));
const hub = path.join(tmp, 'hub');
const bin = path.join(tmp, 'bin');
const root = path.join(tmp, 'shop');
fs.mkdirSync(bin);
fs.mkdirSync(path.join(hub, 'boss'), { recursive: true });
fs.mkdirSync(path.join(hub, 'hans'));
install('gh', bin);
Object.assign(process.env, {
  PATH: bin + path.delimiter + process.env.PATH,
  FAKE_HUB: hub,
  PL0T_HOME: path.join(tmp, 'home'),
  GIT_CONFIG_GLOBAL: path.join(tmp, 'config'),
  GIT_CONFIG_NOSYSTEM: '1',
});
fs.writeFileSync(
  process.env.GIT_CONFIG_GLOBAL,
  `[user]\nname=Hans\nemail=h@x.y\n[init]\ndefaultBranch=main\n[url "${hub.replaceAll(path.sep, '/')}/"]\ninsteadOf=https://github.com/\n`,
);
const sh = (dir, ...a) =>
  execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (f, t) => fs.writeFileSync(path.join(root, f), t);
const DB = path.join(hub, 'db.json');
const db = () => JSON.parse(fs.readFileSync(DB, 'utf8'));
const set = (f) => {
  const d = db();
  f(d);
  fs.writeFileSync(DB, JSON.stringify(d));
};
fs.writeFileSync(
  DB,
  JSON.stringify({
    me: 'hans',
    id: 100,
    n: 0,
    repos: [],
    prs: [],
    issues: [],
    people: ['hans', 'boss', 'mina'],
  }),
);
fs.cpSync(path.join(testDir, 'sample'), root, { recursive: true });
sh(tmp, 'init', '-q', root);
sh(root, 'add', '-A');
sh(root, 'commit', '-qm', 'start');
const { Agent } = await import('../../core/agent/agent.js');
const { Git } = await import('../../core/git/git.js');
const { Hub } = await import('../../core/git/github.js');
const { download, repos } = await import('../../core/git/download.js');
const { repoOf } = await import('../../core/git/gh.js');
const A = new Agent(root, () => {});
const G = new Git(root, A, () => {});
let H = new Hub(G, () => {});
const ok = async (op, b) => {
  const r = await H.act({ op, ...b });
  assert(r.ok, op + ': ' + JSON.stringify(r));
  return r;
};
const why = async (op, b) => (await H.act({ op, ...b })).why;
const git = async (op, b) => {
  const r = await G.act({ op, ...b });
  assert(r.ok, op + ': ' + JSON.stringify(r));
  return r;
};
const tests = {
  async 'GitHub addresses are recognised, look-alikes are not'() {
    assert.equal(repoOf('https://github.com/a/b.git'), 'a/b');
    assert.equal(repoOf('git@github.com:a/b-c.git'), 'a/b-c');
    assert.equal(repoOf('https://x:y@github.com/a/b'), 'a/b');
    assert.equal(repoOf('https://notgithub.com/a/b'), null);
    assert.equal(repoOf('https://github.com.evil.io/a/b'), null);
  },
  async 'signed out, no remote, then put a project on GitHub as private'() {
    fs.writeFileSync(path.join(hub, 'signed-out'), '');
    assert.equal((await H.state()).why, 'signedout');
    fs.rmSync(path.join(hub, 'signed-out'));
    const s = await H.state();
    assert(s.none && s.me === 'hans');
    assert.equal(await why('publish', { name: '../x' }), 'badname');
    await ok('publish', { name: 'my shop' });
    assert.equal(db().repos[0].private, true);
    assert.equal(sh(path.join(hub, 'hans/my-shop.git'), 'log', '--format=%s', 'main'), 'start');
    const t = await H.state();
    assert(t.canMerge && t.canPush && !t.mine.fork);
    assert.deepEqual(t.base.methods, ['merge', 'squash']);
  },
  async 'a new pull request starts from the plan'() {
    assert((await H.draft()).onMain);
    assert.equal(await why('create', { title: 'x' }), 'onmain');
    await git('branch', { name: 'feature/count' });
    assert((await H.draft()).nothing);
    write('page.js', fs.readFileSync(path.join(root, 'page.js'), 'utf8') + '// count\n');
    A.data.chats.push({
      id: 'c',
      issue: { n: 7 },
      plan: { goal: 'Show how many items are in the cart', steps: [] },
      turns: [
        {
          id: 't',
          mode: 'code',
          at: Date.now(),
          took: 5000,
          step: { n: 1, of: 1 },
          text: 'Build step 1: Count',
          files: [{ path: 'page.js' }],
        },
      ],
    });
    await git('commit', { message: 'Count the items', all: true });
    const d = await H.draft();
    assert.equal(d.title, 'Show how many items are in the cart');
    assert.equal(d.body, '- Count the items\n\nCloses #7');
    assert(d.unpushed && d.head === 'feature/count');
    const { n } = await ok('create', d);
    assert.equal(await why('create', d), 'prexists');
    const p = await H.pr(n);
    assert.equal(p.title, d.title);
    assert.equal(p.same, true);
    assert.deepEqual(
      p.files.map((f) => [f.path, f.how, f.add]),
      [['page.js', 'M', 1]],
    );
    assert.equal((await H.prs('open')).here, n);
  },
  async 'talk, line comments, replies and a review by a teammate'() {
    let p = await H.pr(1);
    await ok('comment', { n: 1, body: 'Ready "to" go\n$(rm)' });
    assert.equal(await why('comment', { n: 1, body: ' ' }), 'nomessage');
    const h = p.files[0].hunks[0];
    const line = h.b + h.lines.filter((l) => l[0] !== '-').length - 1;
    await ok('note', { n: 1, path: 'page.js', line, side: 'RIGHT', body: 'Why?', sha: p.sha });
    p = await H.pr(1);
    await ok('answer', { n: 1, id: p.notes[0].id, body: 'Because' });
    assert.equal(await why('review', { n: 1, how: 'approve', sha: p.sha }), 'own');
    set((d) => {
      d.me = 'boss';
    });
    H = new Hub(G, () => {});
    assert.equal(await why('review', { n: 1, how: 'changes', body: '' }), 'nomessage');
    await ok('review', { n: 1, how: 'changes', body: 'Fix it', sha: p.sha });
    await ok('review', { n: 1, how: 'approve', body: '', sha: p.sha });
    p = await H.pr(1);
    assert.deepEqual([p.yes, p.no], [['boss'], []]);
    assert.deepEqual(
      p.talk.map((x) => x.kind),
      ['comment', 'changes', 'approved'],
    );
    assert.equal(p.talk[0].body, 'Ready "to" go\n$(rm)');
    assert.deepEqual(
      p.notes.map((x) => !!x.to),
      [false, true],
    );
  },
  async 'only the owner of the main repository merges'() {
    set((d) => {
      d.repos[0].perm = { admin: false, maintain: false, push: true };
    });
    H = new Hub(G, () => {});
    let p = await H.pr(1);
    assert.equal(await why('merge', { n: 1, how: 'squash', sha: p.sha }), 'notowner');
    assert.equal(db().prs[0].state, 'open');
    set((d) => {
      d.repos[0].perm = { admin: true, push: true };
      d.me = 'hans';
    });
    H = new Hub(G, () => {});
    assert.equal(await why('merge', { n: 1, how: 'rebase', sha: p.sha }), 'bad');
    assert.equal(await why('merge', { n: 1, how: 'squash', sha: 'a'.repeat(40) }), 'stalepr');
    const r = await ok('merge', { n: 1, how: 'squash', sha: p.sha, drop: true });
    assert(r.dropped);
    p = await H.pr(1);
    assert.equal(p.state, 'merged');
    await git('switch', { name: 'main' });
    await git('pull');
    assert.match(fs.readFileSync(path.join(root, 'page.js'), 'utf8'), /count/);
    assert(!(await G.state()).away.some((b) => /count/.test(b.name)));
  },
  async 'checks, conflicts and a changed pull request are seen'() {
    set((d) => {
      d.checks = [
        { name: 'test', status: 'completed', conclusion: 'failure' },
        { name: 'lint', status: 'in_progress' },
      ];
    });
    await git('branch', { name: 'clash' });
    write('look.css', 'a{}\n');
    await git('commit', { message: 'a', all: true });
    const { n } = await ok('create', { title: 'Clash', body: '' });
    await git('switch', { name: 'main' });
    write('look.css', 'b{}\n');
    await git('commit', { message: 'b', all: true });
    await git('push');
    const p = await H.pr(n);
    assert.equal(p.mergeable, false);
    assert.deepEqual(
      p.checks.map((c) => c.state),
      ['bad', 'wait'],
    );
    assert.equal(await why('merge', { n, how: 'merge', sha: p.sha }), 'cantmerge');
    await ok('open', { n, kind: 'pr', open: false });
    assert.equal((await H.prs('closed')).rows[0].state, 'closed');
  },
  async 'issues: write, take, close, and pull requests stay out of the list'() {
    const { n } = await ok('newIssue', { title: 'Total is wrong', body: 'Items without a price' });
    await ok('comment', { n, body: 'Same here' });
    await ok('take', { n });
    let i = await H.issue(n);
    assert.deepEqual([i.title, i.talk.length, i.who2], ['Total is wrong', 1, ['hans']]);
    assert.deepEqual(
      (await H.issues('open')).rows.map((x) => x.n),
      [n],
    );
    await ok('edit', { n, kind: 'issue', title: 'Total ignores items', body: 'x' });
    await ok('open', { n, kind: 'issue', open: false });
    i = await H.issue(n);
    assert.deepEqual([i.title, i.state], ['Total ignores items', 'closed']);
  },
  async 'someone else’s project: fork it, then ask to merge from the fork'() {
    execFileSync('git', [
      'clone',
      '-q',
      '--bare',
      path.join(hub, 'hans/my-shop.git'),
      path.join(hub, 'boss/toys.git'),
    ]);
    set((d) => {
      d.repos.push({ repo: 'boss/toys', perm: { push: false, pull: true } });
      d.checks = [];
    });
    const news = [];
    const r = await download({ from: 'https://github.com/boss/toys/tree/main', to: tmp }, (m) =>
      news.push(m),
    );
    assert(r.ok, JSON.stringify(r));
    assert.equal((await download({ from: 'boss/toys', to: tmp }, () => {})).why, 'there');
    for (const bad of ['--upload-pack=x', 'file:///etc', 'ext::sh -c x', ''])
      assert.equal((await download({ from: bad, to: tmp }, () => {})).why, 'badurl', bad);
    const g = new Git(r.path, A, () => {});
    const h = new Hub(g, () => {});
    assert.equal((await h.state()).canPush, false);
    assert((await g.act({ op: 'branch', name: 'fix' })).ok);
    fs.writeFileSync(path.join(r.path, 'fix.js'), 'fix\n');
    assert((await g.act({ op: 'commit', message: 'Fix', all: true })).ok);
    assert.equal((await h.act({ op: 'create', title: 'Fix' })).why, 'mustfork');
    assert.equal((await h.act({ op: 'fork' })).repo, 'hans/toys');
    assert.deepEqual(sh(r.path, 'remote').split('\n'), ['origin', 'upstream']);
    const s = await h.state();
    assert(s.mine.fork && s.mine.push && !s.canMerge && s.base.repo === 'boss/toys');
    const d = await h.draft();
    assert.equal(d.title, 'Fix');
    const c = await h.act({ op: 'create', ...d });
    assert(c.ok, JSON.stringify(c));
    assert.equal(
      JSON.parse(
        fs
          .readFileSync(path.join(hub, 'log'), 'utf8')
          .trim()
          .split('\n')
          .filter((l) => /"POST".*pulls"/.test(l))
          .pop(),
      ).body.head,
      'hans:fix',
    );
    const p = await h.pr(c.n);
    assert(!p.same && p.from === 'hans/toys');
    assert.equal((await h.act({ op: 'merge', n: c.n, how: 'merge', sha: p.sha })).why, 'notowner');
    assert.equal((await h.act({ op: 'fork' })).why, 'forked');
    assert((await h.act({ op: 'syncFork' })).ok);
  },
  async 'try a pull request on this computer, from a branch or from a fork'() {
    execFileSync('git', ['clone', '-q', path.join(hub, 'boss/toys.git'), path.join(tmp, 'boss')]);
    sh(path.join(tmp, 'boss'), 'remote', 'set-url', 'origin', 'https://github.com/boss/toys.git');
    set((d) => {
      d.me = 'boss';
      d.repos.find((x) => x.repo === 'boss/toys').perm = { admin: true, push: true };
    });
    const g = new Git(path.join(tmp, 'boss'), A, () => {});
    const h = new Hub(g, () => {});
    const n = db().prs.at(-1).n;
    const r = await h.act({ op: 'checkout', n });
    assert(r.ok, JSON.stringify(r));
    assert.equal(sh(path.join(tmp, 'boss'), 'branch', '--show-current'), 'pr-' + n);
    assert(fs.existsSync(path.join(tmp, 'boss', 'fix.js')));
    assert((await h.act({ op: 'checkout', n })).ok, 'twice is fine');
    const p = await h.pr(n);
    assert((await h.act({ op: 'merge', n, how: 'merge', sha: p.sha, drop: true })).ok);
  },
  async 'your projects can be listed for download'() {
    const r = await repos();
    assert(r.rows.some((x) => x.repo === 'boss/toys'));
  },
};
(async () => {
  let bad = 0;
  for (const [n, f] of Object.entries(tests))
    try {
      await f();
      console.log('ok   ' + n);
    } catch (e) {
      bad++;
      console.log('FAIL ' + n + '\n' + e.stack.split('\n').slice(0, 14).join('\n'));
    }
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
})();
