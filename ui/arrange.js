'use strict';

/* What you see while no panel is open: go back to where you left off, or arrange the panels yourself in a small copy of the screen.
   The sketch is the same kind of tree as the real screen. Two of its tiles stand for places: 'file' and 'code' are where files open. */
const SKETCH = [
  'map',
  'blueprint',
  'info',
  'chat',
  'ask',
  'preview',
  'design',
  'git',
  'diff',
  'file',
  'code',
];
const ALONE = SKETCH.slice(0, 9);
const K = { tree: null, at: null, from: '', root: null, drag: null, placed: { panes: {}, bars: [] } };
const named = () => store.get('layouts', []).filter((l) => l && l.name && Tiles.valid(l.tree, SKETCH));
const paneNames = (tree) =>
  Tiles.leaves(tree)
    .filter((x) => SKETCH.includes(x))
    .map((x) => w('p_' + x))
    .join(', ');
/* On a tall, narrow window, side by side becomes one above the other */
const turn = (t) =>
  !t || typeof t === 'string' || $('main').clientWidth >= 820
    ? t
    : { ...t, dir: 'col', a: turn(t.a), b: turn(t.b) };

// ---------- opening, closing and saving ----------
function useLayout(tree, code = false) {
  let t = turn(tree);
  const was = {};
  const take = (id) => {
    const x = Tiles.remove(t, id);
    t = x.tree;
    return x.was;
  };
  if (Tiles.has(t, 'code')) {
    was.code = take('code');
    code = true;
  }
  if (Tiles.has(t, 'file')) was.file = take('file');
  if (!t) return;
  Object.assign(S, {
    full: null,
    docs: [],
    act: null,
    last: null,
    was: Object.fromEntries(Object.entries(was).filter((x) => x[1])),
    auto: true,
    tree: t,
    off: new Set(FIXED.filter((id) => !Tiles.has(t, id) && !(id === 'code' && code))),
  });
  S.pins.clear();
  if (K.tree !== tree) K.from = '';
  K.tree = tree;
  K.root = null;
  keepSketch(null);
  syncPanes();
  drawAll();
  frameMap();
  focusPane(Tiles.has(t, 'chat') ? 'chat' : Tiles.leaves(S.tree)[0]);
  if (Tiles.has(t, 'git')) loadGit();
}

function carryOnLayout() {
  const k = S.saved;
  if (!k?.tree) return;
  K.root = null;
  keepSketch(null);
  restorePanes(k);
  drawAll();
  frameMap();
  focusPane(S.focus);
}

function closeAll() {
  S.saved = store.get('tiles:' + here(), null);
  K.root = null;
  Object.assign(S, { full: null, docs: [], act: null, last: null, tree: null, off: new Set(FIXED) });
  S.pins.clear();
  document.activeElement?.blur?.();
  syncPanes();
  drawAll();
}

/* A real screen as a sketch: the first open file becomes 'file', its code becomes 'code' */
function sketchOf(k) {
  let t = k?.tree;
  if (!t) return null;
  const all = Tiles.leaves(t);
  const f = all.find((x) => /^f\d/.test(x));
  const c = all.includes('code') ? 'code' : all.find((x) => /^c\d/.test(x));
  for (const id of all) if (!FIXED.includes(id) && id !== f && id !== c) t = Tiles.remove(t, id).tree;
  if (f) t = Tiles.swap(t, f, 'file');
  if (c && c !== 'code') t = Tiles.swap(t, c, 'code');
  const back = (id, at) => {
    const by = at?.by?.filter((x) => Tiles.has(t, x));
    if (by?.length && !Tiles.has(t, id)) t = Tiles.insert(t, id, by, at.side, at.share);
  };
  if (!f) {
    back('file', k.was?.file);
    if (!k.off?.includes('code')) back('code', k.was?.code);
  }
  return Tiles.valid(t, SKETCH) ? t : null;
}

async function saveTree(tree, name = '') {
  const v = await askFor(w('y_save'), [{ hint: w('y_hint'), value: name }], w('g_save'));
  if (!v) return '';
  const n = v[0].trim().slice(0, 60);
  const l = named();
  const i = l.findIndex((x) => x.name === n);
  if (!n) return '';
  if (i < 0) l.push({ name: n, tree });
  else l[i] = { name: n, tree };
  store.set('layouts', l);
  say(`${w('y_saved')}: ${n}`);
  return n;
}

const saveLayout = () => {
  const t = sketchOf({ tree: S.tree, was: S.was, off: [...S.off] });
  if (t) saveTree(t);
};

// ---------- the sketch ----------
const keepSketch = (root = here()) => store.set('sketch', { root, tree: K.tree, from: K.from });

/* Starts as what was open last. Changes you made here but didn't open yet are kept; a new project starts with your last arrangement. */
function loadSketch() {
  const s = store.get('sketch', null);
  const ok = s && (!s.tree || Tiles.valid(s.tree, SKETCH));
  const mine = ok && (s.root === here() || !S.saved?.tree);
  K.root = here();
  K.tree = mine ? s.tree : sketchOf(S.saved);
  K.from = mine ? s.from || '' : '';
  K.at = null;
}

const sketchBox = () => ({ x: 0, y: 0, w: $('sketch').clientWidth, h: $('sketch').clientHeight });
const longSide = (b) => (b.w >= b.h ? 'right' : 'bottom');

function setSketch(tree, at) {
  K.tree = tree;
  K.at = at !== undefined ? at : K.at;
  if (!Tiles.has(tree, K.at)) K.at = null;
  keepSketch();
  drawSketch();
}

function toggleTile(id) {
  if (Tiles.has(K.tree, id)) return setSketch(Tiles.remove(K.tree, id).tree);
  const now = Tiles.place(K.tree, sketchBox()).panes;
  const to =
    id === 'code' && now.file
      ? 'file'
      : Object.keys(now).sort((a, b) => now[b].w * now[b].h - now[a].w * now[a].h)[0];
  setSketch(to ? Tiles.insert(K.tree, id, to, longSide(now[to]), 0.5) : id, id);
}

function dropTile(id, at) {
  if (!K.tree) return setSketch(id, id);
  const isIn = Tiles.has(K.tree, id);
  setSketch(
    isIn
      ? Tiles.move(K.tree, id, at.target, at.side)
      : Tiles.insert(
          K.tree,
          id,
          at.target,
          at.side === 'middle' ? longSide(K.placed.panes[at.target]) : at.side,
          at.target ? 0.5 : 0.35,
        ),
    id,
  );
}

const canOpen = () => Tiles.leaves(K.tree).some((x) => ALONE.includes(x));
const openSketch = () => {
  if (canOpen()) useLayout(K.tree);
  else say(w(K.tree ? 'y_need' : 'y_empty'), 4000);
};

function drawSketch() {
  const el = $('sketch');
  if (!el) return;
  const m = $('main');
  el.style.aspectRatio = Math.max(0.8, Math.min(2, m.clientWidth / (m.clientHeight || 1)));
  const p = (K.placed = Tiles.place(K.tree, sketchBox(), 6));
  const box = (e, b) =>
    Object.assign(e.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
  for (const e of el.querySelectorAll('.tile')) if (!p.panes[e.dataset.k]) e.remove();
  for (const [id, b] of Object.entries(p.panes)) {
    let e = el.querySelector(`.tile[data-k="${id}"]`);
    if (!e) {
      e = document.createElement('div');
      e.className = 'tile';
      e.dataset.k = id;
      e.tabIndex = 0;
      e.title = w('why_p_' + id);
      e.innerHTML = `<b>${w('p_' + id)}</b><button class="sx" data-ar="take" tabindex="-1" title="${w('y_take')}" aria-label="${w('y_take')}: ${w('p_' + id)}">x</button>`;
      $('sdrop').before(e);
    }
    box(e, b);
  }
  const old = [...el.querySelectorAll('.split')];
  old.slice(p.bars.length).forEach((x) => x.remove());
  p.bars.forEach((b, i) => {
    let e = old[i];
    if (!e) {
      e = document.createElement('div');
      $('sdrop').before(e);
    }
    e.className = 'split ' + b.dir + (K.drag?.bar === b.path ? ' on' : '');
    e.dataset.path = b.path;
    box(e, b);
  });
  $('sempty').hidden = !!K.tree;
  for (const b of document.querySelectorAll('#empty [data-add]'))
    b.setAttribute('aria-pressed', Tiles.has(K.tree, b.dataset.add));
  for (const b of document.querySelectorAll('#empty :is([data-ar=save],[data-ar=clear])'))
    b.disabled = !K.tree;
  document.querySelector('#empty [data-ar=open]').disabled = !K.tree;
  $('sfrom').textContent = K.from;
}

function drawStart() {
  const el = $('empty');
  if (el.hidden || !P) return;
  if (K.root !== here()) loadSketch();
  const k = S.saved?.tree ? S.saved : null;
  const mine = named();
  const side =
    (k
      ? `<button class="main cta" data-ar="last">${w('y_last')}</button><p class="dim">${esc([paneNames(k.tree), ...(k.docs || []).map((d) => base(d.path))].filter(Boolean).join(', '))}</p>`
      : '') +
    (mine.length
      ? `<h2>${w('y_mine')}</h2><div class="hlist">${mine.map((l, i) => `<div class="hline"><button class="hrow" data-ar="use" data-i="${i}"${i < 9 ? ` data-n="${i + 1}"` : ''}><span class="acc">${i < 9 ? i + 1 : ' '}</span> <b>${esc(l.name)}</b> <span class="dim">${esc(paneNames(l.tree))}</span></button><button data-ar="edit" data-i="${i}" aria-label="${w('y_edit')}: ${esc(l.name)}">${w('y_edit')}</button><button class="sx" data-ar="drop" data-i="${i}" title="${w('y_delete')}" aria-label="${w('y_delete')}: ${esc(l.name)}">x</button></div>`).join('')}</div>`
      : '');
  const html = `<div class="arr${side ? ' pair' : ''}"><div><h1>${esc(P.name)}</h1>${side}</div><div><h2>${w('y_panels')} <span class="dim" id="sfrom"></span></h2><div class="seg" role="group" aria-label="${w('y_panels')}">${SKETCH.map((id) => `<button data-add="${id}" title="${w('why_p_' + id)}">${w('p_' + id)}</button>`).join('')}</div>
    <div id="sketch"><p class="dim" id="sempty">${w('y_empty')}</p><div id="sdrop" hidden></div></div><div class="acts"><button data-ar="open"${k ? '' : ' class="main"'}>${w('y_open2')}</button><button data-ar="save">${w('y_save')}</button><button data-ar="clear">${w('y_clear')}</button></div></div></div>`;
  if (el.last !== html) {
    const f = document.activeElement?.dataset;
    const again =
      el.contains(document.activeElement) &&
      (f.ar ? `[data-ar="${f.ar}"]` : f.add ? `[data-add="${f.add}"]` : '');
    el.last = html;
    el.innerHTML = html;
    if (again) el.querySelector(again)?.focus();
  }
  drawSketch();
  if (document.activeElement === document.body)
    (el.querySelector('.cta') || el.querySelector('.hrow') || el.querySelector('[data-add]')).focus({
      focusVisible: false,
    });
}

$('empty').addEventListener('click', async (e) => {
  const t = e.target.closest('button');
  if (!t || K.skip) return;
  const d = t.dataset;
  const l = named();
  if (d.add) return toggleTile(d.add);
  if (d.ar === 'last') carryOnLayout();
  else if (d.ar === 'use') useLayout(l[d.i].tree);
  else if (d.ar === 'open') openSketch();
  else if (d.ar === 'take') toggleTile(t.parentElement.dataset.k);
  else if (d.ar === 'edit') {
    K.from = l[d.i].name;
    setSketch(l[d.i].tree, null);
  } else if (d.ar === 'clear') {
    K.from = '';
    setSketch(null);
    document.querySelector('#empty [data-add]').focus();
  } else if (d.ar === 'drop') {
    const x = l[d.i];
    if (!(await sure(`${w('y_delete')}? ${x.name}`, w('g_drop')))) return;
    store.set(
      'layouts',
      named().filter((y) => y.name !== x.name),
    );
    if (K.from === x.name) {
      K.from = '';
      keepSketch();
    }
    drawStart();
  } else if (d.ar === 'save') {
    const n = await saveTree(K.tree, K.from);
    if (n) {
      K.from = n;
      keepSketch();
      drawStart();
    }
  }
});
$('empty').addEventListener('focusin', (e) => {
  const t = e.target.closest('.tile');
  if (t) K.at = t.dataset.k;
});

// dragging: a name from the list or a tile to a new place, or a border
const inSketch = (e) => {
  const r = $('sketch').getBoundingClientRect();
  return [e.clientX - r.left - $('sketch').clientLeft, e.clientY - r.top - $('sketch').clientTop];
};
$('empty').addEventListener('pointerdown', (e) => {
  hideMenu();
  if (e.button) return;
  const bar = e.target.closest('.split');
  const tile = e.target.closest('.tile');
  const chip = e.target.closest('[data-add]');
  if (bar) {
    e.preventDefault();
    K.drag = { bar: bar.dataset.path, p: e.pointerId };
    bar.classList.add('on');
  } else if (chip || (tile && !e.target.closest('button')))
    K.drag = {
      id: chip ? chip.dataset.add : tile.dataset.k,
      x: e.clientX,
      y: e.clientY,
      p: e.pointerId,
      on: false,
      at: null,
    };
});
addEventListener('pointermove', (e) => {
  const d = K.drag;
  if (!d || d.p !== e.pointerId || !$('sketch')) return;
  const [x, y] = inSketch(e);
  if (d.bar !== undefined) {
    const b = K.placed.bars.find((q) => q.path === d.bar);
    const r = b.dir === 'row' ? (x - b.box.x) / b.box.w : (y - b.box.y) / b.box.h;
    K.tree = Tiles.setRatio(K.tree, d.bar, Math.round(r * 40) / 40);
    drawSketch();
    return;
  }
  if (!d.on) {
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    d.on = true;
    document.body.classList.add('dragging');
    $('sketch').querySelector(`.tile[data-k="${d.id}"]`)?.classList.add('lifted');
  }
  const box = sketchBox();
  const inside = x >= 0 && y >= 0 && x <= box.w && y <= box.h;
  let at = !inside
    ? null
    : K.tree
      ? Tiles.dropAt(K.placed.panes, box, d.id, x, y)
      : { target: null, side: 'middle' };
  if (at?.target && at.side === 'middle' && !Tiles.has(K.tree, d.id))
    at = { ...at, side: longSide(K.placed.panes[at.target]) };
  d.at = at;
  $('sdrop').hidden = !at;
  if (at) {
    const b = Tiles.preview(at.target ? K.placed.panes[at.target] : box, at.side, at.target ? 0.5 : 0.35);
    Object.assign($('sdrop').style, {
      left: b.x + 'px',
      top: b.y + 'px',
      width: b.w + 'px',
      height: b.h + 'px',
    });
  }
});

function endDrag(drop) {
  const d = K.drag;
  if (!d) return;
  K.drag = null;
  document.body.classList.remove('dragging');
  if (!$('sketch')) return;
  if (d.bar !== undefined) {
    keepSketch();
    drawSketch();
    return;
  }
  $('sdrop').hidden = true;
  $('sketch').querySelector('.lifted')?.classList.remove('lifted');
  if (!d.on) return;
  K.skip = true;
  setTimeout(() => {
    K.skip = false;
  }, 0);
  if (drop && d.at) dropTile(d.id, d.at);
}

addEventListener('pointerup', () => endDrag(true));
addEventListener('pointercancel', () => endDrag(false));

// ---------- keys ----------
const goTile = (id) => $('sketch').querySelector(`.tile[data-k="${id}"]`)?.focus();

/* Plain keys. Numbers open a saved layout; arrows move between tiles, or through the buttons beside them. */
function startKey(e) {
  const el = $('empty');
  const c = e.code;
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(c);
  const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[c];
  const tile = document.activeElement?.closest('.tile');
  const done = () => {
    e.preventDefault();
    return true;
  };
  if (c === 'Escape' && K.drag) {
    endDrag(false);
    return done();
  }
  if (m) {
    const b = el.querySelector(`[data-n="${m[1]}"]`);
    b?.click();
    return b ? done() : false;
  }
  if (tile && (c === 'Delete' || c === 'Backspace')) {
    const next = Tiles.leaves(K.tree).find((x) => x !== tile.dataset.k);
    toggleTile(tile.dataset.k);
    if (next) goTile(next);
    else el.querySelector('[data-add]').focus();
    return done();
  }
  if (tile && (c === 'Enter' || c === 'NumpadEnter') && e.target === tile) {
    openSketch();
    return done();
  }
  if (way && !e.shiftKey) {
    if (tile) {
      const to = Tiles.beside(K.placed.panes, tile.dataset.k, ...way);
      if (to) goTile(to);
      return done();
    }
    const col = document.activeElement?.closest('.seg,.acts') || el.querySelector('.arr>div');
    const l = [...col.querySelectorAll('.cta,.hrow,[data-add],.acts button')].filter((x) => !x.disabled);
    const i = l.indexOf(document.activeElement);
    l[Math.max(0, Math.min(l.length - 1, i + (way[0] + way[1])))]?.focus();
    return done();
  }
  return false;
}

/* The panel shortcuts do the same to the sketch as to the real screen */
function sketchCommand(id) {
  const at = K.at && Tiles.has(K.tree, K.at) ? K.at : Tiles.leaves(K.tree)[0];
  const way = { Left: [-1, 0, 'left'], Right: [1, 0, 'right'], Up: [0, -1, 'top'], Down: [0, 1, 'bottom'] };
  const m = /^(focus|move)(\w+)$/.exec(id);
  const p = /^pane_(\w+)$/.exec(id);
  if (p) {
    toggleTile(p[1]);
    goTile(p[1]);
  } else if (!at) return;
  else if (id === 'grow' || id === 'shrink')
    setSketch(Tiles.grow(K.tree, at, id === 'grow' ? 0.05 : -0.05), at);
  else if (id === 'close') toggleTile(at);
  else if (m) {
    const [x, y, side] = way[m[2]];
    const to = Tiles.beside(K.placed.panes, at, x, y);
    if (m[1] === 'focus') goTile(to || at);
    else if (Tiles.leaves(K.tree).length > 1) {
      setSketch(Tiles.move(K.tree, at, to, to ? 'middle' : side), at);
      goTile(at);
    }
  }
}

// ---------- the Layout menu ----------
function layoutMenu() {
  const r = $('bPanes').getBoundingClientRect();
  const open = !!S.tree;
  const mine = named();
  const items = [
    ...mine.map((l, i) => [
      '',
      () => useLayout(l.tree),
      '',
      `${esc(l.name)} <small>${esc(paneNames(l.tree))}</small>`,
    ]),
    ...(mine.length ? [null] : []),
    ['y_arrange', open ? closeAll : null],
    ['y_save', open ? saveLayout : null],
    null,
    ['c_less', level() > 0 ? () => setLevel(level() - 1) : null, keyText('less')],
    ['c_more', level() < 2 ? () => setLevel(level() + 1) : null, keyText('more')],
  ];
  if (S.docs.length)
    items.push(
      null,
      ...S.docs.map((d, i) => [
        '',
        () => focusPane(d.id),
        keyText('file_' + (i + 1)),
        `${d.id === S.act ? '&gt;' : '&nbsp;'} ${esc(base(d.path))} <small>${esc(dirOf(d.path))}</small>`,
      ]),
      [
        'closeFiles',
        () => {
          S.docs = [];
          S.pins.clear();
          S.act = null;
          S.full = null;
          S.focus = 'map';
          syncPanes();
          drawAll();
          if (S.auto) fit();
          focusPane('map');
        },
      ],
    );
  openMenu(r.left, r.bottom + 4, items);
}

$('bPanes').onclick = (e) => {
  e.stopPropagation();
  $('menu').hidden ? layoutMenu() : hideMenu();
};
$('name').onclick = (e) => {
  e.stopPropagation();
  $('menu').hidden ? projectMenu() : hideMenu();
};
