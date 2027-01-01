/* Turns what an agent or a person wrote into safe HTML: a few harmless tags, never the HTML they sent. File names in it become links. */
import { files } from '../shell/state.js';
import { cpBtn } from './copy.js';
import { esc } from './dom.js';
import { base } from './text.js';
import { tintBlock } from './tint.js';

/* The file a piece of text names, by its path, or by its name when only one file has it */
let nameOf = { of: null, map: new Map() };

export function fileNamed(x) {
  x = x.replace(/^@?\.?\//, '');
  if (files.has(x)) return x;
  if (nameOf.of !== files) {
    nameOf = { of: files, map: new Map() };
    for (const p of files.keys()) nameOf.map.set(base(p), nameOf.map.has(base(p)) ? null : p);
  }
  return (!x.includes('/') && nameOf.map.get(x)) || null;
}

export const goBtn = (p, text, line = '') =>
  `<button class="go" data-jump="${esc(p)}" data-jfn="" data-jline="${line}" title="${esc([p, files.get(p).note].filter(Boolean).join(': '))}">${text}</button>`;
export const PATHISH = /[\p{L}\p{N}_@.\-/]*[\p{L}\p{N}_\-]\.[\p{L}\p{N}]{1,8}(?![\p{L}\p{N}])/gu;
/* Files written without backticks become links too. Leaves alone what is already a link or code. */
const linkFiles = (html) =>
  html.replace(/<(button|code|a)\b[\s\S]*?<\/\1>|<[^>]*>|[^<]+/g, (x) =>
    x[0] === '<'
      ? x
      : x.replace(PATHISH, (y) => {
          const p = fileNamed(y);
          return p ? goBtn(p, y) : y;
        }),
  );

const plainOf = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/* `code`: a link when it names a file here, also with a line number behind it */
function codeOrFile(c) {
  const m = /^@?\.?\/?([^\s:#]+)(?:[:#]L?(\d+)(?:-\d+)?)?$/.exec(plainOf(c));
  const p = m && fileNamed(m[1]);
  return p ? goBtn(p, c, m[2] || '') : `<code>${c}</code>`;
}

const outLink = (url, text) =>
  `<a href="${url}" title="${url}" target="_blank" rel="noopener noreferrer">${text}</a>`;
const LINK =
  /!?\[([^\]\n]{1,300})\]\(\s*(https?:\/\/[^\s)<>"]+)(?:\s+&quot;[^)\n]*&quot;)?\s*\)|&lt;(https?:\/\/[^\s<>"]+?)&gt;|(^|[\s(])(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/g;
const SIGNS = [
  [/(\*\*|__)(?=\S)([^\n]*?\S)\1/g, '<b>$2</b>'],
  [/(^|[\s(“‘"'])\*(?=[^\s*])([^*\n]*[^\s*])\*(?=[\s.,)!?:;”’"']|$)/g, '$1<em>$2</em>'],
  [/(^|[\s(“‘"'])_(?=[^\s_])([^_\n]*[^\s_])_(?=[\s.,)!?:;”’"']|$)/g, '$1<em>$2</em>'],
  [/~~(?=\S)([^\n]*?\S)~~/g, '<s>$1</s>'],
];

/* One line of text. Code and links are set aside first, so nothing in them is read as a sign. */
function inline(s) {
  const kept = [];
  const keep = (html) => `\u0001${kept.push(html) - 1}\u0002`;
  let t = esc(s.replace(/[\u0001\u0002]/g, '')) // the two signs that mark what is set aside
    .replace(/\\([\\`*_{}[\]()#+\-.!~|])/g, (_, c) => keep(c))
    .replace(/(`+)(?!`)([^\n]*?[^`\n])\1(?!`)/g, (_, q, c) => keep(codeOrFile(c.trim() || c)))
    .replace(LINK, (whole, text, url, angle, before, bare) => {
      const to = url || angle || bare;
      return (before || '') + keep(outLink(to, text || to));
    });
  for (const [sign, html] of SIGNS) t = t.replace(sign, html);
  t = linkFiles(t);
  while (/\u0001\d+\u0002/.test(t)) t = t.replace(/\u0001(\d+)\u0002/g, (_, i) => kept[i]);
  return t;
}

// ---------- blocks: each one says whether it starts here, and gives back its html and the line after it ----------
const ITEM = /^(\s*)([-*•+]|\d{1,9}[.)])\s+(.*)$/;
const TICK = /^\[([ xX])\]\s+/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const TABLE = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;
const width = (space) => space.replace(/\t/g, '    ').length;

function fence(rows, i) {
  const m = /^\s*(```+|~~~+)\s*([^\s`]*)/.exec(rows[i]);
  if (!m) return null;
  const pad = width(/^\s*/.exec(rows[i])[0]);
  let end = i + 1;
  while (end < rows.length && !rows[end].trim().startsWith(m[1])) end++;
  const code = rows
    .slice(i + 1, end)
    .map((x) => x.replace(new RegExp(`^ {0,${pad}}`), ''))
    .join('\n')
    .trimEnd();
  return [preBox(code, m[2]), end + 1];
}

function heading(rows, i) {
  const m = /^(#{1,6})\s+(.*?)\s*#*$/.exec(rows[i]);
  if (!m) return null;
  const tag = m[1].length < 3 ? 'h3' : m[1].length === 3 ? 'h4' : 'h5';
  return [`<${tag}>${inline(m[2])}</${tag}>`, i + 1];
}

const rule = (rows, i) => (RULE.test(rows[i]) ? ['<hr>', i + 1] : null);

function quote(rows, i) {
  let end = i;
  while (end < rows.length && /^\s*>/.test(rows[end])) end++;
  if (end === i) return null;
  const inside = rows.slice(i, end).map((x) => x.replace(/^\s*>\s?/, ''));
  return [`<blockquote>${blocks(inside)}</blockquote>`, end];
}

const cellsOf = (row) =>
  row
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((x) => x.trim());

function table(rows, i) {
  if (!rows[i].includes('|') || !TABLE.test(rows[i + 1] || '') || !rows[i + 1].includes('-')) return null;
  const head = cellsOf(rows[i]);
  if (cellsOf(rows[i + 1]).length !== head.length) return null;
  const side = cellsOf(rows[i + 1]).map((x) => (/^:.*:$/.test(x) ? 'mid' : /:$/.test(x) ? 'end' : ''));
  const cell = (tag, x, k) =>
    `<${tag}${side[k] ? ` class="${side[k]}"` : ''}>${inline((x || '').replace(/\\\|/g, '|'))}</${tag}>`;
  let end = i + 2;
  while (end < rows.length && rows[end].trim() && rows[end].includes('|')) end++;
  const body = rows.slice(i + 2, end).map(cellsOf);
  return [
    `<div class="tablebox"><table><thead><tr>${head.map((x, k) => cell('th', x, k)).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${head.map((_, k) => cell('td', r[k], k)).join('')}</tr>`).join('')}</tbody></table></div>`,
    end,
  ];
}

/* A list goes on while its lines are items, or stand in under one. A deeper item is a list inside the item. */
function list(rows, i) {
  const first = ITEM.exec(rows[i]);
  if (!first) return null;
  const deep = width(first[1]);
  const numbered = /\d/.test(first[2]);
  const items = [];
  let end = i;
  for (; end < rows.length; end++) {
    const m = ITEM.exec(rows[end]);
    const inset = width(/^\s*/.exec(rows[end])[0]);
    if (m && inset <= deep + 1) {
      if (inset < deep || /\d/.test(m[2]) !== numbered) break;
      items.push([m[3]]);
    } else if (!rows[end].trim()) {
      const next = rows.slice(end + 1).find((x) => x.trim());
      const more = next && (width(/^\s*/.exec(next)[0]) > deep + 1 || sameList(next, deep, numbered));
      if (!more) break;
      items.at(-1).push('');
    } else if (inset > deep + 1 || !startsBlock(rows, end)) items.at(-1).push(rows[end]);
    else break;
  }
  const start = numbered ? parseInt(first[2], 10) : 1;
  const open = numbered ? `<ol${start > 1 ? ` start="${start}"` : ''}>` : '<ul>';
  return [`${open}${items.map(itemHtml).join('')}</${numbered ? 'ol' : 'ul'}>`, end];
}

function sameList(row, deep, numbered) {
  const m = ITEM.exec(row);
  return !!m && width(m[1]) === deep && /\d/.test(m[2]) === numbered;
}

function itemHtml([first, ...more]) {
  const tick = TICK.exec(first);
  const text = tick ? first.slice(tick[0].length) : first;
  while (more.length && !more.at(-1).trim()) more.pop();
  const insets = more.filter((x) => x.trim()).map((x) => width(/^\s*/.exec(x)[0]));
  const pad = Math.min(...insets, 8);
  const rest = more.map((x) => x.replace(/\t/g, '    ').slice(Math.min(pad, width(/^\s*/.exec(x)[0]))));
  const at = rest.findIndex((x, k) => !x.trim() || startsBlock(rest, k)); // the lines before that belong to the item's own words
  const own = at < 0 ? rest : rest.slice(0, at);
  const done = tick && tick[1] !== ' ';
  const words = [text, ...own].map(inline).join('<br>');
  const box = tick ? `<span class="tick" aria-hidden="true">${done ? '[x]' : '[ ]'}</span> ` : '';
  return `<li${tick ? ` class="todo1${done ? ' done' : ''}"` : ''}>${box}${words}${at < 0 ? '' : blocks(rest.slice(at))}</li>`;
}

const KINDS = [fence, heading, table, rule, quote, list];
const startsBlock = (rows, i) =>
  /^\s*(```|~~~|>|#{1,6}\s)/.test(rows[i]) ||
  ITEM.test(rows[i]) ||
  RULE.test(rows[i]) ||
  (rows[i].includes('|') && TABLE.test(rows[i + 1] || ''));

function blocks(rows) {
  let html = '';
  let words = [];
  const say = () => {
    if (words.length) html += `<p>${words.map(inline).join('<br>')}</p>`;
    words = [];
  };
  for (let i = 0; i < rows.length;) {
    if (!rows[i].trim()) {
      say();
      i++;
      continue;
    }
    let got = null;
    for (const kind of KINDS) if ((got = kind(rows, i))) break;
    if (!got) {
      words.push(rows[i++].trim());
      continue;
    }
    say();
    html += got[0];
    i = got[1];
  }
  say();
  return html;
}

/** Markdown as HTML: headings, lists in lists, ticks, tables, quotes, code and links. Everything is escaped first, so a text can only ever become the few tags made here. */
export const md = (text) => blocks(String(text ?? '').split(/\r?\n/));

/* The same, remembered: the open space draws every box again at each change. Files that come and go change what is a link. */
const done = { of: null, map: new Map() };

export function mdOnce(text) {
  if (done.of !== files || done.map.size > 2000) Object.assign(done, { of: files, map: new Map() });
  if (!done.map.has(text)) done.map.set(text, md(text));
  return done.map.get(text);
}

export const preBox = (text, lang = '') =>
  `<div class="prebox">${lang ? `<span class="lang">${esc(lang)}</span>` : ''}<pre>${tintBlock(text, lang)}</pre>${cpBtn('pre')}</div>`;

/* The same texts are asked for each time something is drawn */
const bare = new Map();
/** The words without their signs, for where there is no room for more. Every line stays a line. */
export function bareLines(text) {
  const key = String(text ?? '');
  if (!bare.has(key)) {
    if (bare.size > 3000) bare.clear();
    bare.set(key, withoutSigns(key));
  }
  return bare.get(key);
}

const withoutSigns = (text) =>
  text
    .split(/\r?\n/)
    .filter((line) => !/^[\s|:-]+$/.test(line))
    .map((line) =>
      line
        .replace(/^\s*(#{1,6}\s+|>\s?|([-*+]|\d+[.)])\s+(\[[ xX]\]\s*)?)/, '')
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[*`|]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
    .join('\n');

export const bareText = (text, max = Infinity) => bareLines(text).replace(/\n/g, ' ').slice(0, max);

/** One line, without a paragraph around it. */
export const inlineText = (s) => md(String(s)).replace(/^<p>|<\/p>$/g, '');
