/* Runs Claude Code: which options it starts with in each mode, and what its events mean. codex.js does the same for Codex. */
import path from 'path';
import { FREE, NEVER, ROOT, TOOLS } from '../config.js';
import { writeText } from '../shared/disk.js';
import { list, str } from '../shared/values.js';
import { soFar } from './reply.js';
import { inProject, result, runAgent } from './run-agent.js';

const MODEL = /^[a-z0-9][\w.:/@[\]-]{0,120}$/i; // a name, never something that could be read as another option
const SHELL = /^(Bash|PowerShell)$/;
const EDIT = /^(Edit|Write|NotebookEdit)$/;
const LOOK = 'mcp__pl0t__see_app';
const free = FREE.flatMap((command) => [`Bash(${command} *)`, `PowerShell(${command} *)`]);
const never = ['Bash', 'PowerShell'].flatMap((shell) => NEVER.map((command) => `${shell}(${command} *)`));

/* What each mode may do */
function toolsFor(mode, look) {
  if (mode === 'code')
    return [
      '--permission-mode',
      'acceptEdits',
      '--tools',
      TOOLS.write,
      '--allowedTools',
      ...free,
      ...(look ? [LOOK] : []),
      '--disallowedTools',
      ...never,
      ...TOOLS.off,
    ];
  const web = mode === 'prep';
  return [
    '--permission-mode',
    'plan',
    '--tools',
    web ? TOOLS.web : TOOLS.read,
    ...(web ? ['--allowedTools', ...TOOLS.web.split(',')] : look ? ['--allowedTools', LOOK] : []),
    '--strict-mcp-config',
    '--disallowedTools',
    ...TOOLS.off,
  ];
}

/* The commands you pressed Allow for. allow.js says yes to exactly those. */
function allowing(dir, commands) {
  const allowed = path.join(dir, 'allowed.json');
  const settings = path.join(dir, 'allow-settings.json');
  const hook = {
    type: 'command',
    command: process.execPath,
    args: [path.join(ROOT, 'core', 'agent', 'allow.js'), allowed],
  };
  writeText(allowed, JSON.stringify(commands));
  writeText(
    settings,
    JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash|PowerShell', hooks: [hook] }] } }),
  );
  return ['--settings', settings];
}

/* How Claude Code starts the tool that shows your app */
function lookIn(dir, mode, look) {
  const file = path.join(dir, `look-${mode}.json`);
  writeText(file, JSON.stringify({ mcpServers: { pl0t: look } }));
  return file;
}

/* Words alone go in as they are. With pictures or PDFs the message is one line of JSON that holds them. */
function inputFor(prompt, media) {
  if (!media.length) return prompt;
  const parts = media.map(({ kind, type, name, bytes }) => ({
    type: kind === 'pdf' ? 'document' : 'image',
    source: { type: 'base64', media_type: type, data: bytes.toString('base64') },
    ...(kind === 'pdf' ? { title: name } : {}),
  }));
  const content = [...parts, { type: 'text', text: prompt }];
  return JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n';
}

function argsFor(dir, mode, rules, { session, fork, allow, options, media, look }) {
  const file = path.join(dir, `system-${mode}.txt`);
  writeText(file, rules);
  return [
    '-p',
    ...(media.length ? ['--input-format', 'stream-json'] : []),
    '--output-format',
    'stream-json',
    '--verbose',
    ...(mode === 'design' ? [] : ['--include-partial-messages']), // a mockup is a page of code, nothing to read along
    '--permission-prompts',
    'none',
    '--append-system-prompt-file',
    file,
    ...toolsFor(mode, look),
    ...(look ? ['--mcp-config', lookIn(dir, mode, look)] : []),
    ...(mode === 'code' && allow.length ? allowing(dir, allow) : []),
    ...(MODEL.test(options.model || '') ? ['--model', options.model] : []),
    ...(options.effort ? ['--effort', options.effort] : []),
    ...(options.budget > 0 ? ['--max-budget-usd', String(options.budget)] : []),
    ...(session ? ['--resume', session] : []),
    ...(session && fork ? ['--fork-session'] : []),
  ];
}

/* What one answer used: read for the first time, read again from the provider's memory (much cheaper), and written */
const count = (used) =>
  used
    ? {
        fresh: (used.input_tokens || 0) + (used.cache_creation_input_tokens || 0),
        again: used.cache_read_input_tokens || 0,
        out: used.output_tokens || 0,
      }
    : null;

export const plus = (a, b) =>
  a && b
    ? {
        fresh: a.fresh + b.fresh,
        again: a.again + b.again,
        out: a.out + b.out,
        ...(b.model || a.model ? { model: b.model || a.model } : {}),
      }
    : a || b || undefined;

const KINDS = [
  [EDIT, 'edit'],
  [/^Read$/, 'read'],
  [SHELL, 'run'],
  [/^(Grep|Glob)$/, 'search'],
  [/^Web/, 'web'],
  [/^mcp__pl0t__/, 'look'],
];
const kindOf = (tool) => (KINDS.find(([name]) => name.test(tool)) || [null, 'work'])[1];

/* Commands it wanted to run and wasn't allowed to, each once */
function deniedIn(event) {
  const seen = new Set();
  return list(event.permission_denials)
    .filter((d) => SHELL.test(d.tool_name))
    .map((d) => ({ tool: d.tool_name, command: str(d.tool_input?.command, 10_000) }))
    .filter(({ command }) => command && !seen.has(command) && seen.add(command));
}

/** One run. on(): small updates while it works. Resolves with what came out. */
export function run(
  agent,
  key,
  mode,
  prompt,
  { session, fork, allow = [], options = {}, media = [], look = null },
  on,
  rules,
) {
  const out = result();
  let said = '';

  /* The words as they are written. They stay while it uses a tool, until it starts a new text. */
  let live = '';
  const tell = (k, what) => on({ k, t: what, ...(live ? { live: soFar(live) } : {}) });
  const writes = ({ type, content_block: block, delta }) => {
    if (type === 'content_block_start' && block?.type === 'text') live = '';
    if (type !== 'content_block_delta' || delta?.type !== 'text_delta') return;
    live = (live + str(delta.text, 100_000)).slice(0, 200_000);
    tell('said', '');
  };

  const usesTool = ({ name, input }) => {
    const i = input || {};
    const file = inProject(agent.root, i.file_path || i.notebook_path || i.path);
    if (file && EDIT.test(name)) out.touched.push(file);
    tell(
      kindOf(name),
      str(
        file || i.command || i.pattern || i.query || i.url || i.description || (name === LOOK ? '' : name),
        160,
      ),
    );
  };

  const speaks = (event) => {
    if (event.error === 'authentication_failed') out.error = 'signin';
    const { model, content } = event.message || {};
    if (/^[a-z]/i.test(model || '')) out.model = str(model, 80); // the one that really answered, which can differ from the one asked for
    for (const block of list(content)) {
      if (block.type === 'text' && block.text?.trim() && !event.error) {
        said = block.text;
        out.all += block.text + '\n';
        if (mode !== 'design') live = block.text;
        tell('said', agent.plain(block.text).slice(0, 200));
      }
      if (block.type === 'tool_use') usesTool(block);
    }
  };

  const ends = (event) => {
    if (!event.is_error)
      out.text = [...list(event.earlier_results), event.result || said].filter(Boolean).pop() || '';
    else if (!out.error) {
      out.error = event.subtype === 'error_max_budget_usd' ? 'budget' : 'failed';
      out.detail = str(event.result || list(event.errors).join('\n') || event.subtype);
    }
    out.cost = event.total_cost_usd;
    out.tokens = plus(out.tokens, count(event.usage));
    if (out.tokens && out.model) out.tokens.model = out.model;
    out.denied = deniedIn(event);
  };

  return runAgent({
    name: 'claude',
    args: argsFor(agent.dir, mode, rules, { session, fork, allow, options, media, look }),
    cwd: agent.root,
    input: inputFor(prompt, media),
    live: agent.live,
    key,
    out,
    read(event) {
      if (event.session_id) out.session = event.session_id;
      if (event.type === 'assistant' && !event.parent_tool_use_id) speaks(event);
      if (event.type === 'stream_event' && !event.parent_tool_use_id) writes(event.event || {});
      if (event.type === 'user' && mode === 'design') on({ k: 'draw', t: '' }); // it has read something and goes on
      if (event.type === 'result') ends(event);
    },
    end(code, errors, stopped) {
      if (stopped) out.error = 'stopped';
      if (stopped || out.text || out.error) return;
      out.text = said;
      if (said) return;
      out.error = 'failed';
      out.detail = errors.trim().slice(-600) || `Claude Code ended with code ${code}`;
    },
  });
}
