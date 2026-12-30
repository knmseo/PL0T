/* Asks GitHub something through its own gh program, so this app never sees your sign-in. */
import { WAIT } from '../config.js';
import * as programs from '../shared/programs.js';
import { list } from '../shared/values.js';

export const when = (t) => (t ? Date.parse(t) : 0);
export const num = (n) => {
  n = Number(n);
  return Number.isInteger(n) && n > 0 ? n : null;
};
export const enc = encodeURIComponent;
export const text = (x, n = 65000) =>
  String(x ?? '')
    .replace(/\r\n/g, '\n')
    .slice(0, n);
export const NWO = /^[\w.-]+\/[\w.-]+$/;
export const repoOf = (url) => {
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
export async function ask(method, where, body) {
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

export async function pages(where, most = 5) {
  const out = [];
  for (let p = 1; p <= most; p++) {
    const r = await ask('GET', `${where}${where.includes('?') ? '&' : '?'}per_page=100&page=${p}`);
    if (!r.ok) return p > 1 ? out : r;
    out.push(...list(r.data));
    if (list(r.data).length < 100) break;
  }
  return out;
}

export const listOf = (s, what, state, most) =>
  `repos/${s.base.repo}/${what}?state=${state === 'closed' ? 'closed' : 'open'}&sort=updated&direction=desc&per_page=${most}`;

/* Lets git borrow gh's sign-in for one command */
export async function ghKey() {
  const gh = programs.find('gh');
  if (!gh || (await programs.run('gh', ['auth', 'token', '--hostname', 'github.com'])).code !== 0)
    return null;
  const k = 'credential.https://github.com.helper';
  return ['-c', k + '=', '-c', `${k}=!"${gh.file.replace(/\\/g, '/')}" auth git-credential`];
}
