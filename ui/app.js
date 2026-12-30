'use strict';

/* The map, the Inside view and the side panel. Reads the project; never changes it. */
const FIXED = ['map', 'blueprint', 'info', 'chat', 'ask', 'preview', 'design', 'git', 'diff', 'code']; // plus one pane per open file (f1, f2 …) and one per pinned code (c1, c2 …)
const SOLO = new URLSearchParams(location.search).get('panel'); // set in a window that shows one panel (windows.js)
const bus = typeof BroadcastChannel === 'function' && window.PREFS ? new BroadcastChannel('pl0t') : null; // to PL0T's other windows
const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
/* Your settings. The app keeps them in a file (window.PREFS); a preview without the app uses the browser instead. */
const store = window.PREFS
  ? {
      get: (k, d) => structuredClone(window.PREFS[k] ?? d),
      set(k, v) {
        window.PREFS[k] = v == null ? null : structuredClone(v);
        bus?.postMessage({ do: 'pref', k, v });
        fetch('api/do/pref' + location.search, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ k, v }),
        }).catch(() => {});
      },
    }
  : {
      get(k, d) {
        try {
          return JSON.parse(localStorage.getItem('map:' + k)) ?? d;
        } catch {
          return d;
        }
      },
      set(k, v) {
        try {
          localStorage.setItem('map:' + k, JSON.stringify(v));
        } catch {
          /* not kept */
        }
      },
    };
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');
let lang = store.get('lang', 'en');
/* Who does the work: Claude Code or Codex. Without a choice of your own it's Claude, unless only Codex is installed. HAS: which of them are. */
let HAS = { claude: true, codex: false };
let ENGINE = 'claude';
const AI = { claude: 'Claude', codex: 'Codex' };
const findEngine = () => {
  const e = store.get('agent', {}).engine;
  ENGINE = AI[e] ? e : HAS.codex && !HAS.claude ? 'codex' : 'claude';
};
/* Menu text says Claude; with Codex at work it says Codex. e: who did it, for something that was done before */
const w = (k, e) => {
  const s = WORDS[lang][k] ?? WORDS.en[k] ?? k;
  return (AI[e] ? e : ENGINE) === 'codex' ? s.replace(/Claude Code|Claude/g, 'Codex') : s;
};
const base = (p) => p.replace(/\/$/, '').split('/').pop();
const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const num = (n, unit) =>
  lang === 'ko'
    ? unit === 'files' || unit === 'lines'
      ? n + w(unit)
      : w(unit) + ' ' + n
    : n + ' ' + (n === 1 ? w(unit).replace(/ies$/, 'y').replace(/s$/, '') : w(unit));

let P;
let files = new Map();
let spots = new Map();
let tree;
let closed;
let map;
let out;
let into;
let callers;
let defaultClosed;
/* mode: what the next chat message does, plan or code. into: where attached things go, chat or ask. */
const S = {
  pick: null,
  only: null,
  lit: null,
  litName: '',
  docs: [],
  act: null,
  codeOf: null,
  pins: new Set(),
  lines: store.get('lines', true),
  view: { x: 0, y: 0, z: 1 },
  fresh: new Set(),
  auto: true,
  focus: 'map',
  full: null,
  mode: 'plan',
  into: 'chat',
  tree: null,
  off: new Set(),
  was: {},
};
/* Every open file is a "doc": what it shows, what is unfolded, where you came from. S.open, S.fn and so on mean the active one. */
const doc = () => S.docs.find((d) => d.id === S.act) || null;
for (const [k, f, none] of [
  ['open', 'path', null],
  ['fn', 'fn', null],
  ['mark', 'mark', null],
  ['shown', 'shown', new Set()],
  ['q', 'q', ''],
  ['back', 'back', []],
])
  Object.defineProperty(S, k, {
    get: () => {
      const d = doc();
      return d ? d[f] : none;
    },
    set: (v) => {
      const d = doc();
      if (d) d[f] = v;
    },
  });
const asDoc = (d, f) => {
  const was = S.act;
  S.act = d.id;
  try {
    return f();
  } finally {
    S.act = was;
  }
};
const bodyOf = (id) => document.querySelector(`.pane[data-pane="${id}"]>.body`);
const docOf = (id) => S.docs.find((d) => d.id === 'f' + id.slice(1)) || null; // for f1 and c1

/* How much to show: 0 minimal, 1 relaxed, 2 dense. The map starts with that many files at most; you can open any folder. */
const level = () => lookPref().dense;
const FOLD = [0, 40, 84];

function setLevel(n) {
  n = Math.max(0, Math.min(2, n));
  const now = lookPref();
  const was = now.dense;
  store.set('look', { ...now, dense: n });
  applyLook();
  if (P && n !== was) {
    defaultClosed = quietFolders(tree, P.links, FOLD[n]);
    closed = new Set(defaultClosed);
    spots.clear();
    keepClosed();
    S.auto = true;
    resetTalk();
    placePanes();
    drawAll();
    frameMap();
  }
  say(`${w('y_dense')}: ${w('y_d' + n)}`);
}

// ---------- project ----------
function take(project) {
  const first = !P;
  const before = files;
  P = project;
  files = new Map(P.files.map((f) => [f.path, f]));
  out = new Map();
  into = new Map();
  for (const l of P.links) {
    (out.get(l.from) || out.set(l.from, []).get(l.from)).push(l);
    (into.get(l.to) || into.set(l.to, []).get(l.to)).push(l);
  }
  callers = new Map();
  for (const f of P.files)
    for (const [id, flow] of [[null, f.load], ...f.funcs.map((x) => [x.id, x.flow])])
      for (const i of flow)
        if (i.to && i.to[1] != null) {
          const k = (i.to[0] || f.path) + '#' + i.to[1];
          (callers.get(k) || callers.set(k, []).get(k)).push({ file: f.path, fn: id, line: i.l });
        }
  tree = buildTree(P.files);
  if (first) {
    defaultClosed = quietFolders(tree, P.links, FOLD[level()]);
    const kept = store.get('closed:' + here(), null);
    closed = new Set(kept || defaultClosed);
    spots = new Map(kept ? Object.entries(store.get('spots:' + here(), {})) : []);
    startPanes();
  } else
    for (const f of P.files) {
      const o = before.get(f.path);
      if (!o || o.text !== f.text) S.fresh.add(f.path);
    }
  if (S.pick && !S.pick.endsWith('/') && !files.has(S.pick)) S.pick = null;
  S.docs = S.docs.filter((d) => files.has(d.path));
  if (!doc()) S.act = S.docs[0]?.id ?? null;
  if (!first) syncPanes();
  if (SOLO && /^(f1|code)$/.test(PANE) && !S.docs.length) return close();
  if (S.litName === 'changed') S.lit = changedSet().set;
  document.title = P.name;
  drawAll();
  if (first) frameMap();
}

const changedSet = () => {
  const now = new Set([...Object.keys(P.git?.changed || {}), ...S.fresh].filter((p) => files.has(p)));
  return now.size
    ? { set: now, why: 'notYet' }
    : { set: new Set((P.git?.log?.[0]?.files || []).filter((p) => files.has(p))), why: 'inCommit' };
};

// ---------- map ----------
const visible = (p) => {
  let d = p;
  while (d) {
    d = dirOf(d);
    if (closed.has(d)) {
      let top = d;
      for (let u = dirOf(d); u; u = dirOf(u)) if (closed.has(u)) top = u;
      return top + '/';
    }
  }
  return p;
};

function drawMap() {
  const had = spots.size;
  map = layoutTree(tree, closed, spots);
  if (spots.size !== had) keepSpots();
  map.at = new Map(map.blocks.map((b) => [b.id, b]));
  map.fr = new Map(map.frames.map((f) => [f.path + '/', f]));
  const mod = P.git?.changed || {};
  const open = new Set(S.docs.map((d) => d.path));
  $('blocks').innerHTML =
    map.frames
      .map(
        (f) =>
          `<div class="frame${f.depth ? '' : ' root'}" data-f="${esc(f.path)}/" style="left:${f.x}px;top:${f.y}px;width:${f.w}px;height:${f.h}px"><button class="fname" tabindex="-1" data-folder="${esc(f.path)}/">${f.depth ? '<span data-fold>[-]</span>' : ''}${esc(f.name || P.name)}/</button></div>`,
      )
      .join('') +
    map.blocks
      .map((b) =>
        b.dir
          ? `<button class="blk dir" tabindex="-1" data-id="${esc(b.id)}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"><span><u data-fold>[+]</u>${esc(b.dir.name)}/</span><span>${num(b.dir.all.length, 'files')}</span></button>`
          : `<button class="blk${mod[b.id] || S.fresh.has(b.id) ? ' mod' : ''}${open.has(b.id) ? ' opn' : ''}" tabindex="-1" data-id="${esc(b.id)}" title="${esc(b.id)}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"><span>${esc(base(b.id))}</span>${mod[b.id] || S.fresh.has(b.id) ? `<span>${mod[b.id] === 'new' ? '+' : '*'}</span>` : ''}</button>`,
      )
      .join('');
  $('lines').setAttribute('width', map.w);
  $('lines').setAttribute('height', map.h);
  paint();
}

const inside = (id, p) => (id.endsWith('/') ? p.startsWith(id) || id === '/' : p === id);

function near(id) {
  // everything one step away from a file or folder
  const uses = new Map();
  const used = new Map();
  const add = (m, k, l) => (m.get(k) || m.set(k, []).get(k)).push(l);
  if (id.endsWith('/')) {
    for (const l of P.links) {
      const a = inside(id, l.from);
      const b = inside(id, l.to);
      if (a && !b) add(uses, l.to, l);
      if (b && !a) add(used, l.from, l);
    }
  } else {
    for (const l of out.get(id) || []) add(uses, l.to, l);
    for (const l of into.get(id) || []) add(used, l.from, l);
  }
  return { uses, used };
}

const boxOf = (id) => map.at.get(id) || map.fr.get(id) || map.at.get(visible(id));

function curve(a, b, cls, width, dash, arrow) {
  const ax = a.x + a.w / 2;
  const ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2;
  const by = b.y + b.h / 2;
  const dx = bx - ax;
  const dy = by - ay;
  let x1;
  let y1;
  let x2;
  let y2;
  let c;
  const apart = a.x + a.w < b.x || b.x + b.w < a.x;
  if (apart) {
    const s = dx > 0 ? 1 : -1;
    x1 = ax + (s * a.w) / 2;
    y1 = ay;
    x2 = bx - (s * b.w) / 2;
    y2 = by;
    const k = Math.max(24, Math.abs(x2 - x1) * 0.45);
    c = `C${x1 + s * k} ${y1} ${x2 - s * k} ${y2} ${x2} ${y2}`;
  } else {
    const s = dy > 0 ? 1 : -1;
    if (Math.abs(dy) < a.h + 14) {
      x1 = a.x;
      y1 = ay;
      x2 = b.x;
      y2 = by;
      c = `C${x1 - 22} ${y1} ${x2 - 22} ${y2} ${x2} ${y2}`;
    } else {
      x1 = ax;
      y1 = ay + (s * a.h) / 2;
      x2 = bx;
      y2 = by - (s * b.h) / 2;
      const k = Math.max(16, Math.abs(y2 - y1) * 0.45);
      c = `C${x1} ${y1 + s * k} ${x2} ${y2 - s * k} ${x2} ${y2}`;
    }
  }
  return `<path d="M${x1} ${y1}${c}" style="stroke:${cls}" stroke-width="${width}"${dash ? ' stroke-dasharray="5 4"' : ''}${arrow ? ` marker-end="url(#${arrow})"` : ''}/>`;
}

const DEFS =
  '<defs>' +
  [
    ['a', 'var(--acc)'],
    ['i', 'var(--in)'],
    ['g', 'var(--line2)'],
  ]
    .map(
      ([i, c]) =>
        `<marker id="${i}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z" style="fill:${c}"/></marker>`,
    )
    .join('') +
  '</defs>';

function paint() {
  const el = $('blocks');
  let svg = DEFS;
  const cls = new Map();
  if (S.pick) {
    const n = near(S.pick);
    const me = boxOf(S.pick);
    const done = new Set();
    const draw = (m, dir) => {
      for (const [k, ls] of m) {
        const v = visible(k);
        if (!cls.has(v)) cls.set(v, dir ? 'near uses' : 'near used');
        const key = v + dir;
        if (done.has(key) || !me || !S.lines) continue;
        done.add(key);
        const b = boxOf(k);
        if (!b || b === me) continue;
        const soft = ls.every((l) => Object.keys(l.how).every((h) => h === 'opens' || h === 'names'));
        svg += dir ? curve(me, b, 'var(--acc)', 1.5, soft, 'a') : curve(b, me, 'var(--in)', 1.5, soft, 'i');
      }
    };
    if (S.only !== 'used') draw(n.uses, 1);
    if (S.only !== 'uses') draw(n.used, 0);
  } else if (S.lines && !S.lit && level()) {
    // nothing picked: only how folders lean on each other
    const sum = new Map();
    for (const l of P.links) {
      if (l.how.opens && Object.keys(l.how).length === 1) continue;
      const a = visible(l.from);
      const b = visible(l.to);
      const A = a.endsWith('/') ? a : dirOf(a) + '/';
      const B = b.endsWith('/') ? b : dirOf(b) + '/';
      if (A === B || A === '/' || B === '/' || A.startsWith(B) || B.startsWith(A)) continue;
      const k = A + '\0' + B;
      sum.set(k, (sum.get(k) || 0) + 1);
    }
    for (const [k, n] of [...sum].sort((a, b) => b[1] - a[1]).slice(0, 18)) {
      const [A, B] = k.split('\0');
      const a = boxOf(A);
      const b = boxOf(B);
      if (a && b) svg += curve(a, b, 'var(--line2)', Math.min(5, 1 + n / 14), false, 'g');
    }
  }
  $('lines').innerHTML = svg;
  const dim = (S.pick && cls.size) || S.lit;
  el.classList.toggle('dimmed', !!dim);
  const lit = S.lit && new Set([...S.lit].map(visible));
  for (const b of el.querySelectorAll('.blk')) {
    const id = b.dataset.id;
    b.classList.remove('near', 'uses', 'used', 'pick', 'lit');
    if (cls.has(id)) b.classList.add(...cls.get(id).split(' '));
    if (id === S.pick) b.classList.add('pick');
    if (lit?.has(id)) b.classList.add('lit');
    if (S.pick?.endsWith('/') && inside(S.pick, id)) b.classList.add('near');
  }
  drawLegend();
  for (const f of el.querySelectorAll('.frame'))
    f.classList.toggle('pick', f.dataset.f === S.pick && f.dataset.f !== '/');
}

function look() {
  const { x, y, z } = S.view;
  $('world').style.transform = `translate(${x}px,${y}px) scale(${z})`;
  const k = Math.min(1.75, Math.max(1, 0.95 / z));
  for (const f of document.querySelectorAll('.fname')) f.style.transform = `scale(${k})`;
}

function fit(box) {
  const r = $('mapPane').getBoundingClientRect();
  const b = box || { x: 0, y: 0, w: map.w, h: map.h };
  if (!r.width) return;
  const z = Math.min(1.25, (r.width - 24) / b.w, (r.height - 88) / b.h);
  S.view = {
    z,
    x: (r.width - b.w * z) / 2 - b.x * z,
    y: 30 - b.y * z + Math.max(0, (r.height - 88 - b.h * z) / 2),
  };
  S.auto = !box;
  look();
}

function zoom(f, cx, cy) {
  S.auto = false;
  const r = $('mapPane').getBoundingClientRect();
  cx ??= r.width / 2;
  cy ??= r.height / 2;
  const v = S.view;
  const z = Math.min(2.5, Math.max(0.12, v.z * f));
  v.x = cx - ((cx - v.x) * z) / v.z;
  v.y = cy - ((cy - v.y) * z) / v.z;
  v.z = z;
  look();
}

function reveal(id) {
  const b = boxOf(id);
  const r = $('mapPane').getBoundingClientRect();
  if (!b || !r.width) return;
  const v = S.view;
  const x = b.x * v.z + v.x;
  const y = b.y * v.z + v.y;
  if (x < 8 || y < 30 || x + b.w * v.z > r.width - 8 || y + b.h * v.z > r.height - 50) {
    v.x = r.width / 2 - (b.x + b.w / 2) * v.z;
    v.y = r.height / 2 - (b.y + Math.min(b.h, 200) / 2) * v.z;
    S.auto = false;
    look();
  }
}

function select(id, keep) {
  S.pick = id;
  S.lit = null;
  S.only = null;
  if (id && !id.endsWith('/')) {
    let d = dirOf(id);
    let any = false;
    while (d) {
      if (closed.delete(d)) any = true;
      d = dirOf(d);
    }
    if (any) {
      keepClosed();
      drawMap();
      look();
    }
  }
  paint();
  drawInfo();
  drawTitles();
  if (id && !keep) reveal(id);
  follow();
}

const keepClosed = () => store.set('closed:' + here(), [...closed]);
const keepSpots = () => store.set('spots:' + here(), Object.fromEntries(spots)); // where things are on the map, so they are still there next time

function toggleFolder(id, want) {
  const p = id.replace(/\/$/, '');
  if (!p) return;
  const was = boxOf(id);
  const v = S.view;
  const sx = was.x * v.z + v.x;
  const sy = was.y * v.z + v.y;
  if (want ?? !closed.has(p)) closed.add(p);
  else closed.delete(p);
  keepClosed();
  drawMap();
  const now = boxOf(id);
  if (now) {
    v.x = sx - now.x * v.z;
    v.y = sy - now.y * v.z;
  }
  look();
  drawInfo();
}

// ---------- side panel ----------
const row = (attr, a, b, c) =>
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

function drawInfo() {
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
    if (f.note)
      h += `<div class="say"><small>${w(f.lang === 'HTML' ? 'pageNote' : 'comment')}</small>${esc(f.note)}</div>`;
    if (last) h += `<div class="say"><small>${w('movers')}</small>${esc(last.title)}</div>`;
  } else {
    const c = closed.has(S.pick.slice(0, -1));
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

// ---------- inside a file ----------
const fnTitle = (x) =>
  x.kind === 'event'
    ? lang === 'ko'
      ? `<i>${w('when')}</i> ${esc(x.name)} <i>${w('on')} ${esc(x.on)}</i>`
      : `<i>${w('when')}</i> ${esc(x.name)} <i>${w('on')} ${esc(x.on)}</i>`
    : x.kind === 'block'
      ? `<i>${w('runsNow')}</i>`
      : x.kind === 'inline'
        ? `<i>${w('inlineScript')}</i>`
        : x.kind === 'section'
          ? esc(x.name)
          : x.kind === 'test'
            ? `<i>${w('test')}</i> ${esc(x.name)}`
            : x.kind === 'function'
              ? `${esc(x.name)}<i>(${esc(x.params.join(', '))})</i>`
              : `<i>${esc(w(x.kind))}</i> ${esc(x.name)}${x.params.length ? `<i>(${esc(x.params.join(', '))})</i>` : ''}`;
const plainTitle = (x) => {
  const d = document.createElement('div');
  d.innerHTML = fnTitle(x);
  return d.textContent;
};
const chip = (f, x, v, i) =>
  `<button class="chip${S.mark && S.mark.n === v.n && S.mark.l === v.l ? ' on' : ''}" data-var="${x == null ? 'g' : x.id}:${i}" title="${esc(v.v || '')}">${esc(v.n)}${v.r.length ? ` <small>${v.r.length}</small>` : ''}</button>`;
const FLOW = { if: 'b', elseif: 'b', else: 'b', switch: 'b', case: 'b', catch: 'b', each: 'l', while: 'l' };

function flowRow(f, i, n) {
  const key =
    i.k === 'catch' && i.t
      ? 'catchNothing'
      : i.k === 'return' && !i.t
        ? 'returnEmpty'
        : i.k === 'while' && !i.t
          ? 'forever'
          : i.k === 'out' || i.k === 'sql'
            ? i.what
            : i.k;
  let body = '';
  if (i.k === 'each')
    body = `<span class="hi">${esc(i.t)}</span> <span class="k">${w('of')}</span> ${esc(i.of)}`;
  else if (i.to)
    body = `<button class="go" data-jump="${esc(i.to[0] || f.path)}" data-jfn="${i.to[1] ?? ''}">${esc(i.t)}</button>${i.to[0] ? ` <span class="k">${esc(base(i.to[0]))}</span>` : ''}`;
  else if (i.k === 'part') body = `${esc(i.t)} <span class="k">${esc(i.of)}</span>`;
  else if (i.k !== 'catch') body = esc(i.t);
  const lead =
    i.k === 'part' || i.k === 'rule' || i.k === 'atrule'
      ? ''
      : `<span class="k ${FLOW[i.k] || ''}">${esc(w(key))}</span> `;
  return `<li style="--d:${i.d}" data-line="${i.l}">${lead}${body}</li>`;
}

const flowList = (f, flow) =>
  flow.length
    ? `<ul class="flow">${flow.map((i) => flowRow(f, i)).join('')}</ul>`
    : `<span class="dim">${w('noSteps')}</span>`;

function count(x) {
  const n = (ks) => x.flow.filter((i) => ks.includes(i.k)).length;
  const parts = [];
  const l = n(['each', 'while']);
  const c = n(['call']);
  if (l) parts.push(num(l, 'loop'));
  if (c) parts.push(num(c, 'calls'));
  return parts.join(', ');
}

function fnBlock(f, x, q) {
  const isOpen = S.shown.has(x.id);
  const kids = f.funcs.filter((k) => k.parent === x.id);
  const from = callers.get(f.path + '#' + x.id) || [];
  let h = `<div class="fn${isOpen ? ' open' : ''}${S.fn === x.id ? ' cur' : ''}" data-id="${x.id}"><button class="top" data-fn="${x.id}"><b><span class="sign">${isOpen ? '[-]' : '[+]'}</span> ${fnTitle(x)}</b><span class="dim">${count(x)}${count(x) ? ', ' : ''}${w('line')} ${x.line}</span></button>`;
  if (isOpen) {
    h += `<div class="in2">${x.note ? `<div class="say">${esc(x.note)}</div>` : ''}<dl>`;
    if (
      !/section|inline|block|event|test|table|policy|index|trigger|alter|drop|view|type|schema/.test(x.kind)
    ) {
      const seen = new Map();
      for (const c of from) {
        const k = c.file + '#' + c.fn;
        if (!seen.has(k)) seen.set(k, c);
      }
      const list = [...seen.values()];
      h += `<dt>${w('calledBy')}</dt><dd>${
        list.length
          ? `<div class="chips">${list
              .slice(0, 14)
              .map((c) => {
                const g = files.get(c.file);
                const y = g.funcs.find((z) => z.id === c.fn);
                return `<button class="chip" data-jump="${esc(c.file)}" data-jfn="${c.fn ?? ''}" data-jline="${c.line}">${y ? esc(plainTitle(y).replace(/\(.*/, '')) : w('onLoad')}${c.file !== f.path ? ` <small>${esc(base(c.file))}</small>` : ''}</button>`;
              })
              .join('')}${list.length > 14 ? `<span class="dim">+${list.length - 14}</span>` : ''}</div>`
          : `<span class="dim">${w('notCalled')}</span>`
      }</dd>`;
    }
    const ins = x.vars.map((v, i) => [v, i]).filter(([v]) => v.k === 'input');
    const loc = x.vars.map((v, i) => [v, i]).filter(([v]) => v.k !== 'input');
    if (ins.length)
      h += `<dt>${w('inputs')}</dt><dd><div class="chips">${ins.map(([v, i]) => chip(f, x, v, i)).join('')}</div></dd>`;
    if (loc.length)
      h += `<dt>${w(x.kind === 'table' ? 'columns' : 'locals')}</dt><dd><div class="chips">${loc.map(([v, i]) => chip(f, x, v, i)).join('')}</div></dd>`;
    if (x.flow.length || !kids.length)
      h += `<dt>${w(x.kind === 'section' ? 'rules' : 'steps')}</dt><dd>${flowList(f, x.flow)}</dd>`;
    h += '</dl>' + kids.map((k) => fnBlock(f, k)).join('') + '</div>';
  }
  return h + '</div>';
}

function drawInside(keep) {
  const el = bodyOf(S.act);
  const f = files.get(S.open);
  const at = el.scrollTop;
  const q = S.q || '';
  const crumbs = f.path.split('/');
  let h =
    `<div class="crumb">${S.back.length ? `<button data-back>&lt; ${esc(base(S.back[S.back.length - 1].path))}</button>` : ''}<span>${crumbs.map((c, i) => (i === crumbs.length - 1 ? `<span class="hi">${esc(c)}</span>` : `<span class="dim">${esc(c)} /</span>`)).join(' ')}</span><span class="gap"></span>` +
    (f.funcs.length > 1
      ? `<input class="fq" placeholder="${w('filter')}" aria-label="${w('filter')}" value="${esc(q)}"><button data-all="${S.shown.size ? 0 : 1}">${w(S.shown.size ? 'collapseAll' : 'expandAll')}</button>`
      : '') +
    `${S.off.has('code') && /Script|HTML|CSS|SQL|Python/.test(f.lang) ? `<button data-show="code">${w('p_code')}</button>` : ''}<button data-copy="${esc(f.path)}">${w('copy')}</button></div>`;
  if (f.note)
    h += `<div class="say"><small>${w(f.lang === 'HTML' ? 'pageNote' : 'comment')}</small>${esc(f.note)}</div>`;
  if (f.failed) h += `<p class="warn">${w('syntax')}</p>`;
  const structured = /Script|HTML|CSS|SQL|Python/.test(f.lang);
  if (!structured)
    h +=
      f.hidden || !f.text
        ? `<p class="dim">${w(f.hidden ? 'hidden' : 'noCode')}</p>`
        : `<div class="code">${esc(f.text)
            .split('\n')
            .slice(0, 5000)
            .map((l, i) => `<div data-n="${i + 1}"><span>${l || ' '}</span></div>`)
            .join('')}</div>`;
  else {
    const hit = (s) => !q || s.toLowerCase().includes(q.toLowerCase());
    const gs = f.globals.map((v, i) => [v, i]).filter(([v]) => hit(v.n));
    if (f.lang !== 'SQL' && f.lang !== 'HTML')
      h +=
        `<h2>${w('globals')}<span class="dim">${f.globals.length}</span></h2>` +
        (gs.length
          ? `<div class="chips">${gs.map(([v, i]) => chip(f, null, v, i).replace('</button>', v.s ? ` <small>${w('shared')}</small></button>` : '</button>')).join('')}</div>`
          : `<div class="dim">${w('noGlobals')}</div>`);
    if (S.mark)
      h += `<div class="say">${esc(S.mark.n)}${S.mark.v ? ` <span class="dim">= ${esc(S.mark.v)}</span>` : ''}<small>${w('line')} ${S.mark.l}${
        S.mark.r.length
          ? `. ${w('readChange')} ${[...new Set(S.mark.r.map((r) => r[0]))]
              .slice(0, 24)
              .map((n) => `<button class="go" data-line="${n}">${n}</button>`)
              .join(' ')}`
          : ''
      }</small></div>`;
    if (f.load.length && !q)
      h += `<h2>${w(f.lang === 'HTML' ? 'part' : f.lang === 'CSS' ? 'rules' : 'onLoad')}</h2>${flowList(f, f.load)}`;
    const list = q
      ? f.funcs.filter((x) => hit(x.name) || hit(x.on || ''))
      : f.funcs.filter((x) => x.parent == null);
    if (f.funcs.length)
      h +=
        `<h2>${w(f.lang === 'CSS' ? 'rules' : f.lang === 'SQL' ? 'sqlParts' : 'functions')}<span class="dim">${f.funcs.length}</span></h2>` +
        (list.map((x) => fnBlock(f, x)).join('') || `<div class="dim">${w('noHits')}</div>`);
  }
  el.innerHTML = h;
  if (keep) el.scrollTop = at;
}

const KEYWORDS =
  'const let var function return if else for while do switch case break continue new class extends import export from default async await try catch finally throw typeof instanceof in of this null true false undefined def elif lambda None True False and or not with as pass raise yield create table select insert update delete where grant revoke policy language returns begin end'.split(
    ' ',
  );

function tint(text, l) {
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
const codeDoc = () => {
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

function drawCode() {
  const d = doc();
  if (d) for (const el of codeBodies(d)) codeInto(el);
}

function drawCodes() {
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

function toLine(n, light = true) {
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

/* here: true follows a link inside the same pane. Otherwise the file gets its own pane, or the one it already has. */
function openFile(path, fn = null, line = null, here = false) {
  if (!files.has(path)) return;
  if (SOLO && !still && !(here && /^(f1|code)$/.test(PANE)) && !(PANE === 'f1' && path === S.open)) {
    post({ to: 'main', do: 'open', path, fn, line });
    opener?.focus();
    return;
  } // files open in the main window
  if (!SOLO && !here && elsewhere('file:' + path, { do: 'open', path, fn, line })) return;
  const f = files.get(path);
  const have = !here && S.docs.find((d) => d.path === path);
  const blank = () => ({ path, fn: null, mark: null, shown: new Set(), q: '', top: 0 });
  if (have) S.act = have.id;
  else if (here && doc()) {
    const d = doc();
    if (here !== 'back') d.back.push({ path: d.path, fn: d.fn, shown: d.shown, top: bodyOf(d.id).scrollTop });
    if (d.path !== path) Object.assign(d, blank());
  } else {
    let n = 1;
    while (S.docs.some((d) => d.id === 'f' + n)) n++;
    S.last = S.act;
    S.docs.push({ id: 'f' + n, back: [], ...blank() });
    S.act = 'f' + n;
  }
  S.pick = path;
  S.lit = null;
  S.litName = '';
  S.focus = S.act;
  if (fn != null || !have) S.fn = fn;
  if (S.full && S.full !== S.act) S.full = null;
  if (fn != null)
    for (let x = f.funcs.find((k) => k.id === fn); x; x = f.funcs.find((k) => k.id === x.parent))
      S.shown.add(x.id);
  else if (!have && !S.shown.size) {
    const big = f.funcs.filter((x) => x.parent == null);
    if (big.length === 1) S.shown.add(big[0].id);
  }
  syncPanes();
  drawAll();
  if (S.auto) frameMap();
  else reveal(path);
  const box = bodyOf(S.act);
  if (!have) box.scrollTop = 0;
  if (fn != null) {
    const x = f.funcs.find((k) => k.id === fn);
    const el = box.querySelector(`.fn[data-id="${fn}"]`);
    if (el) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - 14;
    toLine(line || x.line);
  } else if (line) toLine(line);
  focusPane(S.act);
  follow();
}

function goBack() {
  if (!$('finder').hidden) return hideFinder();
  if (!$('menu').hidden) return hideMenu();
  const d = docOf(S.focus) && S.focus !== 'info' ? docOf(S.focus) : S.focus === 'code' ? doc() : null;
  if (d) {
    S.act = d.id;
    const b = d.back.pop();
    if (b && files.has(b.path)) {
      openFile(b.path, b.fn, null, 'back');
      d.shown = b.shown;
      drawInside();
      bodyOf(d.id).scrollTop = b.top;
    } else focusPane('map');
  } else if (S.focus === 'info') focusPane('map');
  else if (S.pick || S.lit) {
    S.litName = '';
    select(null);
    drawBars();
  }
}

function closeFile(id) {
  const i = S.docs.findIndex((d) => d.id === id);
  if (i < 0) return;
  S.docs.splice(i, 1);
  S.pins.delete(id);
  if (S.act === id) S.act = (S.docs.find((d) => d.id === S.last) || S.docs[S.docs.length - 1])?.id ?? null;
  if (S.full && !S.docs.some((d) => S.full === d.id)) S.full = null;
  if (doc()) {
    S.pick = S.open;
    S.focus = S.act;
  } else S.focus = 'map';
  syncPanes();
  drawAll();
  if (S.auto) frameMap();
  else if (S.pick) reveal(S.pick);
  focusPane(S.focus);
}

// ---------- bars, menu, finder ----------
function drawBars() {
  if (!P) return;
  $('name').textContent = P.name;
  $('branch').textContent = branchText();
  $('branch').title = w('g_branchWhy');
  $('kFind').textContent = keyText('find');
  document.documentElement.lang = lang;
  for (const e of document.querySelectorAll('[data-w]')) e.textContent = w(e.dataset.w);
  const c = changedSet();
  $('bChanged').textContent = w('changed') + ' ' + c.set.size;
  $('bChanged').title = w(c.why);
  $('bChanged').classList.toggle('on', S.litName === 'changed');
  $('bLines').textContent = w(S.lines ? 'linesOn' : 'linesOff');
  drawTabs();
  if (SOLO) return;
  fitBar();
  $('foot').innerHTML =
    '<button id="state"></button>' +
    [
      ['open', 'kOpen'],
      ['back', 'kBack'],
      ['attach', 'kAttach'],
      ['lines', 'kLines'],
      ['copy', 'kCopy'],
    ]
      .map(([a, t]) => `<button data-do="${a}">${w(t)} <kbd>${keyText(a)}</kbd></button>`)
      .join('') +
    `<span class="gap"></span><span class="dim keys">${[
      ['kPane', 'focusRight'],
      ['kMovePane', 'moveRight'],
      ['kSize', 'grow'],
      ['kFull', 'full'],
    ]
      .map(([t, k]) => (keyText(k) ? w(t) + ' ' + keyText(k) : ''))
      .filter(Boolean)
      .join('  ')}</span><span class="dim keys">${num(P.files.length, 'files')}</span>`;
  drawState();
}

/* The top line gets shorter when its buttons don't fit, and only then a second row. How much fits depends on the language, the font and the names. */
function fitBar() {
  const h = $('bar');
  const p = $('panes');
  const over = () => p.scrollWidth > p.clientWidth + 1 || h.scrollWidth > h.clientWidth + 1;
  h.classList.remove('shorter', 'barfold');
  if (over()) h.classList.add('shorter');
  if (over()) h.classList.add('barfold');
}

/* The panes you can switch on and off, at the top. A bracket means it's open. */
function drawTabs() {
  $('panes').innerHTML = FIXED.filter(
    (id) => (id !== 'diff' || Tiles.has(S.tree, 'diff')) && (id !== 'code' || S.docs.length),
  )
    .map((id) => {
      const code = id === 'code';
      const on =
        OUT.has(id) || narrow()
          ? !!placed.panes[id]
          : code
            ? Tiles.has(S.tree, 'code') || S.pins.size > 0
            : Tiles.has(S.tree, id);
      const none = code && !S.docs.length;
      const k = keyText('pane_' + id);
      return `<button data-tab="${id}" aria-pressed="${on}"${none ? ' disabled' : ''} title="${none ? w('p_code') + ', ' + w('needFile') : w('why_p_' + id) + (k ? ` (${k})` : '')}">${w('p_' + id)}</button>`;
    })
    .join('');
}

/* One line above the map says what the colours mean right now */
function drawLegend(step) {
  let h;
  const c = S.lit && (S.litName === 'changed' ? changedSet() : null);
  const b = (attr, t) => ` <button ${attr} tabindex="-1">${w(t)}</button>`;
  if (step) h = `<b>${w('lgOutline')}</b> ${w('lgStep')} ${step}`;
  else if (S.pick) {
    const n = near(S.pick);
    const dir = S.pick.endsWith('/');
    h =
      `<b>${esc(base(S.pick) || P.name)}${dir ? '/' : ''}</b> <span class="acc">${w('uses')} ${n.uses.size}</span>  <span class="in">${w('usedBy')} ${n.used.size}</span>` +
      (dir ? '' : b('data-do="open"', 'open')) +
      (Tiles.has(S.tree, 'info') ? '' : b('data-show="info"', 'p_info'));
  } else if (S.lit)
    h = `<b>${w('lgLit')}</b> ${c ? `${num(c.set.size, 'files')}, ${w(c.why)}` : esc(P.git?.log?.find((x) => x.id === S.litName)?.title || (G.d?.h === S.litName ? G.d.title : ''))}`;
  else h = w('lgNone');
  $('legend').innerHTML = h;
}

function drawAll() {
  if (!P) return R.on ? drawPrep() : drawHome();
  drawNew();
  drawBars();
  drawMap();
  look();
  for (const d of S.docs) asDoc(d, () => drawInside(true));
  drawInfo();
  drawCodes();
  drawTitles();
  drawTalk();
  drawGit();
  drawPreview();
  drawDesign();
  drawBlueprint();
}

let noteT;
const say = (t, ms = 1600) => {
  $('note').textContent = t;
  $('note').classList.add('on');
  clearTimeout(noteT);
  noteT = setTimeout(() => $('note').classList.remove('on'), ms);
};
const refOf = (path, x) => '@' + path + (x ? ` (${plainTitle(x).trim()}, ${'line ' + x.line})` : '');

async function copy(path) {
  const x = S.open === path && S.fn != null ? files.get(path).funcs.find((k) => k.id === S.fn) : null;
  const t = refOf(path, x);
  try {
    await navigator.clipboard.writeText(t);
    say(w('copied') + ': ' + t);
  } catch {
    say(w('copyFail') + t, 6000);
  }
}

function showMenu(x, y, id) {
  const dir = id.endsWith('/');
  const shut = dir && closed.has(id.slice(0, -1));
  const items = dir
    ? [[shut ? 'openFolder' : 'closeFolder', () => toggleFolder(id)]]
    : [
        ['open', () => openFile(id)],
        ['attach', () => addRef({ path: id })],
        ['askAbout', () => askAbout({ path: id })],
        ...(G.s?.files ? [['g_fileHistory', () => fileHistory(G.s.prefix + id)]] : []),
        ['copy', () => copy(id)],
        null,
      ];
  items.push(
    [
      'showUsers',
      () => {
        S.only = 'used';
        paint();
      },
    ],
    [
      'showUses',
      () => {
        S.only = 'uses';
        paint();
      },
    ],
    [
      'showBoth',
      () => {
        S.only = null;
        paint();
      },
    ],
  );
  openMenu(x, y, items);
}

function openMenu(x, y, items) {
  const m = $('menu');
  m.innerHTML = items
    .map((t, i) =>
      t
        ? `<button role="menuitem" data-i="${i}"${t[1] ? '' : ' disabled'}>${t[2] ? `<kbd>${t[2]}</kbd>` : ''}${t[3] || w(t[0])}</button>`
        : '<hr>',
    )
    .join('');
  m.hidden = false;
  m.style.left = Math.max(6, Math.min(x, innerWidth - m.offsetWidth - 6)) + 'px';
  m.style.top = Math.min(y, innerHeight - m.offsetHeight - 6) + 'px';
  m.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    hideMenu();
    items[b.dataset.i][1]();
  };
  m.querySelector('button:not(:disabled)').focus({ focusVisible: false });
}

const hideMenu = () => {
  $('menu').hidden = true;
};
let hits = [];
let hitAt = 0;

function showFinder() {
  hideMenu();
  $('finder').hidden = false;
  closeSettings();
  $('q').placeholder = w('findHint');
  $('q').value = '';
  runFind();
  $('q').focus();
}

const hideFinder = () => {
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

const useHit = (i) => {
  const h = hits[i];
  if (h) {
    hideFinder();
    h[3]();
  }
};

// ---------- mouse ----------
const pane = $('mapPane');
const touches = new Map();
let drag = null;
pane.addEventListener('pointerdown', (e) => {
  hideMenu();
  if (e.target.closest('#tools,#legend') || e.button > 1) return;
  touches.set(e.pointerId, e);
  drag = { x: e.clientX, y: e.clientY, vx: S.view.x, vy: S.view.y, moved: false, id: e.pointerId };
});
addEventListener('pointermove', (e) => {
  if (!touches.has(e.pointerId)) return;
  if (touches.size === 2) {
    const [a, b] = [...touches.values()];
    const d0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    touches.set(e.pointerId, e);
    const [c, d] = [...touches.values()];
    const d1 = Math.hypot(c.clientX - d.clientX, c.clientY - d.clientY);
    const r = pane.getBoundingClientRect();
    zoom(d1 / (d0 || 1), (c.clientX + d.clientX) / 2 - r.left, (c.clientY + d.clientY) / 2 - r.top);
    if (drag) drag.moved = true;
    return;
  }
  touches.set(e.pointerId, e);
  if (!drag) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 5) return;
  drag.moved = true;
  pane.classList.add('drag');
  S.auto = false;
  S.view.x = drag.vx + dx;
  S.view.y = drag.vy + dy;
  look();
});
const lift = (e) => {
  touches.delete(e.pointerId);
  if (touches.size) return;
  pane.classList.remove('drag');
  const d = drag;
  setTimeout(() => {
    if (drag === d) drag = null;
  }, 0);
};
addEventListener('pointerup', lift);
addEventListener('pointercancel', lift);
pane.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const r = pane.getBoundingClientRect();
    const how = store.get('wheel', 'auto');
    const pad =
      !e.ctrlKey &&
      (how === 'scroll' ||
        (how === 'auto' && e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 40)));
    if (pad) {
      S.auto = false;
      S.view.x -= e.deltaX;
      S.view.y -= e.deltaY;
      look();
    } else
      zoom(
        Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : e.deltaMode ? 0.05 : 0.0016)),
        e.clientX - r.left,
        e.clientY - r.top,
      );
  },
  { passive: false },
);
pane.addEventListener('click', (e) => {
  if (drag?.moved || e.target.closest('#tools,#legend')) return;
  const b = e.target.closest('[data-id],[data-folder]');
  pane.focus({ preventScroll: true });
  if (!b) {
    if (S.pick || S.lit) {
      S.litName = '';
      select(null);
      drawBars();
    }
    return;
  }
  const id = b.dataset.id || b.dataset.folder;
  if (e.target.closest('[data-fold]')) {
    toggleFolder(id);
    return;
  }
  select(id === '/' ? null : id, true);
});
pane.addEventListener('dblclick', (e) => {
  if (e.target.closest('[data-fold]')) return;
  const b = e.target.closest('[data-id],[data-folder]');
  if (!b) return;
  const id = b.dataset.id || b.dataset.folder;
  id.endsWith('/') ? toggleFolder(id) : openFile(id);
});
pane.addEventListener('contextmenu', (e) => {
  const b = e.target.closest('[data-id],[data-folder]');
  if (!b) return;
  e.preventDefault();
  const id = b.dataset.id || b.dataset.folder;
  if (id === '/') return;
  select(id, true);
  showMenu(e.clientX, e.clientY, id);
});
$('bIn').onclick = () => zoom(1.3);
$('bOut').onclick = () => zoom(1 / 1.3);
$('bFit').onclick = () => fit();
$('bLines').onclick = () => act('lines');
$('bOpenAll').onclick = () => {
  closed.clear();
  keepClosed();
  drawMap();
  fit();
};
$('bTidy').onclick = () => {
  closed = new Set(defaultClosed);
  spots.clear();
  keepClosed();
  drawMap();
  fit();
  drawInfo();
};
$('bFind').onclick = showFinder;

function setLang(l) {
  lang = l;
  store.set('lang', l);
  for (const b of document.querySelectorAll('.codeBody')) b.file = null;
  resetTalk();
  drawAll();
}

$('bSet').onclick = () => openSettings();
$('panes').onclick = (e) => {
  const id = e.target.closest('button')?.dataset.tab;
  if (!id) return;
  if (narrow() || S.full || !Tiles.has(S.tree, id)) showPane(id);
  else closePane(id);
};
$('bChanged').onclick = () => {
  const c = changedSet();
  const off = S.litName === 'changed';
  S.pick = null;
  S.only = null;
  S.lit = off || !c.set.size ? null : c.set;
  S.litName = off ? '' : 'changed';
  showPane('map');
  paint();
  drawInfo();
  drawTitles();
  drawBars();
};
document.addEventListener('click', (e) => {
  if (!e.target.closest('#menu')) hideMenu();
  const t = e.target.closest('button,li');
  if (!t) return;
  const d = t.dataset;
  const from = docOf(t.closest('.pane')?.dataset.pane || '');
  if (from) S.act = from.id;
  if (d.go) {
    showPane('map');
    select(d.go);
  } else if (d.open) openFile(d.open, d.fn != null ? +d.fn : null);
  else if (d.jump) {
    e.stopPropagation();
    openFile(d.jump, d.jfn === '' ? null : +d.jfn, d.jline ? +d.jline : null, !(e.ctrlKey || e.metaKey));
  } else if (d.copy) copy(d.copy);
  else if (d.toggle) toggleFolder(d.toggle);
  else if (d.do) act(d.do);
  else if ('back' in d) goBack();
  else if (d.pin) pinCode(d.pin);
  else if (d.out) popOut(d.out);
  else if (d.full) fullPane(d.full);
  else if (d.shut) closePane(d.shut);
  else if (d.show) showPane(d.show);
  else if (d.commit != null) {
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
  } else if (d.all != null) {
    const f = files.get(S.open);
    S.shown = +d.all ? new Set(f.funcs.map((x) => x.id)) : new Set();
    drawInside(true);
  } else if (d.var) {
    const [o, i] = d.var.split(':');
    const f = files.get(S.open);
    const v = (o === 'g' ? f.globals : f.funcs.find((x) => x.id === +o).vars)[+i];
    S.mark = S.mark === v ? null : v;
    if (o !== 'g') S.fn = +o;
    drawInside(true);
    drawCode();
    toLine(v.l, false);
  } else if (d.fn != null && t.classList.contains('top')) {
    const id = +d.fn;
    S.fn = id;
    S.shown.has(id) ? S.shown.delete(id) : S.shown.add(id);
    drawInside(true);
    drawCode();
    toLine(files.get(S.open).funcs.find((x) => x.id === id).line, false);
  } else if (d.line && t.closest('.inside')) toLine(+d.line);
  else if (t.closest('#hits') && d.i) useHit(+d.i);
});
$('finder').addEventListener('pointerdown', (e) => {
  if (e.target === $('finder')) hideFinder();
});
$('q').addEventListener('input', runFind);
const refilter = (el, at) => {
  S.act = el.closest('.pane').dataset.pane;
  S.q = el.value;
  drawInside(true);
  const n = bodyOf(S.act).querySelector('.fq');
  n.focus();
  n.setSelectionRange(at, at);
};
$('main').addEventListener('input', (e) => {
  if (e.target.matches('.fq') && !e.isComposing) refilter(e.target, e.target.selectionStart);
});
$('main').addEventListener('compositionend', (e) => {
  if (e.target.matches('.fq')) refilter(e.target, e.target.value.length);
});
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

// ---------- panes: tiled, never overlapping ----------
const HOME = {
  file: { by: ['map'], side: 'right', share: 0.5 },
  code: { by: ['info'], side: 'bottom', share: 0.62 },
  info: { by: ['map'], side: 'bottom', share: 0.42 },
  ask: { by: ['map'], side: 'bottom', share: 0.4 },
  map: { by: [], side: 'left' },
  chat: { by: [], side: 'right' },
};
const narrow = () => innerWidth <= 600;
const boxes = () => ({ x: 0, y: 0, w: $('main').clientWidth, h: $('main').clientHeight });
let placed = { panes: {}, bars: [] };
let talkSeen = '';
let gitSeen = '';
let frameSeen = '';
let blueSeen = false;
/* An empty screen isn't kept, so the last real one can be brought back */
const keepPanes = () => {
  if (!S.tree || !P || SOLO) return;
  session.set(here());
  store.set('tiles:' + here(), {
    mode: S.mode,
    tree: S.tree,
    off: [...S.off],
    was: S.was,
    docs: S.docs.map((d) => ({ id: d.id, path: d.path })),
    pins: [...S.pins],
    act: S.act,
    out: [...OUT.keys()],
  });
};

function restorePanes(k) {
  S.docs = (k.docs || [])
    .filter((d) => files.has(d.path) && /^f\d+$/.test(d.id))
    .map((d) => ({ ...d, fn: null, mark: null, shown: new Set(), q: '', top: 0, back: [] }));
  S.pins = new Set(k.pins);
  S.act = S.docs.some((d) => d.id === k.act) ? k.act : (S.docs[0]?.id ?? null);
  S.pick = S.open;
  const names = [...FIXED, ...(k.docs || []).flatMap((d) => [d.id, 'c' + String(d.id).slice(1)])];
  if (!k.tree || !Tiles.valid(k.tree, names)) return;
  Object.assign(S, {
    full: null,
    tree: k.tree,
    off: new Set([...(k.off || []), ...FIXED.filter((id) => id !== 'code' && !Tiles.has(k.tree, id))]),
    was: k.was || {},
  });
  for (const x of k.out || [])
    if (FIXED.includes(x)) S.off.delete(x);
    else if (/^file:/.test(x) && files.has(x.slice(5)) && !S.docs.some((d) => d.path === x.slice(5))) {
      let n = 1;
      while (S.docs.some((d) => d.id === 'f' + n)) n++;
      S.docs.push({
        id: 'f' + n,
        path: x.slice(5),
        fn: null,
        mark: null,
        shown: new Set(),
        q: '',
        top: 0,
        back: [],
      });
      S.act ??= 'f' + n;
    }
  syncPanes();
  S.focus = Tiles.has(S.tree, 'map') ? 'map' : Tiles.leaves(S.tree)[0];
}

/* A project opens without panels, on the page in arrange.js. After a page reload, or when PL0T moved to a new window, it carries on where it was. */
function startPanes() {
  if (SOLO) return soloPanes();
  S.saved = store.get('tiles:' + here(), null);
  if (S.saved?.mode === 'code') S.mode = 'code';
  S.off = new Set(FIXED);
  if (
    S.saved?.tree &&
    (session.get() === here() ||
      (window.WINDOW && session.get() === null) ||
      store.get('openWith', 'choose') === 'last')
  )
    restorePanes(S.saved);
  else syncPanes();
}

/* Which panes should exist right now. Files each have one; Code exists while some open file has no pinned code of its own. */
const wantedPanes = () => [
  ...FIXED.filter((id) => id !== 'code' && !S.off.has(id)),
  ...S.docs.map((d) => d.id),
  ...(!S.off.has('code') && S.docs.some((d) => !S.pins.has(d.id)) ? ['code'] : []),
  ...S.docs.filter((d) => S.pins.has(d.id)).map((d) => 'c' + d.id.slice(1)),
];

function spotFor(id) {
  // where a new pane goes
  const now = Tiles.place(S.tree, boxes()).panes;
  const long = (b) => (b.w > b.h ? 'right' : 'bottom');
  const big = (list) => list.sort((a, b) => now[b].w * now[b].h - now[a].w * now[a].h)[0];
  const was = S.was[id];
  const by = was?.by.flatMap((x) => (x === 'file' ? S.docs.map((d) => d.id) : [x])).filter((x) => now[x]);
  if (by?.length) return { ...was, by };
  if (/^f/.test(id)) {
    const others = Object.keys(now).filter((x) => /^f/.test(x));
    if (!others.length) {
      const at = S.was.file?.by.some((x) => now[x]) ? S.was.file : HOME.file;
      const b = now[at.by[0]];
      if (at !== HOME.file) return at;
      if (b && now.ask && now.ask.x === b.x && now.ask.w === b.w)
        return { by: ['map', 'ask'], side: 'right', share: 0.5 };
      return b
        ? { by: ['map'], side: long(b), share: 0.5 }
        : { by: [big(Object.keys(now))].filter(Boolean), side: 'right', share: 0.5 };
    }
    const roomy = (x) => {
      const b = now[x];
      return b.w > b.h ? b.w >= 640 : b.h >= 420;
    };
    let to = now[S.last] && /^f/.test(S.last) ? S.last : others[others.length - 1];
    if (!roomy(to)) to = big(others);
    if (!roomy(to)) to = big(Object.keys(now));
    return { by: [to], side: long(now[to]), share: 0.5 };
  }
  if (id === 'preview' || id === 'design') {
    const other = id === 'preview' ? 'design' : 'preview';
    const to = now[other] ? other : big(Object.keys(now).filter((x) => x !== 'chat')) || 'chat';
    return { by: [to].filter((x) => now[x]), side: now[to] ? long(now[to]) : 'right', share: 0.55 };
  }
  if (id === 'blueprint') {
    const to = now.map ? 'map' : big(Object.keys(now));
    return {
      by: [to].filter(Boolean),
      side: to && now[to].h >= 620 ? 'bottom' : to ? long(now[to]) : 'right',
      share: 0.62,
    };
  }
  if (id === 'git') {
    const b = now.map;
    const stacked = b && now.ask && now.ask.x === b.x && now.ask.w === b.w;
    if (stacked && b.w >= 640) return { by: ['map', 'ask'], side: 'right', share: 0.52 };
    const to = big(Object.keys(now));
    return { by: [to].filter(Boolean), side: to ? long(now[to]) : 'right', share: 0.5 };
  }
  if (id === 'diff') {
    const c = now.chat;
    const to =
      c && c.h >= 480 && c.w >= 380 ? 'chat' : big(Object.keys(now).filter((x) => x !== 'git')) || 'git';
    return { by: [to], side: now[to] ? (to === 'chat' ? 'bottom' : long(now[to])) : 'right', share: 0.55 };
  }
  if (/^c\d/.test(id)) {
    const f = 'f' + id.slice(1);
    return { by: [f], side: now[f] ? long(now[f]) : 'right', share: 0.5 };
  }
  if (id === 'code') {
    const f = [S.act, ...S.docs.map((d) => d.id)].find((x) => now[x]);
    if (f) return { by: [f], side: long(now[f]), share: 0.5 };
  }
  if (id === 'ask' || id === 'info') {
    const b = now.map;
    if (b && Object.keys(now).length === 1) return { by: ['map'], side: long(b), share: 0.5 };
  }
  return HOME[id];
}

function syncPanes() {
  const want = wantedPanes();
  const turnOf = (id) => (/^c(\d|ode)/.test(id) ? 0 : /^f\d/.test(id) ? 1 : 2); // code goes first, so a file remembers the place both had together
  for (const id of Tiles.leaves(S.tree).sort((a, b) => turnOf(a) - turnOf(b)))
    if (!want.includes(id)) {
      const x = Tiles.remove(S.tree, id);
      S.tree = x.tree;
      if (x.was)
        S.was[/^f\d/.test(id) ? 'file' : id] =
          id === 'code' ? { ...x.was, by: x.was.by.map((y) => (/^f\d/.test(y) ? 'file' : y)) } : x.was;
    }
  for (const id of want)
    if (!Tiles.has(S.tree, id)) {
      let at = spotFor(id);
      if (!at.by.some((x) => Tiles.has(S.tree, x))) at = { by: null, side: at.side, share: 0.45 };
      S.tree = Tiles.insert(S.tree, id, at.by, at.side, at.share);
    }
  for (const el of document.querySelectorAll('.pane'))
    if (/^[fc]\d/.test(el.dataset.pane) && !want.includes(el.dataset.pane)) el.remove();
  for (const id of want)
    if (!bodyOf(id)) {
      const el = document.createElement('section');
      el.className = 'pane';
      el.dataset.pane = id;
      el.innerHTML = `<div class="tbar"></div><div class="body ${id[0] === 'f' ? 'inside' : 'codeBody'}" tabindex="0"></div>`;
      $('bars').before(el);
    }
  if (S.full && !Tiles.has(S.tree, S.full)) S.full = null;
  if (!Tiles.has(S.tree, S.focus))
    S.focus = Tiles.has(S.tree, S.act) ? S.act : Tiles.leaves(S.tree)[0] || 'map';
  onlyHere();
  keepPanes();
  placePanes();
  drawTabs();
}

function pinCode(id) {
  // from the shared Code pane to a pinned one, and back
  if (id === 'code') {
    const d = codeDoc();
    if (!d) return;
    const c = 'c' + d.id.slice(1);
    S.pins.add(d.id);
    S.tree = Tiles.swap(S.tree, 'code', c);
    S.focus = c;
  } else {
    const d = docOf(id);
    S.pins.delete(d.id);
    if (!Tiles.has(S.tree, 'code')) {
      S.tree = Tiles.swap(S.tree, id, 'code');
      S.off.delete('code');
      S.focus = 'code';
    }
  }
  syncPanes();
  drawAll();
  focusPane(S.focus);
}

function markFocus() {
  const many = Object.keys(placed.panes).length > 1;
  for (const el of document.querySelectorAll('.pane'))
    el.classList.toggle('focus', many && el.dataset.pane === S.focus);
}

function placePanes() {
  let tree = S.tree;
  if (narrow()) {
    const l = Tiles.leaves(tree);
    const two = (
      /^(chat|ask|git|diff|preview|design|blueprint)$/.test(S.focus)
        ? [S.focus]
        : S.focus === 'map' || S.focus === 'info' || !S.act
          ? ['map', 'info']
          : [S.act, S.pins.has(S.act) ? 'c' + S.act.slice(1) : 'code']
    ).filter((x) => l.includes(x));
    tree = two.length > 1 ? { dir: 'col', r: 0.56, a: two[0], b: two[1] } : two[0] || l[0] || null;
  }
  if (S.full) tree = S.full;
  placed = Tiles.place(tree, boxes());
  for (const el of document.querySelectorAll('.pane')) {
    if (!el.querySelector(':scope>.corner'))
      el.insertAdjacentHTML('beforeend', '<i class="corner" aria-hidden="true">+</i>'.repeat(4));
    const b = placed.panes[el.dataset.pane];
    el.hidden = !b;
    if (b)
      Object.assign(el.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
  }
  markFocus();
  if ($('bars').children.length !== placed.bars.length)
    $('bars').innerHTML = placed.bars.map(() => '<div></div>').join('');
  placed.bars.forEach((b, i) => {
    const e = $('bars').children[i];
    e.className = 'split ' + b.dir + (e.classList.contains('on') ? ' on' : '');
    e.dataset.i = i;
    Object.assign(e.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
  });
  $('empty').hidden = !!tree;
  document.body.classList.toggle('blankpage', !tree);
  drawStart();
  mapResized();
  const seen = ['chat', 'ask'].filter((x) => placed.panes[x]).join();
  if (seen !== talkSeen) {
    talkSeen = seen;
    if (map) drawTalk();
  }
  const git = ['git', 'diff'].filter((x) => placed.panes[x]).join();
  if (git !== gitSeen) {
    gitSeen = git;
    if (map) drawGit();
  }
  const fr = ['preview', 'design'].filter((x) => placed.panes[x]).join();
  if (fr !== frameSeen) {
    frameSeen = fr;
    if (map) {
      drawPreview();
      drawDesign();
    }
  }
  const bl = !!placed.panes.blueprint;
  if (bl !== blueSeen) {
    blueSeen = bl;
    if (map) drawBlueprint();
  }
}

/* The map keeps fitting its pane until you pan or zoom; after that it keeps its middle in the middle */
let mapBox = null;

/* In a small pane the whole map would be too small to read, so show the part around the open file */
function frameMap() {
  fit();
  const b = S.open && S.view.z < 0.55 && boxOf(S.pick);
  const r = placed.panes.map;
  if (!b || !r) return;
  const z = 0.8;
  S.view = { z, x: r.w / 2 - (b.x + b.w / 2) * z, y: r.h / 2 - 20 - (b.y + b.h / 2) * z };
  look();
}

function mapResized() {
  const b = placed.panes.map;
  if (!b || !map) return;
  const was = mapBox;
  mapBox = b;
  if (was && was.w === b.w && was.h === b.h) return;
  if (S.auto) frameMap();
  else if (was) {
    S.view.x += (b.w - was.w) / 2;
    S.view.y += (b.h - was.h) / 2;
    look();
  }
}

const TEXTY = /^(f\d|c\d|code|chat|ask|info|diff|blueprint)/; // panels with text to copy

function drawTitles() {
  const tb = (attr, icon, word, key) =>
    `<button ${attr} tabindex="-1" title="${w(word)}${keyText(key) ? ` (${keyText(key)})` : ''}" aria-label="${w(word)}">${icon}</button>`;
  for (const el of document.querySelectorAll('.pane')) {
    const id = el.dataset.pane;
    const big = S.full === id;
    const d = id === 'code' ? codeDoc() : docOf(id);
    const k = /^f\d/.test(id) ? 'file' : /^c\d|^code/.test(id) ? 'code' : id;
    const [name, sub] =
      k === 'file'
        ? [base(d.path), dirOf(d.path)]
        : k === 'code'
          ? [w('p_code'), d ? base(d.path) : '']
          : [
              w('p_' + id),
              id === 'info'
                ? S.pick
                  ? base(S.pick)
                  : P.name
                : id === 'git' || id === 'diff'
                  ? gitTitle(id)
                  : id === 'preview' || id === 'design'
                    ? frameTitle(id)
                    : id === 'blueprint'
                      ? blueTitle()
                      : talkTitle(id),
            ];
    el.firstElementChild.innerHTML =
      `<b>${esc(name)}</b><span>${sub ? `<i>${esc(sub)}</i>` : ''}</span>` +
      (TEXTY.test(id) && !(id === 'chat' && !chatNow())
        ? `<button class="cp" data-cp="pane:${id}" tabindex="-1" title="${w('cp_pane')}">${w('cp')}</button>`
        : '') +
      (k === 'code'
        ? `<button data-pin="${id}" tabindex="-1" title="${w('pinWhy')}">${w(id === 'code' ? 'pin' : 'unpin')}</button>`
        : '') +
      (SOLO && id === PANE
        ? tb(`data-shut="${id}"`, '&lt;-', 'w_back', 'close')
        : (SOLO || !bus ? '' : tb(`data-out="${id}"`, '-&gt;', 'w_out', 'popout')) +
          tb(`data-full="${id}"`, big ? 'v' : '^', big ? 'unfull' : 'full', 'full') +
          tb(`data-shut="${id}"`, 'x', k === 'file' ? 'closeFile' : 'closePane', 'close'));
    el.setAttribute('aria-label', name + (sub ? ', ' + sub : ''));
  }
}

/* Going to a file's pane makes it the active file: the map, Details and Code follow it */
function setFocus(id) {
  S.focus = id;
  if (id === 'chat' || id === 'ask') S.into = id;
  const d = docOf(id);
  if (d && d.id !== S.act) {
    S.last = S.act;
    S.act = d.id;
  }
  if (d && (S.pick !== d.path || S.lit)) {
    S.pick = d.path;
    S.lit = null;
    S.only = null;
    S.litName = '';
    paint();
    drawInfo();
    drawBars();
    if (S.auto) frameMap();
    else reveal(d.path);
  }
  if (d) {
    drawCode();
    drawTitles();
    keepPanes();
    follow();
  }
  if (narrow()) {
    placePanes();
    drawTabs();
  }
  markFocus();
}

function focusPane(id) {
  if (!Tiles.has(S.tree, id) || (S.full && S.full !== id)) id = S.full || Tiles.leaves(S.tree)[0];
  if (!id) return;
  setFocus(id);
  const b = bodyOf(id);
  if (b && !b.contains(document.activeElement)) b.focus({ preventScroll: true });
}

function showPane(id) {
  if (WITH[PANE] !== id && elsewhere(id, { do: 'show', pane: id })) return;
  const bare = !S.tree;
  if (S.full && S.full !== id) S.full = null;
  S.off.delete(id);
  syncPanes();
  drawCodes();
  drawTitles();
  if (id === 'code') for (const d of S.docs) asDoc(d, () => drawInside(true));
  focusPane(id);
  if (bare) {
    S.auto = true;
    frameMap();
  }
}

function closePane(id) {
  if (SOLO && id === PANE) return close();
  if (!Tiles.has(S.tree, id)) return;
  if (/^f\d/.test(id)) return closeFile(id);
  if (/^c\d/.test(id)) (S.pins.delete(docOf(id).id), S.off.add('code'));
  else S.off.add(id);
  syncPanes();
  drawCodes();
  drawTitles();
  focusPane(S.focus);
}

function fullPane(id) {
  if (SOLO) return;
  S.full = S.full === id ? null : id;
  placePanes();
  drawTitles();
  focusPane(id);
}

function movePane(id, target, side) {
  S.full = null;
  S.tree = Tiles.move(S.tree, id, target, side);
  keepPanes();
  placePanes();
  drawTitles();
  focusPane(id);
}

new ResizeObserver(() => {
  if (P) placePanes();
}).observe($('main'));
addEventListener('resize', () => {
  if (P && !SOLO) fitBar();
});
document.fonts?.ready.then(() => {
  if (P && !SOLO) fitBar();
});

// dragging a pane by its title (or anywhere in it with Alt held), and dragging the borders
let lifted = null;
const mainAt = (e) => {
  const r = $('main').getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
$('main').addEventListener(
  'pointerdown',
  (e) => {
    if (e.target.closest('#empty')) return; // the sketch has its own
    const el = e.target.closest('.pane');
    const bar = e.target.closest('.split');
    hideMenu();
    if (bar) {
      e.preventDefault();
      const b = placed.bars[bar.dataset.i];
      bar.classList.add('on');
      bar.setPointerCapture(e.pointerId);
      bar.onpointermove = (m) => {
        if (narrow()) return;
        const [x, y] = mainAt(m);
        S.tree = Tiles.setRatio(
          S.tree,
          b.path,
          b.dir === 'row' ? (x - b.box.x) / b.box.w : (y - b.box.y) / b.box.h,
        );
        placePanes();
      };
      bar.onpointerup = bar.onpointercancel = () => {
        bar.onpointermove = null;
        bar.classList.remove('on');
        keepPanes();
      };
      return;
    }
    if (!el) return;
    const onTitle = !!e.target.closest('.tbar');
    const onButton = !!e.target.closest('.tbar button'); // asked first: focusing redraws the titles
    if (el.dataset.pane !== S.focus && !onButton) setFocus(el.dataset.pane);
    if (!(onTitle || e.altKey) || onButton || e.button || narrow()) return;
    e.preventDefault();
    if (e.altKey) e.stopPropagation();
    lifted = { id: el.dataset.pane, el, x: e.clientX, y: e.clientY, on: false, at: null, p: e.pointerId };
  },
  true,
);
addEventListener('pointermove', (e) => {
  if (!lifted || e.pointerId !== lifted.p) return;
  if (!lifted.on && Math.hypot(e.clientX - lifted.x, e.clientY - lifted.y) < 6) return;
  if (!lifted.on) {
    lifted.on = true;
    if (S.full) {
      S.full = null;
      placePanes();
      drawTitles();
    }
    lifted.el.classList.add('lifted');
    document.body.classList.add('dragging');
  }
  const [x, y] = mainAt(e);
  const at = Tiles.dropAt(placed.panes, boxes(), lifted.id, x, y);
  lifted.at = at;
  $('drop').hidden = !at;
  if (at) {
    const b = Tiles.preview(at.target ? placed.panes[at.target] : boxes(), at.side, at.target ? 0.5 : 0.35);
    Object.assign($('drop').style, {
      left: b.x + 'px',
      top: b.y + 'px',
      width: b.w + 'px',
      height: b.h + 'px',
    });
  }
});

function letGo(drop) {
  if (!lifted) return;
  const l = lifted;
  lifted = null;
  l.el.classList.remove('lifted');
  document.body.classList.remove('dragging');
  $('drop').hidden = true;
  if (l.on && drop && l.at) movePane(l.id, l.at.target, l.at.side);
  else if (!l.on) focusPane(l.id);
}

addEventListener('pointerup', () => letGo(true));
addEventListener('pointercancel', () => letGo(false));
$('main').addEventListener('dblclick', (e) => {
  const t = e.target.closest('.tbar');
  if (t && !e.target.closest('button') && !narrow()) fullPane(t.parentElement.dataset.pane);
});

function goPane(dx, dy) {
  const to = Tiles.beside(Tiles.place(S.tree, boxes()).panes, S.focus, dx, dy);
  if (!to) return;
  if (S.full) {
    S.full = to;
    placePanes();
    drawTitles();
  }
  focusPane(to);
}

function shiftPane(dx, dy) {
  if (Tiles.leaves(S.tree).length < 2) return;
  const to = Tiles.beside(Tiles.place(S.tree, boxes()).panes, S.focus, dx, dy);
  movePane(S.focus, to, to ? 'middle' : dx < 0 ? 'left' : dx ? 'right' : dy < 0 ? 'top' : 'bottom');
}

function sizePane(by) {
  S.tree = Tiles.grow(S.tree, S.focus, by);
  keepPanes();
  placePanes();
}

function goFile(n) {
  const d = S.docs[n - 1];
  if (!d) return;
  if (S.full) {
    S.full = d.id;
    placePanes();
    drawTitles();
  }
  focusPane(d.id);
}

// ---------- keyboard: goes by key position, so it works while Hangul typing is on ----------
function act(a) {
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

function step(dx, dy) {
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
