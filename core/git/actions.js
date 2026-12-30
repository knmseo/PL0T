/* Every button of the Git panel: [what it is called while it works, or false when it is quick, what to do]. */
import fs from 'fs';
import path from 'path';
import { WAIT } from '../config.js';
import * as programs from '../shared/programs.js';
import { list } from '../shared/values.js';
import { patchOf, readConflict } from './diff.js';
import { BRANCHES, REMOTES } from './remote-actions.js';
import * as snaps from './snapshots.js';
import { HASH, groupsOf, readStatus } from './state.js';

const STASH = /^stash@\{\d+\}$/;

const CHANGES = {
  init: [
    false,
    async function (git) {
      return programs.run('git', ['-C', git.root, 'init', '-b', 'main']);
    },
  ],
  stage: [
    false,
    function (git, { paths, all }) {
      return all
        ? git.git(['add', '-A'])
        : list(paths).length
          ? git.paths(['add', '-A'], paths.map(String))
          : null;
    },
  ],
  unstage: [
    false,
    function (git, { paths, all }) {
      return all
        ? git.git(['reset', '-q'])
        : list(paths).length
          ? git.paths(['reset', '-q'], paths.map(String))
          : null;
    },
  ],
  hunk: [
    false,
    async function (git, { path: file, id, from }) {
      // from: 'work' stages it, 'staged' unstages it
      const [f, h] = await git.hunk(file, id, from === 'staged');
      if (!h) return { why: 'moved' };
      return git.git(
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
    async function (git, { path: file, id }) {
      // the file is written out again from everything except this piece, so line endings come out right
      const [f, h] = await git.hunk(file, id);
      if (!h) return { why: 'moved' };
      const tmp = path.join(git.dir, 'pl0t-index-' + process.pid);
      const env = { GIT_INDEX_FILE: tmp };
      return git.safe(async () => {
        try {
          fs.copyFileSync(path.join(git.dir, 'index'), tmp);
          const rest = f.hunks.filter((x) => x !== h);
          if (rest.length) {
            const a = await git.git(['apply', '--cached', '--whitespace=nowarn', '--recount', '-'], {
              env,
              input: patchOf(f, rest),
            });
            if (a.code !== 0) return a;
          }
          return await git.git(['checkout-index', '-f', '--', file], { env });
        } finally {
          fs.rmSync(tmp, { force: true });
          fs.rmSync(tmp + '.lock', { force: true });
        }
      });
    },
  ],
  discard: [
    true,
    async function (git, { paths, all }) {
      const s = await readStatus(git);
      const pick = s.files.filter((f) => !f.conflict && f.work && (all || list(paths).includes(f.path)));
      if (!pick.length) return null;
      return git.safe(async () => {
        const old = pick.filter((f) => f.work !== '?').map((f) => f.path);
        const fresh = pick.filter((f) => f.work === '?');
        if (old.length) {
          const r = await git.paths(['restore', '--worktree'], old);
          if (r.code !== 0) return r;
        }
        for (const f of fresh) {
          const full = path.join(git.top, f.path);
          if (f.path.endsWith('/') || path.relative(git.top, full).startsWith('..')) continue;
          fs.rmSync(full, { force: true });
        }
        return { code: 0, out: '', err: '' };
      });
    },
  ],
  putBack: [
    true,
    async function (git) {
      const s = git.safety;
      if (!s) return null;
      const r = await snaps.undo(git.top, s.before, s.after);
      git.safety = null;
      return { code: 0, out: '', err: '', more: { done: r.done, kept: r.kept } };
    },
  ],
  ignore: [
    false,
    async function (git, { path: file }) {
      file = String(file || '');
      const f = (await readStatus(git)).files.find((x) => x.path === file && x.work === '?');
      if (!f || /[\r\n]/.test(file)) return null;
      const g = path.join(git.top, '.gitignore');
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

const COMMITS = {
  commit: [
    false,
    async function (git, { message, amend, all }) {
      message = String(message || '').trim();
      if (!message) return { why: 'nomessage' };
      if (all) {
        const a = await git.git(['add', '-A']);
        if (a.code !== 0) return a;
      }
      const s = await readStatus(git);
      const staged = s.files.filter((f) => f.staged).map((f) => f.path);
      const from = [];
      for (const g of await groupsOf(git, s.files))
        if (g.files.some((p) => staged.includes(p))) from.push({ chat: g.chat, n: g.n, title: g.title });
      const r = await git.git(['commit', '-F', '-', ...(amend ? ['--amend'] : [])], {
        input: message + '\n',
        timeout: WAIT.gitCommit,
      });
      if (r.code !== 0) return r;
      const h = (await git.git(['rev-parse', 'HEAD'])).out.trim();
      if (from.length) {
        const all = (git.agent.data.commits ||= {});
        all[h] = from.slice(0, 6);
        const k = Object.keys(all);
        for (const x of k.slice(0, Math.max(0, k.length - 1000))) delete all[x];
        git.agent.save();
      }
      return { ...r, more: { hash: h } };
    },
  ],
  uncommit: [
    false,
    async function (git) {
      const s = await readStatus(git);
      if (!s.oid) return null;
      const m = (await git.git(['log', '-1', '--format=%B'])).out.trim();
      const first = (await git.git(['rev-parse', '--verify', '-q', 'HEAD~1'])).code !== 0;
      const r = await git.git(first ? ['update-ref', '-d', 'HEAD'] : ['reset', '--soft', 'HEAD~1']);
      return { ...r, more: { message: m } };
    },
  ],
  cherry: [
    true,
    async function (git, { hash }) {
      return (await git.commit(hash)) ? git.git(['cherry-pick', hash]) : null;
    },
  ],
  revert: [
    true,
    async function (git, { hash }) {
      if (!(await git.commit(hash))) return null;
      const p = (await git.git(['log', '-1', '--format=%P', hash])).out.trim().split(' ');
      return git.git(['revert', '--no-edit', ...(p.length > 1 ? ['-m', '1'] : []), hash]);
    },
  ],
  reset: [
    true,
    async function (git, { hash, hard }) {
      if (!(await git.commit(hash))) return null;
      const go = () => git.git(['reset', '-q', hard ? '--hard' : '--mixed', hash]);
      return hard ? git.safe(go) : go();
    },
  ],
  tag: [
    false,
    async function (git, { name, hash }) {
      if (!(await git.good(name))) return { why: 'badname' };
      return git.git(['tag', name, ...((await git.commit(hash || '')) ? [hash] : [])]);
    },
  ],
  dropTag: [
    false,
    async function (git, { name }) {
      return (await git.good(name)) ? git.git(['tag', '-d', name]) : null;
    },
  ],
  who: [
    false,
    async function (git, { name, email }) {
      name = String(name || '').trim();
      email = String(email || '').trim();
      if (!name || !/^\S+@\S+$/.test(email)) return { why: 'badwho' };
      const a = await git.git(['config', '--global', 'user.name', name]);
      return a.code === 0 ? git.git(['config', '--global', 'user.email', email]) : a;
    },
  ],
};

const CONFLICTS = {
  carryOn: [
    true,
    async function (git, { message }) {
      const d = git.doing();
      if (!d) return null;
      if ((await readStatus(git)).files.some((f) => f.conflict)) return { why: 'left' };
      if (d === 'merge')
        return message?.trim()
          ? git.git(['commit', '-F', '-'], { input: message, timeout: WAIT.gitCommit })
          : git.git(['commit', '--no-edit'], { timeout: WAIT.gitCommit });
      return git.git([d, '--continue'], { timeout: WAIT.gitFar });
    },
  ],
  skip: [
    true,
    function (git) {
      const d = git.doing();
      return d && d !== 'merge' ? git.git([d, '--skip']) : null;
    },
  ],
  abort: [
    true,
    function (git) {
      const d = git.doing();
      return d ? git.git([d, '--abort']) : null;
    },
  ],
  resolve: [
    true,
    async function (git, { path: file, picks, whole, sum: was }) {
      // picks: ours, theirs, both, or both the other way round, one for each conflict
      const f = await git.conflicted(file);
      if (!f) return { why: 'moved' };
      const c = readConflict(git, f);
      const full = path.join(git.top, file);
      if (whole) {
        if (!/^(ours|theirs)$/.test(whole)) return null;
        if (c.gone === whole) return git.git(['rm', '-q', '-f', '--', file]);
        if (f.conflict !== 'DU' && f.conflict !== 'UD') {
          const r = await git.git(['checkout', '--' + whole, '--', file]);
          if (r.code !== 0) return r;
        }
        return git.git(['add', '--', file]);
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
      return git.git(['add', '--', file]);
    },
  ],
  resolved: [
    false,
    async function (git, { path: file }) {
      const f = await git.conflicted(file);
      if (!f) return { why: 'moved' };
      if (readConflict(git, f).left) return { why: 'left' };
      return git.git(['add', '--', file]);
    },
  ],
};

const STASHES = {
  stash: [
    true,
    function (git, { message }) {
      return git.git(['stash', 'push', '-u', ...(message ? ['-m', String(message).slice(0, 300)] : [])]);
    },
  ],
  unstash: [
    true,
    async function (git, { ref, hash, keep }) {
      return (await sameStash(git, ref, hash))
        ? git.git(['stash', keep ? 'apply' : 'pop', ref])
        : { why: 'moved' };
    },
  ],
  dropStash: [
    false,
    async function (git, { ref, hash }) {
      if (!(await sameStash(git, ref, hash))) return { why: 'moved' };
      const title = (await git.git(['log', '-1', '--format=%s', hash])).out.trim();
      return { ...(await git.git(['stash', 'drop', ref])), more: { stash: { hash, title } } };
    },
  ],
  keepStash: [
    false,
    async function (git, { hash, title }) {
      return (await git.commit(hash))
        ? git.git(['stash', 'store', '-m', String(title || 'stash').slice(0, 300), hash])
        : null;
    },
  ],
};

/* name: [does it change your files?, what it does] */
export const OPS = { ...CHANGES, ...COMMITS, ...CONFLICTS, ...STASHES, ...REMOTES, ...BRANCHES };

const sameStash = async (g, ref, hash) =>
  STASH.test(ref) &&
  HASH.test(hash) &&
  (await g.git(['rev-parse', '-q', '--verify', ref])).out.trim() === hash;
