'use strict';

/* Pull requests, issues, forks and new repositories. Everything goes through GitHub's own gh program, so this app never sees your sign-in.
   "base" is the repository a pull request goes to. "mine" is the one you push to. They differ when you work on a fork. */
const fs = require('fs');
const path = require('path');
const programs = require('./programs.js');
const desk = require('./desk.js');
const { MINUTE, MOST, WAIT } = require('./config.js');
const { atMost, list } = require('./shared/values.js');
const when = (t) => (t ? Date.parse(t) : 0);
const num = (n) => {
  n = Number(n);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const enc = encodeURIComponent;
const text = (x, n = 65000) =>
  String(x ?? '')
    .replace(/\r\n/g, '\n')
    .slice(0, n);
const NWO = /^[\w.-]+\/[\w.-]+$/;
const repoOf = (url) => {
  const m = /(?:^|@|\/\/|\.)github\.com[:/]+([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(String(url || ''));
  return m ? `${m[1]}/${m[2]}` : null;
};
const WHY = [
  ['hubless', /Resource not accessible|must have admin|not permitted/i],
  ['own', /own pull request/i],
  ['exists', /already exists/i],
  ['nothing', /No commits between/i],
  ['stalepr', /Head branch was modified|sha .* did not match|expected_head_sha/i],
  [
    'cantmerge',
    /not mergeable|merge conflict|required status|approving review|not allowed on this repository|is not allowed/i,
  ],
  ['slow', /rate limit|abuse/i],
];

/* One call to GitHub. Never throws: { ok, data } or { why, said } */
async function ask(method, where, body) {
  const r = await programs.run(
    'gh',
    [
      'api',
      '--hostname',
      'github.com',
      '-X',
      method,
      '-H',
      'Accept: application/vnd.github+json',
      where,
      ...(body ? ['--input', '-'] : []),
    ],
    {
      timeout: WAIT.github,
      input: body ? JSON.stringify(body) : undefined,
      env: { GH_PROMPT_DISABLED: '1', NO_COLOR: '1', GH_NO_UPDATE_NOTIFIER: '1' },
    },
  );
  if (r.code === null) return { why: 'nogh' };
  let data = null;
  try {
    data = r.out.trim() ? JSON.parse(r.out) : {};
  } catch {
    /* an error page */
  }
  if (r.code === 0) return { ok: true, data };
  const code = +(/HTTP (\d+)/.exec(r.err) || [])[1];
  const said =
    [data?.message, ...list(data?.errors).map((e) => e?.message || (typeof e === 'string' ? e : ''))]
      .filter(Boolean)
      .join('\n') || r.err.trim();
  if (r.code === 4 || code === 401 || /gh auth login/.test(r.err)) return { why: 'signedout' };
  const known = WHY.find(([, re]) => re.test(said));
  if (known) return { why: known[0], said };
  return {
    why:
      { 403: 'hubless', 404: 'nothere', 405: 'cantmerge', 409: 'stalepr', 422: 'refused' }[code] ||
      (/dial tcp|lookup|connect|timeout/i.test(r.err) || r.late ? 'network' : 'failed'),
    said,
  };
}

async function pages(where, most = 5) {
  const out = [];
  for (let p = 1; p <= most; p++) {
    const r = await ask('GET', `${where}${where.includes('?') ? '&' : '?'}per_page=100&page=${p}`);
    if (!r.ok) return p > 1 ? out : r;
    out.push(...list(r.data));
    if (list(r.data).length < 100) break;
  }
  return out;
}

const listOf = (s, what, state, most) =>
  `repos/${s.base.repo}/${what}?state=${state === 'closed' ? 'closed' : 'open'}&sort=updated&direction=desc&per_page=${most}`;

class Hub {
  constructor(git, send) {
    this.git = git;
    this.send = send;
    this.kept = null;
  }

  async remotes() {
    if (await this.git.open()) return [];
    return (await this.git.lines(['config', '--get-regexp', '^remote\\..*\\.url$']))
      .map((l) => /^remote\.(.+)\.url (.+)$/.exec(l))
      .filter(Boolean)
      .map((m) => ({ name: m[1], url: m[2], repo: repoOf(m[2]) }));
  }

  async state(again) {
    const rs = await this.remotes();
    const hub = rs.filter((r) => r.repo);
    const mine = hub.find((r) => r.name === 'origin') || hub.find((r) => r.name !== 'upstream') || hub[0];
    const up = hub.find((r) => r.name === 'upstream' && r !== mine);
    const key = [mine?.repo, up?.repo, rs.length].join();
    if (!again && this.kept?.key === key && Date.now() - this.kept.at < 5 * MINUTE) return this.kept.s;
    const keep = (s) => {
      this.kept = s.why ? null : { key, at: Date.now(), s };
      return s;
    };
    const me = await ask('GET', 'user');
    if (!me.ok) return keep(me);
    if (!mine) return keep({ me: me.data.login, none: true, elsewhere: rs.length > 0 });
    const m = await ask('GET', 'repos/' + mine.repo);
    if (!m.ok) return keep({ ...m, repo: mine.repo });
    const wants = up?.repo || (m.data.fork && m.data.parent?.full_name);
    const b =
      wants && wants.toLowerCase() !== m.data.full_name.toLowerCase()
        ? await ask('GET', 'repos/' + wants)
        : m;
    const d = b.ok ? b.data : m.data;
    const p = d.permissions || {};
    const from = hub.find((r) => r.repo.toLowerCase() === d.full_name.toLowerCase());
    return keep({
      me: me.data.login,
      base: {
        repo: d.full_name,
        owner: d.owner?.login,
        url: d.html_url,
        main: d.default_branch,
        private: !!d.private,
        issues: d.has_issues !== false,
        remote: from?.name || null,
        ssh: /^(git@|ssh:)/.test((from || mine).url),
        methods: [
          d.allow_merge_commit !== false && 'merge',
          d.allow_squash_merge !== false && 'squash',
          d.allow_rebase_merge !== false && 'rebase',
        ].filter(Boolean),
        drop: !!d.delete_branch_on_merge,
      },
      mine: {
        repo: m.data.full_name,
        remote: mine.name,
        fork: m.data.full_name !== d.full_name,
        push: !!m.data.permissions?.push,
        main: m.data.default_branch,
      },
      canPush: !!p.push,
      canMerge: !!(p.admin || p.maintain),
    });
  }

  async need() {
    const s = await this.state();
    return s.base ? s : null;
  }

  one = (s) => (p) => ({
    n: p.number,
    title: p.title,
    who: p.user?.login || 'ghost',
    draft: !!p.draft,
    state: p.merged_at ? 'merged' : p.state,
    head: p.head?.ref,
    from: p.head?.repo?.full_name || '',
    base: p.base?.ref,
    at: when(p.updated_at),
    forMe: list(p.requested_reviewers).some((x) => x.login === s.me),
    mine: p.user?.login === s.me,
    labels: list(p.labels).map((l) => l.name),
    who2: list(p.assignees).map((x) => x.login),
    replies: p.comments || 0,
  });

  async prs(state) {
    const s = await this.need();
    if (!s) return { why: 'nothere' };
    const r = await ask('GET', listOf(s, 'pulls', state, 60));
    if (!r.ok) return r;
    const h = (await this.git.status()).head;
    const rows = r.data.map(this.one(s));
    return {
      rows,
      here: rows.find((x) => x.state === 'open' && x.head === h && x.from === s.mine.repo)?.n || null,
      branch: h,
    };
  }

  async issues(state) {
    const s = await this.need();
    if (!s) return { why: 'nothere' };
    const r = await ask('GET', listOf(s, 'issues', state, 100));
    return r.ok ? { rows: r.data.filter((x) => !x.pull_request).map(this.one(s)) } : r;
  }

  note = (c) => ({ id: c.id, who: c.user?.login || 'ghost', at: when(c.created_at), body: text(c.body) });

  async issue(n) {
    const s = await this.need();
    if (!s || !num(n)) return { why: 'nothere' };
    const at = `repos/${s.base.repo}/issues/${num(n)}`;
    const [i, c] = await Promise.all([ask('GET', at), pages(at + '/comments')]);
    if (!i.ok) return i;
    return {
      ...this.one(s)(i.data),
      body: text(i.data.body),
      url: i.data.html_url,
      made: when(i.data.created_at),
      talk: list(c).map(this.note),
    };
  }

  async pr(n) {
    const s = await this.need();
    if (!s || !num(n)) return { why: 'nothere' };
    const at = `repos/${s.base.repo}/pulls/${num(n)}`;
    let p = await ask('GET', at);
    if (!p.ok) return p;
    if (p.data.state === 'open' && p.data.mergeable == null) {
      await new Promise((ok) => setTimeout(ok, WAIT.githubAgain));
      const q = await ask('GET', at);
      if (q.ok) p = q;
    }
    const d = p.data;
    const sha = d.head.sha; // GitHub works out conflicts only when asked
    const [files, said, reviews, notes, runs, old] = await Promise.all([
      pages(at + '/files', 3),
      pages(`repos/${s.base.repo}/issues/${num(n)}/comments`),
      pages(at + '/reviews'),
      pages(at + '/comments'),
      ask('GET', `repos/${s.base.repo}/commits/${sha}/check-runs?per_page=100`),
      ask('GET', `repos/${s.base.repo}/commits/${sha}/status`),
    ]);
    const HOW = { added: 'A', removed: 'D', renamed: 'R', copied: 'C' };
    const cut = this.git.cut(
      list(files)
        .map((f) => `diff --git a b\n${f.patch || ''}`)
        .join('\n'),
      list(files).map((f) => ({
        path: f.filename,
        how: HOW[f.status] || 'M',
        ...(f.previous_filename ? { from: f.previous_filename } : {}),
      })),
    );
    cut.forEach((f, i) => {
      f.add = files[i].additions;
      f.del = files[i].deletions;
      if (!files[i].patch && files[i].changes) f.cutoff = true;
      else if (!files[i].patch && f.how !== 'R') f.binary = true;
    });
    const KIND = { APPROVED: 'approved', CHANGES_REQUESTED: 'changes', DISMISSED: 'dismissed' };
    const rv = list(reviews).filter((r) => r.state !== 'PENDING');
    const last = new Map();
    for (const r of rv)
      if (/APPROVED|CHANGES_REQUESTED|DISMISSED/.test(r.state)) last.set(r.user?.login, r.state);
    const talk = [
      ...list(said).map((c) => ({ ...this.note(c), kind: 'comment' })),
      ...rv
        .filter((r) => KIND[r.state] || r.body)
        .map((r) => ({
          ...this.note({ ...r, created_at: r.submitted_at }),
          kind: KIND[r.state] || 'comment',
        })),
    ].sort((a, b) => a.at - b.at);
    const checks = [
      ...list(runs.data?.check_runs).map((c) => ({
        name: c.name,
        url: c.html_url,
        state:
          c.status !== 'completed'
            ? 'wait'
            : /^(success)$/.test(c.conclusion)
              ? 'ok'
              : /^(neutral|skipped)$/.test(c.conclusion)
                ? 'skip'
                : 'bad',
      })),
      ...list(old.data?.statuses).map((c) => ({
        name: c.context,
        url: c.target_url,
        state: { success: 'ok', pending: 'wait' }[c.state] || 'bad',
      })),
    ];
    return {
      ...this.one(s)(d),
      body: text(d.body),
      url: d.html_url,
      made: when(d.created_at),
      sha,
      same: d.head.repo?.full_name === s.base.repo,
      commits: d.commits,
      add: d.additions,
      del: d.deletions,
      mergeable: d.mergeable,
      step: d.mergeable_state,
      mergedBy: d.merged_by?.login || '',
      files: cut,
      more: d.changed_files > cut.length,
      talk,
      notes: list(notes).map((c) => ({
        ...this.note(c),
        path: c.path,
        line: c.line,
        was: c.original_line,
        side: c.side,
        to: c.in_reply_to_id || null,
      })),
      checks,
      waiting: list(d.requested_reviewers).map((x) => x.login),
      yes: [...last].filter(([, x]) => x === 'APPROVED').map(([k]) => k),
      no: [...last].filter(([, x]) => x === 'CHANGES_REQUESTED').map(([k]) => k),
    };
  }

  async people() {
    const s = await this.need();
    if (!s) return { rows: [] };
    const r = await pages(`repos/${s.base.repo}/assignees`, 2);
    return {
      rows: list(r)
        .map((x) => x.login)
        .filter((x) => x !== s.me),
    };
  }

  /* What a new pull request from this branch could say: the plan's goal as the title, its steps or commits as the text */
  async draft() {
    const s = await this.need();
    if (!s) return { why: 'nothere' };
    const g = this.git;
    const st = await g.status();
    const base = s.base.main;
    if (st.detached) return { why: 'detached' };
    if (st.head === base && !s.mine.fork) return { onMain: true, base };
    const from = [s.base.remote && `${s.base.remote}/${base}`, `${s.mine.remote}/${base}`, base];
    let ref = null;
    for (const r of from)
      if (r && (await g.git(['rev-parse', '-q', '--verify', r + '^{commit}'])).code === 0) {
        ref = r;
        break;
      }
    if (!ref) return { why: 'nobase', base };
    const log = (
      await g.lines(['log', '--reverse', '-n', '200', '--no-merges', '--format=%H%x1f%s', `${ref}..HEAD`])
    ).map((l) => l.split('\x1f'));
    if (!log.length) return { nothing: true, base };
    const chats = new Map();
    const lines = [];
    for (const [h, title] of log) {
      const f = this.git.agent.data.commits?.[h];
      for (const x of list(f)) {
        const c = this.git.agent.data.chats.find((y) => y.id === x.chat);
        if (c) chats.set(c.id, c);
      }
      lines.push('- ' + title);
    }
    const cs = [...chats.values()];
    const goal = cs.length === 1 && cs[0].plan?.goal;
    let form = '';
    for (const f of [
      '.github/pull_request_template.md',
      '.github/PULL_REQUEST_TEMPLATE.md',
      'pull_request_template.md',
      'PULL_REQUEST_TEMPLATE.md',
      'docs/pull_request_template.md',
    ])
      try {
        form = fs.readFileSync(path.join(g.top, f), 'utf8');
        break;
      } catch {
        /* the next place */
      }
    const ends = [...new Set(cs.map((c) => c.issue?.n).filter(Boolean))].map((n) => `Closes #${n}`);
    return {
      title: (
        goal ||
        (log.length === 1
          ? log[0][1]
          : st.head
              .replace(/^.*\//, '')
              .replace(/[-_]+/g, ' ')
              .replace(/^./, (x) => x.toUpperCase()))
      ).slice(0, 200),
      body: [form.trim(), lines.join('\n'), ends.join('\n')].filter(Boolean).join('\n\n'),
      base,
      head: st.head,
      commits: log.length,
      unpushed: !st.tracked || st.ahead > 0,
      dirty: st.files.length,
    };
  }

  async act(b) {
    const op = String(b.op || '');
    if (!Object.hasOwn(DO, op)) return { why: 'unknown' };
    const s = await this.state();
    if (s.why && op !== 'publish') return s;
    if (!s.base && op !== 'publish') return { why: 'nothere' };
    let r;
    try {
      r = await DO[op].call(this, b, s);
    } catch (e) {
      r = { why: 'failed', said: String(e.message) };
    }
    if (!r) return { why: 'bad' };
    return r;
  }
}

const DO = {
  async create({ title, body, base, draft }, s) {
    title = text(title, 250).trim();
    if (!title) return { why: 'notitle' };
    const st = await this.git.status();
    if (st.detached || (st.head === s.base.main && !s.mine.fork)) return { why: 'onmain' };
    if (!s.mine.push) return { why: 'mustfork' };
    if (!st.tracked || st.ahead) {
      const p = await this.git.act({ op: 'push' });
      if (!p.ok) return p;
    }
    const now = await this.git.status();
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
  comment({ n, body }, s) {
    return num(n) && text(body).trim()
      ? ask('POST', `repos/${s.base.repo}/issues/${num(n)}/comments`, { body: text(body) })
      : { why: 'nomessage' };
  },
  review({ n, how, body, sha }, s) {
    const event = { approve: 'APPROVE', changes: 'REQUEST_CHANGES' }[how];
    if (!num(n) || !event) return null;
    if (event !== 'APPROVE' && !text(body).trim()) return { why: 'nomessage' };
    return ask('POST', `repos/${s.base.repo}/pulls/${num(n)}/reviews`, {
      event,
      body: text(body),
      ...(/^[0-9a-f]{40}$/.test(sha) ? { commit_id: sha } : {}),
    });
  },
  note({ n, path: file, line, side, body, sha }, s) {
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
  answer({ n, id, body }, s) {
    return num(n) && num(id) && text(body).trim()
      ? ask('POST', `repos/${s.base.repo}/pulls/${num(n)}/comments/${num(id)}/replies`, { body: text(body) })
      : { why: 'nomessage' };
  },
  /* Merging belongs to whoever owns the main repository, whatever GitHub itself would let a collaborator do */
  async merge({ n, how, sha, drop }, s) {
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
    await this.git.act({ op: 'fetch' });
    return { ok: true, dropped, base: p.data.base.ref };
  },
  async open({ n, kind, open }, s) {
    return num(n)
      ? ask('PATCH', `repos/${s.base.repo}/${kind === 'pr' ? 'pulls' : 'issues'}/${num(n)}`, {
          state: open ? 'open' : 'closed',
        })
      : null;
  },
  edit({ n, kind, title, body }, s) {
    title = text(title, 250).trim();
    return num(n) && title
      ? ask('PATCH', `repos/${s.base.repo}/${kind === 'pr' ? 'pulls' : 'issues'}/${num(n)}`, {
          title,
          body: text(body),
        })
      : { why: 'notitle' };
  },
  reviewer({ n, who }, s) {
    return num(n) && /^[\w-]+$/.test(who)
      ? ask('POST', `repos/${s.base.repo}/pulls/${num(n)}/requested_reviewers`, { reviewers: [who] })
      : null;
  },
  update({ n, sha }, s) {
    return num(n)
      ? ask(
          'PUT',
          `repos/${s.base.repo}/pulls/${num(n)}/update-branch`,
          /^[0-9a-f]{40}$/.test(sha) ? { expected_head_sha: sha } : {},
        )
      : null;
  },
  async ready({ n, draft }, s) {
    if (!num(n)) return null;
    const r = await programs.run(
      'gh',
      ['pr', 'ready', String(num(n)), '-R', s.base.repo, ...(draft ? ['--undo'] : [])],
      { timeout: WAIT.github, env: { GH_PROMPT_DISABLED: '1' } },
    );
    return r.code === 0 ? { ok: true } : { why: 'failed', said: r.err.trim() };
  },
  async checkout({ n }, s) {
    const p = num(n) && (await ask('GET', `repos/${s.base.repo}/pulls/${num(n)}`));
    if (!p?.ok) return p || null;
    const mine = [s.base, s.mine].find((x) => x.repo === p.data.head.repo?.full_name && x.remote);
    const r = s.base.remote || s.mine.remote;
    if (!mine && !s.base.remote) return { why: 'noparent' };
    return this.git.act(
      mine
        ? { op: 'takeBranch', remote: mine.remote, name: p.data.head.ref }
        : { op: 'takePr', remote: r, n: num(n) },
    );
  },
  async newIssue({ title, body }, s) {
    title = text(title, 250).trim();
    if (!title) return { why: 'notitle' };
    const r = await ask('POST', `repos/${s.base.repo}/issues`, { title, body: text(body) });
    return r.ok ? { ok: true, n: r.data.number } : r;
  },
  take({ n, off }, s) {
    return num(n)
      ? ask(off ? 'DELETE' : 'POST', `repos/${s.base.repo}/issues/${num(n)}/assignees`, { assignees: [s.me] })
      : null;
  },
  async fork(_, s) {
    if (s.mine.fork) return { why: 'forked' };
    const r = await ask('POST', `repos/${s.base.repo}/forks`, {});
    if (!r.ok) return r;
    const repo = r.data.full_name;
    if (repo.toLowerCase() === s.base.repo.toLowerCase()) return { why: 'ownrepo' };
    for (let i = 0; i < 20; i++) {
      if ((await ask('GET', 'repos/' + repo)).ok) break;
      await new Promise((ok) => setTimeout(ok, WAIT.githubAgain));
    }
    const g = await this.git.act({
      op: 'useFork',
      url: s.base.ssh ? r.data.ssh_url : r.data.clone_url,
      was: s.mine.remote,
    });
    this.kept = null;
    return g.ok ? { ok: true, repo } : g;
  },
  async syncFork(_, s) {
    if (!s.mine.fork) return null;
    const r = await ask('POST', `repos/${s.mine.repo}/merge-upstream`, { branch: s.mine.main });
    if (r.ok) await this.git.act({ op: 'fetch' });
    return r.ok ? { ok: true } : r;
  },
  /* A new repository on GitHub from a project that has none */
  async publish({ name, open }) {
    name = String(name || '')
      .trim()
      .replace(/\s+/g, '-');
    if (!/^[\w.-]{1,100}$/.test(name)) return { why: 'badname' };
    if (await this.git.open()) return { why: 'norepo' };
    if (!(await this.git.status()).oid) return { why: 'empty' };
    if ((await this.remotes()).length) return { why: 'hasremote' };
    const r = await ask('POST', 'user/repos', { name, private: !open });
    if (!r.ok) return r;
    this.kept = null;
    const a = await this.git.act({ op: 'setRemote', name: 'origin', url: r.data.clone_url });
    if (!a.ok) return a;
    const p = await this.git.act({ op: 'push' });
    return p.ok ? { ok: true, url: r.data.html_url } : p;
  },
};

/* The projects you can download, and downloading one */
async function repos() {
  const r = await pages('user/repos?sort=pushed&affiliation=owner,collaborator,organization_member', 2);
  return r.why
    ? r
    : {
        rows: r.map((x) => ({
          repo: x.full_name,
          note: text(x.description, 140),
          private: !!x.private,
          fork: !!x.fork,
          at: when(x.pushed_at),
          ssh: false,
        })),
        into: into(),
      };
}

const into = () => {
  const last = desk.listed().find((x) => !x.gone);
  return last
    ? path.dirname(last.path)
    : ['Projects', 'Documents', 'Desktop']
        .map((n) => path.join(require('os').homedir(), n))
        .find(desk.isDir) || require('os').homedir();
};
let getting = null;

async function download({ from, to }, send) {
  from = String(from || '')
    .trim()
    .replace(/\/+$/, '');
  if (getting) return { why: 'busy' };
  const m = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:\/.*)?$/i.exec(from);
  const url = NWO.test(from)
    ? `https://github.com/${from}.git`
    : m
      ? `https://github.com/${m[1]}.git`
      : /^(https:\/\/|git@|ssh:\/\/)[^\s]+$/.test(from)
        ? from
        : null;
  if (!url) return { why: 'badurl' };
  const dir = desk.clean(to);
  const name = url
    .replace(/\.git$/, '')
    .split(/[/:]/)
    .pop();
  if (!desk.isDir(dir)) return { why: 'nofolder' };
  if (!name || /^\.+$/.test(name)) return { why: 'badurl' };
  const dest = path.join(dir, name);
  if (fs.existsSync(dest)) return { why: 'there', dest };
  const go = (extra) =>
    new Promise((done) => {
      const c = programs.start('git', [...extra, 'clone', '--progress', '--', url, dest], {
        stdio: ['ignore', 'ignore', 'pipe'],
        env: {
          GIT_TERMINAL_PROMPT: '0',
          GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || 'ssh -o BatchMode=yes',
        },
      });
      if (!c) return done({ why: 'nogit' });
      getting = c;
      let err = '';
      let part = null;
      const tell = atMost(WAIT.download, () =>
        send({ type: 'download', download: { name, part: part[1], n: +part[2] } }),
      );
      c.stderr.setEncoding('utf8');
      c.stderr.on('data', (d) => {
        err = (err + d).slice(-MOST.errors);
        part = [...d.matchAll(/(Receiving objects|Resolving deltas|Updating files):\s+(\d+)%/g)].pop();
        if (part) tell();
      });
      c.on('error', () => done({ why: 'nogit' }));
      c.on('close', (code) =>
        done(
          code === 0
            ? { ok: true, path: dest }
            : {
                why: /could not read|Authentication failed|Permission denied|terminal prompts|not found|403/i.test(
                  err,
                )
                  ? 'noentry'
                  : /resolve host|unable to access/i.test(err)
                    ? 'network'
                    : 'failed',
                said: err.trim().slice(-1500),
              },
        ),
      );
    });
  try {
    let r = await go([]);
    if (r.why === 'noentry') {
      const k = await ghKey();
      if (k) {
        fs.rmSync(dest, { recursive: true, force: true });
        r = await go(k);
      }
    }
    return r;
  } finally {
    getting = null;
  }
}

/* Lets git borrow gh's sign-in for one command */
async function ghKey() {
  const gh = programs.find('gh');
  if (!gh || (await programs.run('gh', ['auth', 'token', '--hostname', 'github.com'])).code !== 0)
    return null;
  const k = 'credential.https://github.com.helper';
  return ['-c', k + '=', '-c', `${k}=!"${gh.file.replace(/\\/g, '/')}" auth git-credential`];
}

module.exports = {
  Hub,
  repos,
  download,
  ghKey,
  repoOf,
  stopDownload: () => programs.kill(getting),
  downloading: () => !!getting,
};
