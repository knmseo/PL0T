/* Says that an answer is ready when you are looking at something else: a mark in the window's name, and a notice from your computer if you want one. */
import { bareText } from '../shared/markdown.js';
import { say } from '../shared/menu.js';
import { SOLO, store } from '../shared/store.js';
import { w } from '../shared/text.js';

let unseen = 0;
let name = 'PL0T';

const show = () => {
  document.title = (unseen ? `(${unseen}) ` : '') + name;
};

/** The window's name. The number in front is how many answers came while you were away. */
export function nameWindow(text) {
  name = text;
  show();
}

const AWAY = () => document.hidden || !document.hasFocus();

export function tellReady(title, body, go) {
  if (SOLO || !AWAY()) return;
  unseen++;
  show();
  if (!store.get('notice') || window.Notification?.permission !== 'granted') return;
  const n = new window.Notification(title, { body: bareText(body, 160), tag: 'pl0t', icon: 'ui/icon.svg' });
  n.onclick = () => {
    window.focus();
    n.close();
    go?.();
  };
}

/** An answer in this list was being made, and isn't any more. */
export const finished = (before, after) => {
  const busy = new Set((before || []).filter((t) => t.running).map((t) => t.id));
  return after.find((t) => busy.has(t.id) && !t.running) || null;
};

/** Turning it on asks your computer for permission. */
export async function wantNotices(on) {
  if (on && window.Notification?.permission !== 'granted') {
    const answer = await window.Notification?.requestPermission();
    if (answer !== 'granted') return say(w('nt_refused'), 7000);
  }
  store.set('notice', on);
}

export function listenToAway() {
  addEventListener('focus', () => {
    unseen = 0;
    show();
  });
}
