/* New versions of PL0T: a button at the top when there is one, and a window with what changed. */
import { api } from '../shared/api.js';
import { $, esc } from '../shared/dom.js';
import { inlineText } from '../shared/markdown.js';
import { SOLO, store } from '../shared/store.js';
import { w } from '../shared/text.js';
import { fitBar } from './bars.js';
import { H, smallLogo } from './home.js';
import { V } from './settings-pages.js';
import { drawSettings, versionDo } from './settings.js';
import { P } from './state.js';

export const N = { fresh: false, notes: null, at: 0 };

/* Looks when a window opens, and every six hours while it stays open. Only in PL0T's own window, which can also restart itself. */
export async function lookForNews() {
  const was = store.get('version');
  if (window.VERSION && was !== window.VERSION) {
    N.fresh = !!was || H.list.length > 0;
    if (!N.fresh) store.set('version', window.VERSION);
    drawNew();
  }
  if (!window.WINDOW) return;
  const look = async () => {
    if (store.get('updates') === false || V.state) return;
    const v = await api('check').catch(() => null);
    if (v && !v.why) {
      V.now = v;
      drawNew();
      drawSettings();
    }
  };
  look();
  setInterval(look, 6 * 3600e3);
}

export function drawNew() {
  const b = $('bNew');
  const next = V.now?.latest;
  b.hidden = !next && !N.fresh;
  b.className = next ? 'main' : '';
  b.textContent = next ? `${next} ${w('n_out')}` : `${w('n_new')} ${window.VERSION || ''}`;
  if (P && !SOLO) fitBar();
}

const oneNote = (x) =>
  `<section><h2>${esc(x.v)}${x.date ? `<span class="dim">${esc(x.date)}</span>` : ''}</h2><ul class="md">${x.items.map((i) => `<li>${inlineText(i)}</li>`).join('')}</ul></section>`;

/* next: the version you can get. Otherwise the notes of the versions you already have. */
export async function showNews(next = !!V.now?.latest) {
  if (!next && !N.notes) N.notes = (await api('notes').catch(() => ({ notes: [] }))).notes;
  document.querySelector('.newsbox')?.close2();
  const box = document.createElement('div');
  const before = document.activeElement;
  box.className = 'sure newsbox';
  let said = '';
  const draw = () => {
    const l = next ? V.now?.notes || [] : N.notes;
    const busy = V.state && V.state !== 'done';
    box.innerHTML = `<div role="dialog" aria-modal="true" aria-label="${w('n_new')}">${smallLogo()}<h1>${next ? `${esc(V.now?.latest || '')} ${w('n_out')}` : w('n_new')}</h1>${next ? `<p class="dim">${w('n_have')} ${esc(window.VERSION || '')}</p>` : ''}<div class="scroll" tabindex="0">${
      l.map(oneNote).join('') ||
      (next
        ? `<ul>${(V.now?.news || [])
            .slice(0, 12)
            .map((x) => `<li>${esc(x)}</li>`)
            .join('')}</ul>`
        : `<p class="dim">${w('n_none')}</p>`)
    }</div>${said ? `<p class="warn">! ${esc(said)}</p>` : ''}<div class="acts">${busy ? `<span><span class="spin"></span> ${w('v_' + V.state)}</span>` : V.state === 'done' ? `<span class="ok">${w('v_done')}</span>` : `<button data-n>${w(next ? 'n_later' : 'close')}</button>${next ? `<button class="main" data-y>${w(window.WINDOW ? 'v_get' : 'v_getOnly')}</button>` : ''}`}</div></div>`;
  };
  const end = () => {
    box.remove();
    removeEventListener('keydown', key, true);
    if (!next) {
      N.fresh = false;
      store.set('version', window.VERSION);
      drawNew();
    }
    before?.focus?.({ preventScroll: true });
  };
  const key = (e) => {
    if (e.code === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (!V.state) end();
    } else if (e.code === 'Tab') {
      const l = [...box.querySelectorAll('button,.scroll,a')];
      const i = l.indexOf(document.activeElement);
      e.preventDefault();
      e.stopPropagation();
      l[(i + (e.shiftKey ? -1 : 1) + l.length) % l.length]?.focus();
    } else e.stopPropagation();
  };
  box.onclick = async (e) => {
    if (e.target.closest('[data-y]')) {
      const go = versionDo('update');
      said = '';
      draw();
      await go;
      if (V.now?.why) {
        said = w('v_' + V.now.why);
        V.now.why = null;
      }
      if (box.isConnected) draw();
    } else if (e.target.closest('[data-n]') || (e.target === box && !V.state)) end();
  };
  box.close2 = end;
  addEventListener('keydown', key, true);
  draw();
  document.body.append(box);
  (box.querySelector('[data-y]') || box.querySelector('[data-n]'))?.focus();
}

export function listenToNews() {
  $('bNew').onclick = () => showNews();
}
