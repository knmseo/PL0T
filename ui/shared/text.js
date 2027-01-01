/* Words on screen, in the language you chose, and who does the work: Claude or Codex. */
import { WORDS } from '../words/words.js';
import { store } from './store.js';

export let lang = store.get('lang');
/* Who does the work: Claude Code or Codex. Without a choice of your own it's Claude, unless only Codex is installed. HAS: which of them are. */
export let HAS = { claude: true, codex: false };
export let ENGINE = 'claude';
export const AI = { claude: 'Claude', codex: 'Codex' };
export const findEngine = () => {
  const e = store.get('agent').engine;
  ENGINE = AI[e] ? e : HAS.codex && !HAS.claude ? 'codex' : 'claude';
};
/* Menu text says Claude; with Codex at work it says Codex. e: who did it, for something that was done before */
export const w = (k, e) => {
  const s = WORDS[lang][k] ?? WORDS.en[k] ?? k;
  return (AI[e] ? e : ENGINE) === 'codex' ? s.replace(/Claude Code|Claude/g, 'Codex') : s;
};
export const base = (p) => p.replace(/\/$/, '').split('/').pop();
export const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
export const num = (n, unit) =>
  lang === 'ko'
    ? unit === 'files' || unit === 'lines'
      ? n + w(unit)
      : w(unit) + ' ' + n
    : n + ' ' + (n === 1 ? w(unit).replace(/ies$/, 'y').replace(/s$/, '') : w(unit));

/* Making one of these takes longer than everything else in a row of a list */
const sayAgo = {};

export const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return w('justNow');
  const [n, u] =
    m < 60 ? [m, 'minute'] : m < 1440 ? [Math.round(m / 60), 'hour'] : [Math.round(m / 1440), 'day'];
  return (sayAgo[lang] ||= new Intl.RelativeTimeFormat(lang)).format(-n, u);
};

/* What an answer used. The number is what was new; a click shows all of it, on every answer at once, so two can be compared. */
export const kilo = (n) =>
  n < 1000
    ? String(n)
    : n < 99950
      ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k'
      : n < 999500
        ? Math.round(n / 1000) + 'k'
        : (n / 1e6).toFixed(1) + 'M';

/** Tells the browser which language the page is in. Saying it again, even the same one, makes it style the whole page anew. */
export function markLang() {
  const page = document.documentElement;
  if (page.lang !== lang) page.lang = lang;
}

export function useLang(value) {
  lang = value;
}

export function setInstalled(value) {
  HAS = value;
}
