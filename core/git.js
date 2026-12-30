'use strict';

/* Everything the Git panel can do. It runs your own git, so your settings, hooks and sign-in apply.
   Paths here start at the top of the repository, which can be above the open folder. */
const fs = require('fs');
const path = require('path');
const { MOST, WAIT } = require('./config.js');
const { list, mark } = require('./shared/values.js');
const programs = require('./programs.js');
const snaps = require('./snapshots.js');
const { SECRET } = require('./project.js');
const sum = (text) => mark(text, 16);
const HASH = /^[0-9a-f]{7,64}$/;
const STASH = /^stash@\{\d+\}$/;
const F = '\x1f';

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

class Git {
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

  // ---------- reading ----------
  async status() {
    const r = await this.git(['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all']);
    const p = r.out.split('\0');
    const s = { files: [], ahead: 0, behind: 0, upstream: '', head: '', oid: '' };
    for (let i = 0; i < p.length; i++) {
      const l = p[i];
      if (!l) continue;
      if (l[0] === '#') {
        const [, k, ...v] = l.split(' ');
        if (k === 'branch.head') s.head = v.join(' ');
        if (k === 'branch.oid') s.oid = v[0] === '(initial)' ? '' : v[0];
        if (k === 'branch.upstream') s.upstream = v.join(' ');
        if (k === 'branch.ab') {
          s.tracked = true;
          s.ahead = +v[0];
          s.behind = -v[1];
        }
        continue;
      }
      if (l[0] === '?') {
        s.files.push({ path: l.slice(2), staged: '', work: '?' });
        continue;
      }
      const n = { 1: 8, 2: 9, u: 10 }[l[0]];
      const a = l.split(' ');
      const file = a.slice(n).join(' ');
      const [x, y] = a[1];
      if (l[0] === 'u') s.files.push({ path: file, staged: '', work: '', conflict: a[1] });
      else
        s.files.push({
          path: file,
          staged: x === '.' ? '' : x,
          work: y === '.' ? '' : y,
          ...(l[0] === '2' ? { from: p[++i] } : {}),
        });
    }
    if (s.head === '(detached)') {
      s.detached = true;
      s.head = s.oid.slice(0, 7);
    }
    for (const f of s.files) if (SECRET.test(f.path)) f.secret = true;
    return s;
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

  /* Which Claude turn or plan step last touched each changed file, so changes can be committed step by step */
  async groups(files) {
    const code = this.agent.data.chats
      .flatMap((c) =>
        c.turns
          .filter((t) => t.mode === 'code' && t.files?.length && !(t.undone && !t.undo) && !t.running)
          .map((t) => ({ c, t, end: t.at + (t.took || 0) })),
      )
      .sort((a, b) => a.end - b.end);
    const want = new Set(files.map((f) => f.path));
    const mine = code.filter((x) => x.t.files.some((f) => want.has(this.prefix + f.path)));
    if (!mine.length) return [];
    const saved = new Map();
    let ct = 0;
    for (const l of await this.lines([
      'log',
      '--name-only',
      '--format=%x1e%ct',
      '--since=' + Math.floor(mine[0].end / 1000 - 5),
      'HEAD',
    ])) {
      if (l[0] === '\x1e') ct = +l.slice(1);
      else if (!saved.has(l)) saved.set(l, ct);
    }
    const of = new Map();
    const also = new Map();
    for (const { c, t, end } of mine)
      for (const f of t.files) {
        const p = this.prefix + f.path;
        if (!want.has(p) || (saved.get(p) || 0) > end / 1000) continue;
        if (of.has(p) && of.get(p).t !== t) also.set(p, (also.get(p) || 0) + 1);
        of.set(p, { c, t });
      }
    const by = new Map();
    for (const [p, { c, t }] of of) {
      if (!by.has(t))
        by.set(t, {
          id: t.id,
          chat: c.id,
          n: t.step?.n || 0,
          title: t.step ? t.text.replace(/^Build step \d+: /, '') : t.text.split('\n')[0].slice(0, 120),
          at: t.at,
          files: [],
          shared: [],
        });
      const g = by.get(t);
      g.files.push(p);
      if (also.has(p)) g.shared.push(p);
    }
    return [...by.values()].sort((a, b) => a.at - b.at);
  }

  async state() {
    const off = await this.open();
    if (off) return off;
    const fmt = [
      'refname',
      'objectname:short',
      'upstream:short',
      'upstream:track,nobracket',
      'creatordate:unix',
      'contents:subject',
      'symref',
      '*objectname:short',
    ]
      .map((x) => `%(${x})`)
      .join('%1f');
    const [s, refs, stash, remote, name, email, main] = await Promise.all([
      this.status(),
      this.lines([
        'for-each-ref',
        '--sort=-creatordate',
        '--format=' + fmt,
        'refs/heads',
        'refs/remotes',
        'refs/tags',
      ]),
      this.lines(['stash', 'list', '--format=%gd%x1f%H%x1f%ct%x1f%gs']),
      this.lines(['remote', '-v']),
      this.git(['config', 'user.name']),
      this.git(['config', 'user.email']),
      this.git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']),
    ]);
    const heads = [];
    const away = [];
    const tags = [];
    const remotes = new Map();
    for (const l of refs) {
      const [ref, hash, up, track, at, subject, sym, real] = l.split(F);
      const one = {
        name: ref.replace(/^refs\/(heads|remotes|tags)\//, ''),
        hash: real || hash,
        at: +at * 1000,
        subject,
      };
      if (ref.startsWith('refs/heads/'))
        heads.push({
          ...one,
          up,
          gone: track === 'gone',
          ahead: +(/ahead (\d+)/.exec(track) || [0, 0])[1],
          behind: +(/behind (\d+)/.exec(track) || [0, 0])[1],
        });
      else if (ref.startsWith('refs/remotes/')) {
        if (!sym) away.push(one);
      } else tags.push(one);
    }
    for (const l of remote) {
      const m = /^(\S+)\t(.+) \((fetch|push)\)$/.exec(l);
      if (m) remotes.set(m[1], { name: m[1], url: m[2].replace(/\/\/[^/@]*@/, '//') });
    }
    const upHas = s.oid && s.upstream && away.some((b) => b.name === s.upstream);
    const n = ['-n', '300'];
    const [unpushed, incoming] = s.oid
      ? await Promise.all([
          this.lines([
            'rev-list',
            ...n,
            ...(upHas ? [s.upstream + '..HEAD'] : ['HEAD', '--not', '--remotes']),
          ]),
          upHas ? this.lines(['rev-list', ...n, 'HEAD..' + s.upstream]) : [],
        ])
      : [[], []];
    let fetched = 0;
    try {
      fetched = fs.statSync(path.join(this.dir, 'FETCH_HEAD')).mtimeMs;
    } catch {
      /* never fetched */
    }
    const op = this.doing();
    return {
      ...s,
      prefix: this.prefix,
      total: s.files.length,
      files: s.files.slice(0, MOST.gitFiles),
      groups: await this.groups(s.files),
      doing: op,
      message: op ? this.pending() : '',
      heads,
      away,
      tags,
      stashes: stash.map((l) => {
        const [ref, hash, at, title] = l.split(F);
        return { ref, hash, at: +at * 1000, title };
      }),
      remotes: [...remotes.values()],
      main: main.code === 0 ? main.out.trim().replace(/^origin\//, '') : '',
      unpushed,
      incoming,
      fetched,
      who: { name: name.out.trim(), email: email.out.trim() },
      safety: this.safety && { n: this.safety.n },
      busy: this.busy,
    };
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

  async log({ all, q, file, n = 200 }) {
    const off = await this.open();
    if (off) return { rows: [] };
    n = Math.min(5000, Math.max(1, +n || 200));
    const s = await this.status();
    if (!s.oid) return { rows: [] };
    const args = [
      'log',
      '-n',
      String(n + 1),
      '--format=%x1f' + ['%H', '%P', '%an', '%ct', '%D', '%s'].join('%x1f'),
    ];
    const plain = q || file;
    if (!plain) args.push('--graph', '--topo-order');
    if (q) args.push('--fixed-strings', '-i', '--grep=' + q);
    if (file) args.push('--follow');
    if (all) args.push('--branches', '--remotes', '--tags', 'HEAD');
    else {
      args.push('HEAD');
      if (s.tracked) args.push(s.upstream);
    }
    args.push('--', ...(file ? [file] : []));
    const r = await this.git(args);
    const rows = [];
    let count = 0;
    for (const l of r.out.split('\n')) {
      if (!l) continue;
      const [g, h, par, who, at, refs, title] = l.split(F);
      if (!h) {
        rows.push({ g });
        continue;
      }
      if (++count > n) break;
      rows.push({
        g: g || '',
        h,
        p: par ? par.split(' ') : [],
        who,
        at: +at * 1000,
        refs: refs ? refs.split(', ') : [],
        title,
        from: this.agent.data.commits?.[h] || null,
      });
    }
    return { rows, more: count > n, error: r.code ? r.err.trim() : '' };
  }

  /* A patch, cut into files and hunks. names come from git's own list, because file names inside a patch can be ambiguous. */
  cut(text, names) {
    const files = [];
    let f = null;
    let h = null;
    let size = 0;
    for (const l of text.split('\n')) {
      if (l.startsWith('diff --git ') || l.startsWith('diff --cc ')) {
        f = { ...(names[files.length] || { path: '' }), hunks: [], add: 0, del: 0, head: [l] };
        files.push(f);
        h = null;
        continue;
      }
      if (!f) continue;
      if (l.startsWith('@@')) {
        const m = /^@@+ -(\d+)(?:,\d+)? .*?\+(\d+)(?:,\d+)? @@+(.*)$/.exec(l) || [0, 1, 1, ''];
        h = { at: l, a: +m[1], b: +m[2], in: m[3].trim(), lines: [] };
        f.hunks.push(h);
        continue;
      }
      if (!h) {
        f.head.push(l);
        if (/^(Binary files|GIT binary patch)/.test(l)) f.binary = true;
        continue;
      }
      if (!/^[ +\-\\]/.test(l)) continue;
      size += l.length;
      if (size > MOST.diffFile) {
        f.cutoff = true;
        continue;
      }
      h.lines.push(l);
      if (l[0] === '+') f.add++;
      if (l[0] === '-') f.del++;
    }
    for (const x of files) for (const k of x.hunks) k.id = sum(k.at + '\n' + k.lines.join('\n'));
    return files;
  }

  async parts(args, file) {
    const r = await this.git([
      'diff',
      '--no-ext-diff',
      '--no-textconv',
      '--no-color',
      '--no-renames',
      ...args,
      '--',
      file,
    ]);
    return this.cut(r.out, [{ path: file }])[0] || null;
  }

  async diff(file) {
    if (await this.open()) return {};
    const s = await this.status();
    const f = s.files.find((x) => x.path === file);
    if (!f) return { path: file, clean: true };
    if (f.secret) return { ...f, hidden: true };
    if (f.conflict) return { ...f, ...this.conflict(f) };
    if (f.work === '?') {
      let b;
      try {
        b = fs.readFileSync(path.join(this.top, file));
      } catch {
        return { ...f, clean: true };
      }
      if (b.subarray(0, 8000).includes(0))
        return { ...f, unstaged: { path: file, binary: true, hunks: [], add: 0, del: 0 } };
      const t = b.toString('utf8').slice(0, MOST.diffText).split(/\r?\n/);
      if (t[t.length - 1] === '') t.pop();
      return {
        ...f,
        unstaged: {
          path: file,
          add: t.length,
          del: 0,
          whole: true,
          hunks: t.length ? [{ a: 0, b: 1, in: '', lines: t.map((l) => '+' + l) }] : [],
        },
      };
    }
    const [unstaged, staged] = await Promise.all([
      f.work ? this.parts([], file) : null,
      f.staged ? this.parts(['--cached'], file) : null,
    ]);
    if (staged && /[AD]/.test(f.staged)) staged.whole = true;
    if (unstaged && f.work === 'D') unstaged.whole = true;
    return { ...f, unstaged, staged };
  }

  async show(hash) {
    if (!HASH.test(hash) || (await this.open())) return null;
    const stash = (await this.lines(['stash', 'list', '--format=%H'])).includes(hash);
    const [m, names, patch] = await Promise.all([
      this.git(['show', '-s', '--format=%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%B', hash]),
      ...[['--name-status', '-z'], ['--patch']].map((x) =>
        this.git([
          stash ? 'diff' : 'show',
          ...(stash ? [] : ['--format=', '-m', '--first-parent']),
          '-M',
          '--no-ext-diff',
          '--no-textconv',
          '--no-color',
          ...x,
          ...(stash ? [hash + '^1', hash] : [hash]),
        ]),
      ),
    ]);
    if (m.code !== 0) return null;
    const [h, p, who, mail, at, refs, body] = m.out.split(F);
    const t = names.out.split('\0').filter((x) => x.trim());
    const list = [];
    for (let i = 0; i < t.length; i++) {
      const how = t[i].trim()[0];
      if (/[RC]/.test(how)) {
        list.push({ how, from: t[i + 1], path: t[i + 2] });
        i += 2;
      } else {
        list.push({ how, path: t[i + 1] });
        i++;
      }
    }
    const files = this.cut(patch.out, list);
    for (const f of files)
      if (SECRET.test(f.path)) {
        f.hidden = true;
        f.hunks = [];
      }
    return {
      h,
      p: p ? p.split(' ') : [],
      who,
      mail,
      at: +at * 1000,
      refs: refs ? refs.split(', ') : [],
      title: body.split('\n')[0],
      body: body.split('\n').slice(1).join('\n').trim(),
      files,
      from: this.agent.data.commits?.[h] || null,
      stash,
    };
  }

  // ---------- conflicts ----------
  conflict(f) {
    const gone = { DU: 'ours', UD: 'theirs' }[f.conflict] || '';
    const full = path.join(this.top, f.path);
    let text = '';
    try {
      const b = fs.readFileSync(full);
      if (b.subarray(0, 8000).includes(0)) return { whole: true, gone, parts: [] };
      text = b.toString('utf8');
    } catch {
      return { whole: true, gone, parts: [] };
    }
    const parts = this.pieces(text);
    const n = parts.filter((p) => p.ours).length;
    return {
      parts,
      whole: !!gone || (!n && f.conflict !== 'UU' && f.conflict !== 'AA'),
      gone,
      sum: sum(text),
      left: n,
    };
  }

  pieces(text) {
    const parts = [];
    let same = [];
    let c = null;
    let side = '';
    for (const l of text.split(/(?<=\n)/)) {
      if (!c && l.startsWith('<<<<<<< ')) {
        if (same.length) parts.push({ same });
        same = [];
        c = { ours: [], base: [], theirs: [], ourName: l.slice(8).trim() };
        side = 'ours';
        continue;
      }
      if (c && side === 'ours' && /^\|{7}( |\r?\n|$)/.test(l)) {
        side = 'base';
        continue;
      }
      if (c && side !== 'theirs' && /^={7}\r?\n?$/.test(l)) {
        side = 'theirs';
        continue;
      }
      if (c && side === 'theirs' && /^>{7}( |\r?\n|$)/.test(l)) {
        c.theirName = l.slice(8).trim();
        parts.push(c);
        c = null;
        continue;
      }
      (c ? c[side] : same).push(l);
    }
    if (c) return [{ same: [text] }];
    if (same.length) parts.push({ same });
    return parts;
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
        r = await fn.call(this, b);
      } catch (e) {
        r = { code: 1, out: '', err: String(e.message) };
      }
      if (!r) return { why: 'bad' };
      if (r.why) return r;
      const said = (r.err + '\n' + r.out).trim();
      if (r.code === 0) return { ok: true, said, ...(r.more || {}) };
      if (!off && this.doing() && (await this.status()).files.some((f) => f.conflict))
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
    const key = await require('./github.js').ghKey();
    return key ? this.git([...key, ...args], o) : r;
  }

  /* One piece of a change, and the file it is in. Neither when it changed since you saw it. */
  async hunk(file, id, staged = false) {
    const f = await this.parts(staged ? ['--cached'] : [], file);
    return [f, f?.hunks.find((h) => h.id === id)];
  }

  async conflicted(file) {
    return (await this.status()).files.find((f) => f.path === file && f.conflict);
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

/* name: [does it change your files?, what it does] */
const OPS = {
  init: [
    false,
    async function () {
      return programs.run('git', ['-C', this.root, 'init', '-b', 'main']);
    },
  ],
  stage: [
    false,
    function ({ paths, all }) {
      return all
        ? this.git(['add', '-A'])
        : list(paths).length
          ? this.paths(['add', '-A'], paths.map(String))
          : null;
    },
  ],
  unstage: [
    false,
    function ({ paths, all }) {
      return all
        ? this.git(['reset', '-q'])
        : list(paths).length
          ? this.paths(['reset', '-q'], paths.map(String))
          : null;
    },
  ],
  hunk: [
    false,
    async function ({ path: file, id, from }) {
      // from: 'work' stages it, 'staged' unstages it
      const [f, h] = await this.hunk(file, id, from === 'staged');
      if (!h) return { why: 'moved' };
      return this.git(
        [
          'apply',
          '--cached',
          '--whitespace=nowarn',
          '--recount',
          ...(from === 'staged' ? ['--reverse'] : []),
          '-',
        ],
        { input: patchOf(f, [h]) },
      );
    },
  ],
  discardHunk: [
    true,
    async function ({ path: file, id }) {
      // the file is written out again from everything except this piece, so line endings come out right
      const [f, h] = await this.hunk(file, id);
      if (!h) return { why: 'moved' };
      const tmp = path.join(this.dir, 'pl0t-index-' + process.pid);
      const env = { GIT_INDEX_FILE: tmp };
      return this.safe(async () => {
        try {
          fs.copyFileSync(path.join(this.dir, 'index'), tmp);
          const rest = f.hunks.filter((x) => x !== h);
          if (rest.length) {
            const a = await this.git(['apply', '--cached', '--whitespace=nowarn', '--recount', '-'], {
              env,
              input: patchOf(f, rest),
            });
            if (a.code !== 0) return a;
          }
          return await this.git(['checkout-index', '-f', '--', file], { env });
        } finally {
          fs.rmSync(tmp, { force: true });
          fs.rmSync(tmp + '.lock', { force: true });
        }
      });
    },
  ],
  discard: [
    true,
    async function ({ paths, all }) {
      const s = await this.status();
      const pick = s.files.filter((f) => !f.conflict && f.work && (all || list(paths).includes(f.path)));
      if (!pick.length) return null;
      return this.safe(async () => {
        const old = pick.filter((f) => f.work !== '?').map((f) => f.path);
        const fresh = pick.filter((f) => f.work === '?');
        if (old.length) {
          const r = await this.paths(['restore', '--worktree'], old);
          if (r.code !== 0) return r;
        }
        for (const f of fresh) {
          const full = path.join(this.top, f.path);
          if (f.path.endsWith('/') || path.relative(this.top, full).startsWith('..')) continue;
          fs.rmSync(full, { force: true });
        }
        return { code: 0, out: '', err: '' };
      });
    },
  ],
  putBack: [
    true,
    async function () {
      const s = this.safety;
      if (!s) return null;
      const r = await snaps.undo(this.top, s.before, s.after);
      this.safety = null;
      return { code: 0, out: '', err: '', more: { done: r.done, kept: r.kept } };
    },
  ],
  commit: [
    false,
    async function ({ message, amend, all }) {
      message = String(message || '').trim();
      if (!message) return { why: 'nomessage' };
      if (all) {
        const a = await this.git(['add', '-A']);
        if (a.code !== 0) return a;
      }
      const s = await this.status();
      const staged = s.files.filter((f) => f.staged).map((f) => f.path);
      const from = [];
      for (const g of await this.groups(s.files))
        if (g.files.some((p) => staged.includes(p))) from.push({ chat: g.chat, n: g.n, title: g.title });
      const r = await this.git(['commit', '-F', '-', ...(amend ? ['--amend'] : [])], {
        input: message + '\n',
        timeout: WAIT.gitCommit,
      });
      if (r.code !== 0) return r;
      const h = (await this.git(['rev-parse', 'HEAD'])).out.trim();
      if (from.length) {
        const all = (this.agent.data.commits ||= {});
        all[h] = from.slice(0, 6);
        const k = Object.keys(all);
        for (const x of k.slice(0, Math.max(0, k.length - 1000))) delete all[x];
        this.agent.save();
      }
      return { ...r, more: { hash: h } };
    },
  ],
  uncommit: [
    false,
    async function () {
      const s = await this.status();
      if (!s.oid) return null;
      const m = (await this.git(['log', '-1', '--format=%B'])).out.trim();
      const first = (await this.git(['rev-parse', '--verify', '-q', 'HEAD~1'])).code !== 0;
      const r = await this.git(first ? ['update-ref', '-d', 'HEAD'] : ['reset', '--soft', 'HEAD~1']);
      return { ...r, more: { message: m } };
    },
  ],
  fetch: [
    false,
    function () {
      return this.far(['fetch', '--all', '--prune']);
    },
  ],
  pull: [
    true,
    async function ({ rebase }) {
      const s = await this.status();
      if (!s.upstream) return { why: 'noupstream' };
      const set = (
        await Promise.all(
          ['pull.rebase', `branch.${s.head}.rebase`, 'pull.ff'].map((k) => this.git(['config', k])),
        )
      ).some((r) => r.out.trim());
      return this.far(['pull', '--no-edit', ...(rebase ? ['--rebase'] : set ? [] : ['--no-rebase'])]);
    },
  ],
  push: [
    false,
    async function ({ force }) {
      const s = await this.status();
      if (s.detached) return { why: 'detached' };
      if (!s.oid) return { why: 'empty' };
      if (s.upstream && s.tracked) return this.far(['push', ...(force ? ['--force-with-lease'] : [])]);
      const r = await this.remote();
      return r ? this.far(['push', '-u', r, 'HEAD:refs/heads/' + s.head]) : { why: 'noremote' };
    },
  ],
  sync: [
    true,
    async function (b) {
      const p = await OPS.pull[1].call(this, b);
      return p?.code === 0 ? OPS.push[1].call(this, {}) : p;
    },
  ],
  switch: [
    true,
    async function ({ name, remote, hash }) {
      if (hash) return (await this.commit(hash)) ? this.git(['switch', '--detach', hash]) : null;
      if (!(await this.good(name))) return null;
      if (!remote) return this.git(['switch', name]);
      const local = name.split('/').slice(1).join('/');
      return (await this.git(['show-ref', '--verify', '-q', 'refs/heads/' + local])).code === 0
        ? this.git(['switch', local])
        : this.git(['switch', '--track', '-c', local, name]);
    },
  ],
  branch: [
    false,
    async function ({ name, from, stay }) {
      if (!(await this.good(name))) return { why: 'badname' };
      const at = from ? [from] : [];
      if (from && !HASH.test(from) && !(await this.good(from))) return null;
      const born = (await this.status()).oid;
      return this.git(
        stay
          ? ['branch', '--no-track', name, ...at]
          : born
            ? ['switch', '--no-track', '-c', name, ...at]
            : ['switch', '-c', name],
      );
    },
  ],
  rename: [
    false,
    async function ({ name, to }) {
      return (await this.good(name)) && (await this.good(to))
        ? this.git(['branch', '-m', name, to])
        : { why: 'badname' };
    },
  ],
  dropBranch: [
    false,
    async function ({ name, force }) {
      return (await this.good(name)) ? this.git(['branch', force ? '-D' : '-d', name]) : null;
    },
  ],
  dropRemoteBranch: [
    false,
    async function ({ name }) {
      if (!(await this.good(name))) return null;
      const [r, ...b] = name.split('/');
      return this.far(['push', r, '--delete', 'refs/heads/' + b.join('/')]);
    },
  ],
  merge: [
    true,
    async function ({ name }) {
      return (await this.good(name)) ? this.git(['merge', '--no-edit', name]) : null;
    },
  ],
  rebase: [
    true,
    async function ({ name }) {
      return (await this.good(name)) ? this.git(['rebase', name], { timeout: WAIT.gitFar }) : null;
    },
  ],
  cherry: [
    true,
    async function ({ hash }) {
      return (await this.commit(hash)) ? this.git(['cherry-pick', hash]) : null;
    },
  ],
  revert: [
    true,
    async function ({ hash }) {
      if (!(await this.commit(hash))) return null;
      const p = (await this.git(['log', '-1', '--format=%P', hash])).out.trim().split(' ');
      return this.git(['revert', '--no-edit', ...(p.length > 1 ? ['-m', '1'] : []), hash]);
    },
  ],
  reset: [
    true,
    async function ({ hash, hard }) {
      if (!(await this.commit(hash))) return null;
      const go = () => this.git(['reset', '-q', hard ? '--hard' : '--mixed', hash]);
      return hard ? this.safe(go) : go();
    },
  ],
  carryOn: [
    true,
    async function ({ message }) {
      const d = this.doing();
      if (!d) return null;
      if ((await this.status()).files.some((f) => f.conflict)) return { why: 'left' };
      if (d === 'merge')
        return message?.trim()
          ? this.git(['commit', '-F', '-'], { input: message, timeout: WAIT.gitCommit })
          : this.git(['commit', '--no-edit'], { timeout: WAIT.gitCommit });
      return this.git([d, '--continue'], { timeout: WAIT.gitFar });
    },
  ],
  skip: [
    true,
    function () {
      const d = this.doing();
      return d && d !== 'merge' ? this.git([d, '--skip']) : null;
    },
  ],
  abort: [
    true,
    function () {
      const d = this.doing();
      return d ? this.git([d, '--abort']) : null;
    },
  ],
  resolve: [
    true,
    async function ({ path: file, picks, whole, sum: was }) {
      // picks: ours, theirs, both, or both the other way round, one for each conflict
      const f = await this.conflicted(file);
      if (!f) return { why: 'moved' };
      const c = this.conflict(f);
      const full = path.join(this.top, file);
      if (whole) {
        if (!/^(ours|theirs)$/.test(whole)) return null;
        if (c.gone === whole) return this.git(['rm', '-q', '-f', '--', file]);
        if (f.conflict !== 'DU' && f.conflict !== 'UD') {
          const r = await this.git(['checkout', '--' + whole, '--', file]);
          if (r.code !== 0) return r;
        }
        return this.git(['add', '--', file]);
      }
      if (
        c.sum !== was ||
        list(picks).length !== c.left ||
        !picks.every((x) => /^(ours|theirs|both|rev)$/.test(x))
      )
        return { why: 'moved' };
      let i = 0;
      const join = (a, b) => {
        const l = [...a, ...b];
        return l.map((x, k) => (k < l.length - 1 && !x.endsWith('\n') ? x + '\n' : x));
      };
      fs.writeFileSync(
        full,
        c.parts
          .flatMap((p) => {
            if (p.same) return p.same;
            const k = picks[i++];
            return k === 'ours'
              ? p.ours
              : k === 'theirs'
                ? p.theirs
                : k === 'both'
                  ? join(p.ours, p.theirs)
                  : join(p.theirs, p.ours);
          })
          .join(''),
      );
      return this.git(['add', '--', file]);
    },
  ],
  resolved: [
    false,
    async function ({ path: file }) {
      const f = await this.conflicted(file);
      if (!f) return { why: 'moved' };
      if (this.conflict(f).left) return { why: 'left' };
      return this.git(['add', '--', file]);
    },
  ],
  tag: [
    false,
    async function ({ name, hash }) {
      if (!(await this.good(name))) return { why: 'badname' };
      return this.git(['tag', name, ...((await this.commit(hash || '')) ? [hash] : [])]);
    },
  ],
  dropTag: [
    false,
    async function ({ name }) {
      return (await this.good(name)) ? this.git(['tag', '-d', name]) : null;
    },
  ],
  pushTag: [
    false,
    async function ({ name }) {
      const r = await this.remote();
      return !r
        ? { why: 'noremote' }
        : (await this.good(name))
          ? this.far(['push', r, 'refs/tags/' + name])
          : null;
    },
  ],
  stash: [
    true,
    function ({ message }) {
      return this.git(['stash', 'push', '-u', ...(message ? ['-m', String(message).slice(0, 300)] : [])]);
    },
  ],
  unstash: [
    true,
    async function ({ ref, hash, keep }) {
      return (await sameStash(this, ref, hash))
        ? this.git(['stash', keep ? 'apply' : 'pop', ref])
        : { why: 'moved' };
    },
  ],
  dropStash: [
    false,
    async function ({ ref, hash }) {
      if (!(await sameStash(this, ref, hash))) return { why: 'moved' };
      const title = (await this.git(['log', '-1', '--format=%s', hash])).out.trim();
      return { ...(await this.git(['stash', 'drop', ref])), more: { stash: { hash, title } } };
    },
  ],
  keepStash: [
    false,
    async function ({ hash, title }) {
      return (await this.commit(hash))
        ? this.git(['stash', 'store', '-m', String(title || 'stash').slice(0, 300), hash])
        : null;
    },
  ],
  /* for the GitHub screens */
  setRemote: [
    false,
    async function ({ name, url }) {
      return this.git(['remote', 'add', name, url]);
    },
  ],
  useFork: [
    false,
    async function ({ url, was }) {
      // the original becomes "upstream", your fork becomes "origin", and pushes go to the fork
      const names = await this.lines(['remote']);
      if (names.includes(was) && was !== 'upstream' && !names.includes('upstream')) {
        const r = await this.git(['remote', 'rename', was, 'upstream']);
        if (r.code !== 0) return r;
      }
      if ((await this.lines(['remote'])).includes('origin')) return { why: 'exists' };
      const r = await this.git(['remote', 'add', 'origin', url]);
      if (r.code !== 0) return r;
      await this.git(['config', 'remote.pushDefault', 'origin']);
      return this.far(['fetch', 'origin']);
    },
  ],
  takeBranch: [
    true,
    async function ({ remote, name }) {
      if (!(await this.good(name))) return null;
      const r = await this.far(['fetch', remote, `+refs/heads/${name}:refs/remotes/${remote}/${name}`]);
      if (r.code !== 0) return r;
      if ((await this.git(['show-ref', '--verify', '-q', 'refs/heads/' + name])).code !== 0)
        return this.git(['switch', '--track', '-c', name, `${remote}/${name}`]);
      const x = await this.git(['switch', name]);
      if (x.code !== 0) return x;
      const y = await this.git(['merge', '--ff-only', `${remote}/${name}`]);
      return y.code === 0 ? y : x;
    },
  ],
  takePr: [
    true,
    async function ({ remote, n }) {
      const b = 'pr-' + n;
      const r = await this.far(['fetch', remote, `refs/pull/${n}/head`]);
      if (r.code !== 0) return r;
      const has = (await this.git(['show-ref', '--verify', '-q', 'refs/heads/' + b])).code === 0;
      const x = await this.git(has ? ['switch', b] : ['switch', '--no-track', '-c', b, 'FETCH_HEAD']);
      if (x.code !== 0) return x;
      if (has) {
        const y = await this.git(['merge', '--ff-only', 'FETCH_HEAD']);
        return y.code === 0 ? y : x;
      }
      await this.git(['config', `branch.${b}.remote`, remote]);
      await this.git(['config', `branch.${b}.merge`, `refs/pull/${n}/head`]);
      return x;
    },
  ],
  addRemote: [
    false,
    async function ({ name, url }) {
      url = String(url || '').trim();
      if (!(await this.good(name))) return { why: 'badname' };
      if (!/^(https?:\/\/|ssh:\/\/|git@|\/|[A-Za-z]:[\\/])\S+$/.test(url)) return { why: 'badurl' };
      const r = await this.git(['remote', 'add', name, url]);
      return r.code === 0 ? this.far(['fetch', name]) : r;
    },
  ],
  dropRemote: [
    false,
    async function ({ name }) {
      return (await this.good(name)) ? this.git(['remote', 'remove', name]) : null;
    },
  ],
  who: [
    false,
    async function ({ name, email }) {
      name = String(name || '').trim();
      email = String(email || '').trim();
      if (!name || !/^\S+@\S+$/.test(email)) return { why: 'badwho' };
      const a = await this.git(['config', '--global', 'user.name', name]);
      return a.code === 0 ? this.git(['config', '--global', 'user.email', email]) : a;
    },
  ],
  ignore: [
    false,
    async function ({ path: file }) {
      file = String(file || '');
      const f = (await this.status()).files.find((x) => x.path === file && x.work === '?');
      if (!f || /[\r\n]/.test(file)) return null;
      const g = path.join(this.top, '.gitignore');
      let t = '';
      try {
        t = fs.readFileSync(g, 'utf8');
      } catch {
        /* new */
      }
      const nl = t.includes('\r\n') ? '\r\n' : '\n';
      fs.writeFileSync(
        g,
        t +
          (t && !t.endsWith('\n') ? nl : '') +
          '/' +
          file.replace(/([\\*?[\]!#])/g, '\\$1').replace(/ $/, '\\ ') +
          nl,
      );
      return { code: 0, out: '', err: '' };
    },
  ],
};
const patchOf = (f, hunks) =>
  [
    f.head[0],
    ...f.head.filter((l) => /^(--- |\+\+\+ )/.test(l)),
    ...hunks.flatMap((h) => [h.at, ...h.lines]),
    '',
  ].join('\n');
const sameStash = async (g, ref, hash) =>
  STASH.test(ref) &&
  HASH.test(hash) &&
  (await g.git(['rev-parse', '-q', '--verify', ref])).out.trim() === hash;
module.exports = { Git };
