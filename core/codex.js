'use strict';

/* Runs Codex CLI the way agent.js runs Claude Code: same modes, same questions, same shape of answer.
   Codex has no list of allowed tools. It works inside a sandbox instead: reading only, or changing files in this project only, and always without internet.
   So installing packages and pushing can't happen by themselves. You can allow internet for one message. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const programs = require('./programs.js');
const str = (x, n) => String(x ?? '').slice(0, n);
const WIN = process.platform === 'win32';
/* Things that need the internet, so in the sandbox they fail */
const INSTALL =
  /\b(?:(?:npm|pnpm|yarn|bun)\s+(?:i|install|add|ci|create|dlx|update|upgrade)\b|npx\s+(?!--no-install\b)\S|yarn\s*$|pip3?\s+install|uv\s+(?:add|sync|pip)|poetry\s+(?:add|install)|cargo\s+(?:add|install|fetch)|go\s+(?:get|mod\s+(?:tidy|download))|gem\s+install|bundle\s+install|brew\s+install|apt(?:-get)?\s+install|curl\s|wget\s)/;
const NEVER = /\bgit\s+(?:push|merge)\b|\bgh\s+pr\s+merge\b/;
const OFFLINE =
  /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ENETUNREACH|getaddrinfo|could not resolve host|name resolution|network is unreachable|failed to fetch|no such host/i;

/* bash -lc "npm test" -> npm test */
function bare(c) {
  const m =
    /^(?:\S*[\\/])?(?:bash|zsh|sh|pwsh|powershell)(?:\.exe)?['"]?\s+(?:-\w+\s+)*-(?:l?c|Command)\s+([\s\S]+)$/i.exec(
      c.trim(),
    );
  let s = (m ? m[1] : c).trim();
  const q = /^(['"])([\s\S]*)\1$/.exec(s);
  if (q) s = q[2].replace(q[1] === "'" ? /'\\''|'"'"'/g : /\\(["\\$`])/g, (x, y) => (q[1] === "'" ? "'" : y));
  return s.trim();
}

const kindOf = (c) =>
  /^(?:cat|sed\s+-n|head|tail|nl|less|bat|type|Get-Content|gc)\b/i.test(c)
    ? 'read'
    : /^(?:rg|grep|find|fd|ls|tree|dir|git\s+(?:grep|ls-files)|Select-String|Get-ChildItem)\b/i.test(c)
      ? 'search'
      : 'run';

/* On Windows, Codex only runs commands when one of its sandboxes is chosen. This picks the one that needs no administrator, unless you chose yourself. */
function winSandbox() {
  if (!WIN) return [];
  try {
    const t = fs.readFileSync(
      path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'config.toml'),
      'utf8',
    );
    if (/^\s*sandbox\s*=|windows\.sandbox|windows_sandbox/m.test(t)) return [];
  } catch {
    /* no settings yet */
  }
  return ['-c', 'windows.sandbox="unelevated"'];
}

function argsFor(root, mode, { session, fork, net, model, effort }) {
  const code = mode === 'code';
  const a = [
    'exec',
    '--json',
    '--skip-git-repo-check',
    '--sandbox',
    code ? 'workspace-write' : 'read-only',
    '-C',
    root,
    '-c',
    'approval_policy="never"',
    '-c',
    `web_search="${mode === 'prep' ? 'live' : code ? 'cached' : 'disabled'}"`,
    '-c',
    'project_doc_fallback_filenames=["CLAUDE.md"]',
  ];
  if (code) a.push('-c', `sandbox_workspace_write.network_access=${!!net}`);
  if (mode === 'prep') a.push('-c', 'features.shell_tool=false'); // Prep has no files to look at
  if (/^[\w.:/-]{1,80}$/.test(model || '')) a.push('-m', model);
  if (/^[a-z]{1,20}$/.test(effort || '')) a.push('-c', `model_reasoning_effort="${effort}"`);
  a.push(...winSandbox());
  if (session) a.push(fork ? 'fork' : 'resume', session);
  a.push('-');
  return a; // the message itself goes in through stdin
}

/* The full rules go along when a conversation starts or changes mode. They stay in its memory, so after that a line is enough.
   Codex shortens long conversations and may lose them that way. So they come back every 12th message, and at once when an answer isn't in the agreed shape. */
const AGAIN = {
  plan: 'Still PLAN mode, same rules as before: change nothing. A plan, or the lines that change, goes in a ```plan block. End with the ```report block.',
  code: 'Still CODE mode, same rules as before: only what was asked, no internet, no push or merge, and end with the ```report block (did, found, decided, asks, finished, next).',
  ask: 'Same rules as before for this forum thread: change nothing, put the answer first, and use the language of the question.',
  prep: 'Still PREP mode, same rules as before: change the plan only when the user decides something, in a ```plan block with just the lines that change. End with the ```report block (title, gist, notes, drop, change, asks).',
};
const edition = (rules) => crypto.createHash('sha1').update(rules).digest('hex').slice(0, 8); // after an update of PL0T the rules can be different
const knows = (t, mode, net, r) =>
  !!t && t.r === r && t.mode === mode && !t.net && !net && t.n < 12 && !!AGAIN[mode];

/* Remembers which conversation has heard which rules */
function heard(agent, out, was, mode, net, full, r) {
  if (!out.session) return;
  const all = (agent.data.told ||= {});
  const shaped = !out.error && (mode === 'ask' || /```report\s*\n/.test(out.text));
  delete all[out.session];
  if (shaped) all[out.session] = { mode, net, r, n: full ? 1 : was.n + 1 };
  const k = Object.keys(all);
  for (const x of k.slice(0, Math.max(0, k.length - 300))) delete all[x];
  agent.save();
}

/* Codex counts a whole conversation, also what was used before it was picked up again. What was counted already is taken off. */
function spent(agent, out, was, u) {
  if (!u || !out.session) return;
  const all = (agent.data.spent ||= {});
  const now = [u.input_tokens || 0, u.cached_input_tokens || 0, u.output_tokens || 0];
  const old = was && all[was];
  const d = old && now.every((x, i) => x >= old[i]) ? now.map((x, i) => x - old[i]) : now;
  out.tokens = {
    fresh: Math.max(0, d[0] - d[1]),
    again: d[1],
    out: d[2],
    ...(out.model ? { model: out.model } : {}),
  };
  delete all[out.session];
  all[out.session] = now;
  const k = Object.keys(all);
  for (const x of k.slice(0, Math.max(0, k.length - 300))) delete all[x];
}

const why = (m) =>
  /not logged in|log ?in|sign in|401|unauthorized|refresh token|missing bearer/i.test(m)
    ? 'signin'
    : /unrecognized subcommand|unexpected argument|no rollout found|session not found|thread.{0,40}not found/i.test(
          m,
        )
      ? 'lost'
      : 'failed';
/* What went wrong, without Codex's own wrapping */
const clean = (m) => {
  try {
    const x = JSON.parse(m);
    return str(x.error?.message || x.detail || x.message || m, 600);
  } catch {
    return str(m, 600);
  }
};

function run(agent, key, mode, prompt, { session, fork, allow = [], options = {} }, on, system) {
  const net = allow.length > 0;
  const more =
    mode !== 'code'
      ? ''
      : net
        ? `\nThis time you have internet access, only to run what the user allowed:\n${allow.map((x) => '- ' + x.command).join('\n')}\n`
        : '\nYou have no internet access here, so installing packages can\'t work. When the work needs it, try the exact command once, then stop and say so in "found". Don\'t delete files unless the user asked for it.\n';
  const was = session && agent.data.told?.[session];
  const r = edition(system);
  const full = !knows(was, mode, net, r);
  const rules = full ? `${system}${more}` : AGAIN[mode] + '\n';
  return new Promise((done) => {
    const out = {
      session: null,
      text: '',
      all: '',
      error: null,
      denied: [],
      touched: [],
      model: options.cxModel || '',
    };
    const child = programs.start(
      'codex',
      argsFor(agent.root, mode, { session, fork, net, model: options.cxModel, effort: options.cxEffort }),
      { cwd: agent.root, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    if (!child) return done({ ...out, error: 'missing' });
    agent.live.set(key, child);
    let rest = '';
    let err = '';
    let bad = '';
    let final = '';
    let said = '';
    let over = false;
    let used = null;
    const finish = (code) => {
      if (over) return;
      over = true;
      agent.live.delete(key);
      out.text = final || said;
      if (child.stoppedByUser) out.error = 'stopped';
      else if (bad || (!out.text && !out.error)) {
        const m =
          bad ||
          err
            .replace(/^Reading .*stdin.*$/gm, '')
            .trim()
            .slice(-600) ||
          `Codex ended with code ${code}`;
        out.error = why(m);
        out.detail = clean(m);
      }
      spent(agent, out, session, used);
      heard(agent, out, was, mode, net, full, r);
      done(out);
    };
    const read = (line) => {
      let e;
      try {
        e = JSON.parse(line);
      } catch {
        return;
      }
      const i = e.item || {};
      if (e.type === 'thread.started') out.session = str(e.thread_id, 80) || null;
      else if (e.type === 'turn.completed') used = e.usage;
      else if (e.type === 'turn.failed') bad = str(e.error?.message, 2000) || 'failed';
      else if (e.type === 'error')
        err = str(e.message, 2000); // it may still recover from this
      else if (i.type === 'agent_message' && e.type === 'item.completed' && i.text?.trim()) {
        said = i.text;
        out.all += i.text + '\n';
        if (i.phase === 'final_answer') final = i.text;
        on({ k: 'said', t: agent.plain(i.text).slice(0, 200) });
      } else if (i.type === 'command_execution') {
        const c = bare(str(i.command, 2000));
        if (e.type === 'item.started') return on({ k: kindOf(c), t: str(c, 160) });
        if (e.type !== 'item.completed') return;
        if (mode === 'design') on({ k: 'draw', t: '' });
        if (mode !== 'code' || NEVER.test(c)) return;
        const failed =
          i.status === 'declined' || i.status === 'failed' || (i.exit_code != null && i.exit_code !== 0);
        if (
          failed &&
          !net &&
          (i.status === 'declined' || INSTALL.test(c) || OFFLINE.test(str(i.aggregated_output, 20000))) &&
          !out.denied.some((d) => d.command === c)
        )
          out.denied.push({ tool: 'Bash', command: str(c.replace(/\s*\n\s*/g, ' '), 500), net: true });
      } else if (i.type === 'file_change' && Array.isArray(i.changes))
        for (const c of i.changes) {
          const rel = path
            .relative(agent.root, path.resolve(agent.root, str(c.path, 1000)))
            .split(path.sep)
            .join('/');
          if (rel && !rel.startsWith('..')) {
            if (e.type === 'item.completed') out.touched.push(rel);
            on({ k: 'edit', t: str(rel, 160) });
          }
        }
      else if (i.type === 'web_search') on({ k: 'web', t: str(i.query, 160) });
      else if (/tool_call|todo_list/.test(i.type || '')) on({ k: 'work', t: str(i.tool || '', 160) });
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      rest += d;
      let n;
      while ((n = rest.indexOf('\n')) >= 0) {
        read(rest.slice(0, n));
        rest = rest.slice(n + 1);
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => {
      err = (err + d).slice(-4000);
    });
    child.on('error', () => {
      out.error = 'missing';
      finish(1);
    });
    child.on('close', (c) => {
      if (rest.trim()) read(rest);
      finish(c);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(`<how_to_work>\n${rules}</how_to_work>\n\n${prompt}`);
  });
}

async function account() {
  const v = await programs.run('codex', ['--version']);
  if (v.code !== 0) return { installed: false };
  const s = await programs.run('codex', ['login', 'status']);
  const t = s.out + s.err;
  return {
    installed: true,
    version: (/\d[\w.-]*/.exec(v.out) || [''])[0],
    signedIn: s.code === 0,
    who: '',
    plan: s.code !== 0 ? '' : /chatgpt/i.test(t) ? 'ChatGPT' : /api key/i.test(t) ? 'API key' : '',
  }; // never passes on the key itself
}

/* Codex keeps the list of models your account may use in a file of its own. Without it you can still type a name. */
function models() {
  try {
    const l = JSON.parse(
      fs.readFileSync(
        path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'models_cache.json'),
        'utf8',
      ),
    ).models;
    return l
      .filter((m) => m?.visibility === 'list' && /^[\w.:/-]{1,80}$/.test(m.slug || ''))
      .slice(0, 40)
      .map((m) => [m.slug, String(m.display_name || m.slug).slice(0, 60)]);
  } catch {
    return [];
  }
}

module.exports = { run, argsFor, bare, account, models };
