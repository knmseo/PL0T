/* Pull requests and issues. Everything goes through GitHub's own gh program (gh.js).
   "base" is the repository a pull request goes to. "mine" is the one you push to. They differ when you work on a fork. */
import fs from 'fs';
import path from 'path';
import { MINUTE, WAIT } from '../config.js';
import { list } from '../shared/values.js';
import { ask, listOf, num, pages, repoOf, text, when } from './gh.js';
import { DO } from './github-actions.js';

const HOW = { added: 'A', removed: 'D', renamed: 'R', copied: 'C' };
const REVIEW = { APPROVED: 'approved', CHANGES_REQUESTED: 'changes', DISMISSED: 'dismissed' };
const TEMPLATES = [
  '.github/pull_request_template.md',
  '.github/PULL_REQUEST_TEMPLATE.md',
  'pull_request_template.md',
  'PULL_REQUEST_TEMPLATE.md',
  'docs/pull_request_template.md',
];

/* The repository a pull request goes to. d: what GitHub says about it; from: the remote that points to it, if one does */
const baseOf = (d, from, mine) => ({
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
});

/* Yours: the one you push to. d: the base, which is the same one when you don't work on a fork */
const mineOf = (m, d, remote) => ({
  repo: m.full_name,
  remote,
  fork: m.full_name !== d.full_name,
  push: !!m.permissions?.push,
  main: m.default_branch,
});

function runState(c) {
  if (c.status !== 'completed') return 'wait';
  if (c.conclusion === 'success') return 'ok';
  return /^(neutral|skipped)$/.test(c.conclusion) ? 'skip' : 'bad';
}

/* GitHub has two kinds of checks: runs, and the older statuses */
const checksOf = (runs, statuses) => [
  ...runs.map((c) => ({ name: c.name, url: c.html_url, state: runState(c) })),
  ...statuses.map((c) => ({
    name: c.context,
    url: c.target_url,
    state: { success: 'ok', pending: 'wait' }[c.state] || 'bad',
  })),
];

/* feature/new-cart -> New cart */
const asWords = (branch) =>
  branch
    .replace(/^.*\//, '')
    .replace(/[-_]+/g, ' ')
    .replace(/^./, (x) => x.toUpperCase());

function templateIn(top) {
  for (const f of TEMPLATES)
    try {
      return fs.readFileSync(path.join(top, f), 'utf8');
    } catch {
      /* the next place */
    }
  return '';
}

export class Hub {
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
    const from = hub.find((r) => r.repo.toLowerCase() === d.full_name.toLowerCase());
    return keep({
      me: me.data.login,
      base: baseOf(d, from, mine),
      mine: mineOf(m.data, d, mine.name),
      canPush: !!d.permissions?.push,
      canMerge: !!(d.permissions?.admin || d.permissions?.maintain),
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
    const cut = this.changedFiles(list(files));
    const rv = list(reviews).filter((r) => r.state !== 'PENDING');
    const last = new Map();
    for (const r of rv)
      if (/APPROVED|CHANGES_REQUESTED|DISMISSED/.test(r.state)) last.set(r.user?.login, r.state);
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
      talk: this.talkOf(list(said), rv),
      notes: list(notes).map((c) => ({
        ...this.note(c),
        path: c.path,
        line: c.line,
        was: c.original_line,
        side: c.side,
        to: c.in_reply_to_id || null,
      })),
      checks: checksOf(list(runs.data?.check_runs), list(old.data?.statuses)),
      waiting: list(d.requested_reviewers).map((x) => x.login),
      yes: [...last].filter(([, x]) => x === 'APPROVED').map(([k]) => k),
      no: [...last].filter(([, x]) => x === 'CHANGES_REQUESTED').map(([k]) => k),
    };
  }

  /* The files of a pull request, cut into pieces like any other change */
  changedFiles(files) {
    const cut = this.git.cut(
      files.map((f) => `diff --git a b\n${f.patch || ''}`).join('\n'),
      files.map((f) => ({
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
    return cut;
  }

  /* Comments and reviews together, oldest first */
  talkOf(comments, reviews) {
    return [
      ...comments.map((c) => ({ ...this.note(c), kind: 'comment' })),
      ...reviews
        .filter((r) => REVIEW[r.state] || r.body)
        .map((r) => ({
          ...this.note({ ...r, created_at: r.submitted_at }),
          kind: REVIEW[r.state] || 'comment',
        })),
    ].sort((a, b) => a.at - b.at);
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

  /* What this branch is compared with: the main branch as the base repository has it, as yours has it, or as it is here */
  async startOf(s, base) {
    const names = [s.base.remote && `${s.base.remote}/${base}`, `${s.mine.remote}/${base}`, base];
    for (const name of names.filter(Boolean)) {
      const r = await this.git.git(['rev-parse', '-q', '--verify', name + '^{commit}']);
      if (r.code === 0) return name;
    }
    return null;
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
    const ref = await this.startOf(s, base);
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
    const ends = [...new Set(cs.map((c) => c.issue?.n).filter(Boolean))].map((n) => `Closes #${n}`);
    return {
      title: (goal || (log.length === 1 ? log[0][1] : asWords(st.head))).slice(0, 200),
      body: [templateIn(g.top).trim(), lines.join('\n'), ends.join('\n')].filter(Boolean).join('\n\n'),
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
      r = await DO[op](this, b, s);
    } catch (e) {
      r = { why: 'failed', said: String(e.message) };
    }
    if (!r) return { why: 'bad' };
    return r;
  }
}
