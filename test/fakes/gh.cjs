#!/usr/bin/env node
/* Stands in for GitHub in the tests. Knows the few calls PL0T makes, keeps its data in $FAKE_HUB/db.json and really merges in bare repositories. */
let method = 'GET';
let where = '';
let body = {};
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const a = process.argv.slice(2);
const HUB = process.env.FAKE_HUB;
const FILE = path.join(HUB, 'db.json');
const db = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const save = () => fs.writeFileSync(FILE, JSON.stringify(db));
const out = (x) => {
  if (method !== 'GET') save();
  process.stdout.write(JSON.stringify(x));
  process.exit(0);
};
const no = (code, message, errors) => {
  process.stdout.write(JSON.stringify({ message, errors, status: String(code) }));
  process.stderr.write(`gh: ${message} (HTTP ${code})\n`);
  process.exit(1);
};
const bare = (repo) => path.join(HUB, repo + '.git');
const git = (repo, ...x) =>
  execFileSync('git', ['-C', bare(repo), ...x], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'GitHub',
      GIT_AUTHOR_EMAIL: 'gh@x',
      GIT_COMMITTER_NAME: 'GitHub',
      GIT_COMMITTER_EMAIL: 'gh@x',
    },
  }).trim();
if (fs.existsSync(path.join(HUB, 'signed-out'))) {
  process.stderr.write('To get started with GitHub CLI, please run:  gh auth login\n');
  process.exit(4);
}
if (a[0] === '--version') {
  console.log('gh version 9.9.9');
  process.exit(0);
}
if (a[0] === 'auth') {
  console.log(a[1] === 'token' ? 'x' : 'Logged in to github.com account ' + db.me);
  process.exit(0);
}
const now = () => new Date().toISOString();
const user = (login) => ({ login });
if (a[0] === 'pr' && a[1] === 'ready') {
  const p = db.prs.find((x) => x.n === +a[2]);
  p.draft = a.includes('--undo');
  save();
  process.exit(0);
}
if (a[0] !== 'api') {
  process.stderr.write('unknown command');
  process.exit(1);
}
for (let i = 1; i < a.length; i++) {
  if (a[i] === '-X') method = a[++i];
  else if (a[i] === '-H' || a[i] === '--hostname') i++;
  else if (a[i] === '--input') {
    i++;
    body = JSON.parse(fs.readFileSync(0, 'utf8'));
  } else where = a[i];
}
fs.appendFileSync(path.join(HUB, 'log'), JSON.stringify({ method, where, body }) + '\n');
const u = new URL('http://x/' + where);
const seg = u.pathname.slice(1).split('/').map(decodeURIComponent);
const q = (k) => u.searchParams.get(k);
const page = (l) => (+(q('page') || 1) > 1 ? [] : l);
const repoOut = (r) => ({
  full_name: r.repo,
  owner: user(r.repo.split('/')[0]),
  html_url: 'https://github.com/' + r.repo,
  clone_url: `https://github.com/${r.repo}.git`,
  ssh_url: `git@github.com:${r.repo}.git`,
  private: !!r.private,
  fork: !!r.parent,
  parent: r.parent ? { full_name: r.parent } : undefined,
  default_branch: 'main',
  permissions: r.perm,
  allow_rebase_merge: false,
  description: r.note || '',
  pushed_at: now(),
});
const sha = (repo, b) => {
  try {
    return git(repo, 'rev-parse', 'refs/heads/' + b);
  } catch {
    return null;
  }
};
const prOut = (p) => {
  const h = p.state === 'open' ? sha(p.from, p.head) || p.sha : p.sha;
  p.sha = h;
  const base = sha(p.repo, p.base);
  let clean = true;
  if (p.state === 'open') {
    if (p.from !== p.repo)
      git(p.repo, 'fetch', '-q', bare(p.from), `+refs/heads/${p.head}:refs/pull/${p.n}/head`);
    else git(p.repo, 'update-ref', `refs/pull/${p.n}/head`, h);
    try {
      git(p.repo, 'merge-tree', '--write-tree', base, h);
    } catch {
      clean = false;
    }
  }
  return {
    number: p.n,
    title: p.title,
    body: p.body,
    user: user(p.who),
    state: p.state === 'open' ? 'open' : 'closed',
    draft: p.draft,
    merged_at: p.state === 'merged' ? now() : null,
    merged_by: p.mergedBy && user(p.mergedBy),
    html_url: `https://github.com/${p.repo}/pull/${p.n}`,
    created_at: p.at,
    updated_at: p.at,
    head: { ref: p.head, sha: h, repo: { full_name: p.from } },
    base: { ref: p.base },
    mergeable: clean,
    mergeable_state: clean ? 'clean' : 'dirty',
    commits: 1,
    additions: 2,
    deletions: 1,
    changed_files: 1,
    requested_reviewers: (p.asked || []).map(user),
    labels: [],
  };
};
const issueOut = (i) => ({
  number: i.n,
  title: i.title,
  body: i.body,
  user: user(i.who),
  state: i.state,
  html_url: `https://github.com/${i.repo}/issues/${i.n}`,
  created_at: i.at,
  updated_at: i.at,
  labels: (i.labels || []).map((name) => ({ name })),
  assignees: (i.taken || []).map(user),
  comments: (i.talk || []).length,
});
const say = (x) => ({
  id: x.id,
  user: user(x.who),
  created_at: x.at,
  submitted_at: x.at,
  body: x.body,
  state: x.state,
  path: x.path,
  line: x.line,
  original_line: x.line,
  side: x.side,
  in_reply_to_id: x.to,
});
const add = (o, k, x) => {
  x = { id: ++db.id, who: db.me, at: now(), ...x };
  (o[k] ||= []).push(x);
  return x;
};
if (where === 'user') out({ login: db.me });
if (seg[0] === 'user') {
  if (method === 'GET') out(page(db.repos.map(repoOut)));
  const repo = db.me + '/' + body.name;
  if (db.repos.some((r) => r.repo === repo))
    no(422, 'Repository creation failed.', [{ message: 'name already exists on this account' }]);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare(repo)]);
  db.repos.push({ repo, private: body.private, perm: { admin: true, push: true } });
  out(repoOut(db.repos.at(-1)));
}
const repo = seg[1] + '/' + seg[2];
const R = db.repos.find((r) => r.repo.toLowerCase() === repo.toLowerCase());
const rest = seg.slice(3);
const n = +rest[1];
if (seg[0] !== 'repos' || !R) no(404, 'Not Found');
if (!rest.length) out(repoOut(R));
if (rest[0] === 'forks') {
  const mine = db.me + '/' + repo.split('/')[1];
  if (!db.repos.some((r) => r.repo === mine)) {
    fs.mkdirSync(path.dirname(bare(mine)), { recursive: true });
    execFileSync('git', ['clone', '-q', '--bare', bare(repo), bare(mine)]);
    db.repos.push({ repo: mine, parent: repo, perm: { admin: true, push: true } });
  }
  out(repoOut(db.repos.find((r) => r.repo === mine)));
}
if (rest[0] === 'assignees') out(page(db.people.map(user)));
if (rest[0] === 'commits') out(rest[2] === 'status' ? { statuses: [] } : { check_runs: db.checks || [] });
if (rest[0] === 'git' && method === 'DELETE') {
  git(repo, 'update-ref', '-d', 'refs/' + rest.slice(2).join('/'));
  out({});
}
if (rest[0] === 'pulls') {
  if (rest.length === 1 && method === 'GET')
    out(
      db.prs
        .filter((p) => p.repo === repo && (p.state === 'open') === (q('state') === 'open'))
        .map(prOut)
        .reverse(),
    );
  if (rest.length === 1) {
    const [o, b] = body.head.includes(':') ? body.head.split(':') : [null, body.head];
    const from = o ? o + '/' + repo.split('/')[1] : repo;
    if (!sha(from, b)) no(422, 'Validation Failed', [{ message: 'head is invalid' }]);
    if (sha(from, b) === sha(repo, body.base))
      no(422, 'Validation Failed', [{ message: `No commits between ${body.base} and ${b}` }]);
    if (db.prs.some((p) => p.state === 'open' && p.head === b && p.from === from))
      no(422, 'Validation Failed', [{ message: `A pull request already exists for ${body.head}.` }]);
    db.prs.push({
      n: ++db.n,
      repo,
      from,
      title: body.title,
      body: body.body,
      head: b,
      base: body.base,
      draft: body.draft,
      who: db.me,
      state: 'open',
      at: now(),
    });
    out(prOut(db.prs.at(-1)));
  }
  const p = db.prs.find((x) => x.repo === repo && x.n === n);
  if (!p) no(404, 'Not Found');
  const k = rest[2];
  if (!k && method === 'PATCH') {
    Object.assign(p, body.state ? { state: body.state } : { title: body.title, body: body.body });
    out(prOut(p));
  }
  if (!k) out(prOut(p));
  if (k === 'files') {
    const pr = prOut(p);
    const t = git(
      repo,
      'diff',
      '--no-color',
      git(repo, 'merge-base', 'refs/heads/' + p.base, pr.head.sha),
      pr.head.sha,
    );
    const l = t
      .split(/^diff --git .*$/m)
      .slice(1)
      .map((x) => {
        const f = /^\+\+\+ b\/(.*)$/m.exec(x) || /^--- a\/(.*)$/m.exec(x);
        const i = x.indexOf('@@');
        return {
          filename: f[1],
          status: /^new file/m.test(x) ? 'added' : /^deleted/m.test(x) ? 'removed' : 'modified',
          patch: i < 0 ? undefined : x.slice(i).trimEnd(),
          additions: (x.match(/^\+[^+]/gm) || []).length,
          deletions: (x.match(/^-[^-]/gm) || []).length,
          changes: 1,
        };
      });
    out(page(l));
  }
  if (k === 'reviews') {
    if (method === 'GET') out(page((p.reviews || []).map(say)));
    if (p.who === db.me) no(422, 'Unprocessable Entity', ['Can not approve your own pull request']);
    add(p, 'reviews', {
      body: body.body,
      state: { APPROVE: 'APPROVED', REQUEST_CHANGES: 'CHANGES_REQUESTED' }[body.event],
    });
    out({});
  }
  if (k === 'comments') {
    if (method === 'GET') out(page((p.notes || []).map(say)));
    if (rest[4] === 'replies') {
      const t = p.notes.find((x) => x.id === +rest[3]);
      out(
        say(add(p, 'notes', { ...t, id: ++db.id, who: db.me, at: now(), body: body.body, to: t.to || t.id })),
      );
    }
    if (body.commit_id !== p.sha) no(422, 'commit_id is not part of the pull request');
    out(say(add(p, 'notes', { path: body.path, line: body.line, side: body.side, body: body.body })));
  }
  if (k === 'requested_reviewers') {
    p.asked = [...(p.asked || []), ...body.reviewers];
    out({});
  }
  if (k === 'merge') {
    const pr = prOut(p);
    if (!R.perm.push) no(403, 'Must have write access');
    if (body.sha !== pr.head.sha) no(409, 'Head branch was modified. Review and try the merge again.');
    if (!pr.mergeable) no(405, 'Pull Request is not mergeable');
    if (p.from !== repo) git(repo, 'fetch', '-q', bare(p.from), p.head);
    const tree = git(repo, 'merge-tree', '--write-tree', 'refs/heads/' + p.base, pr.head.sha).split('\n')[0];
    const c = git(
      repo,
      'commit-tree',
      tree,
      '-p',
      'refs/heads/' + p.base,
      ...(body.merge_method === 'merge' ? ['-p', pr.head.sha] : []),
      '-m',
      `${p.title} (#${p.n})`,
    );
    git(repo, 'update-ref', 'refs/heads/' + p.base, c);
    p.state = 'merged';
    p.mergedBy = db.me;
    out({ merged: true });
  }
  if (k === 'update-branch') out({});
}
if (rest[0] === 'merge-upstream') {
  git(repo, 'fetch', '-q', bare(R.parent), '+main:main');
  out({});
}
if (rest[0] === 'issues') {
  const both = [
    ...db.issues.filter((i) => i.repo === repo).map(issueOut),
    ...db.prs.filter((p) => p.repo === repo).map((p) => ({ ...prOut(p), pull_request: {} })),
  ];
  if (rest.length === 1 && method === 'GET') out(both.filter((i) => i.state === (q('state') || 'open')));
  if (rest.length === 1) {
    db.issues.push({
      n: ++db.n,
      repo,
      title: body.title,
      body: body.body,
      who: db.me,
      state: 'open',
      at: now(),
    });
    out(issueOut(db.issues.at(-1)));
  }
  const i =
    db.issues.find((x) => x.repo === repo && x.n === n) || db.prs.find((x) => x.repo === repo && x.n === n);
  if (!i) no(404, 'Not Found');
  if (rest[2] === 'comments') {
    if (method === 'GET') out(page((i.talk || []).map(say)));
    out(say(add(i, 'talk', { body: body.body })));
  }
  if (rest[2] === 'assignees') {
    i.taken = method === 'DELETE' ? [] : body.assignees;
    out(issueOut(i));
  }
  if (method === 'PATCH')
    Object.assign(i, body.state ? { state: body.state } : { title: body.title, body: body.body });
  out(issueOut(i));
}
no(404, 'Not Found');
