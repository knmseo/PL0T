/* What goes along with your message: files you attached, decisions so far, and what happened with the other engine meanwhile. */
import { MOST } from '../config.js';
import { list, str } from '../shared/values.js';
import { NOTED } from './rules.js';

/* What a step from Prep knows besides its title and files */
export const MORE = ['detail', 'check', 'part', 'partId'];

/* A changed plan keeps what was already finished */
export function carry(old, now, ids = true) {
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

/* A chat is called after its first words, without the signs of Markdown */
export const titleFrom = (text) =>
  text
    .replace(/(\*\*|__|~~|`)(?=\S)(.*?\S)\1/g, '$2')
    .replace(/^\s*(#+|[-*>])\s+/gm, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 70);
/* What was decided in Prep, for a conversation that starts */
export const notesText = (notes) =>
  notes
    .map((n) => `- ${NOTED[n.kind] || ''}${n.text}`)
    .join('\n')
    .slice(0, MOST.notes);
/* The mockup of each step that has one */
export const drawnIn = (plan) =>
  Object.fromEntries(plan.steps.filter((s) => s.design).map((s) => [s.id, s.design]));

/* What the user points at: files, functions, or a part of a page they clicked in Preview or Design */
const partText = (e) =>
  `- This part of the page${e.at ? ` ${str(e.at, 300)}` : ''}: ${str(e.name, 80)}${e.text ? ` "${str(e.text, 140)}"` : ''}\n  Selector: ${str(e.sel, 400)}\n${e.in ? `  Drawn by: ${str(e.in, 200)}\n` : ''}  Looks: ${str(e.look, 200)}\n  HTML: ${str(e.html, 1200)}`;
const pointed = (refs) => list(refs).filter((r) => !r.file); // files you added go along by themselves (attach.js)
export const refsText = (refs) =>
  pointed(refs).length
    ? 'The user is pointing at:\n' +
      pointed(refs)
        .map((r) => (r.el ? partText(r.el) : `- @${r.path}${r.fn ? ` (${r.fn}, line ${r.line})` : ''}`))
        .join('\n') +
      '\n\n'
    : '';

export const by = (t) => t.engine || 'claude';
export const SLOT = { claude: 'session', codex: 'codex' };

/* What was said since this engine last spoke, or all of it when it never did */
export function missedTurns(c, me, now) {
  const all = c.turns.filter((t) => t !== now && t.mode !== 'design');
  const knows = c[SLOT[me]];
  const from = knows
    ? all.findLastIndex((t) => by(t) === me && !['signin', 'missing', 'lost'].includes(t.error)) + 1
    : 0;
  return all
    .slice(from)
    .filter((t) => t.full || t.report)
    .slice(-8);
}

export function missed(c, me, now) {
  const l = missedTurns(c, me, now);
  return l.length
    ? `Said earlier in this chat, before you joined${c[SLOT[me]] ? ' again' : ''}:\n${l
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
