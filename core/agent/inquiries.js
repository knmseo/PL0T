/* Inquiries: questions with branching replies. They only read. */
import { MOST } from '../config.js';
import { id, str } from '../shared/values.js';
import { engineOf } from './agent.js';
import { filesOf, tidyRefs } from './attach.js';
import { brief } from './brief.js';
import { by, refsText } from './messages.js';
import { progress } from './run-agent.js';

// ---------- inquiries: posts with replies that branch ----------
export async function post(agent, { title, text, refs, options, chat }) {
  title = str(title, 300).trim();
  if (!title) return { empty: true };
  const p = {
    id: id(),
    title,
    text: str(text, MOST.message).trim(),
    refs: tidyRefs(agent, refs).slice(0, MOST.refs),
    at: Date.now(),
    active: Date.now(),
    solved: false,
    up: false,
    comments: [],
  };
  agent.data.posts.unshift(p);
  agent.tell('post', p);
  answer(agent, p, null, `${refsText(refs)}${title}\n\n${p.text}`, options, chat);
  return { post: p.id };
}

export async function reply(agent, { post: pid, parent, text, refs, options, chat }) {
  const p = agent.data.posts.find((x) => x.id === pid);
  text = str(text, MOST.message).trim();
  if (!p || !text) return { empty: true };
  const c = {
    id: id(),
    parent: p.comments.some((x) => x.id === parent) ? parent : null,
    by: 'you',
    text,
    refs: tidyRefs(agent, refs).slice(0, MOST.refs),
    at: Date.now(),
    up: false,
  };
  p.comments.push(c);
  p.active = Date.now();
  p.solved = false;
  agent.tell('post', p);
  answer(agent, p, c.id, text, options, chat);
  return { comment: c.id };
}

/* Each branch is its own conversation: it continues from the nearest answer above it, and never sees sibling branches */
async function answer(agent, p, parent, prompt, options, chat) {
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
  const allFiles = filesOf([p, ...above]);
  const files = from ? filesOf(path0) : allFiles;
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
  agent.tell('post', p);
  const on = progress(c, () => agent.send({ type: 'doing', turn: c.id, doing: c.doing }));
  const first = (said) => {
    const b = brief({ chats: agent.data.chats, chat, told });
    c.told = b.told;
    return b.say + said;
  }; // a thread that goes on already has the map
  let r = await agent.run(c.id, 'ask', first(prompt), { session: from, fork: !!from, options, files }, on);
  if (r.error === 'lost' && from) {
    told = null;
    r = await agent.run(c.id, 'ask', first(whole), { options, files: allFiles }, on);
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
  agent.tell('post', p);
}

export function markComment(agent, { post: pid, comment, what, on }) {
  const p = agent.data.posts.find((x) => x.id === pid);
  if (!p) return;
  const t = comment ? p.comments.find((c) => c.id === comment) : p;
  if (!t) return;
  if (what === 'up') t.up = !!on;
  if (what === 'solved' && !comment) p.solved = !!on;
  agent.tell('post', p);
}

export function retry(agent, { post: pid, comment, options, chat }) {
  const p = agent.data.posts.find((x) => x.id === pid);
  const c = p?.comments.find((x) => x.id === comment);
  if (!c?.error || c.by !== 'claude') return;
  p.comments = p.comments.filter((x) => x !== c);
  const q = c.parent && p.comments.find((x) => x.id === c.parent);
  answer(agent, p, c.parent, q ? q.text : `${refsText(p.refs)}${p.title}\n\n${p.text}`, options, chat);
}

export function dropPost(agent, pid) {
  const p = agent.data.posts.find((x) => x.id === pid);
  if (!p) return;
  for (const c of p.comments) agent.stop(c.id);
  agent.data.posts = agent.data.posts.filter((x) => x !== p);
  agent.send({ type: 'gone', gone: pid });
  agent.save();
}
