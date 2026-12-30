/* Every button of the GitHub tab. Whoever owns the main repository merges; nobody else is offered it. */
import { WAIT } from '../config.js';
import * as programs from '../shared/programs.js';
import { ask, enc, num, text } from './gh.js';

export const DO = {
  async create(hub, { title, body, base, draft }, s) {
    title = text(title, 250).trim();
    if (!title) return { why: 'notitle' };
    const st = await hub.git.status();
    if (st.detached || (st.head === s.base.main && !s.mine.fork)) return { why: 'onmain' };
    if (!s.mine.push) return { why: 'mustfork' };
    if (!st.tracked || st.ahead) {
      const p = await hub.git.act({ op: 'push' });
      if (!p.ok) return p;
    }
    const now = await hub.git.status();
    const head = now.upstream?.startsWith(s.mine.remote + '/')
      ? now.upstream.slice(s.mine.remote.length + 1)
      : now.head;
    const r = await ask('POST', `repos/${s.base.repo}/pulls`, {
      title,
      body: text(body),
      base: text(base, 200) || s.base.main,
      head: s.mine.fork ? `${s.mine.repo.split('/')[0]}:${head}` : head,
      draft: !!draft,
    });
    return r.ok
      ? { ok: true, n: r.data.number }
      : { ...r, why: { exists: 'prexists', nothing: 'nodiff' }[r.why] || r.why };
  },
  comment(hub, { n, body }, s) {
    return num(n) && text(body).trim()
      ? ask('POST', `repos/${s.base.repo}/issues/${num(n)}/comments`, { body: text(body) })
      : { why: 'nomessage' };
  },
  review(hub, { n, how, body, sha }, s) {
    const event = { approve: 'APPROVE', changes: 'REQUEST_CHANGES' }[how];
    if (!num(n) || !event) return null;
    if (event !== 'APPROVE' && !text(body).trim()) return { why: 'nomessage' };
    return ask('POST', `repos/${s.base.repo}/pulls/${num(n)}/reviews`, {
      event,
      body: text(body),
      ...(/^[0-9a-f]{40}$/.test(sha) ? { commit_id: sha } : {}),
    });
  },
  note(hub, { n, path: file, line, side, body, sha }, s) {
    return num(n) && num(line) && text(body).trim() && /^[0-9a-f]{40}$/.test(sha)
      ? ask('POST', `repos/${s.base.repo}/pulls/${num(n)}/comments`, {
          body: text(body),
          commit_id: sha,
          path: text(file, 1000),
          line: num(line),
          side: side === 'LEFT' ? 'LEFT' : 'RIGHT',
        })
      : { why: 'nomessage' };
  },
  answer(hub, { n, id, body }, s) {
    return num(n) && num(id) && text(body).trim()
      ? ask('POST', `repos/${s.base.repo}/pulls/${num(n)}/comments/${num(id)}/replies`, { body: text(body) })
      : { why: 'nomessage' };
  },
  /* Merging belongs to whoever owns the main repository, whatever GitHub itself would let a collaborator do */
  async merge(hub, { n, how, sha, drop }, s) {
    if (!s.canMerge) return { why: 'notowner' };
    if (!num(n) || !s.base.methods.includes(how) || !/^[0-9a-f]{40}$/.test(sha)) return null;
    const p = await ask('GET', `repos/${s.base.repo}/pulls/${num(n)}`);
    if (!p.ok) return p;
    const r = await ask('PUT', `repos/${s.base.repo}/pulls/${num(n)}/merge`, { merge_method: how, sha });
    if (!r.ok) return r;
    let dropped = false;
    if (drop && p.data.head.repo?.full_name === s.base.repo && p.data.head.ref !== s.base.main)
      dropped = !!(
        await ask(
          'DELETE',
          `repos/${s.base.repo}/git/refs/heads/${p.data.head.ref.split('/').map(enc).join('/')}`,
        )
      ).ok;
    await hub.git.act({ op: 'fetch' });
    return { ok: true, dropped, base: p.data.base.ref };
  },
  async open(hub, { n, kind, open }, s) {
    return num(n)
      ? ask('PATCH', `repos/${s.base.repo}/${kind === 'pr' ? 'pulls' : 'issues'}/${num(n)}`, {
          state: open ? 'open' : 'closed',
        })
      : null;
  },
  edit(hub, { n, kind, title, body }, s) {
    title = text(title, 250).trim();
    return num(n) && title
      ? ask('PATCH', `repos/${s.base.repo}/${kind === 'pr' ? 'pulls' : 'issues'}/${num(n)}`, {
          title,
          body: text(body),
        })
      : { why: 'notitle' };
  },
  reviewer(hub, { n, who }, s) {
    return num(n) && /^[\w-]+$/.test(who)
      ? ask('POST', `repos/${s.base.repo}/pulls/${num(n)}/requested_reviewers`, { reviewers: [who] })
      : null;
  },
  update(hub, { n, sha }, s) {
    return num(n)
      ? ask(
          'PUT',
          `repos/${s.base.repo}/pulls/${num(n)}/update-branch`,
          /^[0-9a-f]{40}$/.test(sha) ? { expected_head_sha: sha } : {},
        )
      : null;
  },
  async ready(hub, { n, draft }, s) {
    if (!num(n)) return null;
    const r = await programs.run(
      'gh',
      ['pr', 'ready', String(num(n)), '-R', s.base.repo, ...(draft ? ['--undo'] : [])],
      { timeout: WAIT.github, env: { GH_PROMPT_DISABLED: '1' } },
    );
    return r.code === 0 ? { ok: true } : { why: 'failed', said: r.err.trim() };
  },
  async checkout(hub, { n }, s) {
    const p = num(n) && (await ask('GET', `repos/${s.base.repo}/pulls/${num(n)}`));
    if (!p?.ok) return p || null;
    const mine = [s.base, s.mine].find((x) => x.repo === p.data.head.repo?.full_name && x.remote);
    const r = s.base.remote || s.mine.remote;
    if (!mine && !s.base.remote) return { why: 'noparent' };
    return hub.git.act(
      mine
        ? { op: 'takeBranch', remote: mine.remote, name: p.data.head.ref }
        : { op: 'takePr', remote: r, n: num(n) },
    );
  },
  async newIssue(hub, { title, body }, s) {
    title = text(title, 250).trim();
    if (!title) return { why: 'notitle' };
    const r = await ask('POST', `repos/${s.base.repo}/issues`, { title, body: text(body) });
    return r.ok ? { ok: true, n: r.data.number } : r;
  },
  take(hub, { n, off }, s) {
    return num(n)
      ? ask(off ? 'DELETE' : 'POST', `repos/${s.base.repo}/issues/${num(n)}/assignees`, { assignees: [s.me] })
      : null;
  },
  async fork(hub, _, s) {
    if (s.mine.fork) return { why: 'forked' };
    const r = await ask('POST', `repos/${s.base.repo}/forks`, {});
    if (!r.ok) return r;
    const repo = r.data.full_name;
    if (repo.toLowerCase() === s.base.repo.toLowerCase()) return { why: 'ownrepo' };
    for (let i = 0; i < 20; i++) {
      if ((await ask('GET', 'repos/' + repo)).ok) break;
      await new Promise((ok) => setTimeout(ok, WAIT.githubAgain));
    }
    const g = await hub.git.act({
      op: 'useFork',
      url: s.base.ssh ? r.data.ssh_url : r.data.clone_url,
      was: s.mine.remote,
    });
    hub.kept = null;
    return g.ok ? { ok: true, repo } : g;
  },
  async syncFork(hub, _, s) {
    if (!s.mine.fork) return null;
    const r = await ask('POST', `repos/${s.mine.repo}/merge-upstream`, { branch: s.mine.main });
    if (r.ok) await hub.git.act({ op: 'fetch' });
    return r.ok ? { ok: true } : r;
  },
  /* A new repository on GitHub from a project that has none */
  async publish(hub, { name, open }) {
    name = String(name || '')
      .trim()
      .replace(/\s+/g, '-');
    if (!/^[\w.-]{1,100}$/.test(name)) return { why: 'badname' };
    if (await hub.git.open()) return { why: 'norepo' };
    if (!(await hub.git.status()).oid) return { why: 'empty' };
    if ((await hub.remotes()).length) return { why: 'hasremote' };
    const r = await ask('POST', 'user/repos', { name, private: !open });
    if (!r.ok) return r;
    hub.kept = null;
    const a = await hub.git.act({ op: 'setRemote', name: 'origin', url: r.data.clone_url });
    if (!a.ok) return a;
    const p = await hub.git.act({ op: 'push' });
    return p.ok ? { ok: true, url: r.data.html_url } : p;
  },
};
