/* Small helpers for values that come from outside: an agent, a file or the page. They never throw. */
import crypto from 'crypto';

/** A new id. Every byte is two letters. */
export const id = (bytes = 5) => crypto.randomBytes(bytes).toString('hex');

/** The list itself, or an empty one when it isn't a list. */
export const list = (x) => (Array.isArray(x) ? x : []);

/** A text of at most n characters. Nothing, and objects, become an empty text. */
export const str = (x, n = 600) =>
  typeof x === 'string' ? x.slice(0, n) : x == null || typeof x === 'object' ? '' : String(x).slice(0, n);

/** A short mark that changes when the text does. */
export const mark = (text, length = 12) =>
  crypto.createHash('sha1').update(text).digest('hex').slice(0, length);

/** Calls fn at most once in so many milliseconds. What comes in between is dropped, so the last word is yours to say. */
export function atMost(ms, fn) {
  let last = 0;
  return () => {
    if (Date.now() - last <= ms) return;
    last = Date.now();
    fn();
  };
}

/** Calls fn once things have been quiet for so many milliseconds. `.stop()` forgets about it. */
export function whenQuiet(ms, fn) {
  let timer = null;
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(fn, ms);
  };
  soon.stop = () => clearTimeout(timer);
  return soon;
}
