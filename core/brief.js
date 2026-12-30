'use strict';

/* What an inquiry is told before it starts: where the plan stands, in a few lines. */
const crypto = require('crypto');
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const one = (s) =>
  String(s || '')
    .replace(/\s+/g, ' ')
    .trim();
const some = (l, n) => l.slice(0, n).join(', ') + (l.length > n ? ` +${l.length - n}` : '');

/* Where the plan stands, in a few lines. The chat you're in counts first, then the one you used last. */
function planText(chats, id) {
  const l = chats.filter((c) => c.plan?.steps?.length);
  const c =
    l.find((x) => x.id === id) || [...l].sort((a, b) => (b.active || b.at || 0) - (a.active || a.at || 0))[0];
  if (!c) return '';
  const s = c.plan.steps;
  const i = s.findIndex((x) => !x.done);
  const now = s[i];
  const busy = c.turns.some((t) => t.running && t.mode === 'code');
  return `${cut(one(c.plan.goal), 200)}\n${i < 0 ? `All ${s.length} steps are built.` : `${i} of ${s.length} steps built. ${busy ? 'Being built right now, so its files may be half changed' : 'Not built yet, next'}: ${cut(one(now.title), 160)}${now.files?.length ? ` (${some(now.files, 6)})` : ''}`}`;
}

const mark = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);

/* told: the plan as this thread last heard it, so it only hears about it again when it changed. */
function brief({ chats, chat, told }) {
  const plan = planText(chats, chat);
  const h = plan && mark(plan);
  const say =
    plan && h !== told ? `THE PLAN THE USER IS WORKING ON${told ? ' NOW' : ''}:\n${plan}\n\n---\n\n` : '';
  return { say, told: h || '' };
}

module.exports = { brief };
