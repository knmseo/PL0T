/* Which programs are installed and signed in. Signing in happens on their own pages; PL0T never sees a password. */
import { WAIT } from '../config.js';
import * as programs from '../shared/programs.js';
import { str } from '../shared/values.js';
import * as codex from './codex.js';

// ---------- accounts: this app only asks "are you signed in?" and opens each program's own sign-in ----------
const OURS = {
  claude: {
    args: ['auth', 'login'],
    hosts: /^https:\/\/([\w-]+\.)*(claude\.ai|claude\.com|anthropic\.com)\//,
  },
  codex: { args: ['login'], hosts: /^https:\/\/([\w-]+\.)*(openai\.com|chatgpt\.com)\// },
  github: {
    args: ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web'],
    hosts: /^https:\/\/github\.com\//,
  },
};

export async function accounts(root) {
  const [cx, cv, cs, gv, gn, ge, hv, hs] = await Promise.all([
    codex.account(),
    programs.run('claude', ['--version']),
    programs.run('claude', ['auth', 'status']),
    programs.run('git', ['--version']),
    programs.run('git', ['-C', root, 'config', 'user.name']),
    programs.run('git', ['-C', root, 'config', 'user.email']),
    programs.run('gh', ['--version']),
    programs.run('gh', ['auth', 'status', '--hostname', 'github.com']),
  ]);
  let c = {};
  try {
    c = JSON.parse(cs.out);
  } catch {
    /* an older version */
  }
  return {
    claude: {
      installed: cv.code === 0,
      version: cv.out.split(' ')[0].trim(),
      signedIn: !!c.loggedIn,
      who: str(c.email, 200),
      plan: str(c.subscriptionType || c.authMethod, 60),
    },
    codex: { ...cx, models: codex.models() },
    git: {
      installed: gv.code === 0,
      version: (/\d[\d.]*/.exec(gv.out) || [''])[0],
      name: gn.out.trim(),
      email: ge.out.trim(),
    },
    github: {
      installed: hv.code === 0,
      version: (/\d[\d.]*/.exec(hv.out) || [''])[0],
      signedIn: hs.code === 0,
      who: (/account (\S+)/.exec(hs.out + hs.err) || [])[1] || '',
    },
  };
}

const signing = new Map();

export function signIn(who, send) {
  const o = OURS[who];
  if (!o) return false;
  if (signing.has(who)) {
    programs.kill(signing.get(who));
    signing.delete(who);
  }
  const child = programs.start({ github: 'gh', codex: 'codex' }[who] || 'claude', o.args, {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  if (!child) return false;
  signing.set(who, child);
  let seen = '';
  let sent = '';
  const read = (d) => {
    seen = (seen + d).slice(-6000);
    const plain = seen.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '');
    const url = (plain.match(/https:\/\/[^\s"'<>]+/g) || []).find((u) => o.hosts.test(u)) || '';
    const code = who === 'github' ? (/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/.exec(plain) || [''])[0] : '';
    if (url + code !== sent) {
      sent = url + code;
      send({ type: 'signin', signin: { who, url, code } });
    }
  };
  child.stdout.on('data', read);
  child.stderr.on('data', read);
  child.on('error', () => {});
  child.stdin.on('error', () => {});
  if (who === 'github') child.stdin.write('\n');
  child.on('close', (code) => {
    if (signing.get(who) === child) signing.delete(who);
    send({ type: 'signin', signin: { who, done: true, ok: code === 0 } });
  });
  setTimeout(() => programs.kill(child), WAIT.signIn).unref();
  return true;
}

export const stopSignIn = () => {
  for (const c of signing.values()) programs.kill(c);
  signing.clear();
};
/* Which of the two are on this computer */
export const installed = () => ({ claude: !!programs.find('claude'), codex: !!programs.find('codex') });
