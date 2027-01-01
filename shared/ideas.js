/* An answer as what it comes down to and a list of ideas. Nothing is sent twice for this: the headings the agent writes are the list.

     The answer itself, in a sentence or three.

     ## option: Sell on your own site
     You keep the ten percent, and the list of who came.
     ### risk: You handle refunds yourself

   An idea is { id, kind, title, text, up }. up: the idea it belongs to, or nothing when it hangs on the answer. Ids are places in the text ('2', '2.1'), so they stay the same as long as the text does. */

/* The kinds of idea, and other words an agent may use for them */
export const IDEAS = ['point', 'reason', 'option', 'worry', 'todo', 'question', 'example'];
const SAME = {
  risk: 'worry',
  concern: 'worry',
  cost: 'worry',
  con: 'worry',
  why: 'reason',
  pro: 'reason',
  step: 'todo',
  task: 'todo',
  'to-do': 'todo',
  'to do': 'todo',
  choice: 'option',
  alternative: 'option',
  open: 'question',
  fact: 'point',
  idea: 'point',
};
const KIND = [...IDEAS, ...Object.keys(SAME)].map((k) => k.replace('-', '\\-')).join('|');
const HEAD = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const NAMED = new RegExp(`^\\**(${KIND})s?\\**\\s*[:：]\\s*`, 'i');
const FENCE = /^\s*(```|~~~)/;

/* 'option: Sell it yourself' -> what kind of idea it is, and its title */
function headOf(text) {
  const m = NAMED.exec(text);
  const word = m?.[1].toLowerCase();
  const title = (m ? text.slice(m[0].length) : text).replace(/^\*\*(.+)\*\*$/, '$1').trim();
  return { kind: word ? SAME[word] || word : 'point', named: !!m, title };
}

/* The lines of a text, each with whether it is inside a block of code */
function* linesOf(text) {
  let code = false;
  for (const line of String(text || '').split('\n')) {
    const fence = FENCE.test(line);
    yield [line, code || fence];
    if (fence) code = !code;
  }
}

/** The headings of an answer as ideas. -> { lead, ideas, named }. named: it was written in this shape on purpose */
export function ideasOf(text) {
  const lead = [];
  const found = [];
  for (const [line, code] of linesOf(text)) {
    const m = !code && HEAD.exec(line);
    if (m) found.push({ depth: m[1].length, ...headOf(m[2]), lines: [] });
    else (found.at(-1)?.lines || lead).push(line);
  }
  const ideas = [];
  const above = []; // the ideas this one can belong to, from the top down
  const count = {};
  for (const x of found) {
    while (above.length && above.at(-1).depth >= x.depth) above.pop();
    const up = above.at(-1)?.id || null;
    count[up] = (count[up] || 0) + 1;
    const id = (up ? up + '.' : '') + count[up];
    ideas.push({ id, kind: x.kind, title: x.title, text: x.lines.join('\n').trim(), up });
    above.push({ id, depth: x.depth });
  }
  return { lead: lead.join('\n').trim(), ideas, named: found.some((x) => x.named) };
}

const ITEM = /^([-*•]|\d+[.)])\s+(.+)$/;

/* A list item as an idea: a bold start, or the words before a colon, is its title */
function itemIdea(text, id) {
  const [first, ...more] = text.split('\n');
  const m = /^\*\*(.+?)\*\*[:.]?\s*(.*)$/.exec(first) || /^([^:：.]{3,60})[:：]\s+(.+)$/.exec(first);
  const { kind, title } = headOf(m ? m[1].replace(/[:：]$/, '') : first);
  return { id, kind, title, text: [m?.[2], ...more].filter(Boolean).join('\n').trim(), up: null };
}

/* An answer is looked through for its ideas many times each time the space is drawn, and its text never changes. Nobody may change what comes out. */
const known = new Map();
export function piecesOf(text) {
  const key = text || '';
  if (!known.has(key)) {
    if (known.size >= 1000) known.clear();
    known.set(key, findPieces(key));
  }
  return known.get(key);
}

/* For an answer without headings: every item of its lists, and every paragraph after the first, is an idea. */
function findPieces(text) {
  const whole = ideasOf(text);
  if (whole.ideas.length > 1) return whole;
  const blocks = [];
  let open = null;
  for (const [line, code] of linesOf(text)) {
    const item = !code && ITEM.exec(line);
    if (item) blocks.push((open = { item: true, lines: [item[2]] }));
    else if (!line.trim() && !code) open = null;
    else if (open) open.lines.push(open.item ? line.replace(/^\s{2,4}/, '') : line);
    else blocks.push((open = { lines: [line] }));
  }
  const [first, ...rest] = blocks;
  if (!first || !rest.length) return whole;
  return {
    lead: first.item ? '' : first.lines.join('\n').trim(),
    ideas: (first.item ? blocks : rest).map((b, i) => itemIdea(b.lines.join('\n'), String(i + 1))),
    named: false,
  };
}

/** The ideas of an answer in Prep, the way it's shown. As a list it has been split; as one text it has none. */
export const shownIdeas = (turn) =>
  turn.split && turn.full && !turn.running ? piecesOf(turn.full) : { lead: turn.full || '', ideas: [] };

export const ideaIn = (turn, id) =>
  turn?.full && id ? piecesOf(turn.full).ideas.find((x) => x.id === id) || null : null;

/** An idea as text, with what belongs to it. */
export function ideaText(turn, id) {
  const { ideas } = piecesOf(turn.full);
  const row = (x) => `${x.title}${x.text ? `\n${x.text}` : ''}`;
  return ideas
    .filter((x) => x.id === id || x.id.startsWith(id + '.'))
    .map(row)
    .join('\n\n');
}

/** The ideas of an answer as they belong together: those on their own, each with what is under it ('under', the same way). */
export function ideaTree(ideas, up = null) {
  return ideas.filter((x) => x.up === up).map((x) => ({ ...x, under: ideaTree(ideas, x.id) }));
}

/** An idea in one sentence, for a note: its title, and the first sentence under it when the title says little. */
export function ideaLine(idea) {
  const plain = idea.text.replace(/```[\s\S]*?(```|$)/g, '').replace(/[*`#>]/g, '');
  const first = /^[^\n]*?[.!?。](?=\s|$)|^[^\n]+/.exec(plain.trim())?.[0] || '';
  const title = idea.title.replace(/[*`]/g, '');
  return title.length > 60 || !first ? title : `${title}: ${first.replace(/^[-•]\s+/, '')}`;
}
