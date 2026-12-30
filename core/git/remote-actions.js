/* Buttons of the Git panel about branches and other computers: fetch, pull, push, forks and pull requests on this computer. */
import { WAIT } from '../config.js';
import { HASH, readStatus } from './state.js';

export const REMOTES = {
  fetch: [
    false,
    function (git) {
      return git.far(['fetch', '--all', '--prune']);
    },
  ],
  pull: [
    true,
    async function (git, { rebase }) {
      const s = await readStatus(git);
      if (!s.upstream) return { why: 'noupstream' };
      const set = (
        await Promise.all(
          ['pull.rebase', `branch.${s.head}.rebase`, 'pull.ff'].map((k) => git.git(['config', k])),
        )
      ).some((r) => r.out.trim());
      return git.far(['pull', '--no-edit', ...(rebase ? ['--rebase'] : set ? [] : ['--no-rebase'])]);
    },
  ],
  push: [
    false,
    async function (git, { force }) {
      const s = await readStatus(git);
      if (s.detached) return { why: 'detached' };
      if (!s.oid) return { why: 'empty' };
      if (s.upstream && s.tracked) return git.far(['push', ...(force ? ['--force-with-lease'] : [])]);
      const r = await git.remote();
      return r ? git.far(['push', '-u', r, 'HEAD:refs/heads/' + s.head]) : { why: 'noremote' };
    },
  ],
  sync: [
    true,
    async function (git, b) {
      const p = await REMOTES.pull[1](git, b);
      return p?.code === 0 ? REMOTES.push[1](git, {}) : p;
    },
  ],
  pushTag: [
    false,
    async function (git, { name }) {
      const r = await git.remote();
      return !r
        ? { why: 'noremote' }
        : (await git.good(name))
          ? git.far(['push', r, 'refs/tags/' + name])
          : null;
    },
  ],
  /* for the GitHub screens */
  setRemote: [
    false,
    async function (git, { name, url }) {
      return git.git(['remote', 'add', name, url]);
    },
  ],
  addRemote: [
    false,
    async function (git, { name, url }) {
      url = String(url || '').trim();
      if (!(await git.good(name))) return { why: 'badname' };
      if (!/^(https?:\/\/|ssh:\/\/|git@|\/|[A-Za-z]:[\\/])\S+$/.test(url)) return { why: 'badurl' };
      const r = await git.git(['remote', 'add', name, url]);
      return r.code === 0 ? git.far(['fetch', name]) : r;
    },
  ],
  dropRemote: [
    false,
    async function (git, { name }) {
      return (await git.good(name)) ? git.git(['remote', 'remove', name]) : null;
    },
  ],
  useFork: [
    false,
    async function (git, { url, was }) {
      // the original becomes "upstream", your fork becomes "origin", and pushes go to the fork
      const names = await git.lines(['remote']);
      if (names.includes(was) && was !== 'upstream' && !names.includes('upstream')) {
        const r = await git.git(['remote', 'rename', was, 'upstream']);
        if (r.code !== 0) return r;
      }
      if ((await git.lines(['remote'])).includes('origin')) return { why: 'exists' };
      const r = await git.git(['remote', 'add', 'origin', url]);
      if (r.code !== 0) return r;
      await git.git(['config', 'remote.pushDefault', 'origin']);
      return git.far(['fetch', 'origin']);
    },
  ],
};

export const BRANCHES = {
  switch: [
    true,
    async function (git, { name, remote, hash }) {
      if (hash) return (await git.commit(hash)) ? git.git(['switch', '--detach', hash]) : null;
      if (!(await git.good(name))) return null;
      if (!remote) return git.git(['switch', name]);
      const local = name.split('/').slice(1).join('/');
      return (await git.git(['show-ref', '--verify', '-q', 'refs/heads/' + local])).code === 0
        ? git.git(['switch', local])
        : git.git(['switch', '--track', '-c', local, name]);
    },
  ],
  branch: [
    false,
    async function (git, { name, from, stay }) {
      if (!(await git.good(name))) return { why: 'badname' };
      const at = from ? [from] : [];
      if (from && !HASH.test(from) && !(await git.good(from))) return null;
      const born = (await readStatus(git)).oid;
      return git.git(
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
    async function (git, { name, to }) {
      return (await git.good(name)) && (await git.good(to))
        ? git.git(['branch', '-m', name, to])
        : { why: 'badname' };
    },
  ],
  dropBranch: [
    false,
    async function (git, { name, force }) {
      return (await git.good(name)) ? git.git(['branch', force ? '-D' : '-d', name]) : null;
    },
  ],
  dropRemoteBranch: [
    false,
    async function (git, { name }) {
      if (!(await git.good(name))) return null;
      const [r, ...b] = name.split('/');
      return git.far(['push', r, '--delete', 'refs/heads/' + b.join('/')]);
    },
  ],
  merge: [
    true,
    async function (git, { name }) {
      return (await git.good(name)) ? git.git(['merge', '--no-edit', name]) : null;
    },
  ],
  rebase: [
    true,
    async function (git, { name }) {
      return (await git.good(name)) ? git.git(['rebase', name], { timeout: WAIT.gitFar }) : null;
    },
  ],
  takeBranch: [
    true,
    async function (git, { remote, name }) {
      if (!(await git.good(name))) return null;
      const r = await git.far(['fetch', remote, `+refs/heads/${name}:refs/remotes/${remote}/${name}`]);
      if (r.code !== 0) return r;
      if ((await git.git(['show-ref', '--verify', '-q', 'refs/heads/' + name])).code !== 0)
        return git.git(['switch', '--track', '-c', name, `${remote}/${name}`]);
      const x = await git.git(['switch', name]);
      if (x.code !== 0) return x;
      const y = await git.git(['merge', '--ff-only', `${remote}/${name}`]);
      return y.code === 0 ? y : x;
    },
  ],
  takePr: [
    true,
    async function (git, { remote, n }) {
      const b = 'pr-' + n;
      const r = await git.far(['fetch', remote, `refs/pull/${n}/head`]);
      if (r.code !== 0) return r;
      const has = (await git.git(['show-ref', '--verify', '-q', 'refs/heads/' + b])).code === 0;
      const x = await git.git(has ? ['switch', b] : ['switch', '--no-track', '-c', b, 'FETCH_HEAD']);
      if (x.code !== 0) return x;
      if (has) {
        const y = await git.git(['merge', '--ff-only', 'FETCH_HEAD']);
        return y.code === 0 ? y : x;
      }
      await git.git(['config', `branch.${b}.remote`, remote]);
      await git.git(['config', `branch.${b}.merge`, `refs/pull/${n}/head`]);
      return x;
    },
  ],
};
