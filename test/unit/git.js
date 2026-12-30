/* Checks the Git panel's engine on real repositories, with a real remote and a teammate. */
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { execFileSync } from 'child_process';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-'));
const root = path.join(tmp, 'my shop');
const hub = path.join(tmp, 'hub.git');
const mate = path.join(tmp, 'mate');
Object.assign(process.env, {
  PL0T_HOME: path.join(tmp, 'home'),
  GIT_CONFIG_GLOBAL: path.join(tmp, 'config'),
  GIT_CONFIG_NOSYSTEM: '1',
});
fs.writeFileSync(
  process.env.GIT_CONFIG_GLOBAL,
  '[user]\nname=Me\nemail=me@x.y\n[init]\ndefaultBranch=main\n[core]\nautocrlf=false\n',
);
const sh = (dir, ...a) =>
  execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const at = (f) => path.join(root, f);
const read = (f) => fs.readFileSync(at(f), 'utf8');
const write = (f, t) => {
  fs.mkdirSync(path.dirname(at(f)), { recursive: true });
  fs.writeFileSync(at(f), t);
};
const { Agent } = await import('../../core/agent/agent.js');
const { Git } = await import('../../core/git/git.js');
fs.mkdirSync(root);
const news = [];
const A = new Agent(root, () => {});
const G = new Git(root, A, (m) => news.push(m.type));
const act = (op, b) => G.act({ op, ...b });
const ok = async (op, b) => {
  const r = await act(op, b);
  assert(r.ok, op + ': ' + JSON.stringify(r));
  return r;
};
const S = () => G.state();
const file = async (p) => (await S()).files.find((f) => f.path === p);
const ten = (x = {}) => Array.from({ length: 30 }, (_, i) => x[i + 1] || 'line ' + (i + 1)).join('\n') + '\n';
const tests = {
  async 'a folder without git can be turned into a repository'() {
    assert.deepEqual(await S(), { none: true });
    await ok('init');
    write('a.txt', ten());
    write('sub/한글 파일.js', 'const a = 1;\n');
    const s = await S();
    assert.equal(s.head, 'main');
    assert.equal(s.oid, '');
    assert.deepEqual(s.files.map((f) => f.path + f.work).sort(), ['a.txt?', 'sub/한글 파일.js?']);
  },
  async 'stage, unstage and commit, even before the first commit'() {
    await ok('stage', { paths: ['sub/한글 파일.js'] });
    assert.equal((await file('sub/한글 파일.js')).staged, 'A');
    await ok('unstage', { paths: ['sub/한글 파일.js'] });
    assert.equal((await file('sub/한글 파일.js')).work, '?');
    assert.equal((await act('commit', { message: ' ' })).why, 'nomessage');
    assert.equal((await act('commit', { message: 'x' })).why, 'nothing');
    await ok('stage', { all: true });
    const r = await ok('commit', { message: 'First\n\n# not a comment "quoted" $HOME' });
    assert.equal(sh(root, 'log', '-1', '--format=%B'), 'First\n\n# not a comment "quoted" $HOME');
    assert.match(r.hash, /^[0-9a-f]{40}$/);
  },
  async 'single pieces of a file can be staged, unstaged and discarded'() {
    write('a.txt', ten({ 2: 'TWO', 15: 'FIFTEEN', 28: 'TWENTY-EIGHT' }));
    let d = await G.diff('a.txt');
    assert.equal(d.unstaged.hunks.length, 3);
    await ok('hunk', { path: 'a.txt', id: d.unstaged.hunks[1].id, from: 'work' });
    d = await G.diff('a.txt');
    assert.equal(d.staged.hunks.length, 1);
    assert.match(d.staged.hunks[0].lines.join(), /FIFTEEN/);
    assert.equal(d.unstaged.hunks.length, 2);
    const f = await file('a.txt');
    assert.deepEqual([f.staged, f.work], ['M', 'M']);
    const r = await ok('discardHunk', { path: 'a.txt', id: d.unstaged.hunks[0].id });
    assert.equal(read('a.txt'), ten({ 15: 'FIFTEEN', 28: 'TWENTY-EIGHT' }));
    assert.equal(r.undo, 1);
    await ok('putBack');
    assert.equal(read('a.txt'), ten({ 2: 'TWO', 15: 'FIFTEEN', 28: 'TWENTY-EIGHT' }));
    assert.equal((await act('hunk', { path: 'a.txt', id: 'gone', from: 'work' })).why, 'moved');
    d = await G.diff('a.txt');
    await ok('hunk', { path: 'a.txt', id: d.staged.hunks[0].id, from: 'staged' });
    assert.equal((await file('a.txt')).staged, '');
  },
  async 'discarding can be undone, new files included'() {
    write('new.txt', 'mine\n');
    await ok('discard', { all: true });
    assert(!fs.existsSync(at('new.txt')));
    assert.equal(read('a.txt'), ten());
    assert.equal((await S()).files.length, 0);
    const r = await ok('putBack');
    assert.deepEqual(r.done.sort(), ['a.txt', 'new.txt']);
    assert.equal(read('new.txt'), 'mine\n');
    fs.rmSync(at('new.txt'));
  },
  async 'pieces keep Windows line endings'() {
    write('win.txt', ten().replace(/\n/g, '\r\n'));
    await ok('stage', { all: true });
    await ok('commit', { message: 'win' });
    const w = ten({ 3: 'THREE', 25: 'X' }).replace(/\n/g, '\r\n');
    write('win.txt', w);
    let d = await G.diff('win.txt');
    await ok('discardHunk', { path: 'win.txt', id: d.unstaged.hunks[1].id });
    assert.equal(read('win.txt'), ten({ 3: 'THREE' }).replace(/\n/g, '\r\n'));
    d = await G.diff('win.txt');
    await ok('hunk', { path: 'win.txt', id: d.unstaged.hunks[0].id, from: 'work' });
    await ok('commit', { message: 'three' });
    assert.equal((await S()).files.length, 0);
  },
  async 'changes are grouped by the plan step that made them, and commits remember it'() {
    const turn = (n, title, files, back = 0) => ({
      id: 't' + n,
      mode: 'code',
      text: `Build step ${n}: ${title}`,
      step: { n, of: 3 },
      at: Date.now() - 4000 + back,
      took: 5000,
      files: files.map((p) => ({ path: p, how: 'changed' })),
    });
    write('one.js', '1');
    write('two.js', '2');
    write('own.js', 'mine');
    write('a.txt', ten({ 1: 'both' }));
    A.data.chats.push({
      id: 'c1',
      turns: [turn(1, 'First part', ['one.js', 'a.txt']), turn(2, 'Second part', ['two.js', 'a.txt'], 500)],
    });
    let s = await S();
    assert.deepEqual(
      s.groups.map((g) => [g.n, g.title, g.files.sort(), g.shared]),
      [
        [1, 'First part', ['one.js'], []],
        [2, 'Second part', ['a.txt', 'two.js'], ['a.txt']],
      ],
    );
    await ok('stage', { paths: s.groups[0].files });
    const { hash } = await ok('commit', { message: 'part 1' });
    const row = (await G.log({})).rows.find((r) => r.h === hash);
    assert.deepEqual(row.from, [{ chat: 'c1', n: 1, title: 'First part' }]);
    s = await S();
    assert.deepEqual(
      s.groups.map((g) => g.n),
      [2],
    );
    assert.deepEqual(
      s.files.filter((f) => !s.groups.some((g) => g.files.includes(f.path))).map((f) => f.path),
      ['own.js'],
    );
    await ok('commit', { message: 'rest', all: true });
    A.data.chats[0].turns.forEach((t) => {
      t.at -= 60000;
    });
    write('two.js', 'by hand');
    assert.equal((await S()).groups.length, 0);
    await ok('discard', { all: true });
  },
  async 'undo the last commit, and amend'() {
    const n = (await G.log({})).rows.length;
    const r = await ok('uncommit');
    assert.equal(r.message, 'rest');
    assert.equal((await G.log({})).rows.length, n - 1);
    assert.equal((await file('own.js')).staged, 'A');
    await ok('commit', { message: 'rest again' });
    await ok('commit', { message: 'amended', amend: true });
    assert.equal((await G.log({})).rows[0].title, 'amended');
    assert.equal((await G.log({})).rows.length, n);
  },
  async 'publish, push, and a teammate getting there first'() {
    assert.equal((await act('push')).why, 'noremote');
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', hub]);
    assert.equal((await act('addRemote', { name: 'origin', url: '--upload-pack=x' })).why, 'badurl');
    await ok('addRemote', { name: 'origin', url: hub });
    assert((await S()).unpushed.length > 3);
    await ok('push');
    let s = await S();
    assert.equal(s.upstream, 'origin/main');
    assert.equal(s.unpushed.length, 0);
    execFileSync('git', ['clone', '-q', hub, mate]);
    fs.writeFileSync(path.join(mate, 'mate.txt'), 'hi\n');
    sh(mate, 'add', '-A');
    sh(mate, '-c', 'user.name=Mate', 'commit', '-qm', 'from mate');
    sh(mate, 'push', '-q');
    write('own.js', 'more');
    await ok('commit', { message: 'mine', all: true });
    assert.equal((await act('push')).why, 'behind');
    await ok('fetch');
    s = await S();
    assert.deepEqual([s.ahead, s.behind, s.incoming.length], [1, 1, 1]);
    assert((await G.log({})).rows.some((r) => r.title === 'from mate'));
    await ok('sync');
    s = await S();
    assert.deepEqual([s.ahead, s.behind], [0, 0]);
    assert.equal(read('mate.txt'), 'hi\n');
  },
  async 'branches: create, switch, rename, delete, and one from the remote'() {
    assert.equal((await act('branch', { name: 'bad name' })).why, 'badname');
    assert.equal((await act('branch', { name: '-x' })).why, 'badname');
    await ok('branch', { name: 'feature/x' });
    write('f.txt', 'f');
    await ok('commit', { message: 'f', all: true });
    await ok('push');
    assert((await S()).away.some((b) => b.name === 'origin/feature/x'));
    await ok('switch', { name: 'main' });
    assert(!fs.existsSync(at('f.txt')));
    assert((await act('dropBranch', { name: 'feature/x' })).ok, 'pushed work is safe to delete');
    await ok('switch', { name: 'origin/feature/x', remote: true });
    assert.equal((await S()).head, 'feature/x');
    await ok('rename', { name: 'feature/x', to: 'feature/y' });
    assert.equal((await S()).head, 'feature/y');
    write('g.txt', 'g');
    await ok('commit', { message: 'g', all: true });
    await ok('switch', { name: 'main' });
    assert.equal((await act('dropBranch', { name: 'feature/y' })).why, 'unmerged');
    await ok('dropRemoteBranch', { name: 'origin/feature/x' });
  },
  async 'a merge conflict can be settled piece by piece'() {
    write('a.txt', ten({ 5: 'main five', 25: 'main twenty-five' }));
    await ok('commit', { message: 'main side', all: true });
    await ok('switch', { name: 'feature/y' });
    write('a.txt', ten({ 1: 'both', 5: 'y five', 25: 'y twenty-five' }));
    await ok('commit', { message: 'y side', all: true });
    await ok('switch', { name: 'main' });
    assert.equal((await act('merge', { name: 'feature/y' })).why, 'conflict');
    let s = await S();
    assert.equal(s.doing, 'merge');
    assert.equal((await act('carryOn')).why, 'left');
    assert.equal((await act('resolved', { path: 'a.txt' })).why, 'left');
    const d = await G.diff('a.txt');
    assert.equal(d.left >= 2, true);
    assert.equal((await act('resolve', { path: 'a.txt', picks: ['ours'], sum: 'old' })).why, 'moved');
    await ok('resolve', { path: 'a.txt', picks: Array(d.left).fill('both').fill('theirs', 1), sum: d.sum });
    assert(!/[<>]{7}/.test(read('a.txt')));
    assert.match(read('a.txt'), /main five\ny five/);
    assert.match(read('a.txt'), /y twenty-five/);
    assert(!/main twenty-five/.test(read('a.txt')));
    await ok('carryOn');
    s = await S();
    assert.equal(s.doing, '');
    assert.equal((await G.log({})).rows[0].p.length, 2);
    assert((await G.log({})).rows.some((r) => !r.h && /[|\\/]/.test(r.g)));
  },
  async 'a file deleted on one side: keep it or let it go'() {
    await ok('branch', { name: 'del' });
    fs.rmSync(at('one.js'));
    await ok('commit', { message: 'gone', all: true });
    await ok('switch', { name: 'main' });
    write('one.js', 'changed');
    await ok('commit', { message: 'changed', all: true });
    assert.equal((await act('merge', { name: 'del' })).why, 'conflict');
    const d = await G.diff('one.js');
    assert(d.whole && d.gone === 'theirs');
    await ok('abort');
    assert.equal((await S()).doing, '');
    assert.equal(read('one.js'), 'changed');
    await act('merge', { name: 'del' });
    await ok('resolve', { path: 'one.js', whole: 'theirs' });
    assert(!fs.existsSync(at('one.js')));
    await ok('carryOn');
  },
  async 'rebase stops at a conflict and carries on'() {
    await ok('branch', { name: 'r' });
    write('two.js', 'r\n');
    await ok('commit', { message: 'r1', all: true });
    await ok('switch', { name: 'main' });
    write('two.js', 'm\n');
    await ok('commit', { message: 'm1', all: true });
    await ok('switch', { name: 'r' });
    assert.equal((await act('rebase', { name: 'main' })).why, 'conflict');
    assert.equal((await S()).doing, 'rebase');
    const d = await G.diff('two.js');
    await ok('resolve', { path: 'two.js', picks: ['theirs'], sum: d.sum });
    await ok('carryOn');
    const s = await S();
    assert.deepEqual([s.doing, s.head], ['', 'r']);
    assert.equal(read('two.js'), 'r\n');
    assert.equal((await G.log({})).rows.filter((x) => x.h)[1].title, 'm1');
  },
  async 'cherry-pick, revert, reset and tags'() {
    const h = sh(root, 'rev-parse', 'HEAD');
    await ok('switch', { name: 'main' });
    await ok('cherry', { hash: h });
    assert.equal(read('two.js'), 'r\n');
    await ok('revert', { hash: sh(root, 'rev-parse', 'HEAD') });
    assert.equal(read('two.js'), 'm\n');
    await ok('tag', { name: 'v1', hash: h });
    await ok('pushTag', { name: 'v1' });
    assert.match(sh(hub, 'tag'), /v1/);
    assert.equal((await S()).tags[0].name, 'v1');
    write('two.js', 'unsaved');
    const r = await ok('reset', { hash: sh(root, 'rev-parse', 'HEAD~2'), hard: true });
    assert(r.undo);
    assert.equal(read('two.js'), 'm\n');
    await ok('putBack');
    assert.equal(read('two.js'), 'unsaved');
    await ok('discard', { all: true });
  },
  async 'stashes, including a dropped one'() {
    write('own.js', 'wip');
    write('u.txt', 'u');
    await ok('stash', { message: 'try this' });
    let s = await S();
    assert.equal(s.files.length, 0);
    assert.match(s.stashes[0].title, /try this/);
    assert((await G.show(s.stashes[0].hash)).files.some((f) => f.path === 'own.js'));
    assert.equal((await act('unstash', { ref: 'stash@{0}', hash: 'f'.repeat(40) })).why, 'moved');
    const r = await ok('dropStash', s.stashes[0]);
    assert.equal((await S()).stashes.length, 0);
    await ok('keepStash', r.stash);
    s = await S();
    await ok('unstash', s.stashes[0]);
    assert.equal(read('own.js'), 'wip');
    assert.equal(read('u.txt'), 'u');
    await ok('discard', { all: true });
  },
  async 'a commit shows its files, renames and message'() {
    fs.renameSync(at('sub/한글 파일.js'), at('sub/new name.js'));
    write('own.js', 'x\ny\n');
    await ok('commit', { message: 'Move it\n\nBecause.', all: true });
    const c = await G.show(sh(root, 'rev-parse', 'HEAD'));
    assert.equal(c.body, 'Because.');
    assert.deepEqual(c.files.map((f) => [f.how, f.path, f.from || '']).sort(), [
      ['M', 'own.js', ''],
      ['R', 'sub/new name.js', 'sub/한글 파일.js'],
    ]);
    assert.equal((await G.log({ file: 'sub/new name.js' })).rows.length, 2);
    assert.equal((await G.log({ q: 'move IT' })).rows.length, 1);
    assert.equal(await G.show('--output=x'), null);
  },
  async 'secrets stay hidden, and odd names are only names'() {
    write('.env', 'KEY=1');
    write('[b].txt', 'star');
    write('b.txt', 'b');
    assert((await G.diff('.env')).hidden);
    await ok('stage', { paths: ['[b].txt'] });
    assert.deepEqual(
      (await S()).files.filter((f) => f.staged).map((f) => f.path),
      ['[b].txt'],
    );
    await ok('unstage', { all: true });
    await ok('ignore', { path: '.env' });
    assert(!(await file('.env')));
    await ok('discard', { all: true });
  },
  async 'files are left alone while Claude is coding'() {
    const c = A.data.chats[0];
    c.turns.push({ id: 'r', mode: 'code', running: true, text: '' });
    write('own.js', 'claude');
    for (const op of ['discard', 'pull', 'switch', 'stash', 'merge', 'reset'])
      assert.equal((await act(op, { all: true, name: 'r' })).why, 'coding', op);
    c.turns.pop();
    await ok('discard', { all: true });
    assert.equal((await act('nope')).why, 'unknown');
    assert.equal((await act('constructor')).why, 'unknown');
  },
  async 'no name for commits yet, and a hook that says no'() {
    fs.writeFileSync(process.env.GIT_CONFIG_GLOBAL, '[user]\nuseConfigOnly=true\n');
    write('z.txt', 'z');
    assert.equal((await act('commit', { message: 'z', all: true })).why, 'who');
    assert.equal((await act('who', { name: 'Me', email: 'nope' })).why, 'badwho');
    await ok('who', { name: 'Me', email: 'me@x.y' });
    const hook = at('.git/hooks/pre-commit');
    fs.writeFileSync(hook, '#!/bin/sh\necho "lint failed: z.txt" >&2\nexit 1\n');
    fs.chmodSync(hook, 0o755);
    const r = await act('commit', { message: 'z' });
    assert.equal(r.why, 'failed');
    assert.match(r.said, /lint failed/);
    fs.rmSync(hook);
    await ok('commit', { message: 'z' });
  },
  async 'every save is noticed, also when a file is replaced'() {
    const { watch } = await import('../../core/server/watch.js');
    const dir = path.join(tmp, 'w');
    fs.mkdirSync(path.join(dir, 'a'), { recursive: true });
    let got = [];
    const stop = watch(dir, new Set(['node_modules']), (n) => got.push(n));
    const wait = () => new Promise((r) => setTimeout(r, 250));
    await wait();
    for (let i = 0; i < 4; i++) {
      got = [];
      fs.writeFileSync(path.join(dir, 'a/t'), 'x' + i);
      fs.renameSync(path.join(dir, 'a/t'), path.join(dir, 'a/f.js'));
      await wait();
      assert(got.includes(path.join('a', 'f.js')), 'replaced ' + i);
      got = [];
      fs.writeFileSync(path.join(dir, 'a/f.js'), 'y' + i);
      await wait();
      assert(got.includes(path.join('a', 'f.js')), 'saved ' + i);
    }
    fs.mkdirSync(path.join(dir, 'new'));
    await wait();
    got = [];
    fs.writeFileSync(path.join(dir, 'new/g.js'), 'z');
    await wait();
    assert(got.includes(path.join('new', 'g.js')));
    stop();
  },
  async 'an open folder inside a bigger repository'() {
    const H = new Git(at('sub'), A, () => {});
    write('sub/in.js', 'in');
    write('out.js', 'out');
    const s = await H.state();
    assert.equal(s.prefix, 'sub/');
    assert.deepEqual(s.files.map((f) => f.path).sort(), ['out.js', 'sub/in.js']);
    assert((await H.act({ op: 'stage', paths: ['sub/in.js'] })).ok);
    assert.equal((await H.diff('sub/in.js')).staged.add, 1);
    await ok('discard', { all: true });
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
