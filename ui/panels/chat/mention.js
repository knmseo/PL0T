/* @ in a message: a short list of files that fit what you type after it. Picking one attaches it. */
import { esc } from '../../shared/dom.js';
import { base, dirOf } from '../../shared/text.js';
import { P } from '../../shell/state.js';
import { T } from './state.js';
import { refsBox } from './chat.js';

const M = { box: null, field: null, list: [], at: 0, start: 0 };

export const mentioning = () => !!M.box;

export function hideMention() {
  M.box?.remove();
  Object.assign(M, { box: null, field: null });
}

/* What stands behind the @ before the cursor, or nothing */
function asked(f) {
  const before = f.value.slice(0, f.selectionStart);
  const m = /(^|[\s(])@([^\s@]{0,60})$/.exec(before);
  return m ? { q: m[2].toLowerCase(), start: f.selectionStart - m[2].length - 1 } : null;
}

function fits(q) {
  const rank = (path) => {
    const name = base(path).toLowerCase();
    const i = name.indexOf(q);
    if (i >= 0) return i + name.length / 100;
    return path.toLowerCase().includes(q) ? 50 + path.length / 100 : -1;
  };
  return P.files
    .map((f) => [rank(f.path), f.path])
    .filter(([k]) => k >= 0)
    .sort((a, b) => a[0] - b[0])
    .slice(0, 8)
    .map(([, path]) => path);
}

function draw() {
  M.box.innerHTML = M.list
    .map(
      (p, i) =>
        `<button type="button" tabindex="-1" data-m="${i}" class="${i === M.at ? 'on' : ''}"><b>${esc(base(p))}</b> <span class="dim">${esc(dirOf(p))}</span></button>`,
    )
    .join('');
}

/** Call it when something was typed in a message. */
export function lookForMention(f) {
  const x = P && f.matches('textarea') && f.closest('.talk [data-form]') ? asked(f) : null;
  const list = x ? fits(x.q) : [];
  if (!list.length) return hideMention();
  if (M.field !== f) hideMention();
  Object.assign(M, { field: f, list, at: 0, start: x.start });
  if (!M.box) {
    M.box = document.createElement('div');
    M.box.className = 'mention';
    M.box.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const b = e.target.closest('button');
      if (b) pick(+b.dataset.m);
    });
    f.closest('.line').append(M.box);
  }
  draw();
}

/* The @ and what follows make way for the file, which hangs on the message like any other you attach */
function pick(i) {
  const { field: f, start, list } = M;
  const path = list[i];
  const at = f.closest('.pane').dataset.pane;
  f.setSelectionRange(start, f.selectionStart);
  document.execCommand('insertText', false, '`' + path + '` ');
  if (!T.refs[at].some((r) => r.path === path && !r.fn)) T.refs[at].push({ path });
  const form = f.closest('form');
  form.querySelector(':scope > .chips')?.remove();
  form.insertAdjacentHTML('afterbegin', refsBox(at));
  hideMention();
}

/** True when the key was for the list. */
export function mentionKey(e) {
  if (!M.box) return false;
  const way = { ArrowDown: 1, ArrowUp: -1 }[e.code];
  if (way) {
    M.at = (M.at + way + M.list.length) % M.list.length;
    draw();
  } else if (/^(Enter|NumpadEnter|Tab)$/.test(e.code) && !e.shiftKey) pick(M.at);
  else if (e.code === 'Escape') hideMention();
  else return false;
  e.preventDefault();
  e.stopPropagation();
  return true;
}
