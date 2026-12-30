/* The code itself, coloured and with links in it. */
import { esc } from '../../shared/dom.js';
import { num, w } from '../../shared/text.js';
import { S, asDoc, bodyOf, doc, files } from '../../shell/state.js';

const KEYWORDS =
  'const let var function return if else for while do switch case break continue new class extends import export from default async await try catch finally throw typeof instanceof in of this null true false undefined def elif lambda None True False and or not with as pass raise yield create table select insert update delete where grant revoke policy language returns begin end'.split(
    ' ',
  );

export function tint(text, l) {
  if (!/Script|CSS|SQL|Python/.test(l)) return esc(text);
  const cm =
    l === 'SQL'
      ? '--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/'
      : l === 'Python'
        ? '#[^\\n]*|"""[\\s\\S]*?"""'
        : l === 'CSS'
          ? '\\/\\*[\\s\\S]*?\\*\\/'
          : '\\/\\*[\\s\\S]*?\\*\\/|(?<![:\\\\\'"\\w/])\\/\\/[^\\n]*';
  const re = new RegExp(
    `(${cm})|('(?:[^'\\\\\\n]|\\\\.)*'|"(?:[^"\\\\\\n]|\\\\.)*")|\\b(${KEYWORDS.join('|')})\\b`,
    l === 'SQL' ? 'gi' : 'g',
  );
  let h = '';
  let at = 0;
  const wrap = (c, s) =>
    s
      .split('\n')
      .map((x) => x && `<span class="${c}">${esc(x)}</span>`)
      .join('\n');
  for (const m of text.matchAll(re)) {
    if (l === 'CSS' && m[3]) continue;
    h += esc(text.slice(at, m.index)) + wrap(m[1] ? 'c' : m[2] ? 's' : 'w', m[0]);
    at = m.index + m[0].length;
  }
  return h + esc(text.slice(at));
}

/* The shared Code pane follows the file you're in. A pinned one stays with its own file. */
export const codeDoc = () => {
  const d = doc();
  if (d && !S.pins.has(d.id)) S.codeOf = d.id;
  return (
    S.docs.find((x) => x.id === S.codeOf && !S.pins.has(x.id)) ||
    S.docs.find((x) => !S.pins.has(x.id)) ||
    null
  );
};
const codeBodies = (d) =>
  [codeDoc() === d ? bodyOf('code') : null, bodyOf('c' + d.id.slice(1))].filter(Boolean);

export function drawCode() {
  const d = doc();
  if (d) for (const el of codeBodies(d)) codeInto(el);
}

export function drawCodes() {
  for (const d of S.docs) asDoc(d, drawCode);
}

function codeInto(el) {
  const f = files.get(S.open);
  if (el.file !== f || el.owner !== S.act) {
    if (el.owner) {
      const o = S.docs.find((d) => d.id === el.owner);
      if (o && el.file?.path === o.path) o.top = el.scrollTop;
    }
    el.file = f;
    el.owner = S.act;
    const text = (f.text || '')
      .split('\n')
      .map((l) => (l.length > 1500 ? l.slice(0, 1500) + ' …' : l))
      .join('\n');
    el.innerHTML =
      `<div class="dim">${esc(f.path)}, ${num(f.lines, 'lines')}</div>` +
      (f.text
        ? `<div class="code">${tint(text, f.lang)
            .split('\n')
            .map((l, i) => `<div data-n="${i + 1}"><span>${l || ' '}</span></div>`)
            .join('')}</div>`
        : `<p class="dim">${w(f.hidden ? 'hidden' : 'noCode')}</p>`);
    el.scrollTop = doc().top || 0;
  }
  const code = el.querySelector('.code');
  if (!code) return;
  for (const d of code.querySelectorAll('.fnr,.wr,[data-raw]')) {
    d.classList.remove('fnr', 'wr');
    if (d.dataset.raw) {
      d.firstChild.innerHTML = d.dataset.raw;
      delete d.dataset.raw;
    }
  }
  const rows = code.children;
  const x = f.funcs.find((k) => k.id === S.fn);
  if (x) for (let i = x.line; i <= x.end && i <= rows.length; i++) rows[i - 1].classList.add('fnr');
  if (S.mark) {
    const re = new RegExp(
      '(?<![\\w$-])' + S.mark.n.replace(/[$.*+?^(){}|[\]\\]/g, '\\$&') + '(?![\\w$-])',
      'g',
    );
    for (const [n, wr] of [[S.mark.l, 1], ...S.mark.r]) {
      const d = rows[n - 1];
      if (!d) continue;
      if (wr) d.classList.add('wr');
      if (d.dataset.raw) continue;
      const s = d.firstChild;
      d.dataset.raw = s.innerHTML;
      const walk = document.createTreeWalker(s, NodeFilter.SHOW_TEXT);
      const list = [];
      while (walk.nextNode()) list.push(walk.currentNode);
      for (const t of list)
        if (re.test(t.data)) {
          const b = document.createElement('span');
          b.innerHTML = esc(t.data).replace(re, '<mark>$&</mark>');
          t.replaceWith(b);
        }
    }
  }
}

export function toLine(n, light = true) {
  const o = doc();
  if (!o) return;
  for (const box of codeBodies(o)) {
    const c = box.querySelector('.code');
    const d = c?.children[n - 1];
    if (!d) continue;
    for (const x of c.querySelectorAll('.at')) x.classList.remove('at');
    if (light) d.classList.add('at');
    box.scrollTop = d.offsetTop - box.clientHeight / 2 + 20;
  }
}
