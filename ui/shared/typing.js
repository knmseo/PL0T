/* Small helps while you type, in every box with more than one line: lists go on by themselves, Ctrl B and Ctrl I make words bold and slanted, and the up arrow brings back what you sent before. */
import { isMac } from './dom.js';

/* Typed as if by you, so Ctrl Z takes it back */
const type = (text) => document.execCommand('insertText', false, text);

/* Around the words you selected, or taken off again */
function wrap(f, sign) {
  const { selectionStart: a, selectionEnd: b, value } = f;
  const on = value.slice(a - sign.length, a) === sign && value.slice(b, b + sign.length) === sign;
  if (on) {
    f.setSelectionRange(a - sign.length, b + sign.length);
    type(value.slice(a, b));
    f.setSelectionRange(a - sign.length, b - sign.length);
    return;
  }
  type(sign + value.slice(a, b) + sign);
  f.setSelectionRange(a + sign.length, b + sign.length);
}

const ITEM = /^(\s*)(?:([-*])|(\d{1,4})([.)]))\s+(\[[ xX]\]\s+)?/;

/** A new line in a list starts the next item. On an empty item it ends the list. False: this isn't a list. */
export function nextItem(f) {
  const { selectionStart: a, selectionEnd: b, value } = f;
  if (a !== b) return false;
  const start = value.lastIndexOf('\n', a - 1) + 1;
  const line = value.slice(start, a);
  const m = ITEM.exec(line);
  if (!m) return false;
  if (line.length === m[0].length) {
    f.setSelectionRange(start, a);
    document.execCommand('delete');
    return true;
  }
  const sign = m[2] || `${+m[3] + 1}${m[4]}`;
  type(`\n${m[1]}${sign} ${m[5] ? '[ ] ' : ''}`);
  return true;
}

/* Which one of the earlier messages is in the box */
const back = new WeakMap();

/** Up in an empty box brings back what you sent before, and further back each time. sent: newest first */
export function recall(f, way, sent) {
  const now = back.get(f) ?? -1;
  if (f.value && f.value !== sent[now]) return false;
  const i = now + way;
  if (i < -1 || i >= sent.length) return now >= 0;
  back.set(f, i);
  f.select();
  if (i < 0) document.execCommand('delete');
  else type(sent[i]);
  f.setSelectionRange(f.value.length, f.value.length);
  return true;
}

export function listenToTyping() {
  document.addEventListener(
    'keydown',
    (e) => {
      const f = e.target;
      const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
      if (!mod || e.altKey || e.shiftKey || e.isComposing || !f.matches?.('textarea:not(.bare)')) return;
      const sign = { KeyB: '**', KeyI: '*' }[e.code];
      if (!sign) return;
      e.preventDefault();
      e.stopPropagation();
      wrap(f, sign);
    },
    true,
  );
}
