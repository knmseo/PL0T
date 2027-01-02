/* Runs Codex CLI the way claude.js runs Claude Code: same modes, same questions, same shape of answer.
   Codex has no list of allowed tools. It works inside a sandbox instead: reading only, or changing files in this project only, and always without internet.
   So installing packages and pushing can't happen by themselves. You can allow internet for one message. */
import fs from 'fs';
import path from 'path';
import { MOST, REMIND_EVERY, WINDOWS, codexHome } from '../config.js';
import { readJson } from '../shared/disk.js';
import * as programs from '../shared/programs.js';
import { list, mark, str } from '../shared/values.js';
import { inProject, result, runAgent } from './run-agent.js';

/* Things that need the internet, so in the sandbox they fail */
const INSTALL =
  /\b(?:(?:npm|pnpm|yarn|bun)\s+(?:i|install|add|ci|create|dlx|update|upgrade)\b|npx\s+(?!--no-install\b)\S|yarn\s*$|pip3?\s+install|uv\s+(?:add|sync|pip)|poetry\s+(?:add|install)|cargo\s+(?:add|install|fetch)|go\s+(?:get|mod\s+(?:tidy|download))|gem\s+install|bundle\s+install|brew\s+install|apt(?:-get)?\s+install|curl\s|wget\s)/;
const NEVER = /\bgit\s+(?:push|merge)\b|\bgh\s+pr\s+merge\b/;
const OFFLINE =
  /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ENETUNREACH|getaddrinfo|could not resolve host|name resolution|network is unreachable|failed to fetch|no such host/i;

/* bash -lc "npm test" -> npm test */
export function bare(c) {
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
  if (!WINDOWS) return [];
  try {
    const t = fs.readFileSync(path.join(codexHome(), 'config.toml'), 'utf8');
    if (/^\s*sandbox\s*=|windows\.sandbox|windows_sandbox/m.test(t)) return [];
  } catch {
    /* no settings yet */
  }
  return ['-c', 'windows.sandbox="unelevated"'];
}

/* The tool that shows your app. It runs outside the sandbox, and only does what PL0T does with it. */
function lookIn(look) {
  if (!look) return [];
  const q = JSON.stringify;
  const env = Object.entries(look.env).map(([k, v]) => `${k}=${q(v)}`);
  const set = {
    command: q(look.command),
    args: q(look.args),
    env: `{${env.join(',')}}`,
    tool_timeout_sec: 1800, // a first build can take long
    default_tools_approval_mode: '"approve"',
  };
  return Object.entries(set).flatMap(([k, v]) => ['-c', `mcp_servers.pl0t.${k}=${v}`]);
}

export function argsFor(root, mode, { session, fork, net, model, effort, media = [], look = null }) {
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
  a.push(...winSandbox(), ...lookIn(look));
  if (session) a.push(fork ? 'fork' : 'resume', session);
  for (const { path: file } of media) a.push(`--image=${file}`);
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
const edition = (rules) => mark(rules, 8); // after an update of PL0T the rules can be different
const knows = (t, mode, net, r) =>
  !!t && t.r === r && t.mode === mode && !t.net && !net && t.n < REMIND_EVERY && !!AGAIN[mode];

/* Adds one conversation to what is remembered, and forgets the oldest ones */
function remember(all, session, what) {
  delete all[session];
  if (what) all[session] = what; // at the end: the newest
  for (const old of Object.keys(all).slice(0, -MOST.conversations)) delete all[old];
}

/* Remembers which conversation has heard which rules */
function heard(agent, out, was, mode, net, full, r) {
  if (!out.session) return;
  const all = (agent.data.told ||= {});
  const shaped = !out.error && (mode === 'ask' || /```report\s*\n/.test(out.text));
  remember(all, out.session, shaped && { mode, net, r, n: full ? 1 : was.n + 1 });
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
  remember(all, out.session, now);
}

/* A lost conversation first: the message names it, and a name can have a 401 in it */
const LOST =
  /unrecognized subcommand|unexpected argument|no rollout found|session not found|thread.{0,40}not found/i;
const SIGNED_OUT = /not logged in|log ?in|sign in|\b401\b|unauthorized|refresh token|missing bearer/i;
const why = (m) => (LOST.test(m) ? 'lost' : SIGNED_OUT.test(m) ? 'signin' : 'failed');
/* What went wrong, without Codex's own wrapping */
const clean = (m) => {
  try {
    const x = JSON.parse(m);
    return str(x.error?.message || x.detail || x.message || m, 600);
  } catch {
    return str(m, 600);
  }
};

const NO_NET =
  '\nYou have no internet access here, so installing packages can\'t work. When the work needs it, try the exact command once, then stop and say so in "found". Don\'t delete files unless the user asked for it.\n';
const withNet = (allow) =>
  `\nThis time you have internet access, only to run what the user allowed:\n${allow.map((x) => '- ' + x.command).join('\n')}\n`;

export function run(
  agent,
  key,
  mode,
  prompt,
  { session, fork, allow = [], options = {}, media = [], look = null },
  on,
  rules,
) {
  const net = allow.length > 0;
  const system = rules + '\n';
  const more = mode !== 'code' ? '' : net ? withNet(allow) : NO_NET;
  const was = session && agent.data.told?.[session];
  const r = edition(system);
  const full = !knows(was, mode, net, r);
  const out = { ...result(), model: options.cxModel || '' };
  let bad = '';
  let trouble = ''; // it may still recover from this
  let final = '';
  let said = '';
  let used = null;

  const speaks = ({ text, phase }) => {
    said = text;
    out.all += text + '\n';
    if (phase === 'final_answer') final = text;
    const plain = agent.plain(text);
    on({ k: 'said', t: plain.slice(0, 200), ...(mode === 'design' ? {} : { live: plain }) });
  };

  /* A command that failed because it needs the internet is one you can allow */
  const ranCommand = (item, started, completed) => {
    const command = bare(str(item.command, 2000));
    if (started) return on({ k: kindOf(command), t: str(command, 160) });
    if (!completed) return;
    if (mode === 'design') on({ k: 'draw', t: '' });
    if (mode !== 'code' || net || NEVER.test(command)) return;
    const declined = item.status === 'declined';
    const failed = declined || item.status === 'failed' || (item.exit_code != null && item.exit_code !== 0);
    const offline = declined || INSTALL.test(command) || OFFLINE.test(str(item.aggregated_output, 20_000));
    if (failed && offline && !out.denied.some((d) => d.command === command))
      out.denied.push({ tool: 'Bash', command: str(command.replace(/\s*\n\s*/g, ' '), 500), net: true });
  };

  const changedFiles = (changes, completed) => {
    for (const change of changes) {
      const file = inProject(agent.root, str(change.path, 1000));
      if (!file) continue;
      if (completed) out.touched.push(file);
      on({ k: 'edit', t: str(file, 160) });
    }
  };

  const didSomething = (item, started, completed) => {
    if (item.type === 'agent_message') {
      if (completed && item.text?.trim()) speaks(item);
    } else if (item.type === 'command_execution') ranCommand(item, started, completed);
    else if (item.type === 'file_change' && Array.isArray(item.changes))
      changedFiles(item.changes, completed);
    else if (item.type === 'web_search') on({ k: 'web', t: str(item.query, 160) });
    else if (/tool_call|todo_list/.test(item.type || ''))
      on(item.tool === 'see_app' ? { k: 'look', t: '' } : { k: 'work', t: str(item.tool || '', 160) });
  };

  return runAgent({
    name: 'codex',
    args: argsFor(agent.root, mode, {
      session,
      fork,
      net,
      media,
      look,
      model: options.cxModel,
      effort: options.cxEffort,
    }),
    cwd: agent.root,
    input: `<how_to_work>\n${full ? system + more : AGAIN[mode] + '\n'}</how_to_work>\n\n${prompt}`,
    live: agent.live,
    key,
    out,
    read(event) {
      if (event.type === 'thread.started') out.session = str(event.thread_id, 80) || null;
      else if (event.type === 'turn.completed') used = event.usage;
      else if (event.type === 'turn.failed') bad = str(event.error?.message, 2000) || 'failed';
      else if (event.type === 'error') trouble = str(event.message, 2000);
      else didSomething(event.item || {}, event.type === 'item.started', event.type === 'item.completed');
    },
    end(code, errors, stopped) {
      out.text = final || said;
      if (stopped) out.error = 'stopped';
      else if (bad || (!out.text && !out.error)) {
        const printed = errors.replace(/^Reading .*stdin.*$/gm, '').trim();
        const message = bad || trouble || printed.slice(-600) || `Codex ended with code ${code}`;
        out.error = why(message);
        out.detail = clean(message);
      }
      spent(agent, out, session, used);
      heard(agent, out, was, mode, net, full, r);
    },
  });
}

export async function account() {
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
export function models() {
  return list(readJson(path.join(codexHome(), 'models_cache.json'))?.models)
    .filter((m) => m?.visibility === 'list' && /^[\w.:/-]{1,80}$/.test(m.slug || ''))
    .slice(0, 40)
    .map((m) => [m.slug, String(m.display_name || m.slug).slice(0, 60)]);
}
