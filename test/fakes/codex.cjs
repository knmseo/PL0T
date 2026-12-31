#!/usr/bin/env node
/* Stands in for Codex CLI in the tests. It checks its options as strictly as the real one, gets its answers from claude.cjs, and prints them as Codex's own events. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');
const a = process.argv.slice(2);
const home = process.env.CODEX_HOME || path.join(os.tmpdir(), 'fake-codex-home');
const note = (x) => {
  if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify(x) + '\n');
};
const say = (o) => console.log(JSON.stringify(o));
const fail = (m, code = 2) => {
  console.error(m);
  process.exit(code);
};
if (a[0] === '--version') {
  console.log('codex-cli 0.150.0');
  process.exit(0);
}
if (a[0] === 'login' && a[1] === 'status') {
  const out = fs.existsSync(path.join(home, 'signed-out'));
  console.error(
    out
      ? 'Not logged in'
      : fs.existsSync(path.join(home, 'key'))
        ? 'API key configured - sk-abc***xyz9'
        : 'Logged in using ChatGPT',
  );
  process.exit(out ? 1 : 0);
}
if (a[0] === 'login') {
  console.error(
    'Starting local login server on http://localhost:1455.\nIf your browser did not open, navigate to this URL to authenticate:\n\nhttps://auth.openai.com/oauth/authorize?x=1\n',
  );
  setTimeout(() => process.exit(0), 700);
  return;
}
if (a[0] !== 'exec') fail(`error: unrecognized subcommand '${a[0]}'`);
const o = { set: {} };
let i = 1;
for (; i < a.length; i++) {
  const x = a[i];
  if (x === '--json' || x === '--skip-git-repo-check') o[x] = true;
  else if (x === '--sandbox') {
    o.sandbox = a[++i];
    if (!['read-only', 'workspace-write', 'danger-full-access'].includes(o.sandbox))
      fail('error: invalid value for --sandbox');
  } else if (x === '-C') o.dir = a[++i];
  else if (x === '-m') o.model = a[++i];
  else if (x === '-c') {
    const [, k, v] = /^([\w.]+)=([\s\S]*)$/.exec(a[++i]) || fail('error: bad -c');
    try {
      o.set[k] = JSON.parse(v);
    } catch {
      fail('error: -c value is not TOML: ' + v);
    }
  } else break;
}
let kind = 'start';
let session = null;
if (a[i] === 'resume' || a[i] === 'fork') {
  kind = a[i];
  session = a[i + 1];
  i += 2;
  if (kind === 'fork' && process.env.OLD_CODEX) fail("error: unrecognized subcommand 'fork'");
}
const images = [];
for (; a[i]?.startsWith('--image='); i++) {
  const file = a[i].slice(8);
  if (!fs.existsSync(file)) fail(`Error: no such file ${file}`, 1);
  images.push(path.extname(file));
}
if (a[i] !== '-' || a.length !== i + 1) fail(`error: unexpected argument '${a[i]}' found`);
const known = path.join(home, 'sessions');
fs.mkdirSync(known, { recursive: true });
if (session && !fs.existsSync(path.join(known, session)))
  fail(`Error: thread/resume failed: no rollout found for thread id ${session}`, 1);
const all = fs.readFileSync(0, 'utf8');
const m = /^<how_to_work>\n([\s\S]*?)\n<\/how_to_work>\n\n([\s\S]*)$/.exec(all);
if (!m) fail('no instructions came along', 9);
const sid = kind === 'resume' ? session : require('crypto').randomUUID();
/* Like the real one, it counts a conversation from its beginning, also after resuming or branching it */
const before = session ? +fs.readFileSync(path.join(known, session), 'utf8') || 0 : 0;
fs.writeFileSync(path.join(known, sid), String(before + 1));
if (/forget the rules/.test(m[2])) {
  say({ type: 'thread.started', thread_id: sid });
  say({ type: 'item.completed', item: { id: 'i', type: 'agent_message', text: 'Sure, done.' } });
  say({ type: 'turn.completed', usage: {} });
  process.exit(0);
}
note({
  codex: a,
  sandbox: o.sandbox,
  set: o.set,
  model: o.model,
  kind,
  session,
  sid,
  how: m[1],
  asked: m[2],
  ...(images.length ? { images } : {}),
});
if (fs.existsSync(path.join(home, 'signed-out'))) {
  say({ type: 'thread.started', thread_id: sid });
  say({ type: 'turn.started' });
  say({ type: 'error', message: 'Reconnecting... 1/5' });
  say({
    type: 'turn.failed',
    error: {
      message: 'unexpected status 401 Unauthorized: Missing bearer or basic authentication in header',
    },
  });
  process.exit(1);
}
if (/usage limit/.test(m[2])) {
  say({ type: 'thread.started', thread_id: sid });
  say({ type: 'turn.failed', error: { message: "You've hit your usage limit. Try again at 5:00 PM." } });
  process.exit(1);
}
say({ type: 'thread.started', thread_id: sid });
say({ type: 'turn.started' });
let n = 0;
const item = (d, both = true) => {
  const x = { id: 'item_' + n++, ...d };
  if (both)
    say({
      type: 'item.started',
      item: {
        ...x,
        ...(x.type === 'command_execution'
          ? { status: 'in_progress', exit_code: null, aggregated_output: '' }
          : {}),
      },
    });
  say({ type: 'item.completed', item: x });
};
item({ type: 'reasoning', text: 'thinking' }, false);
if (o.set['features.shell_tool'] !== false)
  item({
    type: 'command_execution',
    command: `/bin/bash -lc "sed -n '1,40p' page.js"`,
    aggregated_output: '',
    exit_code: 0,
    status: 'completed',
  });
const sys = path.join(os.tmpdir(), 'fc-' + process.pid);
const net = o.set['sandbox_workspace_write.network_access'] === true;
fs.writeFileSync(sys, m[1]);
const slow = /slow/.test(m[2]);
const run = () => {
  const r = spawnSync(
    process.execPath,
    [
      path.join(__dirname, 'claude'),
      '-p',
      '--tools',
      o.sandbox === 'read-only' ? 'Read,Grep,Glob' : 'Edit',
      '--permission-mode',
      'x',
      '--append-system-prompt-file',
      sys,
      ...(kind === 'resume' ? ['--resume', sid] : []),
      ...(net ? ['Bash(npm install left-pad)'] : []),
    ],
    { cwd: o.dir, input: m[2], encoding: 'utf8', env: { ...process.env, FAKE_LOG: '' } },
  );
  fs.rmSync(sys, { force: true });
  if (!r.stdout) {
    console.error(r.stderr);
    process.exit(1);
  }
  for (const l of r.stdout.trim().split('\n')) {
    const e = JSON.parse(l);
    for (const b of e.message?.content || [])
      if (b.type === 'tool_use' && b.name === 'Edit')
        item(
          {
            type: 'file_change',
            changes: [{ path: b.input.file_path, kind: 'update' }],
            status: 'completed',
          },
          false,
        );
    if (e.type !== 'result') continue;
    for (const d of e.permission_denials || [])
      item({
        type: 'command_execution',
        command: `/bin/zsh -lc '${d.tool_input.command}'`,
        aggregated_output: 'npm error code ENOTFOUND',
        exit_code: 1,
        status: 'failed',
      });
    if (o.sandbox === 'workspace-write')
      item({
        type: 'command_execution',
        command: 'bash -lc "npm test"',
        aggregated_output: '1 failing',
        exit_code: 1,
        status: 'failed',
      });
    item({ type: 'agent_message', text: 'Let me look.', phase: 'commentary' }, false);
    item({ type: 'agent_message', text: e.result, phase: 'final_answer' }, false);
  }
  say({
    type: 'turn.completed',
    usage: {
      input_tokens: 1000 * (before + 1),
      cached_input_tokens: 400 * (before + 1),
      output_tokens: 50 * (before + 1),
      reasoning_output_tokens: 0,
    },
  });
};
if (slow) setTimeout(run, 20000);
else run();
