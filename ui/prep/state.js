/* The projects in Prep, and which one you are in. */
import { T } from '../panels/chat/state.js';
import { api } from '../shared/api.js';
import { $ } from '../shared/dom.js';
import { hideMenu, say } from '../shared/menu.js';
import { askFor } from '../shared/parts.js';
import { SOLO, store } from '../shared/store.js';
import { lang, w } from '../shared/text.js';
import { drawNew } from '../shell/news.js';
import { OUT, PREP, post, takeLate } from '../shell/windows.js';
import { blankKey, firstAsk, typed } from './boxes.js';
import { drawPrep } from './prep.js';

export const R = {
  on: false,
  preps: [],
  id: null,
  tab: 'plan',
  blanks: [],
  region: null,
  at: null,
  next: null,
  plane: null,
  more: new Set(),
  edit: null,
  v: null,
  wide: store.get('prepWide'),
  wideB: store.get('prepWideB', Math.round(innerWidth * 0.5)),
};
export const prepNow = () => R.preps.find((p) => p.id === R.id) || null;
export const prepOfTurn = (id) => R.preps.find((p) => p.turns.some((t) => t.id === id)) || null;
export const nameOfTurn = (t) =>
  t.name || t.title || (t.words ? `“${t.words}” ` : '') + t.text.replace(/\s+/g, ' ').slice(0, 60);
export const prepDo = (what, body = {}) =>
  api('prep', { ...body, do: what }).catch((e) => {
    say(e.message, 5000);
    return {};
  });

export const keepPrep = () => {
  clearTimeout(R.later);
  if (!SOLO && R.id)
    store.set('prep:' + R.id, {
      tab: R.tab,
      blanks: R.blanks.filter(typed).map(({ sent, ...b }) => ({ ...b, text: T.draft[blankKey(b)] || sent })),
    });
};

// ---------- opening one ----------
/* Which Prep project this window shows, so a reload comes back to it */
export const pageSession = {
  get: () => {
    try {
      return sessionStorage.getItem('prep');
    } catch {
      return null;
    }
  },
  set: (v) => {
    try {
      v ? sessionStorage.setItem('prep', v) : sessionStorage.removeItem('prep');
    } catch {
      /* not kept */
    }
  },
};
export const prepTitle = (p) => p?.title || w('r_untitled');

export async function loadPreps() {
  try {
    R.preps = (await (await fetch('api/prep' + location.search)).json()).preps || [];
  } catch {
    /* keep what there is */
  }
}

export function openPrep(id) {
  if (!SOLO && OUT.size && R.id !== id) {
    for (const k of OUT.keys()) post({ to: k, do: 'close' });
    OUT.clear();
  } // windows of the one you leave
  const k = store.get('prep:' + id);
  if (R.on && R.id !== id) keepPrep();
  Object.assign(R, {
    on: true,
    id,
    edit: null,
    v: null,
    next: null,
    at: null,
    blanks: (k.blanks || []).map(({ text, ...b }) => {
      T.draft[blankKey(b)] ??= text;
      return b;
    }),
    tab: k.tab || 'plan',
    plane: null,
  });
  pageSession.set(id);
  hideMenu();
  $('home').hidden = true;
  document.body.classList.remove('nohome');
  document.body.classList.add('prepping');
  $('prep').hidden = false;
  $('prep').innerHTML = '';
  document.activeElement?.blur?.();
  drawPrep();
  firstAsk();
  takeLate();
}

export async function newPrep() {
  const v = await askFor(
    w('r_new'),
    [{ label: w('h_name'), hint: w('optional'), free: true }],
    w('h_makeit'),
  );
  if (!v) return;
  const r = await prepDo('make', { title: v[0] });
  if (!r.prep) return;
  await loadPreps();
  openPrep(r.prep);
}

export function prepBar() {
  const p = prepNow();
  for (const e of document.querySelectorAll('[data-w]')) e.textContent = w(e.dataset.w);
  $('name').textContent = document.title = prepTitle(p);
  if (PREP) document.title = `${PREP.part === 'plan' ? w('plan1') : w('r_space')} - ${prepTitle(p)}`;
  $('branch').textContent = '';
  document.documentElement.lang = lang;
  drawNew();
}
