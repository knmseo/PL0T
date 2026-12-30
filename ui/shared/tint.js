/* Colours code: comments, strings, numbers and the words a language keeps for itself. For the Code panel and for code in an answer. */
import { esc } from './dom.js';

const KEYWORDS =
  'const let var function return if else for while do switch case break continue new class extends import export from default async await try catch finally throw typeof instanceof in of this null true false undefined def elif lambda None True False and or not with as pass raise yield create table select insert update delete where grant revoke policy language returns begin end'.split(
    ' ',
  );
/* Other languages only turn up in answers */
const MORE =
  'interface type enum implements public private protected static final void int string bool boolean struct impl fn mut pub use mod match trait self func go defer package chan map range nil echo then fi done esac exit local set export'.split(
    ' ',
  );

const SLASHES = '\\/\\*[\\s\\S]*?\\*\\/|(?<![:\\\\\'"\\w/])\\/\\/[^\\n]*';
const COMMENTS = [
  [/^SQL$/, '--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/'],
  [/^Python$/, '#[^\\n]*|"""[\\s\\S]*?"""'],
  [/^Shell$/, '(?<![\\w$&])#[^\\n]*'],
  [/^CSS$/, '\\/\\*[\\s\\S]*?\\*\\/'],
  [/^HTML$/, '<!--[\\s\\S]*?-->'],
];
const STRINGS = `'(?:[^'\\\\\\n]|\\\\.)*'|"(?:[^"\\\\\\n]|\\\\.)*"`;

const paint = (cls, text) =>
  text
    .split('\n')
    .map((x) => x && `<span class="${cls}">${esc(x)}</span>`)
    .join('\n');

function tinted(text, lang, words) {
  const comment = (COMMENTS.find(([name]) => name.test(lang)) || [0, SLASHES])[1];
  const re = new RegExp(`(${comment})|(${STRINGS})|\\b(${words.join('|')})\\b`, lang === 'SQL' ? 'gi' : 'g');
  let html = '';
  let at = 0;
  for (const m of text.matchAll(re)) {
    if (lang === 'CSS' && m[3]) continue;
    html += esc(text.slice(at, m.index)) + paint(m[1] ? 'c' : m[2] ? 's' : 'w', m[0]);
    at = m.index + m[0].length;
  }
  return html + esc(text.slice(at));
}

/** For a file of the project. lang: what the map calls it */
export const tint = (text, lang) =>
  /Script|CSS|SQL|Python/.test(lang) ? tinted(text, lang, KEYWORDS) : esc(text);

/* The words people write after ``` */
const NAMES = [
  [/^(js|jsx|mjs|cjs|ts|tsx|javascript|typescript|json|jsonc)$/, 'JavaScript'],
  [/^(py|python)$/, 'Python'],
  [/^(sh|bash|zsh|shell|console|powershell|ps1|yaml|yml|toml|ini|dockerfile|make)$/, 'Shell'],
  [/^(css|scss|less)$/, 'CSS'],
  [/^(sql|psql|sqlite)$/, 'SQL'],
  [/^(html|xml|svg|vue|svelte)$/, 'HTML'],
  [/^(go|rs|rust|java|kt|kotlin|swift|c|h|cpp|cs|php|rb|ruby|dart|scala)$/, 'Other'],
];

const patch = (text) =>
  text
    .split('\n')
    .map((x) => {
      const cls = /^\+/.test(x) ? 'add' : /^-/.test(x) ? 'del' : /^@@/.test(x) ? 'c' : '';
      return cls ? `<span class="${cls}">${esc(x)}</span>` : esc(x);
    })
    .join('\n');

/** For a block of code in an answer. word: what stood after the ``` */
export function tintBlock(text, word) {
  const name = String(word || '').toLowerCase();
  if (/^(diff|patch)$/.test(name)) return patch(text);
  const lang = NAMES.find(([names]) => names.test(name))?.[1];
  if (!lang || text.length > 60_000) return esc(text);
  return tinted(text, lang, lang === 'Other' || lang === 'Shell' ? [...KEYWORDS, ...MORE] : KEYWORDS);
}
