/* Finding a file, a function or a value by name. */
import { findInPrep } from '../prep/find.js';
import { R } from '../prep/state.js';
import { drawCode, toLine } from '../panels/file/code.js';
import { openFile } from '../panels/file/files.js';
import { drawInside, fnTitle } from '../panels/file/inside.js';
import { $, esc } from '../shared/dom.js';
import { hideMenu } from '../shared/menu.js';
import { base, w } from '../shared/text.js';
import { COMMANDS, cmdName, keyText, runCommand } from './commands.js';
import { focusPane } from './pane-view.js';
import { closeSettings } from './settings.js';
import { P, S } from './state.js';

export let hits = [];
export let hitAt = 0;

export function showFinder() {
  hideMenu();
  $('finder').hidden = false;
  closeSettings();
  $('q').placeholder = w(R.on ? 'fi_prep' : 'findHint');
  $('q').value = '';
  runFind();
  $('q').focus();
}

export const hideFinder = () => {
  $('finder').hidden = true;
  if (R.on) R.plane?.pane.focus({ preventScroll: true });
  else focusPane(S.focus);
};

/* How well a name fits what you typed: the whole name, its start, or somewhere in it. Below zero: not at all */
function rank(name, q) {
  const s = name.toLowerCase();
  const i = s.indexOf(q);
  return i < 0 ? -1 : (s === q ? 0 : i === 0 ? 1 : 2) + s.length / 200;
}

/* Each hit: [rank, what it says, what it is, go there] */
function inFile(f, q) {
  const out = [];
  const add = (name, more, html, what, go) => {
    const k = rank(name, q);
    if (k >= 0) out.push([k + more, html, what, go]);
  };
  const short = base(f.path);
  if (rank(short, q) >= 0) add(short, 0, esc(f.path), w('file'), () => openFile(f.path));
  else add(f.path, 3, esc(f.path), w('file'), () => openFile(f.path));
  for (const x of f.funcs)
    if (x.name) add(x.name, 0.4, fnTitle(x), `${esc(short)}:${x.line}`, () => openFile(f.path, x.id));
  if (/Script|CSS|Python/.test(f.lang))
    for (const v of f.globals)
      add(v.n, 0.6, esc(v.n), `${esc(short)}:${v.l}`, () => {
        openFile(f.path, null, v.l);
        S.mark = v;
        drawInside();
        drawCode();
        toLine(v.l);
      });
  return out;
}

const inCommands = (q) =>
  COMMANDS.filter((c) => c.id !== 'find')
    .map((c) => [rank(cmdName(c), q), c])
    .filter(([k]) => k >= 0)
    .map(([k, c]) => [k + 1.2, esc(cmdName(c)), keyText(c.id) || w('command'), () => runCommand(c.id)]);

function runFind() {
  const q = $('q').value.trim().toLowerCase();
  const r = !q ? [] : R.on ? findInPrep(q) : [...P.files.flatMap((f) => inFile(f, q)), ...inCommands(q)];
  hits = r.sort((a, b) => a[0] - b[0]).slice(0, 40);
  hitAt = 0;
  $('hits').innerHTML =
    hits
      .map(
        (h, i) =>
          `<li data-i="${i}"${i ? '' : ' class="on"'}><span>${h[1]}</span><span class="dim">${h[2]}</span></li>`,
      )
      .join('') || (q ? `<li class="dim">${w('noHits')}</li>` : '');
}

export const useHit = (i) => {
  const h = hits[i];
  if (h) {
    hideFinder();
    h[3]();
  }
};

export function setHitAt(value) {
  hitAt = value;
}

export function listenToFinder() {
  $('bFind').onclick = showFinder;
  $('finder').addEventListener('pointerdown', (e) => {
    if (e.target === $('finder')) hideFinder();
  });
  $('q').addEventListener('input', runFind);
}
