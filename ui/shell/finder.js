/* Finding a file, a function or a value by name. */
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
  $('q').placeholder = w('findHint');
  $('q').value = '';
  runFind();
  $('q').focus();
}

export const hideFinder = () => {
  $('finder').hidden = true;
  focusPane(S.focus);
};

function runFind() {
  const q = $('q').value.trim().toLowerCase();
  const r = [];
  const rank = (s) => {
    s = s.toLowerCase();
    const i = s.indexOf(q);
    return i < 0 ? -1 : (s === q ? 0 : i === 0 ? 1 : 2) + s.length / 200;
  };
  if (q)
    for (const f of P.files) {
      const a = rank(base(f.path));
      const b = rank(f.path);
      if (a >= 0 || b >= 0) r.push([a >= 0 ? a : b + 3, esc(f.path), w('file'), () => openFile(f.path)]);
      for (const x of f.funcs)
        if (x.name) {
          const k = rank(x.name);
          if (k >= 0)
            r.push([k + 0.4, fnTitle(x), esc(base(f.path)) + ':' + x.line, () => openFile(f.path, x.id)]);
        }
      if (/Script|CSS|Python/.test(f.lang))
        f.globals.forEach((v) => {
          const k = rank(v.n);
          if (k >= 0)
            r.push([
              k + 0.6,
              esc(v.n),
              esc(base(f.path)) + ':' + v.l,
              () => {
                openFile(f.path, null, v.l);
                S.mark = v;
                drawInside();
                drawCode();
                toLine(v.l);
              },
            ]);
        });
    }
  if (q)
    for (const c of COMMANDS) {
      const k = rank(cmdName(c));
      if (k >= 0 && c.id !== 'find')
        r.push([k + 1.2, esc(cmdName(c)), keyText(c.id) || w('command'), () => runCommand(c.id)]);
    }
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
