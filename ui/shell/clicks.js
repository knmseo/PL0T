/* Clicks on things that look the same in every panel: files, functions, lines, values. */
import { press } from '../shared/press.js';
import { addRef, askAbout, refFor } from '../panels/chat/refs.js';
import { drawInfo } from '../panels/details.js';
import { drawCode, toLine } from '../panels/file/code.js';
import { goBack, openFile, refilter } from '../panels/file/files.js';
import { drawInside } from '../panels/file/inside.js';
import { stepGit } from '../panels/git/git.js';
import { select, toggleFolder } from '../panels/map/hand.js';
import { map } from '../panels/map/links.js';
import { boxOf, paint } from '../panels/map/map.js';
import { copy } from '../shared/copy.js';
import { $ } from '../shared/dom.js';
import { hideMenu, openMenu } from '../shared/menu.js';
import { store } from '../shared/store.js';
import { drawBars } from './bars.js';
import { useHit } from './finder.js';
import { closePane, fullPane, showPane } from './pane-view.js';
import { pinCode } from './panes.js';
import { P, S, bodyOf, docOf, files } from './state.js';
import { popOut } from './windows.js';

/* Middle-click or right-click a link inside a file to give the other file its own pane */
const linkAt = (e) => {
  const t = e.target.closest('[data-jump],[data-go]');
  if (!t) return null;
  const d = t.dataset;
  return {
    path: d.jump || d.go,
    fn: d.jfn ? +d.jfn : null,
    line: d.jline ? +d.jline : null,
    inFile: !!d.jump,
    from: t.closest('.pane').dataset.pane,
  };
};

// ---------- keyboard: goes by key position, so it works while Hangul typing is on ----------
export function act(a) {
  if (a === 'open' && S.pick) S.pick.endsWith('/') ? toggleFolder(S.pick) : openFile(S.pick);
  else if (a === 'back') goBack();
  else if (a === 'attach') {
    const p = S.focus === 'map' || S.focus === 'info' ? S.pick : S.open;
    if (p) addRef(S.focus === 'map' || S.focus === 'info' ? { path: p } : refFor(p, S.fn));
  } else if (a === 'copy') {
    const p = S.focus === 'map' || S.focus === 'info' ? S.pick : S.open;
    if (p && !p.endsWith('/')) copy(p);
  } else if (a === 'lines') {
    S.lines = !S.lines;
    store.set('lines', S.lines);
    paint();
    drawBars();
  }
}

export function step(dx, dy) {
  if (S.focus === 'chat' || S.focus === 'ask') {
    bodyOf(S.focus)
      .querySelector('.scroll')
      ?.scrollBy(0, dy * 60);
    return;
  }
  if (S.focus === 'git' || S.focus === 'diff') {
    if (dy) stepGit(dy);
    return;
  }
  if (S.focus === 'info' || /^c/.test(S.focus)) {
    bodyOf(S.focus).scrollBy(dx * 60, dy * 60);
    return;
  }
  if (/^f\d/.test(S.focus)) {
    if (!dy) return;
    const all = [...bodyOf(S.act).querySelectorAll('.fn')];
    if (!all.length) {
      bodyOf(S.act).scrollTop += dy * 80;
      return;
    }
    let i = all.findIndex((x) => +x.dataset.id === S.fn);
    i = i < 0 ? (dy > 0 ? 0 : all.length - 1) : Math.max(0, Math.min(all.length - 1, i + dy));
    S.fn = +all[i].dataset.id;
    for (const x of all) x.classList.toggle('cur', x === all[i]);
    all[i].scrollIntoView({ block: 'nearest' });
    drawCode();
    toLine(files.get(S.open).funcs.find((x) => x.id === S.fn).line, false);
    return;
  }
  const here = S.pick && (map.at.get(S.pick) || boxOf(S.pick));
  if (!here) {
    select(map.blocks[0].id);
    return;
  }
  let best = null;
  let score = Infinity;
  const cx = here.x + here.w / 2;
  const cy = here.y + Math.min(here.h, 30) / 2;
  for (const b of map.blocks) {
    if (b === here) continue;
    const ax = b.x + b.w / 2 - cx;
    const ay = b.y + b.h / 2 - cy;
    const along = ax * dx + ay * dy;
    const off = Math.abs(ax * dy) + Math.abs(ay * dx);
    if (along <= 4) continue;
    const s = along + off * 2.5;
    if (s < score) {
      score = s;
      best = b;
    }
  }
  if (best) select(best.id);
}

/* Buttons that do the same in every panel. d: the button's data, e: the click */
const EVERYWHERE = {
  go: ({ d }) => {
    showPane('map');
    select(d.go);
  },
  open: ({ d }) => openFile(d.open, d.fn != null ? +d.fn : null),
  jump: ({ e, d }) => {
    e.stopPropagation();
    openFile(d.jump, d.jfn === '' ? null : +d.jfn, d.jline ? +d.jline : null, !(e.ctrlKey || e.metaKey));
  },
  copy: ({ d }) => copy(d.copy),
  toggle: ({ d }) => toggleFolder(d.toggle),
  do: ({ d }) => act(d.do),
  back: () => goBack(),
  pin: ({ d }) => pinCode(d.pin),
  out: ({ d }) => popOut(d.out),
  full: ({ d }) => fullPane(d.full),
  shut: ({ d }) => closePane(d.shut),
  show: ({ d }) => showPane(d.show),
  commit: ({ d }) => {
    const c = P.git.log[d.commit];
    if (S.litName === c.id) {
      S.lit = null;
      S.litName = '';
    } else {
      S.lit = new Set(c.files.filter((p) => files.has(p)));
      S.litName = c.id;
    }
    paint();
    drawBars();
    const at = $('info').scrollTop;
    drawInfo();
    $('info').scrollTop = at;
  },
  all: ({ d }) => {
    const f = files.get(S.open);
    S.shown = +d.all ? new Set(f.funcs.map((x) => x.id)) : new Set();
    drawInside(true);
  },
  var: ({ d }) => {
    const [o, i] = d.var.split(':');
    const f = files.get(S.open);
    const v = (o === 'g' ? f.globals : f.funcs.find((x) => x.id === +o).vars)[+i];
    S.mark = S.mark === v ? null : v;
    if (o !== 'g') S.fn = +o;
    drawInside(true);
    drawCode();
    toLine(v.l, false);
  },
};

export function listenToClicks() {
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#menu')) hideMenu();
    const t = e.target.closest('button,li');
    if (!t) return;
    const d = t.dataset;
    const from = docOf(t.closest('.pane')?.dataset.pane || '');
    if (from) S.act = from.id;
    if (!press(EVERYWHERE, d, { d, e }))
      if (d.fn != null && t.classList.contains('top')) {
        const id = +d.fn;
        S.fn = id;
        S.shown.has(id) ? S.shown.delete(id) : S.shown.add(id);
        drawInside(true);
        drawCode();
        toLine(files.get(S.open).funcs.find((x) => x.id === id).line, false);
      } else if (d.line && t.closest('.inside')) toLine(+d.line);
      else if (t.closest('#hits') && d.i) useHit(+d.i);
  });
  $('main').addEventListener('input', (e) => {
    if (e.target.matches('.fq') && !e.isComposing) refilter(e.target, e.target.selectionStart);
  });
  $('main').addEventListener('compositionend', (e) => {
    if (e.target.matches('.fq')) refilter(e.target, e.target.value.length);
  });
  $('main').addEventListener('auxclick', (e) => {
    const l = e.button === 1 && linkAt(e);
    if (l && files.has(l.path)) {
      e.preventDefault();
      openFile(l.path, l.fn, l.line);
    }
  });
  $('main').addEventListener('contextmenu', (e) => {
    const l = linkAt(e);
    if (!l || !files.has(l.path)) return;
    e.preventDefault();
    openMenu(e.clientX, e.clientY, [
      ...(l.inFile
        ? [
            [
              'openHere',
              () => {
                S.act = l.from;
                openFile(l.path, l.fn, l.line, true);
              },
            ],
          ]
        : []),
      ['openNew', () => openFile(l.path, l.fn, l.line)],
      ['attach', () => addRef(refFor(l.path, l.fn))],
      ['askAbout', () => askAbout(refFor(l.path, l.fn))],
      ['copy', () => copy(l.path)],
    ]);
  });
}
