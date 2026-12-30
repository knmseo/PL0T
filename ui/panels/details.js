/* The Details panel: what the picked file uses, and what uses it. */
import { $, esc } from '../shared/dom.js';
import { base, dirOf, num, w } from '../shared/text.js';
import { P, S, files } from '../shell/state.js';
import { fnTitle } from './file/inside.js';
import { callers, into, near, shutFolders } from './map/links.js';
import { inside } from './map/map.js';

// ---------- side panel ----------
export const row = (attr, a, b, c) =>
  `<li><button ${attr}><span class="r"><span>${a}</span><span class="dim">${b ?? ''}</span></span>${c ? `<small>${c}</small>` : ''}</button></li>`;
const howWord = (l) =>
  Object.keys(l.how)
    .map((h) => w(h === 'uses' ? 'usesHow' : h))
    .join(', ');

function linkRows(m, me) {
  return [...m]
    .map(([k, ls]) => ({
      k,
      n: ls.reduce((s, l) => s + Object.values(l.how).reduce((a, b) => a + b, 0), 0),
      names: [...new Set(ls.flatMap((l) => l.names.map((x) => x[0]).filter(Boolean)))],
      how: [...new Set(ls.map(howWord))].join(', '),
    }))
    .sort((a, b) => b.names.length - a.names.length || b.n - a.n)
    .map((r) =>
      row(
        `data-go="${esc(r.k)}"`,
        esc(dirOf(r.k) === dirOf(me) ? base(r.k) : r.k),
        r.how,
        esc(r.names.slice(0, 8).join(', ')) + (r.names.length > 8 ? ' +' + (r.names.length - 8) : ''),
      ),
    )
    .join('');
}

/* What the comment at the top of a file says */
export const noteHtml = (f) =>
  f.note
    ? `<div class="say"><small>${w(f.lang === 'HTML' ? 'pageNote' : 'comment')}</small>${esc(f.note)}</div>`
    : '';

export function drawInfo() {
  const el = $('info');
  const top = (list, val) => list.map((f) => row(`data-go="${esc(f.path)}"`, esc(f.path), val(f))).join('');
  if (!S.pick) {
    const use = (f) =>
      (into.get(f.path) || []).filter((l) => Object.keys(l.how).some((h) => h !== 'names' && h !== 'opens'))
        .length;
    const code = P.files.filter((f) => /Script|HTML|CSS|SQL|Python/.test(f.lang));
    const pages = code.filter((f) => f.lang === 'HTML' && !dirOf(f.path));
    el.innerHTML =
      `<h1>${esc(P.name)}</h1><div class="dim">${num(P.files.length, 'files')}, ${num(P.files.reduce((n, f) => n + f.lines, 0).toLocaleString('en'), 'lines')}</div>` +
      (pages.length
        ? `<h2>${w('pages')}</h2><ul class="rows">${pages.map((f) => row(`data-go="${esc(f.path)}"`, esc(f.path), '', esc(f.note.length > 64 ? f.note.slice(0, 63) + '…' : f.note))).join('')}</ul>`
        : '') +
      `<h2>${w('mostUsed')}</h2><ul class="rows">${top([...code].sort((a, b) => use(b) - use(a)).slice(0, 8), (f) => num(use(f), 'files'))}</ul>` +
      `<h2>${w('largest')}</h2><ul class="rows">${top([...code].sort((a, b) => b.lines - a.lines).slice(0, 6), (f) => num(f.lines, 'lines'))}</ul>` +
      `<h2>${w('commits')}</h2>` +
      (P.git?.log?.length
        ? `<ul class="rows">${P.git.log.map((c, i) => row(`data-commit="${i}"${S.litName === c.id ? ' class="acc"' : ''}`, esc(c.title), num(c.files.length, 'files'), esc(c.who + ', ' + c.date))).join('')}</ul>`
        : `<div class="dim">${w('noCommits')}</div>`);
    return;
  }
  const n = near(S.pick);
  const isDir = S.pick.endsWith('/');
  const f = files.get(S.pick);
  const last = f && P.git?.log?.find((c) => c.files.includes(f.path));
  let h = `<h1>${esc(base(S.pick) || P.name)}${isDir ? '/' : ''}</h1><div class="dim">${esc(dirOf(S.pick.replace(/\/$/, '')) || P.name)}</div>`;
  if (f) {
    h += `<div class="dim">${esc(f.lang)}, ${num(f.lines, 'lines')}</div><div class="acts"><button data-open="${esc(f.path)}">${w('open')}</button><button data-copy="${esc(f.path)}">${w('copy')}</button></div>`;
    h += noteHtml(f);
    if (last) h += `<div class="say"><small>${w('movers')}</small>${esc(last.title)}</div>`;
  } else {
    const c = shutFolders.has(S.pick.slice(0, -1));
    h += `<div class="dim">${num(P.files.filter((x) => inside(S.pick, x.path)).length, 'files')}</div><div class="acts"><button data-toggle="${esc(S.pick)}">${w(c ? 'openFolder' : 'closeFolder')}</button></div>`;
  }
  h +=
    `<h2><span class="acc">${w('uses')}</span><span class="dim">${n.uses.size}</span></h2>` +
    (n.uses.size
      ? `<ul class="rows">${linkRows(n.uses, S.pick)}</ul>`
      : `<div class="dim">${w('nothing')}</div>`);
  h +=
    `<h2><span class="in">${w('usedBy')}</span><span class="dim">${n.used.size}</span></h2>` +
    (n.used.size
      ? `<ul class="rows">${linkRows(n.used, S.pick)}</ul>`
      : `<div class="dim">${w('nothing')}</div>`);
  if (f && f.funcs.length) {
    const cnt = (x) => (callers.get(f.path + '#' + x.id) || []).length;
    h += `<h2>${w('functions')}<span class="dim">${f.funcs.length}</span></h2><ul class="rows">${f.funcs
      .filter((x) => x.name && x.parent == null)
      .sort((a, b) => cnt(b) - cnt(a) || b.end - b.line - (a.end - a.line))
      .slice(0, 12)
      .map((x) =>
        row(`data-open="${esc(f.path)}" data-fn="${x.id}"`, fnTitle(x), num(x.end - x.line + 1, 'lines')),
      )
      .join('')}</ul>`;
  }
  el.innerHTML = h;
  el.scrollTop = 0;
}
