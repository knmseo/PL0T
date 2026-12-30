'use strict';

/* Runs Claude Code, or Codex (codex.js), in the background, one mode at a time:
   plan  reads and proposes steps     design  draws a screen as a mockup, read-only (design.js)     code  edits files
   ask  answers inquiries, read-only     prep  thinks a project through (prep.js)
   Everything is kept on this computer, in the .pl0t folder of your home folder. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const programs = require('./programs.js');
const snaps = require('./snapshots.js');
const { dataDir } = require('./desk.js');
const { pageIn, apply } = require('./design.js');
const codex = require('./codex.js');
const plans = require('./plan.js');
const { PlanFiles } = require('./plan-files.js');
const { brief } = require('./brief.js');
const id = () => crypto.randomBytes(5).toString('hex');

const SHARED = `You are working inside an app that shows the user a map of this project's files. They read your reply in short labelled parts, and often don't remember the files or what was said earlier, so each part must make sense by itself:
- Before the block at the end, answer in one to six plain sentences: what is true now, or what you did and what it means for them. The lists hold only what those sentences don't say, one plain sentence per item.
- Write a file as its path from the project root, in backticks. The first time you mention a file, command, function, number or outside service, say in a few words what it is or does.
- When the user has to do something, say where and how: what to open, what to paste or click, and what they should see when it worked.`;
const OPTIONS = `"asks": [{"question": "...", "options": [{"label": "...", "then": "what you will do if they pick this, in a few words", "changes": ["paths of the files that would change, nothing else"]}]}]`;
const NOTED = { decision: 'Decided: ', rejected: 'Rejected: ', open: 'Still open: ' };
const PICK = `Give an option only when picking it is a complete answer. When the user has to paste something, such as an error or a result, ask without options and say exactly what to paste.`;
const SYSTEM = {
  plan: `${SHARED}
You are in PLAN mode. Do not change anything. Read what you need, then propose a plan. Write it in English.
${plans.HOW}
A new plan has at most 8 steps and about 6 actions in each. Leave out parts unless the plan is long. Make each step small enough to build and check on its own, and name every file it will touch in its actions. Keep finished steps as they are. If the user only asked a question, answer it and leave the plan block out.
After it, end your reply with exactly one fenced block that starts with \`\`\`report and holds only this JSON:
{"found": ["anything important you noticed"], ${OPTIONS}, "next": "one sentence"}
Only ask what you can't settle by reading the code. ${PICK} Leave a list empty when there is nothing to say.`,
  code: `${SHARED}
You are in CODE mode. When asked to build one step of a plan, build only that step and leave the later ones alone. Make the change, then check it if the project has a quick way to. Follow the step's actions; when you have to do something else, say what and why in "decided". Never run git push, git merge or gh pr merge: the user does those. Leave the .pl0t folder alone: the app keeps the plans there. Run one plain command at a time instead of joining several: a command that isn't known to be safe stops, and the user is shown it and can allow it. Write in English.
End your reply with exactly one fenced block that starts with \`\`\`report and holds only this JSON:
{"did": ["..."], "found": ["..."], "decided": [{"chose": "...", "instead": "what you rejected", "why": "..."}], ${OPTIONS}, "finished": ["ids of the plan steps now complete, such as s1"], "next": "one sentence"}
${PICK} Leave a list empty when there is nothing to say.`,
  design: `You are in DESIGN mode: drawing one screen of the user's project as a mockup, before it is built. You can read the project but not change it. The user sees your page in a frame and can point at any part of it.
Look before you draw: find the project's colours, fonts, spacing, corners, words and existing parts, and use them, so the mockup looks like it belongs to this project. If there is nothing to follow, choose a look that fits the subject and what the user described, and say in "did" what you chose. Avoid the look that every generated page has: purple gradients, a row of identical cards, an emoji as an icon, a badge above every heading.
The mockup is one complete HTML page that starts with <!doctype html>, with its CSS in a <style> element. It works on a phone (375px) and on a desktop. A small script is fine for what the user would try, such as opening a menu. It can link the project's own stylesheets, pictures and fonts by their path from the project root, starting with / (for example /css/site.css). Nothing else loads: no other websites, no libraries, no web fonts from elsewhere. For a photo that doesn't exist yet, draw a plain block that says what it shows.
Write real words in the language the project uses, never filler text. Mark numbers and names you made up in "found".
Answer in one of these ways:
- A new screen, or another version: the whole page in one \`\`\`html block.
- A change to the page you were given: one \`\`\`edits block, with one or more of these. Copy the old lines exactly, with enough of them to fit only one place:
<<<<
old lines
====
new lines
>>>>
- Only a question from the user: answer it, without a block.
Change only what the user asked for and leave the rest exactly as it is. When the user points at a part, the change is about that part.
End your reply with exactly one fenced block that starts with \`\`\`report and holds only this JSON:
{"title": "2 to 4 words naming the screen", "did": ["..."], "found": ["..."], ${OPTIONS}, "next": "one sentence"}
Write the report in English. Leave a list empty when there is nothing to say.`,
  ask: `You are answering a question about this project, posted like a forum thread. You can read files but not change them.
Answer in the language of the question. Put the answer in the first sentence, then only the detail that helps. Prefer plain words, and explain any term you need.
The message may start with where the plan stands, and sometimes a short map of the project. Use them to go straight to the few files that matter, and read those before you rely on them. Don't repeat it.
Refer to files by their path from the project root, in backticks. Say so when you aren't sure or when the code doesn't settle it. If the user is wrong about something, say that plainly.`,
  prep: `You are in PREP mode: helping the user think a project through before anything is built. You can search the web. There is no code to look at and nothing to change here: the plan is imported into a code project later.
The user works on an open space where any answer can be continued in several directions, so this conversation is one line of thought among others. They share one plan. Lines the user put in the same region also read each other's notes, never the conversations, so your notes are what the others know of this one. Messages may start with what changed since you last spoke; treat it as known, don't repeat it.
Answer in the language of the question. Teach as you answer: give the answer first, then how it is usually done, the real alternatives with what each costs, and what you would pick here and why. Use headings and lists when they help. Explain any term the user may not know. Look things up when they may have changed, and link the source.
Challenge a weak idea plainly. Ask at most three questions, only ones whose answer changes the plan.
Change the plan only when the user decides something, asks for a plan, or asks for a change. A general question is not a change: answer it and leave the plan alone.
Keep notes the way a colleague on another line would need them: what was decided and why, what was rejected and why, what is still open, and facts that were hard to find. One short sentence each, at most 8 for this line. Skip what is general knowledge or already in the plan. When one changes, drop the old one and add the new one.
The plan is detailed enough that someone else could build from it. Split it into parts that each end in something that works. Give each step an about line of one to five sentences and a check line, and lay out every action you can foresee. There is no code yet, so files and functions are proposals.
${plans.HOW}
Leave the plan block out when the plan doesn't change.
End your reply with exactly one fenced block that starts with \`\`\`report and holds only this JSON:
{"title": "2 to 5 words naming this answer", "gist": "one or two sentences: what you told the user", "notes": [{"text": "one short sentence", "kind": "decided, rejected, open or found"}], "drop": ["id of a note of this line that is no longer true"], "change": "", "asks": [{"question": "...", "options": [{"label": "..."}]}]}
When the plan changes, put a short message in "change", like a commit message.
Write the title, gist, notes, plan and change in English; ask questions in the user's language. Leave a list empty when there is nothing to say.`,
};
const READ = 'Read,Grep,Glob';
const WRITE = 'Read,Grep,Glob,Edit,Write,NotebookEdit,Bash,PowerShell,Task,TodoWrite,WebSearch,WebFetch';
const NEVER = [
  'Bash(git push *)',
  'Bash(git merge *)',
  'Bash(gh pr merge *)',
  'PowerShell(git push *)',
  'PowerShell(git merge *)',
  'PowerShell(gh pr merge *)',
  'AskUserQuestion',
  'EnterPlanMode',
  'ExitPlanMode',
];
const FREE = [
  'npm test',
  'npm run test',
  'npm run build',
  'npm run lint',
  'pnpm test',
  'yarn test',
  'pytest',
  'python -m pytest',
  'node tests',
  'node test',
  'node --test',
  'node --check',
  'npx tsc --noEmit',
  'cargo test',
  'cargo check',
  'go test',
  'git status',
  'git diff',
  'git log',
];

/* The last ```report block in a reply, the plan block, and the reply without them */
function split(text) {
  const a = parts1(text);
  const b = plans.planIn(a.text);
  return b.plan ? { ...a, text: b.text, plan: b.plan } : a;
}

function parts1(text) {
  const all = [...text.matchAll(/```report\s*\n([\s\S]*?)```/g)];
  const m = all[all.length - 1];
  if (!m) return { text, report: null };
  try {
    const r = JSON.parse(m[1]);
    return r && typeof r === 'object' && !Array.isArray(r)
      ? { text: (text.slice(0, m.index) + text.slice(m.index + m[0].length)).trim(), report: r }
      : { text, report: null };
  } catch {
    return { text, report: null };
  }
}

const list = (x) => (Array.isArray(x) ? x : []);
const str = (x, n = 600) =>
  typeof x === 'string' ? x.slice(0, n) : x == null || typeof x === 'object' ? '' : String(x).slice(0, n);

function tidy(r) {
  if (!r) return null;
  return {
    goal: str(r.goal),
    did: list(r.did)
      .map((x) => str(x))
      .filter(Boolean),
    found: list(r.found)
      .map((x) => str(x))
      .filter(Boolean),
    next: str(r.next),
    finished: list(r.finished)
      .map((x) => str(x, 20).trim())
      .filter(Boolean),
    decided: list(r.decided)
      .filter((d) => d && d.chose)
      .map((d) => ({ chose: str(d.chose), instead: str(d.instead), why: str(d.why) })),
    asks: list(r.asks)
      .filter((a) => a && a.question)
      .map((a) => ({
        question: str(a.question),
        options: list(a.options)
          .map((o) => ({
            label: str(o?.label ?? o),
            ...(o?.then ? { then: str(o.then, 300) } : {}),
            changes: list(o?.changes).map((c) => str(c, 200)),
          }))
          .filter((o) => o.label),
      })),
    steps: list(r.steps)
      .filter((s) => s && s.title)
      .slice(0, 80)
      .map((s) => ({
        id: id(),
        title: str(s.title, 200),
        files: list(s.files).map((f) => str(f, 300).replace(/^\.\//, '')),
        done: false,
      })),
  };
}

/* What a step from Prep knows besides its title and files */
const MORE = ['detail', 'check', 'part', 'partId'];

/* A changed plan keeps what was already finished */
function carry(old, now, ids = true) {
  const key = (s) =>
    s.title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  for (const s of now) {
    const was = old.find((o) => key(o) === key(s));
    if (was) {
      if (ids) s.id = was.id;
      s.done = was.done;
      for (const k of [...MORE, 'design']) if (was[k] && !s[k]) s[k] = was[k];
    }
  }
  const lost = old.filter((o) => o.done && !now.some((s) => key(o) === key(s)));
  return [...lost, ...now];
}

/* Lines from Claude or Codex -> the new plan. told: the plan as they last saw it. sure: they know exactly what it is now */
function rewrite(plan, text, told) {
  const r = plans.read(text);
  const now = plan ? plans.full(plan) : plans.EMPTY();
  if (r.version == null && plan?.steps.length) r.change = true;
  let doc;
  let odd;
  let sure;
  if (r.change) {
    const a = plans.apply(now, r, told && plans.idsOf(told));
    ({ doc, odd } = a);
    sure = !a.renamed;
    if (!r.lines.length) return null;
  } else {
    const a = plans.apply(plans.EMPTY(), r);
    const next = plans.flat(a.doc);
    odd = a.odd;
    if (!next.steps.length) return null;
    let steps = carry(plan?.steps || [], next.steps, false);
    const lost = new Set(steps.slice(0, steps.length - next.steps.length));
    sure = !a.renamed && !lost.size;
    if (lost.size) {
      const ids = plans.idsOf(a.doc);
      const moved = plans.rename(plans.full({ steps: [...lost] }), ids);
      steps = [
        ...plans.flat(moved.doc).steps.map((s, i) => ({ ...s, design: [...lost][i].design })),
        ...next.steps,
      ];
    }
    doc = plans.full({ ...next, goal: next.goal || plan?.goal || '', steps });
  }
  const back = plans.flat(doc);
  const was = new Map((plan?.steps || []).map((s) => [s.id, s]));
  for (const s of back.steps) {
    const o = was.get(s.id);
    if (o?.design && r.change) s.design = o.design;
  }
  return {
    ...back,
    notes: plan?.notes,
    odd: plan?.odd,
    until: back.steps.some((s) => s.id === plan?.until) ? plan.until : null,
    sure,
    bad: odd.length,
    diff: plans.diff(now, doc),
  };
}

const mark = (text) => crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);
/* What the user points at: files, functions, or a part of a page they clicked in Preview or Design */
const partText = (e) =>
  `- This part of the page${e.at ? ` ${str(e.at, 300)}` : ''}: ${str(e.name, 80)}${e.text ? ` "${str(e.text, 140)}"` : ''}\n  Selector: ${str(e.sel, 400)}\n${e.in ? `  Drawn by: ${str(e.in, 200)}\n` : ''}  Looks: ${str(e.look, 200)}\n  HTML: ${str(e.html, 1200)}`;
const refsText = (refs) =>
  list(refs).length
    ? 'The user is pointing at:\n' +
      refs
        .map((r) => (r.el ? partText(r.el) : `- @${r.path}${r.fn ? ` (${r.fn}, line ${r.line})` : ''}`))
        .join('\n') +
      '\n\n'
    : '';

/* Claude and Codex each remember only their own part of a conversation. When you switch, the other one is told what it missed. */
/* What one answer used: read for the first time, read again from the provider's memory (much cheaper), and written */
const count = (u) =>
  u
    ? {
        fresh: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0),
        again: u.cache_read_input_tokens || 0,
        out: u.output_tokens || 0,
      }
    : null;
const plus = (a, b) =>
  a && b
    ? {
        fresh: a.fresh + b.fresh,
        again: a.again + b.again,
        out: a.out + b.out,
        ...(b.model || a.model ? { model: b.model || a.model } : {}),
      }
    : a || b || undefined;
const MODEL = /^[a-z0-9][\w.:/@[\]-]{0,120}$/i; // a name, never something that could be read as another option
const engineOf = (o) => (o?.engine === 'codex' ? 'codex' : 'claude');
const by = (t) => t.engine || 'claude';
const SLOT = { claude: 'session', codex: 'codex' };

function missed(c, me, now) {
  const all = c.turns.filter((t) => t !== now && t.mode !== 'design');
  const knows = c[SLOT[me]];
  const from = knows
    ? all.findLastIndex((t) => by(t) === me && !['signin', 'missing', 'lost'].includes(t.error)) + 1
    : 0;
  const l = all
    .slice(from)
    .filter((t) => t.full || t.report)
    .slice(-8);
  return l.length
    ? `Said earlier in this chat, before you joined${knows ? ' again' : ''}:\n${l
        .map(
          (t) =>
            `- The user: ${str(t.text, 300).replace(/\s+/g, ' ')}\n  The answer: ${str([...(t.report?.did || []), t.full].filter(Boolean).join(' '), 700).replace(/\s+/g, ' ')}${
              t.files?.length
                ? `\n  Files changed: ${t.files
                    .slice(0, 20)
                    .map((f) => f.path)
                    .join(', ')}`
                : ''
            }`,
        )
        .join('\n')}\n\n`
    : '';
}

class Agent {
  constructor(root, send) {
    this.root = root;
    this.send = send;
    this.live = new Map();
    this.sent = new Map();
    this.kept = new Map();
    this.design = null; // set by the server for code projects
    this.dir = dataDir(root);
    this.file = path.join(this.dir, 'talk.json');
    this.data = { chats: [], posts: [] };
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (Array.isArray(d.chats) && Array.isArray(d.posts)) this.data = d;
    } catch {
      /* first time here */
    }
    for (const c of this.data.chats) delete c.building;
    for (const t of this.data.chats.flatMap((c) => c.turns))
      if (t.running) {
        t.running = false;
        t.error = 'stopped';
      }
    for (const c of this.data.posts.flatMap((p) => p.comments))
      if (c.running) {
        c.running = false;
        c.error = 'stopped';
      }
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 200);
  }

  // ---------- plans as files in the project: .pl0t/plans, one for each ----------
  /* Plans that couldn't be saved last time get another try. Files without a chat, such as a teammate's, get one here. */
  keepPlans() {
    this.files = new PlanFiles(path.join(this.root, '.pl0t', 'plans'), this.root);
    const loose = this.data.chats.filter((c) => c.plan && !c.file);
    this.readPlans(true);
    for (const c of loose) this.keep(c);
    this.save();
  }

  readPlans(quiet = false) {
    if (!this.files) return;
    const names = this.files.names();
    const tell = (c) => {
      if (!quiet) this.send({ type: 'chat', chat: c, quiet: true });
    };
    for (const c of [...this.data.chats])
      if (c.file && !(c.unsaved && c.plan)) {
        // what couldn't be written yet is newer than the file
        const p = this.files.look(c.file, quiet);
        if (p?.same) {
          if (c.trouble) {
            delete c.trouble;
            tell(c);
          }
          continue;
        }
        if (p?.trouble) {
          if (c.trouble !== p.trouble) {
            c.trouble = p.trouble;
            tell(c);
          }
          continue;
        }
        delete c.trouble;
        if (!p) {
          if (!c.plan || c.building || c.turns.some((t) => t.running)) continue;
          this.files.was.delete(c.file);
          if (!c.turns.length) {
            this.data.chats = this.data.chats.filter((x) => x !== c);
            if (!quiet) this.send({ type: 'gone', gone: c.id });
          } else {
            c.plan = null;
            tell(c);
          }
          continue;
        } // gone, for example on another branch
        this.take1(c, p);
        tell(c);
      }
    for (const n of names)
      if (!this.data.chats.some((c) => c.file && this.files.has([n], c.file))) {
        const p = this.files.look(n, true);
        if (!p || p.trouble) continue;
        let at = Date.now();
        try {
          at = fs.statSync(this.files.at(n)).mtimeMs;
        } catch {
          /* now */
        }
        const c = {
          id: id(),
          title: p.doc.goal,
          at,
          active: at,
          session: null,
          plan: null,
          file: n,
          found: true,
          turns: [],
        };
        this.take1(c, p);
        this.data.chats.push(c);
        tell(c);
      }
    this.save();
  }

  /* What the file says becomes the plan. Mockups and the step to stop after are yours alone, so they aren't in the file. */
  take1(c, p) {
    const until = c.plan?.until;
    c.plan = { ...plans.flat(p.doc), notes: p.notes, odd: p.odd, until: null };
    for (const s of c.plan.steps) if (c.drawn?.[s.id]) s.design = c.drawn[s.id];
    if (c.plan.steps.some((s) => s.id === until)) c.plan.until = until;
    c.flags = this.flags(c);
  }

  keep(c) {
    if (!c.plan) return;
    const drawn = Object.fromEntries(c.plan.steps.filter((s) => s.design).map((s) => [s.id, s.design]));
    if (Object.keys(drawn).length) c.drawn = drawn;
    else delete c.drawn;
    c.flags = this.flags(c);
    if (!this.files || c.trouble) return;
    const name = c.file || this.files.name(c.plan.goal);
    const r = this.files.save(name, plans.full(c.plan), { notes: c.plan.notes || [], odd: c.plan.odd || [] });
    if (r.trouble) c.trouble = r.trouble;
    if (r.joined) this.take1(c, r.joined);
    if (r.failed) c.unsaved = String(r.failed);
    else {
      c.file = name;
      delete c.unsaved;
    }
  }

  flags(c) {
    const is = (f) => {
      const full = path.resolve(this.root, f);
      return !path.relative(this.root, full).startsWith('..') && fs.existsSync(full);
    };
    return plans.check(plans.full(c.plan), {
      is,
      tried: new Set(c.turns.map((t) => t.step?.id).filter(Boolean)),
      odd: c.plan.odd || [],
    });
  }

  /* A file came or went, so a step that pointed at it may be right or wrong now */
  recheck() {
    for (const c of this.data.chats)
      if (c.plan && !c.turns.some((t) => t.running)) {
        const now = this.flags(c);
        if (JSON.stringify(now) !== JSON.stringify(c.flags)) {
          c.flags = now;
          this.send({ type: 'chat', chat: c, quiet: true });
        }
      }
  }

  /* The plan goes along when this conversation doesn't know it, when it changed since, and now and then because long conversations get shortened.
     Otherwise only what is built already, in one line. */
  planFor(c, me, mode, said) {
    if (!c.plan) return '';
    const text = plans.write(plans.full(c.plan));
    const h = mark(text);
    const k = c[SLOT[me]] && c.knows?.[me];
    const again = !k || k.h !== h || k.n >= 12;
    const done = c.plan.steps.filter((s) => s.done).map((s) => s.id);
    const odd =
      mode === 'plan'
        ? plans.found(plans.full(c.plan), this.flags(c), again ? '' : k.odd || '', said)
        : { now: k?.odd || '', say: '' };
    this.sent.set(c.id, { me, h, n: again ? 1 : k.n + 1, doc: plans.full(c.plan), odd: odd.now });
    return `${again ? `${k ? 'The plan has changed. It is now' : 'The plan'} (the user may have edited it):\n\`\`\`plan\n${text}\`\`\`\n` : ''}${done.length ? `Built already: ${done.join(', ')}\n` : ''}${again || done.length ? '\n' : ''}${odd.say}`;
  }

  flush() {
    clearTimeout(this.timer);
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const tmp = this.file + '.new';
    fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  tell(type, thing) {
    if (type === 'chat') this.keep(thing);
    this.send({ type, [type]: thing });
    this.save();
  }

  plain(text) {
    return split(text).text;
  }
  /* The map, read again only when a file was saved since */

  /* One run. on(): small updates while it works. Resolves with what came out. */
  run(key, mode, prompt, { session, fork, allow = [], options = {} }, on) {
    if (engineOf(options) === 'codex') {
      fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      return codex.run(this, key, mode, prompt, { session, fork, allow, options }, on, SYSTEM[mode] + '\n');
    }
    const extra = Object.assign({}, options);
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--permission-prompts', 'none'];
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const sys = path.join(this.dir, `system-${mode}.txt`);
    fs.writeFileSync(sys, SYSTEM[mode]);
    args.push('--append-system-prompt-file', sys);
    if (mode === 'code')
      args.push(
        '--permission-mode',
        'acceptEdits',
        '--tools',
        WRITE,
        '--allowedTools',
        ...FREE.flatMap((c) => [`Bash(${c} *)`, `PowerShell(${c} *)`]),
        '--disallowedTools',
        ...NEVER,
      );
    else
      args.push(
        '--permission-mode',
        'plan',
        '--tools',
        mode === 'prep' ? 'WebSearch,WebFetch' : READ,
        ...(mode === 'prep' ? ['--allowedTools', 'WebSearch', 'WebFetch'] : []),
        '--strict-mcp-config',
        '--disallowedTools',
        ...NEVER.slice(-3),
      );
    if (mode === 'code' && allow.length) {
      const at = (n) => path.join(this.dir, n);
      fs.writeFileSync(at('allowed.json'), JSON.stringify(allow));
      fs.writeFileSync(
        at('allow-settings.json'),
        JSON.stringify({
          hooks: {
            PreToolUse: [
              {
                matcher: 'Bash|PowerShell',
                hooks: [
                  {
                    type: 'command',
                    command: process.execPath,
                    args: [path.join(__dirname, 'allow.js'), at('allowed.json')],
                  },
                ],
              },
            ],
          },
        }),
      );
      args.push('--settings', at('allow-settings.json'));
    }
    if (MODEL.test(extra.model || '')) args.push('--model', extra.model);
    if (extra.effort) args.push('--effort', extra.effort);
    if (extra.budget > 0) args.push('--max-budget-usd', String(extra.budget));
    if (session) {
      args.push('--resume', session);
      if (fork) args.push('--fork-session');
    }
    return new Promise((done) => {
      const out = { session: null, text: '', all: '', error: null, denied: [], touched: [] };
      const child = programs.start('claude', args, { cwd: this.root, stdio: ['pipe', 'pipe', 'pipe'] });
      if (!child) return done({ ...out, error: 'missing' });
      this.live.set(key, child);
      let rest = '';
      let err = '';
      let said = '';
      let over = false;
      const finish = (code) => {
        if (over) return;
        over = true;
        this.live.delete(key);
        if (child.stoppedByUser) out.error = 'stopped';
        else if (!out.text && !out.error) {
          out.text = said;
          if (!said) {
            out.error = 'failed';
            out.detail = err.trim().slice(-600) || `Claude Code ended with code ${code}`;
          }
        }
        done(out);
      };
      const read = (line) => {
        let e;
        try {
          e = JSON.parse(line);
        } catch {
          return;
        }
        if (e.session_id) out.session = e.session_id;
        if (e.type === 'assistant' && !e.parent_tool_use_id) {
          if (e.error === 'authentication_failed') out.error = 'signin';
          if (/^[a-z]/i.test(e.message?.model || '')) out.model = str(e.message.model, 80); // the one that really answered, which can differ from the one asked for
          for (const b of list(e.message?.content)) {
            if (b.type === 'text' && b.text?.trim() && !e.error) {
              said = b.text;
              out.all += b.text + '\n';
              on({ k: 'said', t: split(b.text).text.slice(0, 200) });
            }
            if (b.type === 'tool_use') {
              const i = b.input || {};
              const f = i.file_path || i.notebook_path || i.path;
              const rel = f && path.relative(this.root, path.resolve(this.root, f)).split(path.sep).join('/');
              const edit = /^(Edit|Write|NotebookEdit)$/.test(b.name);
              if (edit && rel && !rel.startsWith('..')) out.touched.push(rel);
              on({
                k: edit
                  ? 'edit'
                  : b.name === 'Read'
                    ? 'read'
                    : /^(Bash|PowerShell)$/.test(b.name)
                      ? 'run'
                      : /^(Grep|Glob)$/.test(b.name)
                        ? 'search'
                        : /^Web/.test(b.name)
                          ? 'web'
                          : 'work',
                t: str(
                  rel && !rel.startsWith('..')
                    ? rel
                    : i.command || i.pattern || i.query || i.url || i.description || b.name,
                  160,
                ),
              });
            }
          }
        }
        if (mode === 'design' && e.type === 'user') on({ k: 'draw', t: '' }); // it has read something and goes on
        if (e.type === 'result') {
          if (e.is_error) {
            if (!out.error) {
              out.error = e.subtype === 'error_max_budget_usd' ? 'budget' : 'failed';
              out.detail = str(e.result || list(e.errors).join('\n') || e.subtype);
            }
          } else out.text = [...list(e.earlier_results), e.result || said].filter(Boolean).pop() || '';
          out.cost = e.total_cost_usd;
          out.tokens = plus(out.tokens, count(e.usage));
          if (out.tokens && out.model) out.tokens.model = out.model;
          out.denied = list(e.permission_denials)
            .filter((d) => /^(Bash|PowerShell)$/.test(d.tool_name))
            .map((d) => ({ tool: d.tool_name, command: str(d.tool_input?.command, 10000) }))
            .filter((d, i, all) => d.command && i === all.findIndex((x) => x.command === d.command));
        }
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
      child.stdin.end(prompt);
    });
  }

  stop(key) {
    const w = this.data.chats.find((x) => x.turns.some((t) => t.id === key));
    if (w) delete w.building;
    const c = this.live.get(key);
    if (c) {
      c.stoppedByUser = true;
      programs.kill(c);
    }
  }

  stopAll() {
    for (const k of this.live.keys()) this.stop(k);
  }

  // ---------- plan and code share one conversation, so building remembers the plan ----------
  chat(cid) {
    let c = this.data.chats.find((x) => x.id === cid);
    if (!c) {
      c = { id: id(), title: '', at: Date.now(), session: null, plan: null, turns: [] };
      this.data.chats.unshift(c);
    }
    return c;
  }

  async say({ chat: cid, mode, text, refs, allow, options, issue }, step = null) {
    if (
      this.data.chats.some((c) => c.turns.some((t) => t.running) || (c.building && !step)) ||
      (mode === 'code' && this.hold?.())
    )
      return { busy: true };
    mode = mode === 'plan' ? 'plan' : 'code';
    {
      const x = this.data.chats.find((y) => y.id === cid);
      if (x?.trouble) return { trouble: x.trouble };
    }
    const c = this.chat(cid);
    text = str(text, 20000).trim();
    if (!text) return { empty: true };
    const t = {
      id: id(),
      mode,
      text,
      refs: list(refs),
      at: Date.now(),
      running: true,
      doing: null,
      engine: engineOf(options),
      ...(step ? { step } : {}),
    };
    const me = t.engine;
    const slot = SLOT[me];
    c.turns.push(t);
    c.active = Date.now();
    if (!step) delete c.paused;
    if (!c.title) c.title = text.trim().replace(/\s+/g, ' ').slice(0, 70);
    if (Number.isInteger(issue?.n)) c.issue = { n: issue.n, title: str(issue.title, 200) };
    this.tell('chat', c);
    let prompt = refsText(refs) + text;
    /* A step brings its own lines, and the first message brings what was decided in Prep */
    const now = step && c.plan?.steps[step.n - 1];
    const notes = c.plan?.notes?.length
      ? c.plan.notes
          .map((n) => `- ${NOTED[n.kind] || ''}${n.text}`)
          .join('\n')
          .slice(0, 12000)
      : c.from?.notes;
    if (now && (now.blocks?.length || now.detail || now.check))
      prompt += `\n\nThis step:\n${plans.stepText(plans.full({ steps: [now] }).parts[0].steps[0])}`;
    if (now?.design && this.design) prompt += this.design.brief(now.design);
    const allowed = list(c.turns.find((x) => x.id === allow)?.denied).map(({ tool, command }) => ({
      tool,
      command,
    })); // allow: the turn whose commands you said yes to
    const body = prompt;
    const full = () =>
      (!c[slot] && notes
        ? `This plan was prepared earlier. What was decided and learned then:\n${notes}\n\n`
        : '') +
      missed(c, me, t) +
      this.planFor(c, me, mode, body) +
      body;
    const before = mode === 'code' ? await snaps.snap(this.root) : null;
    let last = 0;
    const go = () =>
      this.run(t.id, mode, full(), { session: c[slot], allow: allowed, options }, (d) => {
        t.doing = d;
        if (Date.now() - last > 150) {
          last = Date.now();
          this.send({ type: 'chat', chat: c });
        }
      });
    let r = await go();
    if (r.error === 'lost' && c[slot]) {
      c[slot] = null;
      r = await go();
    } // it no longer has this conversation, so it's told again
    const s = split(r.text);
    const rep = tidy(s.report);
    Object.assign(t, {
      running: false,
      doing: null,
      took: Date.now() - t.at,
      full: s.text,
      report: rep,
      error: r.error,
      detail: r.detail,
      denied: r.denied,
      cost: r.cost,
      tokens: r.tokens,
    });
    if (r.session && r.error !== 'signin' && r.error !== 'missing') c[slot] = r.session;
    const sent = this.sent.get(c.id);
    this.sent.delete(c.id);
    if (sent) {
      if (r.error) delete c.knows?.[me];
      else (c.knows ||= {})[me] = { h: sent.h, n: sent.n, odd: sent.odd };
    }
    if (mode === 'code') {
      const after = before && (await snaps.snap(this.root));
      t.files = before
        ? await snaps.changes(this.root, before, after)
        : [...new Set(r.touched)].map((p) => ({ path: p, how: 'changed' }));
      if (before && t.files.length) t.undo = { before, after };
    }
    if (mode === 'plan' && s.plan && !r.error) {
      this.readPlans();
      const as = sent && c.plan && mark(plans.write(plans.full(c.plan))) === sent.h;
      const p = rewrite(c.plan, s.plan, sent?.doc);
      t.report ||= tidy({});
      if (p) {
        const { sure, bad, diff, ...plan } = p;
        if (!plan.goal) plan.goal = text.slice(0, 200);
        c.plan = plan;
        t.report.steps = plan.steps.map((x) => ({ title: x.title, files: x.files }));
        if (sent && diff.length) t.diff = diff;
        if (bad) t.odd = bad;
        const now = plans.write(plans.full(plan));
        t.plan = now;
        if (sure && (as || !sent))
          (c.knows ||= {})[me] = { h: mark(now), n: sent?.n || 1, odd: sent?.odd || '' };
      } else t.odd = 1; // it wrote these lines itself, so it needn't be told
    } else if (mode === 'plan' && rep?.steps.length)
      c.plan = {
        goal: rep.goal || c.plan?.goal || text.slice(0, 200),
        steps: carry(c.plan?.steps || [], rep.steps),
        notes: c.plan?.notes,
        until: null,
      };
    if (mode === 'code' && c.plan) {
      for (const n of rep?.finished || []) {
        const x = c.plan.steps.find((y) => y.id === n) || (/^\d+$/.test(n) && c.plan.steps[n - 1]);
        if (x) x.done = true;
      }
      const expected = new Set(c.plan.steps.flatMap((x) => x.files.map((f) => f.replace(/^\+\s*/, ''))));
      if (expected.size)
        for (const f of t.files)
          if (![...expected].some((e) => e === f.path || (e.endsWith('/') && f.path.startsWith(e))))
            f.off = true;
    }
    c.active = Date.now();
    this.tell('chat', c);
    if (t.files?.length) this.send({ type: 'git' }); // which files belong to this turn is only known now
    return { chat: c.id, turn: t };
  }

  /* Draws or changes one screen. It doesn't join the chat's own conversation: a page is long, and everything it needs comes along each time. */
  async draw({ chat: cid, text, refs, options, screen, version, fresh }) {
    text = str(text, 20000).trim();
    if (!text || !this.design) return { empty: true };
    await this.design.open();
    if (this.data.chats.some((c) => c.building || c.turns.some((t) => t.running))) return { busy: true };
    const c = this.chat(cid);
    const b = this.design.begin({ screen, version, fresh, text, chat: c.id });
    const t = {
      id: id(),
      mode: 'design',
      text,
      refs: list(refs),
      at: Date.now(),
      running: true,
      doing: null,
      engine: engineOf(options),
      design: { screen: b.s.id, name: b.s.name, from: b.from?.id || null, fresh: b.fresh },
    };
    c.turns.push(t);
    c.active = Date.now();
    if (!c.title) c.title = text.trim().replace(/\s+/g, ' ').slice(0, 70);
    this.tell('chat', c);
    const plan = c.plan
      ? `The plan this belongs to: ${c.plan.goal}\n${c.plan.steps
          .slice(0, 20)
          .map((s, i) => `${i + 1}. ${s.title}`)
          .join('\n')}\n\n`
      : '';
    let last = 0;
    const on = (d) => {
      t.doing = d;
      if (Date.now() - last > 150) {
        last = Date.now();
        this.send({ type: 'chat', chat: c });
      }
    };
    let r = await this.run(t.id, 'design', plan + b.prompt + refsText(refs) + text, { options }, on);
    let got = pageIn(split(r.text).text);
    if (!got.html && !got.edits && !got.cut) {
      const all = pageIn(split(r.all).text);
      if (all.html || all.edits) got = { ...all, text: got.text };
    }
    let html = got.html || (got.edits && b.html ? apply(b.html, got.edits) : null);
    let rep = tidy(split(r.text).report);
    const title = split(r.text).report?.title;
    if (!html && got.edits && !r.error) {
      on({ k: 'draw', t: '' });
      const again = await this.run(
        t.id,
        'design',
        `${b.prompt}${refsText(refs)}${text}\n\nEdits didn't fit the page. Answer with the whole page in one html block.`,
        { options },
        on,
      );
      got = pageIn(split(again.text).text);
      html = got.html || null;
      rep = tidy(split(again.text).report) || rep;
      r = { ...again, cost: (r.cost || 0) + (again.cost || 0), tokens: plus(r.tokens, again.tokens) };
    }
    if (!html && !r.error && (got.cut || got.edits)) r.error = 'cut';
    const v = this.design.done(b, r.error ? null : html, { name: title, ask: text });
    if (r.error && !b.s.versions.length) this.design.drop({ screen: b.s.id }); // nothing came of it
    Object.assign(t, {
      running: false,
      doing: null,
      took: Date.now() - t.at,
      full: got.text,
      report: rep,
      error: r.error,
      detail: r.detail,
      denied: [],
      cost: r.cost,
      tokens: r.tokens,
    });
    t.design = { ...t.design, name: b.s.name, version: v?.id || null };
    c.active = Date.now();
    this.tell('chat', c);
    return { chat: c.id, turn: t, screen: b.s.id };
  }

  /* The chosen mockup goes to a step of the plan. Without a plan, or with step 'new', it gets a step of its own. */
  use({ chat: cid, screen, version, step }) {
    const s = this.design?.screen(screen);
    if (!s || !this.design.version(screen, version)) return { empty: true };
    const c =
      this.data.chats.find((x) => x.id === cid) ||
      this.data.chats.find((x) => x.id === s.chat) ||
      this.chat(null);
    if (c.building || c.turns.some((t) => t.running)) return { busy: true };
    const design = { screen, version, name: s.name };
    if (!c.plan) {
      c.plan = { goal: `Build ${s.name}`, steps: [], until: null };
      if (!c.title) c.title = c.plan.goal;
    }
    let to = c.plan.steps.find((x) => x.id === step && !x.done);
    if (!to) {
      to = { id: id(), title: `Build ${s.name}`, files: [], done: false };
      c.plan.steps.push(to);
    }
    to.design = design;
    delete c.paused;
    c.active = Date.now();
    this.tell('chat', c);
    return { chat: c.id, step: to.id };
  }

  /* Builds from the next unfinished step up to and including the chosen one: one run per step, so each can be checked and undone.
     Stops early on an error, a question, a blocked command, or a step Claude doesn't report as finished. */
  async build({ chat: cid, until, options }) {
    const c = this.data.chats.find((x) => x.id === cid);
    if (!c?.plan) return { empty: true };
    if (c.trouble) return { trouble: c.trouble };
    if (this.data.chats.some((x) => x.building || x.turns.some((t) => t.running))) return { busy: true };
    const last = c.plan.steps.findIndex((s) => s.id === until);
    const run = {};
    if (last < 0 || c.plan.steps.slice(0, last + 1).every((s) => s.done)) return { empty: true };
    c.plan.until = until;
    delete c.paused;
    c.building = run;
    let why = null;
    while (c.building === run) {
      const end = c.plan.steps.findIndex((s) => s.id === (c.plan.until || until));
      const n = c.plan.steps.findIndex((s) => !s.done);
      if (n < 0 || end < 0 || n > end) break;
      const s = c.plan.steps[n];
      const { turn: t } = await this.say(
        { chat: cid, mode: 'code', text: `Build step ${n + 1}: ${s.title}`, options },
        { n: n + 1, of: end + 1, id: s.id },
      );
      if (!t || !c.plan) {
        why = 'error';
        break;
      }
      const now = c.plan.steps.find((x) => x.id === s.id);
      why = t.error
        ? 'error'
        : t.report?.asks.length
          ? 'asks'
          : t.denied?.length
            ? 'blocked'
            : now && !now.done
              ? 'unsure'
              : null;
      if (why) break;
    }
    if (c.building === run) delete c.building;
    if (why) c.paused = why;
    this.tell('chat', c);
    return { chat: c.id, why };
  }

  /* Your own changes. The actions of a step stay as they are: only its line, its order and its ticks are edited here. */
  setPlan(cid, plan) {
    const c = this.data.chats.find((x) => x.id === cid);
    if (!c || !c.plan || c.trouble) return;
    this.readPlans();
    if (!c.plan) return;
    const was = new Map(c.plan.steps.map((s) => [s.id, s]));
    const had = new Set(c.plan.steps.flatMap((s) => (s.blocks || []).map((b) => b.id)));
    c.plan.goal = str(plan.goal, 400) || c.plan.goal;
    c.plan.steps = list(plan.steps)
      .slice(0, 200)
      .map((s) => {
        const o = was.get(s.id);
        const blocks = o?.blocks || [];
        return plans.sum({
          id: str(s.id, 20) || id(),
          title: str(s.title, 200),
          blocks,
          ...(blocks.length ? { touch: o.touch } : { files: list(s.files).map((f) => str(f, 300)) }),
          done: !!s.done,
          ...Object.fromEntries(MORE.filter((k) => s[k]).map((k) => [k, str(s[k], 3000)])),
          ...(s.design
            ? {
                design: {
                  screen: str(s.design.screen, 20),
                  version: str(s.design.version, 10),
                  name: str(s.design.name, 60),
                },
              }
            : {}),
        });
      });
    const now = new Set(c.plan.steps.flatMap((s) => s.blocks.map((b) => b.id)));
    const gone = (x) => had.has(x) && !now.has(x);
    c.plan.wires = list(c.plan.wires).filter((x) => !gone(x[0]) && !gone(x[1]));
    c.plan.passes = list(c.plan.passes).filter((x) => !gone(x[0]) && !gone(x[2]));
    c.plan.until = c.plan.steps.some((s) => s.id === plan.until) ? plan.until : null;
    delete c.paused;
    this.tell('chat', c);
  }

  /* Your changes in the blueprint. They are the same lines Claude writes: a change, or the whole plan as it was, to take one back (was: what the plan has to be right now for that). */
  lines({ chat: cid, text, was }) {
    const c = this.data.chats.find((x) => x.id === cid);
    if (!c?.plan) return { empty: true };
    if (c.trouble) return { trouble: c.trouble };
    if (c.building || c.turns.some((t) => t.running && t.mode === 'code')) return { busy: true };
    this.readPlans();
    if (!c.plan) return { empty: true };
    const say = () => plans.write(plans.full(c.plan), { done: true });
    const before = say();
    text = str(text, 400000);
    if (was != null) {
      if (was !== before) return { moved: true };
      const p = plans.parse(text);
      const old = new Map(c.plan.steps.map((s) => [s.id, s]));
      const drawn = this.kept.get(c.id) || {};
      if (p.version !== 1) return { empty: true };
      const { notes, odd, until } = c.plan;
      c.plan = { ...plans.flat(p.doc), notes, odd, until };
      for (const s of c.plan.steps) {
        const d = old.get(s.id)?.design || drawn[s.id];
        if (d) s.design = d;
      }
    } else {
      const p = rewrite(c.plan, 'change\n' + text);
      if (!p || p.bad) return { empty: true };
      const { sure, bad, diff, ...plan } = p;
      this.kept.set(c.id, {
        ...this.kept.get(c.id),
        ...Object.fromEntries(c.plan.steps.filter((s) => s.design).map((s) => [s.id, s.design])),
      });
      c.plan = plan;
    }
    if (!c.plan.steps.some((s) => s.id === c.plan.until)) c.plan.until = null;
    delete c.paused;
    this.tell('chat', c);
    return { ok: true, before, now: say() };
  }

  /* A plan from Prep becomes a chat here, whole or only some of its parts. Taking it again later keeps what is finished. */
  take(prep, { parts, chat: cid }) {
    const from = prep.plan.parts.filter((x) => !list(parts).length || parts.includes(x.id));
    if (!from.some((x) => x.steps.length)) return { empty: true };
    let c = cid && this.data.chats.find((x) => x.id === cid);
    if (c && (c.building || c.turns.some((t) => t.running))) return { busy: true };
    if (!c) c = this.chat(null);
    if (c.trouble) return { trouble: c.trouble };
    const was = c.plan?.steps || [];
    const part = plans.flat({ goal: '', parts: structuredClone(from), wires: [], passes: [] }).steps;
    const same = (o, s) =>
      o.id === s.id && c.from?.prep === prep.id && (!c.from.ids || c.from.ids.includes(o.id)); // both sides number their steps s1, s2, so the same id isn't enough
    for (const s of part) {
      const o = was.find((x) => same(x, s));
      s.done = !!o?.done;
      if (o?.design) s.design = o.design;
    }
    const ids = plans.idsOf(plans.full({ steps: part }));
    const left = was.filter((o) => o.done && !part.some((s) => same(o, s)));
    const kept = left.length ? plans.flat(plans.rename(plans.full({ steps: left }), ids).doc).steps : [];
    const acts = new Set(from.flatMap((x) => x.steps.flatMap((s) => list(s.blocks).map((b) => b.id))));
    c.plan = {
      goal: prep.plan.goal || prep.title,
      steps: [...kept, ...part],
      wires: list(prep.plan.wires).filter((x) => acts.has(x[0]) && acts.has(x[1])),
      passes: list(prep.plan.passes).filter((x) => acts.has(x[0]) && acts.has(x[2])),
      notes: prep.notes.map((n) => ({ id: n.id, kind: n.kind, text: n.text })),
      odd: c.plan?.odd,
      until: null,
    };
    c.title = c.plan.goal;
    delete c.paused;
    c.active = Date.now();
    c.from = {
      prep: prep.id,
      ids: part.map((s) => s.id),
      title: prep.title,
      v: prep.log[prep.log.length - 1]?.v || 0,
      parts: list(parts),
      notes: prep.notes
        .map((n) => `- ${NOTED[n.kind] || ''}${n.text}`)
        .join('\n')
        .slice(0, 12000),
    };
    this.tell('chat', c);
    return { chat: c.id };
  }

  async undoTurn(cid, tid) {
    const c = this.data.chats.find((x) => x.id === cid);
    const t = c?.turns.find((x) => x.id === tid);
    if (!t?.undo || (this.live.size && c.turns.some((x) => x.running))) return null;
    const r = await snaps.undo(this.root, t.undo.before, t.undo.after);
    if (r.done.length || !r.kept.length) {
      t.undone = r;
      if (!r.kept.length) delete t.undo;
    }
    this.tell('chat', c);
    return r;
  }

  dropChat(cid) {
    const c = this.data.chats.find((x) => x.id === cid);
    if (!c) return;
    for (const t of c.turns) this.stop(t.id);
    if (c.file) this.files?.drop(c.file);
    this.data.chats = this.data.chats.filter((x) => x !== c);
    this.send({ type: 'gone', gone: cid });
    this.save();
  }

  // ---------- inquiries: posts with replies that branch ----------
  async post({ title, text, refs, options, chat }) {
    title = str(title, 300).trim();
    if (!title) return { empty: true };
    const p = {
      id: id(),
      title,
      text: str(text, 20000).trim(),
      refs: list(refs),
      at: Date.now(),
      active: Date.now(),
      solved: false,
      up: false,
      comments: [],
    };
    this.data.posts.unshift(p);
    this.tell('post', p);
    this.answer(p, null, `${refsText(refs)}${title}\n\n${p.text}`, options, chat);
    return { post: p.id };
  }

  async reply({ post: pid, parent, text, options, chat }) {
    const p = this.data.posts.find((x) => x.id === pid);
    text = str(text, 20000).trim();
    if (!p || !text) return { empty: true };
    const c = {
      id: id(),
      parent: p.comments.some((x) => x.id === parent) ? parent : null,
      by: 'you',
      text,
      at: Date.now(),
      up: false,
    };
    p.comments.push(c);
    p.active = Date.now();
    p.solved = false;
    this.tell('post', p);
    this.answer(p, c.id, text, options, chat);
    return { comment: c.id };
  }

  /* Each branch is its own conversation: it continues from the nearest answer above it, and never sees sibling branches */
  async answer(p, parent, prompt, options, chat) {
    const me = engineOf(options);
    const asked = prompt;
    let up = parent && p.comments.find((x) => x.id === parent);
    let from = null;
    let told = null;
    const path0 = [];
    while (up) {
      if (up.by === 'claude' && up.session && !up.error && by(up) === me) {
        from = up.session;
        told = up.told ?? '';
        break;
      }
      path0.unshift(up);
      up = up.parent && p.comments.find((x) => x.id === up.parent);
    }
    const line = (x) => (x.by === 'claude' ? `An earlier answer: ${x.text}` : x.text);
    const above = [];
    for (
      let x = parent && p.comments.find((y) => y.id === parent);
      x;
      x = x.parent && p.comments.find((y) => y.id === x.parent)
    )
      if (x.text) above.unshift(x);
    const between = path0.map(line).join('\n\n');
    const whole = `${refsText(p.refs)}The post: ${p.title}\n${p.text}\n\n${above.map(line).join('\n\n')}`;
    if (parent) prompt = from ? between || asked : whole;
    const c = {
      id: id(),
      parent,
      by: 'claude',
      engine: me,
      text: '',
      at: Date.now(),
      running: true,
      doing: null,
      up: false,
    };
    p.comments.push(c);
    this.tell('post', p);
    let last = 0;
    const on = (d) => {
      c.doing = d;
      if (Date.now() - last > 150) {
        last = Date.now();
        this.tell('post', p);
      }
    };
    const first = (said) => {
      const b = brief({ chats: this.data.chats, chat, told });
      c.told = b.told;
      return b.say + said;
    }; // a thread that goes on already has the map
    let r = await this.run(c.id, 'ask', first(prompt), { session: from, fork: !!from, options }, on);
    if (r.error === 'lost' && from) {
      told = null;
      r = await this.run(c.id, 'ask', first(whole), { options }, on);
    } // an older Codex can't branch a conversation, so it's told the whole thread
    Object.assign(c, {
      running: false,
      doing: null,
      text: r.text,
      error: r.error,
      detail: r.detail,
      session: r.session,
      tokens: r.tokens,
      at: Date.now(),
    });
    p.active = Date.now();
    this.tell('post', p);
  }

  mark({ post: pid, comment, what, on }) {
    const p = this.data.posts.find((x) => x.id === pid);
    if (!p) return;
    const t = comment ? p.comments.find((c) => c.id === comment) : p;
    if (!t) return;
    if (what === 'up') t.up = !!on;
    if (what === 'solved' && !comment) p.solved = !!on;
    this.tell('post', p);
  }

  retry({ post: pid, comment, options, chat }) {
    const p = this.data.posts.find((x) => x.id === pid);
    const c = p?.comments.find((x) => x.id === comment);
    if (!c?.error || c.by !== 'claude') return;
    p.comments = p.comments.filter((x) => x !== c);
    const q = c.parent && p.comments.find((x) => x.id === c.parent);
    this.answer(p, c.parent, q ? q.text : `${refsText(p.refs)}${p.title}\n\n${p.text}`, options, chat);
  }

  dropPost(pid) {
    const p = this.data.posts.find((x) => x.id === pid);
    if (!p) return;
    for (const c of p.comments) this.stop(c.id);
    this.data.posts = this.data.posts.filter((x) => x !== p);
    this.send({ type: 'gone', gone: pid });
    this.save();
  }
}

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

async function accounts(root) {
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

function signIn(who, send) {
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
  setTimeout(() => programs.kill(child), 10 * 60e3).unref();
  return true;
}

const stopSignIn = () => {
  for (const c of signing.values()) programs.kill(c);
  signing.clear();
};
/* Which of the two are on this computer */
const installed = () => ({ claude: !!programs.find('claude'), codex: !!programs.find('codex') });
module.exports = { installed, engineOf, by, Agent, accounts, signIn, stopSignIn, split, tidy };
