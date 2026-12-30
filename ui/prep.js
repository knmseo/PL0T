'use strict';

/* Prep: think a project through before building it. These projects are apart from the ones in Dev, which can import a finished plan. The plan stays on the left, drawn like a git history: its parts and steps,
   every version it went through, and the notes. On the right is an open space (plane.js) where you ask: a question is a box, its answer a box under it, and from any answer you can go on in as many directions as you like.
   Lines in one region know each other's notes (core/regions.js). */
const R = {
  on: false,
  preps: [],
  id: null,
  tab: 'plan',
  blanks: [],
  region: null,
  at: null,
  next: null,
  plane: null,
  more: new Set(),
  edit: null,
  v: null,
  wide: store.get('prepWide', 380),
  wideB: store.get('prepWideB', Math.round(innerWidth * 0.5)),
};
const prepNow = () => R.preps.find((p) => p.id === R.id) || null;
const prepOfTurn = (id) => R.preps.find((p) => p.turns.some((t) => t.id === id)) || null;
const nameOfTurn = (t) =>
  t.name || t.title || (t.words ? `“${t.words}” ` : '') + t.text.replace(/\s+/g, ' ').slice(0, 60);
const prepDo = (what, body = {}) =>
  api('prep', { ...body, do: what }).catch((e) => {
    say(e.message, 5000);
    return {};
  });
/* Blank boxes with something typed in them wait here until you come back */
const blankKey = (b) => 'prep:' + b.id;
const typed = (b) => (T.draft[blankKey(b)] || '').trim() || b.sent;
const keepPrep = () => {
  clearTimeout(R.later);
  if (!SOLO && R.id)
    store.set('prep:' + R.id, {
      tab: R.tab,
      blanks: R.blanks.filter(typed).map(({ sent, ...b }) => ({ ...b, text: T.draft[blankKey(b)] || sent })),
    });
};
const stepCount = (plan) => plan.parts.reduce((n, p) => n + p.steps.length, 0);

// ---------- opening one ----------
/* Which Prep project this window shows, so a reload comes back to it */
const pageSession = {
  get: () => {
    try {
      return sessionStorage.getItem('prep');
    } catch {
      return null;
    }
  },
  set: (v) => {
    try {
      v ? sessionStorage.setItem('prep', v) : sessionStorage.removeItem('prep');
    } catch {
      /* not kept */
    }
  },
};
const prepTitle = (p) => p?.title || w('r_untitled');

async function loadPreps() {
  try {
    R.preps = (await (await fetch('api/prep' + location.search)).json()).preps || [];
  } catch {
    /* keep what there is */
  }
}

function openPrep(id) {
  if (!SOLO && OUT.size && R.id !== id) {
    for (const k of OUT.keys()) post({ to: k, do: 'close' });
    OUT.clear();
  } // windows of the one you leave
  const k = store.get('prep:' + id, {});
  if (R.on && R.id !== id) keepPrep();
  Object.assign(R, {
    on: true,
    id,
    edit: null,
    v: null,
    next: null,
    at: null,
    blanks: (k.blanks || []).map(({ text, ...b }) => {
      T.draft[blankKey(b)] ??= text;
      return b;
    }),
    tab: k.tab || 'plan',
    plane: null,
  });
  pageSession.set(id);
  hideMenu();
  $('home').hidden = true;
  document.body.classList.remove('nohome');
  document.body.classList.add('prepping');
  $('prep').hidden = false;
  $('prep').innerHTML = '';
  document.activeElement?.blur?.();
  drawPrep();
  firstAsk();
  takeLate();
}

async function newPrep() {
  const v = await askFor(
    w('r_new'),
    [{ label: w('h_name'), hint: w('optional'), free: true }],
    w('h_makeit'),
  );
  if (!v) return;
  const r = await prepDo('make', { title: v[0] });
  if (!r.prep) return;
  await loadPreps();
  openPrep(r.prep);
}

function prepBar() {
  const p = prepNow();
  for (const e of document.querySelectorAll('[data-w]')) e.textContent = w(e.dataset.w);
  $('name').textContent = document.title = prepTitle(p);
  if (PREP) document.title = `${PREP.part === 'plan' ? w('plan1') : w('r_space')} - ${prepTitle(p)}`;
  $('branch').textContent = '';
  document.documentElement.lang = lang;
  drawNew();
}

// ---------- the plan, on the left ----------
function planTree(p) {
  const e = R.edit;
  if (!p.plan.parts.length) return planWarn(p) + `<p class="dim r_none">${w('r_noplan')}</p>`;
  return `${planWarn(p)}${p.plan.goal && p.plan.goal !== p.title ? `<p class="r_goal">${esc(p.plan.goal)}</p>` : ''}<ol class="gplan">${p.plan.parts.map((x, i) => `<li class="gpart"><span class="node">*</span><div class="gline"><input class="bare" data-part="${x.id}" value="${esc(x.title)}" aria-label="${w('r_part')} ${i + 1}"></div></li>${x.steps.map((s) => stepNode(p, s, e?.id === s.id)).join('')}<li class="gadd"><button data-r="addstep" data-id="${x.id}">+ ${w('step')}</button></li>`).join('')}</ol><div class="acts"><button data-r="addpart">+ ${w('r_part')}</button></div>`;
}

function stepNode(p, s, edit) {
  const open = R.more.has(s.id);
  return `<li class="gstep${open ? ' open' : ''}"><span class="node">o</span><button class="gline" data-r="step" data-id="${s.id}" aria-expanded="${open}">${esc(s.title)}${!open && stepFlags(p.flags, s).length ? ' <span class="warn">!</span>' : ''}</button>${
    !open
      ? ''
      : edit
        ? `<form class="gform" data-rform="step"><label>${w('r_title')}<input type="text" name="title" value="${esc(s.title)}"></label><label>${w('r_detail')}<textarea name="detail" rows="5">${esc(s.detail)}</textarea></label><label>${w('doneWhen')}<input type="text" name="check" value="${esc(s.check)}"></label>${s.blocks?.length ? '' : `<label>${w('r_files')}<input type="text" name="files" value="${esc(s.files.join(', '))}"></label>`}<div class="acts"><button class="main">${w('r_save')}</button><button type="button" data-r="noedit">${w('cancel')}</button></div></form>`
        : `<div class="gmore">${s.detail ? `<div class="md">${md(s.detail)}</div>` : ''}${s.check ? `<p><span class="lab">${w('doneWhen')}</span><br>${esc(s.check)}</p>` : ''}${actionList(p.plan, s, p.flags)}${(s.blocks?.length ? s.touch || [] : s.files).length ? `<div class="chips">${(s.blocks?.length ? s.touch : s.files).map((f) => fileChip(f)).join('')}</div>` : ''}<div class="acts"><button data-r="about" data-id="${s.id}">${w('r_about')}</button><button data-r="edit" data-id="${s.id}">${w('y_edit')}</button><button data-r="up" data-id="${s.id}" aria-label="${w('r_up')}" title="${w('r_up')}">^</button><button data-r="down" data-id="${s.id}" aria-label="${w('r_down')}" title="${w('r_down')}">v</button><button data-r="cut" data-id="${s.id}">${w('remove')}</button></div></div>`
  }</li>`;
}

/* Newest first, like git log. Opening one shows what it changed and lets you go back to it. */
const planLog = (p) =>
  p.log.length
    ? `<ol class="gplan glog">${[...p.log]
        .reverse()
        .map((v, i) => {
          const open = R.v === v.v;
          return `<li class="gstep${open ? ' open' : ''}"><span class="node">*</span><button class="gline" data-r="version" data-v="${v.v}" aria-expanded="${open}"><span class="hi">${esc(v.message)}</span><br><span class="dim">v${v.v}, ${v.by === 'you' ? w('you') : AI[v.by] || 'Claude'}, ${ago(v.at)}</span></button>${open ? `<div class="gmore">${v.diff.map((d) => `<div class="gd ${{ '+': 'add', '-': 'del', '~': 'mod' }[d.k]}"><b>${d.k}</b><span>${diffText(d)}</span></div>`).join('')}<div class="acts">${p.turns.some((t) => t.id === v.turn) ? `<button data-r="goturn" data-id="${v.turn}">${w('r_goturn')}</button>` : ''}${i ? `<button data-r="back" data-v="${v.v}">${w('r_back')}</button>` : ''}</div></div>` : ''}</li>`;
        })
        .join('')}</ol>`
    : `<p class="dim r_none">${w('r_nolog')}</p>`;
/* What is known, by who knows it: everyone, a region and its lines, or only the line itself. A region's part is the same as its file. */
const NOTEKIND = { decision: 'nk_decided', rejected: 'nk_rejected', open: 'nk_open', fact: 'nk_found' };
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
const rootsOf = (p, rid) =>
  p.turns.filter((t) => !t.from && (rid ? t.region === rid : !p.regions.some((r) => r.id === t.region)));
const notesOf = (p, t) => p.notes.filter((n) => n.line === t.id);
const forAll = (p) => p.notes.filter((n) => !n.line && !n.region);

function noteList(p) {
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

const notesText = (p) => {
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

// ---------- the open space, on the right ----------
const wordsHtml = (x) => (x ? `<blockquote class="quoted">${esc(x)}</blockquote>` : '');

/* Every question and answer as boxes, then the blank ones you're typing in */
function prepBoxes(p) {
  const out = [];
  const dots = `<button class="x2" data-r="boxmenu" aria-label="${w('r_more')}" title="${w('r_more')}">...</button>`;
  for (const t of p.turns) {
    const v = t.v && p.log.find((x) => x.v === t.v);
    const n = (t.notes || []).filter((id) => p.notes.some((x) => x.id === id)).length;
    const done = p.turns.some((x) => x.from === t.id && x.reply);
    const title = t.title || (t.running ? '' : t.from ? '' : t.text.replace(/\s+/g, ' ').slice(0, 60));
    out.push({
      id: 'q' + t.id,
      up: t.from ? 'a' + t.from : null,
      side: 'beside',
      at: t.pos || null,
      area: t.from ? null : t.region || null,
      also: p.links.filter((l) => l.to === t.id).map((l) => 'a' + l.from),
      cls: 'q',
      head: `<b>${w('you')}</b><span class="dim">${ago(t.at)}</span><span class="gap"></span>${dots}`,
      body: `${wordsHtml(t.words)}<div class="asked">${esc(t.text).replace(/\n/g, '<br>')}</div>`,
      far: esc(t.text.replace(/\s+/g, ' ').slice(0, 120)),
    });
    out.push({
      id: 'a' + t.id,
      up: 'q' + t.id,
      side: 'under',
      at: t.apos || null,
      grab: !t.running && !!t.full,
      cls: `a${t.running ? ' busy' : ''}`,
      head: `<b>${esc(title || AI[t.engine] || 'Claude')}</b><span class="dim">${title ? (AI[t.engine] || 'Claude') + (t.took ? ', ' : '') : ''}${t.took ? Math.max(1, Math.round(t.took / 1000)) + 's' : ''}</span>${tokensHtml(t.tokens)}<span class="gap"></span>${t.full ? cpBtn('turn:' + t.id, 'x2') : ''}${dots}`,
      body: t.running
        ? doing(t.doing, t.at, t.id)
        : `${t.full ? `<div class="md">${md(t.full)}</div>` : ''}${t.error ? trouble(t, `<button data-r="again" data-id="${t.id}">${w('again')}</button>`) : ''}`,
      foot: t.running
        ? ''
        : `${t.odd ? `<p class="warn">! ${num(t.odd, 'pf_odd')}</p>` : ''}${v || n ? `<div class="kept">${v ? `<button data-r="see" data-v="${v.v}"><b>v${v.v}</b> ${esc(v.message)}</button>` : ''}${n ? `<button data-r="seenotes">+ ${num(n, 'r_notesN')}</button>` : ''}</div>` : ''}${t.report?.asks.length ? asksBox(t, !done) : ''}`,
      far: `${t.title ? `<b>${esc(t.title)}</b>` : ''}${t.error ? `<span class="warn">! ${esc(w('err_' + t.error, t.engine || 'claude'))}</span>` : t.running ? w('pl_working') : esc((t.gist || t.full || '').replace(/[#*`]/g, '').slice(0, 260))}`,
    });
  }
  for (const b of R.blanks)
    out.push(
      b.sent
        ? {
            id: 'q' + b.id,
            up: b.from ? 'a' + b.from : null,
            side: 'beside',
            at: b.at,
            area: b.region || null,
            also: b.links,
            cls: 'q',
            head: `<b>${w('you')}</b>`,
            body: `${wordsHtml(b.words)}<div class="asked">${esc(b.sent).replace(/\n/g, '<br>')}</div>`,
          }
        : {
            id: 'q' + b.id,
            up: b.from ? 'a' + b.from : null,
            side: 'beside',
            at: b.at,
            area: b.region || null,
            also: b.links,
            fresh: true,
            cls: 'q pnew',
            body:
              wordsHtml(b.words) +
              composer(blankKey(b), w(b.from ? 'r_goon' : 'r_hint'), w('r_send'), '', ''),
          },
    );
  return out;
}

/* Each region with its name, how many lines share it and how much they know */
const prepAreas = (p) =>
  p.regions.map((x) => {
    const l = rootsOf(p, x.id);
    const ids = new Set(l.map((t) => t.id));
    const n = p.notes.filter((k) => k.region === x.id || ids.has(k.line)).length;
    return {
      id: x.id,
      at: x.pos || null,
      w: x.size?.[0] || 0,
      h: x.size?.[1] || 0,
      keep: { name: x.name },
      head: `<input class="bare hi" data-region="${x.id}" value="${esc(x.name)}" size="${Math.max(
        8,
        Math.min(
          44,
          [...x.name].reduce((k, ch) => k + (ch > '\u1100' ? 2 : 1), 1),
        ),
      )}" aria-label="${w('rg_name')}"><span class="dim">${num(l.length, 'rg_linesN')}</span><button data-r="regionnotes" data-id="${x.id}" title="${w('rg_know')}">${num(n, 'r_notesN')}</button><button class="x2" data-r="regionmenu" data-id="${x.id}" aria-label="${w('r_more')}" title="${w('r_more')}">...</button>`,
    };
  });
const newKey = () => Math.random().toString(36).slice(2, 12).padEnd(8, '0');

function spaceTools(p) {
  const on = p.turns.filter((t) => !t.from);
  const out1 = !bus
    ? ''
    : SOLO
      ? `<button class="x2" data-r="comeback" aria-label="${w('w_back')}" title="${w('w_back')}">&lt;-</button>`
      : OUT.has(prepWhat('plan'))
        ? ''
        : `<button class="x2" data-r="popout" data-id="space" aria-label="${w('w_out')}" title="${w('w_out')}">-&gt;</button>`;
  return `${OUT.has(prepWhat('plan')) ? `<button data-r="showplan" title="${w('w_elsewhere')}">${w('plan1')} -&gt;</button>` : ''}<button data-r="newask" class="hi">+ ${w('r_newask')}</button><button data-r="newregion" aria-pressed="${!!R.plane?.sketching}" title="${w('rg_why')}">+ ${w('rg_one')}</button><button data-r="zout" aria-label="${w('c_zoomOut')}" title="${w('c_zoomOut')}">-</button><button data-r="zin" aria-label="${w('c_zoomIn')}" title="${w('c_zoomIn')}">+</button><button data-r="fit">${w('fit')}</button>${on.length > 1 ? `<button data-r="lines">${w('r_lines')} ${on.length} v</button>` : ''}${p.turns.some((t) => t.apos || (t.from && t.pos)) || p.regions.length > 1 ? `<button data-r="tidy" title="${w('r_tidyWhy')}">${w('tidy')}</button>` : ''}<span class="gap"></span>${out1}`;
}

/* What the space tells us */
const prepSpace = () => ({
  put,
  words: {
    get more() {
      return w('r_all');
    },
    get less() {
      return w('r_less');
    },
    get ask() {
      return w('r_about');
    },
  },
  wheel: () => store.get('wheel', 'auto'),
  kept: (k) => store.get('prepat:' + k),
  keep: (x) => {
    if (R.plane?.key) store.set('prepat:' + R.plane.key, x);
  },
  pick: (id) => {
    R.at = id;
  },
  ask({ from, at, words, area, soft }) {
    const up = from ? from.slice(1) : null;
    const same = !words && up && R.blanks.find((b) => b.from === up && !b.words && !b.sent);
    if (same) return focusBlank(same); // you were already typing beside this answer
    const b = { id: newKey(), from: up, at, ...(words ? { words } : {}), ...(area ? { region: area } : {}) };
    R.blanks = [...R.blanks.filter(typed), b];
    drawPrep();
    focusBlank(b, soft);
  },
  leave(id) {
    if (!$('menu').hidden) {
      hideMenu();
      return true;
    }
    const l = R.blanks.filter((b) => typed(b) || 'q' + b.id === id);
    if (l.length === R.blanks.length) return false;
    R.blanks = l;
    drawPrep();
    return true;
  },
  moved({ spots = {}, into = {}, areas = {} }, quiet) {
    const p = prepNow();
    const mine = {};
    const to = {};
    const regions = {};
    const blank = (k) => R.blanks.find((x) => 'q' + x.id === k);
    const turn = (k) => p.turns.find((x) => x.id === k.slice(1));
    for (const [k, a] of Object.entries(areas)) {
      let x = p.regions.find((y) => y.id === k);
      if (!a) {
        p.regions = p.regions.filter((y) => y !== x);
        regions[k] = null;
        continue;
      }
      if (!x)
        p.regions.push(
          (x = { id: k, name: a.name || `${w('rg_one')} ${p.regions.length + 1}`, pos: null, size: [0, 0] }),
        );
      if ('at' in a) x.pos = a.at;
      if (a.size) x.size = a.size;
      regions[k] = { ...('at' in a ? { pos: a.at } : {}), ...(a.size ? { size: a.size } : {}), name: x.name };
    }
    for (const [k, v] of Object.entries(into)) {
      const b = blank(k);
      const t = !b && turn(k);
      if (b || t) {
        if (v) (b || t).region = v;
        else delete (b || t).region;
      }
      if (t) to[t.id] = v;
    }
    for (const [k, v] of Object.entries(spots)) {
      const b = blank(k);
      const t = !b && turn(k);
      if (b) {
        if (v) b.at = v;
      } else if (t) {
        mine[k] = v;
        const what = k[0] === 'a' ? 'apos' : 'pos';
        if (v) t[what] = v;
        else delete t[what];
      }
    }
    if ([mine, to, regions].some((x) => Object.keys(x).length))
      prepDo('place', { prep: p.id, spots: mine, into: to, regions });
    if (!quiet) {
      keepPrep();
      drawPrep();
    }
  },
  /* A line from an answer to a box of another line: from there on, that line knows this answer */
  link(from, to) {
    const p = prepNow();
    const b = R.blanks.find((x) => 'q' + x.id === to);
    if (b) {
      b.links = [...new Set([...(b.links || []), from])];
      keepPrep();
      drawPrep();
      focusBlank(b);
    } else prepDo('link', { prep: p.id, from: from.slice(1), to: to.slice(1) });
    say(w('rg_linked'), 3500);
  },
  area(id) {
    if (R.region === id) return;
    R.region = id;
    if (R.tab === 'notes') {
      drawPrep();
      if (id) $('prepPlan').querySelector(`[data-rgsec="${id}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  },
  sketch(on) {
    drawPrep();
    if (on) say(w('rg_draw'), 4000);
  },
  newArea(pick, rect) {
    const id = newKey();
    const pl = R.plane;
    if (rect) pl.addArea(id, rect);
    else if (pick && pl.zoneOf(pick)) return pl.chooseArea(pl.zoneOf(pick));
    else pl.areaAround(id, pick);
    pl.chooseArea(id);
    const f = $('prep').querySelector(`.pah [data-region="${id}"]`);
    f?.focus({ preventScroll: true });
    f?.select();
  },
  async dropArea(id) {
    const x = prepNow().regions.find((y) => y.id === id);
    if (x && (await sure(`${w('rg_dropSure')} ${x.name}`, w('remove')))) {
      R.region = null;
      R.plane.dropArea(id);
    }
  },
  areaMenu(id, x, y) {
    const pl = R.plane;
    openMenu(x, y, [
      ['rg_ask', () => pl.ask({ area: id }), 'N'],
      ['rg_know', () => regionNotes(id)],
      [
        'rg_rename',
        () => {
          const f = $('prep').querySelector(`.pah [data-region="${id}"]`);
          f?.focus({ preventScroll: true });
          f?.select();
        },
      ],
      null,
      ['rg_drop', () => pl.on.dropArea(id), 'Del'],
    ]);
  },
  async drop(id) {
    const b = R.blanks.find((x) => 'q' + x.id === id);
    const p = prepNow();
    if (b) {
      if (typed(b) && !(await sure(w('r_dropBlank'), w('remove')))) return;
      return dropBlank(b);
    }
    const t = p.turns.find((x) => x.id === id.slice(1));
    if (!t) return;
    const all = new Set([t.id]);
    for (let n = 0; n !== all.size;) {
      n = all.size;
      for (const x of p.turns) if (all.has(x.from)) all.add(x.id);
    }
    if (
      await sure(
        all.size > 1 ? `${w('r_cutMany')} ${num(all.size - 1, 'r_after')}` : w('r_cutOne'),
        w('remove'),
      )
    ) {
      prepDo('cut', { prep: p.id, turn: t.id });
      R.plane.pane.focus({ preventScroll: true });
    }
  },
  menu(id, x, y) {
    const p = prepNow();
    const t = p.turns.find((k) => k.id === id.slice(1));
    const pl = R.plane;
    const from = pl.source(id);
    const root = pl.rootOf(id);
    const zone = pl.zoneOf(id);
    const links = p.links.filter((l) => l.to === t?.id);
    const long = pl.el.get(id)?.matches('.cut,.open');
    if (!t) return openMenu(x, y, [['remove', () => pl.on.drop(id), 'Del']]);
    openMenu(x, y, [
      ['r_beside', from ? () => pl.ask({ from }) : null, 'Enter'],
      ...(long ? [[pl.open.has(id) ? 'r_less' : 'r_all', () => pl.more(id), 'Space']] : []),
      ['r_copy', () => copyOut(id[0] === 'a' ? turnText(t) : t.text)],
      ...((id[0] === 'a' ? t.apos : t.from && t.pos)
        ? [['r_usual', () => pl.remember({ spots: { [id]: null } })]]
        : []),
      zone
        ? ['rg_out', () => pl.shift(root, 0, 0, false, null)]
        : ['rg_around', () => pl.on.newArea(root), 'G'],
      ...links.map((l) => [
        '',
        () => prepDo('link', { prep: p.id, from: l.from, to: l.to, off: true }),
        '',
        `${w('rg_unlink')} ${esc(nameOfTurn(p.turns.find((k) => k.id === l.from)))}`,
      ]),
      null,
      ['remove', () => pl.on.drop(id), 'Del'],
    ]);
  },
});
const regionNotes = (id) => {
  R.region = id;
  const m = { do: 'prepsee', tab: 'notes', region: id };
  if (!elsewhere(prepWhat('plan'), m)) HEAR.prepsee(m);
};
const focusBlank = (b, soft) => {
  R.plane.lay();
  const f = $('prep').querySelector(`[data-keep="${blankKey(b)}"]`);
  f?.focus({ preventScroll: true });
  const go = () => {
    if (R.blanks.includes(b)) R.plane.show('q' + b.id, 60);
  };
  soft ? setTimeout(go, 320) : go();
};
const dropBlank = (b) => {
  R.blanks = R.blanks.filter((x) => x !== b);
  delete T.draft[blankKey(b)];
  keepPrep();
  drawPrep();
  R.plane?.pane.focus({ preventScroll: true });
};

/* Opening an empty project: a blank box waits in the middle. Otherwise the keys go to the space. */
function firstAsk() {
  const p = prepNow();
  if (!p || PREP?.part === 'plan') return;
  if (!p.turns.length && !R.blanks.length && !narrow()) R.plane?.ask();
  else focusSpace();
}

const focusSpace = () => {
  const b = R.blanks.findLast((x) => !x.sent);
  if (b && $('prep').querySelector(`[data-keep="${blankKey(b)}"]`)) focusBlank(b);
  else R.plane?.pane.focus({ preventScroll: true });
};

function drawSpace(el, p) {
  R.blanks = R.blanks.filter(
    (b) => !p.turns.some((t) => t.id === b.id) && (!b.from || p.turns.some((t) => t.id === b.from)),
  );
  const [box, none, tools] = el.children;
  if (!R.plane || R.plane.host !== box) R.plane = new Plane(box, prepSpace());
  put(
    none,
    p.turns.length
      ? ''
      : `<div class="blank">${smallLogo()}<p class="hi">${w('r_blank')}</p><ul class="how">${[1, 2, 3, 4].map((k) => `<li>${w('r_how' + k)}</li>`).join('')}</ul></div>`,
  );
  put(tools, spaceTools(p));
  const last = [...p.turns].sort((a, b) => b.at - a.at)[0];
  R.plane.draw(prepBoxes(p), { key: p.id, areas: prepAreas(p), start: last && 'q' + last.id });
  if (R.next && R.plane.box.has(R.next)) {
    const id = R.next;
    R.next = null;
    R.plane.choose(id);
    R.plane.show('q' + id.slice(1), 320);
  }
}

const addTo = (p) => {
  const x = p.regions.find((y) => y.id === R.region);
  return x ? `${w('rg_addto')} ${x.name}` : w('r_addnote');
};

function drawPrep() {
  if (!R.on) return;
  prepBar();
  const p = prepNow();
  const el = $('prep');
  el.style.setProperty('--side', (R.tab === 'blue' ? R.wideB : R.wide) + 'px');
  el.classList.toggle('blue', R.tab === 'blue');
  if (!el.firstChild) {
    el.innerHTML =
      '<aside id="prepPlan" aria-label="Plan"><div class="r1"></div><div class="scroll" tabindex="-1"></div><div class="r3"></div><div class="bpbox" hidden></div></aside><div id="prepBar"></div><section id="prepSpace"><div class="pbox"></div><div class="pnone"></div><div class="ptools"></div></section>';
  }
  const [a, sc, d, bb] = $('prepPlan').children;
  if (!p) return;
  const v = p.log.at(-1)?.v || 0;
  const planOut = OUT.has(prepWhat('plan'));
  const spaceOut = OUT.has(prepWhat('space'));
  const out = (part, cls = '') =>
    !bus
      ? ''
      : SOLO
        ? `<button class="x2${cls}" data-r="comeback" aria-label="${w('w_back')}" title="${w('w_back')}">&lt;-</button>`
        : `<button class="x2${cls}" data-r="popout" data-id="${part}" aria-label="${w('w_out')}" title="${w('w_out')}">-&gt;</button>`;
  el.classList.toggle('noplan', planOut || (!!PREP && PREP.part !== 'plan'));
  el.classList.toggle('nospace', spaceOut || PREP?.part === 'plan');
  put(
    a,
    `<div class="chead"><h1>${esc(prepTitle(p))}</h1><span class="gap"></span>${p.plan.parts.length || p.notes.length ? cpBtn('prepplan') : ''}<button data-r="menu" aria-label="${w('r_more')}" title="${w('r_more')}">...</button>${spaceOut ? `<button data-r="showspace" title="${w('w_elsewhere')}">${w('r_space')} -&gt;</button>` : out('plan')}</div><div class="seg" role="group">${[
      ['plan', w('plan1')],
      ['blue', w('p_blueprint')],
      ['log', `${w('r_history')} ${p.log.length || ''}`],
      ['notes', `${w('r_notes')} ${p.notes.length || ''}`],
    ]
      .map(([k, t]) => `<button data-rtab="${k}" aria-pressed="${R.tab === k}">${t.trim()}</button>`)
      .join('')}</div>`,
  );
  const blue = R.tab === 'blue';
  bb.hidden = !blue;
  sc.hidden = d.hidden = blue;
  if (blue) drawPrepBlue(bb, p);
  if (!blue && !(sc.contains(document.activeElement) && document.activeElement.matches('input,textarea'))) {
    const at = sc.dataset.of === p.id + R.tab ? sc.scrollTop : 0;
    put(sc, R.tab === 'log' ? planLog(p) : R.tab === 'notes' ? noteList(p) : planTree(p));
    sc.scrollTop = at;
    sc.dataset.of = p.id + R.tab;
  }
  if (!blue)
    put(
      d,
      R.tab === 'notes'
        ? `<form data-rform="note" class="r"><input type="text" name="text" data-keep="note:${p.id}" placeholder="${esc(addTo(p))}" aria-label="${esc(addTo(p))}"><button>${w('r_add')}</button></form>`
        : p.plan.parts.length
          ? `<div class="r"><span class="dim">v${v}, ${num(stepCount(p.plan), 'stepsN')}</span><span class="dim">${w('r_import')}</span></div>`
          : '',
    );
  if (!el.classList.contains('nospace')) drawSpace($('prepSpace'), p);
}

// ---------- saying something ----------
/* what: { from, words, pos, key, reply }. True when it's on its way. */
async function prepSay(p, text, what = {}) {
  text = text.trim();
  if (!p || !text) return false;
  if (what.from && p.turns.find((t) => t.id === what.from)?.running) {
    say(w('busy'));
    return false;
  }
  const key = what.key || newKey();
  if (R.id === p.id) R.next = 'a' + key;
  const r = await prepDo('say', { prep: p.id, ...what, key, text, options: agentOptions() });
  const ok = !!(r.started || r.turn || r.gone);
  if (r.trouble) say(w('pf_' + r.trouble), 6000);
  else if (r.busy) say(w('busy'));
  if (!ok && R.next === 'a' + key) R.next = null;
  return ok;
}

/* Picked answers go on from the answer that asked */
const prepReply = (id, text) => {
  const p = prepOfTurn(id);
  return prepSay(p, text, {
    from: id,
    reply: true,
    ...(R.id === p?.id && R.plane?.box.has('a' + id) ? { pos: R.plane.freeSpot('a' + id) } : {}),
  });
};
const prepEdit = (change) => {
  const p = prepNow();
  const plan = structuredClone(p.plan);
  if (change(plan) === false) return;
  p.plan = plan;
  prepDo('edit', { prep: p.id, plan });
  drawPrep();
};

/* Puts words in the box you're typing in, or in a new one, in whichever window the space is */
function prepAsk(text) {
  if (PREP?.part === 'plan') return void elsewhere('main', { do: 'prepask', text });
  if (!SOLO && elsewhere(prepWhat('space'), { do: 'prepask', text })) return;
  if (!R.blanks.some((x) => !x.sent)) R.plane?.ask();
  const b = R.blanks.findLast((x) => !x.sent);
  const k = b && blankKey(b);
  const f = b && $('prep').querySelector(`[data-keep="${k}"]`);
  if (!f) return;
  if (text) {
    f.value = T.draft[k] = [typed(b), text].filter(Boolean).join('\n');
    tall(f);
    keepPrep();
  }
  focusBlank(b);
  f.setSelectionRange(f.value.length, f.value.length);
}

function seeTurn(id) {
  if (PREP?.part === 'plan') return void elsewhere('main', { do: 'prepturn', id });
  if (!SOLO && elsewhere(prepWhat('space'), { do: 'prepturn', id })) return;
  R.plane?.choose('a' + id);
  R.plane?.show('a' + id);
}

const findStep = (plan, id) => {
  for (const x of plan.parts) {
    const i = x.steps.findIndex((s) => s.id === id);
    if (i >= 0) return [x, i];
  }
  return [];
};

// ---------- taking a plan into Dev ----------
async function pickParts(p) {
  if (p.plan.parts.length < 2) return [];
  const v = await askFor(
    w('r_which'),
    p.plan.parts.map((x) => ({
      check: true,
      on: true,
      label: `${x.title} (${num(x.steps.length, 'stepsN')})`,
    })),
    w('import'),
  );
  return v && p.plan.parts.filter((_, i) => v[i]).map((x) => x.id);
}

async function takePlan(prep, parts, chat = null) {
  const r = await prepDo('take', { prep, parts, chat });
  if (r.busy) return say(w('busy'));
  if (r.trouble) return say(w('pf_' + r.trouble), 6000);
  if (!r.chat) return say(w('r_nothing'));
  if (!T.chats.some((c) => c.id === r.chat)) await new Promise((ok) => setTimeout(ok, 120));
  pickChat(r.chat);
  T.steps = true;
  S.mode = 'plan';
  if (!S.tree) useLayout({ dir: 'row', r: 0.5, a: 'map', b: 'chat' });
  else showPane('chat');
  keepPanes();
  drawTalk();
}

async function importPlan(id) {
  const p = R.preps.find((x) => x.id === id);
  const parts = await pickParts(p);
  if (!parts || (p.plan.parts.length > 1 && !parts.length)) return;
  takePlan(id, parts);
}

// ---------- clicks, typing and keys ----------
$('prep').addEventListener('click', async (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  const p = prepNow();
  if (d.rtab) {
    R.tab = d.rtab;
    R.edit = null;
    keepPrep();
    drawPrep();
  } else if (d.pick) {
    const [id, i, j] = d.pick.split(':');
    const x = turnOf2(id);
    const a = x.report.asks[i];
    if (x.report.asks.length > 1) {
      const k = (T.picks[id] ||= {});
      if (k[i] === +j) delete k[i];
      else k[i] = +j;
      drawPrep();
    } else if (await prepReply(id, pickText(x, i, j))) dropAnswers(x);
  } else if (d.answers) sendAnswers(turnOf2(d.answers));
  else if (d.stop) prepDo('stop', { id: d.stop });
  else if ('accounts' in d) openSettings('accounts');
  else if (d.r) {
    if (/^(menu|lines|boxmenu|regionmenu|notekind)$/.test(d.r)) e.stopPropagation();
    prepClick(d.r, d, p, t);
  } // a click that gets further closes the menu it opened
});

async function prepClick(what, d, p, t) {
  const pl = R.plane;
  if (what === 'newask') return pl.ask();
  if (what === 'zin' || what === 'zout') return pl.zoom(what === 'zin' ? 1.25 : 0.8);
  if (what === 'fit') return pl.fit();
  if (what === 'tidy') return pl.tidy();
  if (what === 'newregion') return pl.sketch();
  if (what === 'regionnotes') return regionNotes(d.id);
  if (what === 'regionmenu') {
    const b = t.getBoundingClientRect();
    pl.chooseArea(d.id);
    return pl.on.areaMenu(d.id, b.left, b.bottom + 4);
  }
  if (what === 'toregion' || what === 'toline') {
    const see = { do: 'prepbox', id: what === 'toline' ? 'q' + d.id : d.id };
    return elsewhere(PREP?.part === 'plan' ? 'main' : prepWhat('space'), see) ? undefined : HEAR.prepbox(see);
  }
  if (what === 'notekind') {
    const b = t.getBoundingClientRect();
    return openMenu(
      b.left,
      b.bottom + 4,
      Object.entries(NOTEKIND).map(([k, v]) => [v, () => prepDo('note', { prep: p.id, id: d.id, kind: k })]),
    );
  }
  if (what === 'goturn') return seeTurn(d.id);
  if (what === 'showspace') return elsewhere(prepWhat('space'), { do: 'prepask' });
  if (what === 'boxmenu') {
    const b = t.getBoundingClientRect();
    const id = t.closest('[data-box]').dataset.box;
    pl.choose(id);
    return pl.on.menu(id, b.left, b.bottom + 4);
  }
  if (what === 'lines') {
    const b = t.getBoundingClientRect();
    openMenu(
      b.left,
      b.top,
      [...p.turns]
        .filter((x) => !x.from)
        .sort((x, y) => y.at - x.at)
        .slice(0, 20)
        .map((x) => [
          '',
          () => {
            pl.choose('q' + x.id);
            pl.show('q' + x.id, 200);
          },
          '',
          `${x.running ? '* ' : ''}${esc(nameOfTurn(x))} <small>${ago(x.at)}</small>`,
        ]),
    );
    $('menu').style.top = Math.max(6, b.top - $('menu').offsetHeight - 4) + 'px';
    return;
  }
  if (what === 'popout') popPrep(d.id);
  else if (what === 'comeback') close();
  else if (what === 'showplan') elsewhere(prepWhat('plan'), { do: 'prepsee', tab: R.tab });
  else if (what === 'step') {
    R.more.has(d.id) ? R.more.delete(d.id) : R.more.add(d.id);
    if (R.edit?.id === d.id) R.edit = null;
    drawPrep();
  } else if (what === 'edit') {
    R.edit = { id: d.id };
    drawPrep();
    $('prepPlan').querySelector('.gform input')?.focus();
  } else if (what === 'noedit') {
    R.edit = null;
    document.activeElement.blur();
    drawPrep();
  } else if (what === 'cut')
    prepEdit((x) => {
      const [a, i] = findStep(x, d.id);
      a.steps.splice(i, 1);
    });
  else if (what === 'up' || what === 'down')
    prepEdit((x) => {
      const [a, i] = findStep(x, d.id);
      const k = x.parts.indexOf(a);
      const to = i + (what === 'up' ? -1 : 1);
      const [s] = a.steps.splice(i, 1);
      if (to >= 0 && to <= a.steps.length) a.steps.splice(to, 0, s);
      else {
        const b = x.parts[k + (what === 'up' ? -1 : 1)];
        if (!b) return false;
        what === 'up' ? b.steps.push(s) : b.steps.unshift(s);
      }
    });
  else if (what === 'addstep') {
    const v = await askFor(
      w('r_newstep'),
      [{ label: w('r_title') }, { label: w('r_detail'), tall: true, free: true }],
      w('r_add'),
    );
    if (v?.[0].trim())
      prepEdit((x) => {
        x.parts.find((y) => y.id === d.id).steps.push({ title: v[0], detail: v[1], check: '', files: [] });
      });
  } else if (what === 'addpart') {
    const v = await askFor(w('r_newpart'), [{ label: w('r_title') }], w('r_add'));
    if (v?.[0].trim())
      prepEdit((x) => {
        x.parts.push({ title: v[0], steps: [] });
      });
  } else if (what === 'about') {
    const [a, i] = findStep(p.plan, d.id);
    prepAsk(`${w('r_aboutText')} "${a.steps[i].title}": `);
  } else if (what === 'version') {
    R.v = R.v === +d.v ? null : +d.v;
    drawPrep();
  } else if (what === 'see' || what === 'seenotes') {
    const m = { do: 'prepsee', tab: what === 'see' ? 'log' : 'notes', v: +d.v || 0 };
    if (!elsewhere(prepWhat('plan'), m)) HEAR.prepsee(m);
  } else if (what === 'back') {
    if (await sure(`${w('r_backSure')} ${d.v}?`, w('r_back'))) {
      R.tab = 'plan';
      prepDo('back', { prep: p.id, v: +d.v });
    }
  } else if (what === 'dropnote') prepDo('note', { prep: p.id, id: d.id, drop: true });
  else if (what === 'again') {
    prepDo('again', { prep: p.id, turn: d.id, options: agentOptions() }).then((x) => {
      if (x.trouble) say(w('pf_' + x.trouble), 6000);
    });
  } else if (what === 'new') newPrep();
  else if (what === 'menu') {
    const b = t.getBoundingClientRect();
    openMenu(b.left, b.bottom + 4, [
      ['r_new', () => prepClick('new', {})],
      [
        'r_rename',
        async () => {
          const v = await askFor(w('r_rename'), [{ value: p.title }], w('r_save'));
          if (v) prepDo('rename', { prep: p.id, title: v[0] });
        },
      ],
      [
        'r_drop',
        async () => {
          if (await sure(w('r_dropSure'), w('g_drop'))) prepDo('drop', { prep: p.id });
        },
      ],
    ]);
  }
}

$('prep').addEventListener('input', (e) => {
  const k = e.target.dataset.keep;
  if (!k) return;
  T.draft[k] = e.target.value;
  if (k.startsWith('answer:')) countAnswers(turnOf2(k.split(':')[1]));
  if (e.target.matches('textarea')) tall(e.target);
  if (k.startsWith('prep:')) {
    clearTimeout(R.later);
    R.later = setTimeout(keepPrep, 500);
  }
});
$('prep').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.note) {
    const n = prepNow().notes.find((x) => x.id === t.dataset.note);
    const v = t.value.trim().replace(/\s*\n\s*/g, ' ');
    if (n && v && v !== n.text) {
      n.text = v;
      prepDo('note', { prep: R.id, id: n.id, text: v });
    }
    return;
  }
  if (t.dataset.region) {
    const x = prepNow().regions.find((y) => y.id === t.dataset.region);
    const v = t.value.trim();
    if (x && v && v !== x.name) {
      x.name = v;
      prepDo('place', { prep: R.id, regions: { [x.id]: { name: v } } });
    }
    drawPrep();
    return;
  }
  if (t.dataset.part)
    prepEdit((x) => {
      const a = x.parts.find((y) => y.id === t.dataset.part);
      if (t.value.trim()) a.title = t.value.trim();
    });
});
$('prep').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const p = prepNow();
  const what = f.dataset.rform;
  const key = f.dataset.form;
  if (what === 'step') {
    const v = Object.fromEntries(new FormData(f));
    const id = R.edit.id;
    R.edit = null;
    document.activeElement.blur();
    prepEdit((x) => {
      const [a, i] = findStep(x, id);
      if (a)
        Object.assign(a.steps[i], {
          title: v.title.trim() || a.steps[i].title,
          detail: v.detail.trim(),
          check: v.check.trim(),
          ...(v.files == null
            ? {}
            : {
                touch: v.files
                  .split(',')
                  .map((y) => y.trim())
                  .filter(Boolean),
                files: v.files
                  .split(',')
                  .map((y) => y.trim())
                  .filter(Boolean),
              }),
        });
    });
  } else if (what === 'note') {
    const k = 'note:' + p.id;
    const x = f.elements.text.value;
    f.elements.text.value = '';
    delete T.draft[k];
    if (x.trim())
      prepDo('note', {
        prep: p.id,
        text: x,
        kind: 'decision',
        ...(p.regions.some((y) => y.id === R.region) ? { region: R.region } : {}),
      });
  } else if (key) {
    const b = R.blanks.find((x) => blankKey(x) === key);
    if (!b || !typed(b)) return;
    const ok = await sendBox(key, (x) => {
      b.sent = x;
      drawPrep();
      R.plane.pane.focus({ preventScroll: true });
      return prepSay(p, x, {
        from: b.from,
        words: b.words,
        pos: b.at,
        key: b.id,
        region: b.region,
        links: b.links?.map((x) => x.slice(1)),
      });
    });
    delete b.sent;
    if (!ok) return drawPrep();
    if (R.id === p.id) {
      if (prepNow().turns.some((t) => t.id === b.id)) R.blanks = R.blanks.filter((x) => x !== b);
      keepPrep();
      drawPrep();
    }
  }
});

function hearPrep(m) {
  if (m.type === 'prep') {
    const i = R.preps.findIndex((p) => p.id === m.prep.id);
    if (i < 0) R.preps.unshift(m.prep);
    else R.preps[i] = m.prep;
  } else if (m.type === 'prepGone') {
    R.preps = R.preps.filter((p) => p.id !== m.gone);
    if (R.on && R.id === m.gone) {
      pageSession.set('');
      location.reload();
      return;
    }
  } else {
    const t = turnOf2(m.turn);
    if (t) t.doing = m.doing;
  }
  drawPrep();
  if (P && m.type !== 'prepDoing') drawTalk();
}

/* The border between the plan and the chats */
$('prep').addEventListener('pointerdown', (e) => {
  if (e.target.id !== 'prepBar') return;
  e.preventDefault();
  const move = (x) => {
    R[R.tab === 'blue' ? 'wideB' : 'wide'] = Math.round(Math.max(260, Math.min(innerWidth - 420, x.clientX)));
    drawPrep();
  };
  const up = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    store.set('prepWide', R.wide);
    store.set('prepWideB', R.wideB);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
});

function prepKey(e, cmd, typing, hot) {
  const done = () => {
    e.preventDefault();
    return true;
  };
  const c = e.code;
  const id = cmd?.id;
  const inPlan = $('prepPlan').contains(document.activeElement);
  const pl = R.plane;
  if (id === 'popout' || (SOLO && id === 'close')) {
    done();
    if (SOLO) close();
    else popPrep(inPlan ? 'plan' : 'space');
    return true;
  }
  if (SOLO && id === 'projects') {
    done();
    post({ to: 'main', do: 'run', id });
    opener?.focus();
    return true;
  }
  if (typing && !hot) {
    if (e.target.dataset.note || e.target.dataset.region) {
      if (c === 'Enter' && !e.isComposing) {
        e.target.blur();
        return done();
      }
      if (c === 'Escape') {
        e.target.blur();
        pl?.pane.focus({ preventScroll: true });
        return done();
      }
      return true;
    }
    if (talkKey(e)) return true;
    if (c === 'Escape') {
      const b = R.blanks.find((x) => blankKey(x) === e.target.dataset.keep);
      if (b && !typed(b)) dropBlank(b);
      else {
        e.target.blur();
        if (b) pl.pane.focus({ preventScroll: true });
      }
      return done();
    }
    return true;
  }
  if (['settings', 'projects', 'more', 'less', 'stop'].includes(id)) {
    done();
    if (id === 'stop') {
      const l = prepNow().turns.filter((x) => x.running);
      const t = l.find((x) => x.id === R.at?.slice(1)) || l.at(-1);
      if (t) prepDo('stop', { id: t.id });
    } else cmd.run();
    return true;
  }
  const bp = R.tab === 'blue' && $('prepPlan').querySelector('.bpbox')?.bp;
  const button = e.target.matches('button,a') && /Enter|Space/.test(c);
  if (
    bp &&
    bp.host.contains(document.activeElement) &&
    (!hot || comboOf(e) === 'Mod+KeyZ') &&
    !button &&
    bp.key1(e, comboOf(e))
  )
    return true;
  if (!prepNow()) return true;
  if (id === 'focusLeft') {
    done();
    (
      $('prepPlan').querySelector('.bpbox:not([hidden]) .bpview') || $('prepPlan').querySelector('.scroll')
    ).focus({ preventScroll: true });
    return true;
  }
  if (id === 'focusRight') {
    done();
    pl?.pane.focus({ preventScroll: true });
    return true;
  }
  if (id === 'prompt') {
    done();
    if (pl?.zone) return (pl.ask(), true);
    const from = pl?.pick && pl.source(pl.pick);
    if (from) pl.ask({ from });
    else prepAsk('');
    return true;
  }
  if (typing && comboOf(e) === 'Mod+KeyZ') return true;
  if (pl && !inPlan && !button && (!hot || comboOf(e) === 'Mod+KeyZ')) pl.press(e, comboOf(e));
  return true;
}
