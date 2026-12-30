/* The notes of a project in Prep: what is known, and by which lines. */
import { R, nameOfTurn } from './state.js';
import { esc } from '../shared/dom.js';
import { w } from '../shared/text.js';

/* What is known, by who knows it: everyone, a region and its lines, or only the line itself. A region's part is the same as its file. */
export const NOTEKIND = {
  decision: 'nk_decided',
  rejected: 'nk_rejected',
  open: 'nk_open',
  fact: 'nk_found',
};
const KINDORDER = Object.keys(NOTEKIND);
const byKind = (l) => [...l].sort((a, b) => KINDORDER.indexOf(a.kind) - KINDORDER.indexOf(b.kind));
const noteRows = (l) =>
  l.length
    ? `<ul class="notes">${byKind(l)
        .map(
          (n) =>
            `<li class="k-${n.kind}"><button class="nk" data-r="notekind" data-id="${n.id}" title="${w('rg_kind')}">${w(NOTEKIND[n.kind] || 'nk_found')}</button><textarea class="bare" rows="1" data-note="${n.id}" aria-label="${w('r_notes')}">${esc(n.text)}</textarea><button class="x2" data-r="dropnote" data-id="${n.id}" aria-label="${w('remove')}: ${esc(n.text)}" title="${w('remove')}">x</button></li>`,
        )
        .join('')}</ul>`
    : '';
export const rootsOf = (p, rid) =>
  p.turns.filter((t) => !t.from && (rid ? t.region === rid : !p.regions.some((r) => r.id === t.region)));
const notesOf = (p, t) => p.notes.filter((n) => n.line === t.id);
const forAll = (p) => p.notes.filter((n) => !n.line && !n.region);

export function noteList(p) {
  const line = (t) =>
    `<p class="rgl"><button data-r="toline" data-id="${t.id}">${esc(nameOfTurn(t))}</button></p>${noteRows(notesOf(p, t)) || `<p class="dim r_none">${w('rg_noneyet')}</p>`}`;
  const all = forAll(p);
  const alone = rootsOf(p, null).filter((t) => notesOf(p, t).length);
  return (
    (all.length ? `<h3>${w('rg_all')}</h3>${noteRows(all)}` : '') +
      p.regions
        .map(
          (x) =>
            `<section class="rgsec${R.region === x.id ? ' cur' : ''}" data-rgsec="${x.id}"><h3><button data-r="toregion" data-id="${x.id}">${esc(x.name)}</button> <span class="dim">${x.file ? `prep-regions/${esc(x.file)}` : ''}</span></h3>${noteRows(p.notes.filter((n) => n.region === x.id))}${rootsOf(p, x.id).map(line).join('')}</section>`,
        )
        .join('') +
      (alone.length ? `<h3>${w('rg_alone')}</h3>${alone.map(line).join('')}` : '') ||
    `<p class="dim r_none">${w('r_nonotes')}</p>`
  );
}

export const notesText = (p) => {
  const row = (n) => `${w(NOTEKIND[n.kind] || 'nk_found')}: ${n.text}`;
  const line = (t) => [`## ${nameOfTurn(t)}`, ...byKind(notesOf(p, t)).map(row)].join('\n');
  return [
    forAll(p).map(row).join('\n'),
    ...p.regions.map((x) =>
      [
        `# ${x.name}`,
        ...p.notes.filter((n) => n.region === x.id).map(row),
        ...rootsOf(p, x.id).map(line),
      ].join('\n'),
    ),
    ...rootsOf(p, null)
      .filter((t) => notesOf(p, t).length)
      .map(line),
  ]
    .filter(Boolean)
    .join('\n\n');
};
