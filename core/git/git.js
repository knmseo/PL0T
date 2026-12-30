/* Everything the Git panel can do. It runs your own git, so your settings, hooks and sign-in apply.
   Paths here start at the top of the repository, which can be above the open folder. What there is to see is in state.js and diff.js, what you can do in actions.js. */
import fs from 'fs';
import path from 'path';
import { WAIT } from '../config.js';
import * as programs from '../shared/programs.js';
import { OPS } from './actions.js';
import { cutDiff, partsOf, readCommit, readDiff } from './diff.js';
import { ghKey } from './gh.js';
import * as snaps from './snapshots.js';
import { HASH, readLog, readState, readStatus } from './state.js';

/* What went wrong, in one word the screen can explain. The order matters: the first match wins. */
const WHY = [
  [
    'noaccess',
    /Permission to .+ denied|Write access to repository not granted|not allowed to push|requested URL returned error: 403/i,
  ],
  ['protected', /protected branch|GH006|GH013|pre-receive hook declined/i],
  [
    'signin',
    /Authentication failed|could not read (Username|Password)|terminal prompts disabled|Permission denied \(publickey|Invalid username or (password|token)|Host key verification failed/i,
  ],
  ['missing', /Repository not found|does not appear to be a git repository|repository '.*' not found/i],
  ['stale', /stale info/i],
  ['behind', /\[rejected\]|non-fast-forward|fetch first/i],
  [
    'network',
    /Could not resolve host|unable to access|Connection (timed out|refused|reset)|Could not read from remote/i,
  ],
  [
    'overwritten',
    /would be overwritten|commit your changes or stash|You have unstaged changes|index contains uncommitted|local changes/i,
  ],
  ['who', /Please tell me who you are|empty ident|unable to auto-detect email/i],
  ['unmerged', /not fully merged/i],
  [
    'nothing',
    /nothing to commit|no changes added|nothing added to commit|No local changes to save|cherry-pick is now empty|previous cherry-pick is now empty/i,
  ],
  ['unrelated', /unrelated histories/i],
  ['exists', /already exists/i],
  ['lock', /index\.lock|Unable to create .*\.lock/i],
  ['worktree', /already (checked out|used by worktree)/i],
];

export class Git {
  constructor(root, agent, send) {
    this.root = root;
    this.agent = agent;
    this.send = send;
    this.line = Promise.resolve();
    this.busy = null;
    this.safety = null;
  }

  async open() {
    const r = await programs.run('git', [
      '-C',
      this.root,
      'rev-parse',
      '--show-toplevel',
      '--absolute-git-dir',
      '--show-prefix',
    ]);
    if (r.code === null) return { missing: true };
    if (r.code !== 0) return /not a git repository/i.test(r.err) ? { none: true } : { error: r.err.trim() };
    const [top, dir, prefix] = r.out.split(/\r?\n/);
    this.top = top;
    this.dir = dir;
    this.prefix = prefix || '';
    return null;
  }

  /* File names are always taken literally. Stash is left out: with that setting git forgets to clear away new files. */
  git(args, o = {}) {
    return programs.run(
      'git',
      [
        ...(args[0] === 'stash' ? [] : ['--literal-pathspecs']),
        '-c',
        'core.fsmonitor=false',
        '-c',
        'core.quotepath=off',
        '-c',
        'core.safecrlf=false',
        '-c',
        'color.ui=false',
        '-C',
        this.top,
        ...args,
      ],
      {
        timeout: WAIT.gitNear,
        ...o,
        env: {
          GIT_OPTIONAL_LOCKS: '0',
          GIT_EDITOR: 'true',
          GIT_SEQUENCE_EDITOR: 'true',
          LANGUAGE: 'en',
          LC_MESSAGES: 'C',
          ...o.env,
        },
      },
    );
  }

  paths(args, files) {
    return this.git([...args, '--pathspec-from-file=-', '--pathspec-file-nul'], { input: files.join('\0') });
  }

  async lines(args) {
    const r = await this.git(args);
    return r.code === 0 ? r.out.split('\n').filter(Boolean) : [];
  }

  status() {
    return readStatus(this);
  }

  doing() {
    const has = (f) => fs.existsSync(path.join(this.dir, f));
    return has('rebase-merge') || has('rebase-apply')
      ? 'rebase'
      : has('MERGE_HEAD')
        ? 'merge'
        : has('CHERRY_PICK_HEAD')
          ? 'cherry-pick'
          : has('REVERT_HEAD')
            ? 'revert'
            : '';
  }

  state() {
    return readState(this);
  }

  pending() {
    for (const f of ['MERGE_MSG', 'rebase-merge/message'])
      try {
        return fs
          .readFileSync(path.join(this.dir, f), 'utf8')
          .split('\n')
          .filter((l) => !l.startsWith('#'))
          .join('\n')
          .trim();
      } catch {
        /* try the next */
      }
    return '';
  }

  log(options) {
    return readLog(this, options);
  }

  cut(text, names) {
    return cutDiff(this, text, names);
  }

  diff(file) {
    return readDiff(this, file);
  }

  show(hash) {
    return readCommit(this, hash);
  }

  // ---------- changing things: one at a time, and never your files while Claude is editing them ----------
  act(b) {
    const go = this.line.then(() => this.one(b));
    this.line = go.catch(() => {});
    return go;
  }

  async one(b) {
    const op = String(b.op || '');
    if (!Object.hasOwn(OPS, op)) return { why: 'unknown' };
    const [work, fn] = OPS[op];
    if (
      work &&
      this.agent.data.chats.some((c) => c.building || c.turns.some((t) => t.running && t.mode === 'code'))
    )
      return { why: 'coding' };
    const off = await this.open();
    if (off && op !== 'init') return { why: off.missing ? 'nogit' : 'norepo' };
    this.busy = op;
    this.touching = !!work;
    this.send({ type: 'git' });
    try {
      let r;
      try {
        r = await fn(this, b);
      } catch (e) {
        r = { code: 1, out: '', err: String(e.message) };
      }
      if (!r) return { why: 'bad' };
      if (r.why) return r;
      const said = (r.err + '\n' + r.out).trim();
      if (r.code === 0) return { ok: true, said, ...(r.more || {}) };
      if (!off && this.doing() && (await readStatus(this)).files.some((f) => f.conflict))
        return { why: 'conflict', said };
      return {
        why: r.late ? 'late' : (WHY.find(([, re]) => re.test(said)) || ['failed'])[0],
        said: said.slice(-3000),
      };
    } finally {
      this.busy = null;
      this.touching = false;
      this.send({ type: 'git' });
      this.send({ type: 'files' });
    }
  }

  /* Talks to a remote. If git has no working sign-in for GitHub but the gh program does, that is used for this one command. */
  async far(args) {
    const o = { timeout: WAIT.gitFar, env: {} };
    if (!process.env.GIT_SSH_COMMAND && !(await this.git(['config', 'core.sshCommand'])).out.trim())
      o.env.GIT_SSH_COMMAND = 'ssh -o BatchMode=yes';
    const r = await this.git(args, o);
    if (r.code === 0 || !WHY.find((x) => x[0] === 'signin')[1].test(r.err)) return r;
    const key = await ghKey();
    return key ? this.git([...key, ...args], o) : r;
  }

  /* One piece of a change, and the file it is in. Neither when it changed since you saw it. */
  async hunk(file, id, staged = false) {
    const f = await partsOf(this, staged ? ['--cached'] : [], file);
    return [f, f?.hunks.find((h) => h.id === id)];
  }

  async conflicted(file) {
    return (await readStatus(this)).files.find((f) => f.path === file && f.conflict);
  }

  async good(name) {
    name = String(name || '');
    return (
      !!name &&
      !name.startsWith('-') &&
      (await this.git(['check-ref-format', 'refs/heads/' + name])).code === 0
    );
  }

  async commit(x) {
    return HASH.test(x) && (await this.git(['cat-file', '-e', x + '^{commit}'])).code === 0;
  }

  /* Before anything that can lose uncommitted work: remember every file, so it can be put back */
  async safe(fn) {
    const before = await snaps.snap(this.top);
    const r = await fn();
    if (before && r?.code === 0) {
      const after = await snaps.snap(this.top);
      const n = (await snaps.changes(this.top, before, after)).length;
      if (n) {
        this.safety = { before, after, n };
        r.more = { ...r.more, undo: n };
      }
    }
    return r;
  }

  remote() {
    return this.lines(['remote']).then((l) => (l.includes('origin') ? 'origin' : l[0]));
  }
}
