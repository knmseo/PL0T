'use strict';

/* Two panels that show a page inside a frame. Preview: your project as it runs. Design: mockups Claude drew, with their versions.
   The page in the frame has an address of its own and can't reach PL0T. What it tells PL0T (core/inside.js) is only ever shown as text. */
const SIZES = { fill: null, phone: [390, 844], tablet: [820, 1180], desktop: [1440, 900] };
const FR = {}; // the frames, by panel
const PV = { s: null, at: '/', title: '', errs: [], open: '', setup: false, asked: false };
const D = { d: null, screen: null, asked: false, pick: false };
const sizeOf = (id) => store.get('size:' + id, 'fill');

function frameOf(id) {
  const host = bodyOf(id);
  if (FR[id]) return FR[id];
  host.innerHTML = `<div class="t1"></div><div class="fbox" hidden><iframe title="${esc(w('p_' + id))}" referrerpolicy="no-referrer" sandbox="allow-scripts${id === 'preview' ? ' allow-same-origin allow-forms allow-modals allow-popups allow-downloads' : ''}"${id === 'preview' ? ' allow="clipboard-write; fullscreen"' : ''}></iframe></div><div class="scroll fnote" tabindex="-1"></div><div class="t4"></div>`;
  const [top, box, note, foot] = host.children;
  const f = (FR[id] = { host, top, box, note, foot, el: box.firstChild, src: '', pick: false });
  new ResizeObserver(() => fitFrame(id)).observe(box);
  return f;
}

/* A phone or a desktop is shown at its real width, made smaller when the panel is narrower than that */
function fitFrame(id) {
  const f = FR[id];
  const s = SIZES[sizeOf(id)];
  const b = f.box;
  const W0 = b.clientWidth;
  const H0 = b.clientHeight;
  if (!W0 || !H0) return;
  if (!s) {
    Object.assign(f.el.style, { width: '100%', height: '100%', transform: '', left: '0' });
    f.z = 1;
    b.classList.remove('sized');
    return;
  }
  const z = Math.min(1, (W0 - 2) / s[0]);
  const h = Math.min(s[0] > s[1] ? Infinity : s[1], H0 / z);
  Object.assign(f.el.style, {
    width: s[0] + 'px',
    height: h + 'px',
    transform: `scale(${z})`,
    left: Math.max(0, (W0 - s[0] * z) / 2) + 'px',
  });
  b.classList.add('sized');
}

const showIn = (id, url) => {
  const f = FR[id];
  if (f.src === url) return;
  f.src = url;
  f.pick = false;
  if (url) f.el.src = url;
  else f.el.removeAttribute('src');
};
const tellFrame = (id, m) => FR[id]?.el.contentWindow?.postMessage({ pl0t: 1, ...m }, '*');

function pickIn(id, on) {
  FR[id].pick = on;
  tellFrame(id, { do: 'pick', on });
  id === 'preview' ? drawPreview() : drawDesign();
  if (on) {
    FR[id].el.focus();
    say(w('f_pointHint'), 4000);
  }
}

const sizeSeg = (id) =>
  `<div class="seg" role="group" aria-label="${w('f_size')}">${Object.keys(SIZES)
    .map((k) => `<button data-size="${k}" aria-pressed="${sizeOf(id) === k}">${w('f_' + k)}</button>`)
    .join('')}</div>`;
const pickBtn = (id) =>
  `<button data-point aria-pressed="${!!FR[id].pick}" class="${FR[id].pick ? 'on' : ''}" title="${w('f_pointWhy')}">${w(FR[id].pick ? 'f_pointing' : 'f_point')}</button>`;

// ---------- what the page in the frame says ----------
let outAt = 0;
let errSoon = 0;
addEventListener('message', (e) => {
  const id = Object.keys(FR).find((k) => FR[k].el.contentWindow === e.source);
  const m = e.data;
  if (!id || !m || m.pl0t !== 1 || e.origin !== (id === 'preview' ? PV.s?.origin : 'null')) return;
  const s = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');
  if (m.k === 'ready') {
    if (id === 'preview' && PV.errs.length) {
      PV.errs = [];
      drawPreview();
    }
    if (FR[id].pick) tellFrame(id, { do: 'pick', on: true });
  } else if (m.k === 'at' && id === 'preview' && /^\//.test(m.at)) {
    PV.title = s(m.title, 120);
    const was = PV.at;
    PV.at = s(m.at, 500);
    if (was !== PV.at) {
      store.set('preview:' + here(), PV.at);
      drawPreview();
    }
    drawTitles();
  } else if (m.k === 'error' && id === 'preview') {
    const x = { text: s(m.text, 600), where: s(m.where, 200) };
    const had = PV.errs.find((y) => y.text === x.text && y.where === x.where);
    if (had) had.n++;
    else if (PV.errs.length < 30) PV.errs.push({ ...x, n: 1 });
    if (!errSoon)
      errSoon = setTimeout(() => {
        errSoon = 0;
        drawPreview();
      }, 200);
  } else if (m.k === 'out' && Date.now() - outAt > 1000 && /^https?:\/\//.test(m.url)) {
    outAt = Date.now();
    openPage(s(m.url, 2000));
  } else if (m.k === 'key') {
    const c = commandFor('Alt+' + (m.shift === true ? 'Shift+' : '') + s(m.code, 30));
    if (c?.group === 'panes') {
      focus();
      runCommand(c.id);
    }
  } else if (m.k === 'picked') {
    if (!FR[id].pick) return;
    FR[id].pick = false;
    $('note').classList.remove('on');
    id === 'preview' ? drawPreview() : drawDesign();
    if (m.el && typeof m.el === 'object')
      pointed(
        id,
        Object.fromEntries(
          ['name', 'tag', 'text', 'sel', 'html', 'in', 'look', 'at'].map((k) => [k, s(m.el[k], 1200)]),
        ),
      );
  }
});

/* The part you clicked goes to the chat, where you say what should change */
function pointed(id, el) {
  if (id === 'design') el.at = '';
  focus();
  sayInChat({
    refs: [{ path: '', el }],
    mode: id === 'design' ? 'design' : S.mode === 'design' ? 'code' : null,
  });
}

function sayInChat({ refs = [], text = '', mode = null }) {
  if (elsewhere('chat', { do: 'tochat', x: { refs, text, mode } })) return;
  if (mode) S.mode = mode;
  T.refs.chat.push(...refs);
  if (text) T.draft.chat = (T.draft.chat ? T.draft.chat + '\n\n' : '') + text;
  focusPrompt('chat');
  const f = bodyOf('chat').querySelector('[data-keep="chat"]');
  if (f && text) {
    f.value = T.draft.chat;
    tall(f);
  }
}

/* A click inside a frame doesn't reach PL0T, but the focus does */
addEventListener('blur', () =>
  setTimeout(() => {
    const a = document.activeElement;
    if (a?.tagName === 'IFRAME' && P) {
      hideMenu();
      const id = a.closest('.pane').dataset.pane;
      if (S.focus !== id) setFocus(id);
    }
  }, 0),
);

// ---------- Preview ----------
const livePage = (s) =>
  s.kind === 'address' ||
  (s.kind === 'files' && s.pages.length > 0) ||
  (s.kind === 'run' && s.status === 'running');

async function loadPreview() {
  if (PV.asked) return;
  PV.asked = true;
  try {
    PV.s = await (await fetch('api/preview' + location.search)).json();
  } catch {
    PV.asked = false;
    return;
  }
  const kept = store.get('preview:' + here(), null);
  if (PV.at === '/')
    PV.at = kept || (PV.s.kind === 'files' && !PV.s.pages.includes('/index.html') && PV.s.pages[0]) || '/';
  drawPreview();
}

async function previewDo(what, more = {}) {
  const r = await api('preview', { do: what, ...more }).catch((e) => ({ why: 'failed', said: e.message }));
  if (r.why) {
    say(r.said || w('pv_' + r.why), 5000);
    return false;
  }
  PV.s = r;
  drawPreview();
  return true;
}

function goPreview(at) {
  at =
    '/' +
    String(at || '')
      .trim()
      .replace(/^https?:\/\/[^/]+/, '')
      .replace(/^\/+/, '');
  PV.at = at;
  store.set('preview:' + here(), at);
  PV.errs = [];
  FR.preview.src = '';
  drawPreview();
}

function previewSetup(s) {
  const now = s.kind;
  const line = (kind, title, why, body, can = true) =>
    `<label class="pvkind${can ? '' : ' dim'}"><input type="radio" name="pvkind" value="${kind}"${now === kind ? ' checked' : ''}${can ? '' : ' disabled'}><span><b>${w(title)}</b><br><span class="dim">${w(why)}</span>${body}</span></label>`;
  return `<form class="pvset" data-pvset><h2>${w('pv_what')}</h2>${line('files', 'pv_files', s.pages.length ? 'pv_filesWhy' : 'pv_noPages', '', s.pages.length > 0)}
    ${line('run', 'pv_run', 'pv_runWhy', `<span class="pvrow"><input type="text" name="cmd" list="pvcmds" value="${esc(s.cmd)}" placeholder="npm run dev" aria-label="${w('pv_run')}" spellcheck="false" autocomplete="off"><datalist id="pvcmds">${s.found.map((f) => `<option value="${esc(f.cmd)}">${esc(f.does)}</option>`).join('')}</datalist><input type="text" name="dir" value="${esc(s.dir)}" placeholder="${w('pv_dir')}" aria-label="${w('pv_dir')}" spellcheck="false" autocomplete="off"></span>`)}
    ${line('address', 'pv_address', 'pv_addressWhy', `<span class="pvrow"><input type="text" name="url" value="${esc(s.url)}" placeholder="http://localhost:3000" aria-label="${w('pv_address')}" spellcheck="false" autocomplete="off"></span>`)}
    <div class="acts"><button class="main">${w('pv_show')}</button>${now !== 'none' ? `<button type="button" data-pv="setup">${w('cancel')}</button>` : ''}</div></form>`;
}

const logBox = (s) => (s.log ? `<pre class="pvlog">${esc(s.log)}</pre>` : '');

function previewNote(s) {
  if (PV.setup || s.kind === 'none')
    return (
      (s.kind === 'none'
        ? `<div class="blank"><p class="hi">${w('pv_none')}</p><p class="dim">${w('pv_noneWhy')}</p></div>`
        : '') + previewSetup(s)
    );
  if (s.kind === 'files')
    return `<div class="blank"><p class="hi">${w('pv_noPages')}</p><div class="acts"><button data-pv="setup">${w('pv_else')}</button></div></div>`;
  const cmd = `<pre>${esc(s.cmd)}${s.dir ? `   <span class="dim">${w('pv_in')} ${esc(s.dir)}/</span>` : ''}</pre>`;
  const other = `${s.pages.length ? `<button data-pv="files">${w('pv_asFiles')}</button>` : ''}<button data-pv="setup">${w('pv_else')}</button>`;
  if (s.status === 'starting' || s.status === 'installing')
    return `<div class="blank"><p><span class="spin"></span> ${w('pv_' + s.status)}</p>${s.seen.length > 1 ? `<div class="acts">${s.seen.map((u) => `<button data-pvurl="${esc(u)}">${esc(u)}</button>`).join('')}</div>` : ''}${logBox(s)}<div class="acts"><button data-pv="stop">${w('stop')}</button></div></div>`;
  if (s.status === 'failed')
    return `<div class="blank"><p class="warn">! ${w('pv_failed')}</p>${logBox(s)}<div class="acts"><button class="main" data-pv="start">${w('again')}</button><button data-pv="asklog">${w('pv_fix')}</button>${other}</div></div>`;
  return `<div class="blank"><p class="hi">${w(s.bare ? 'pv_bare' : 'pv_ready')}</p>${s.bare ? `<pre>${esc(s.pm)} install</pre>` : cmd}<p class="dim">${w('pv_yours')}</p><div class="acts">${s.bare ? `<button class="main" data-pv="install">${w('pv_install')}</button><button data-pv="start">${w('pv_startAnyway')}</button>` : `<button class="main" data-pv="start">${w('pv_start')}</button>`}${other}</div></div>`;
}

function drawPreview() {
  if (!P || !bodyOf('preview')) return;
  if (!Tiles.has(S.tree, 'preview')) {
    if (FR.preview) showIn('preview', '');
    return;
  }
  const f = frameOf('preview');
  const s = PV.s;
  if (!s) {
    f.box.hidden = f.top.hidden = f.foot.hidden = true;
    put(f.note, `<p class="dim">${w('loading')}</p>`);
    loadPreview();
    return;
  }
  const live = livePage(s) && !PV.setup;
  const n = PV.errs.reduce((a, x) => a + x.n, 0);
  f.box.hidden = f.top.hidden = !live;
  f.note.hidden = live;
  if (!live) put(f.note, previewNote(s));
  if (!livePage(s)) {
    showIn('preview', '');
    PV.errs = [];
  }
  if (live) {
    const typing =
      f.top.contains(document.activeElement) &&
      document.activeElement.matches('input') &&
      document.activeElement.value !== document.activeElement.defaultValue;
    if (!typing)
      put(
        f.top,
        `<div class="fbar"><button data-pv="reload" title="${w('pv_reload')}" aria-label="${w('pv_reload')}">${w('pv_reload')}</button><form data-pvgo><input type="text" value="${esc(PV.at)}" aria-label="${w('pv_page')}" spellcheck="false" autocomplete="off"></form>${s.pages.length > 1 && s.kind === 'files' ? `<button data-pv="pages" class="tog" title="${w('pv_pages')}" aria-label="${w('pv_pages')}">v</button>` : ''}<button data-pv="more" aria-label="${w('f_more')}" title="${w('f_more')}">...</button></div><div class="fbar">${sizeSeg('preview')}<span class="gap"></span>${pickBtn('preview')}</div>`,
      );
    const key = s.origin + ' ' + (s.real || s.kind);
    if (FR.preview.src !== key) {
      FR.preview.src = key;
      FR.preview.pick = false;
      f.el.src = s.origin + PV.at;
      fitFrame('preview');
    }
  }
  f.foot.hidden = !live || (!n && PV.open !== 'log');
  if (f.foot.hidden) return;
  put(
    f.foot,
    PV.open === 'log'
      ? `${logBox(s) || `<p class="dim">${w('nothing')}</p>`}<div class="acts"><button data-pv="log">${w('close')}</button></div>`
      : `<div class="r"><button class="tog" data-pv="errs" aria-expanded="${PV.open === 'errs'}">${PV.open === 'errs' ? '[-]' : '[+]'} <span class="warn">! ${num(n, 'pv_errors')}</span></button><button data-pv="fix">${w('pv_fix')}</button></div>${PV.open === 'errs' ? `<div class="pverrs">${PV.errs.map((x) => `<p>${esc(x.text)}${x.n > 1 ? ` <span class="dim">x${x.n}</span>` : ''}${x.where ? `<br><span class="dim">${esc(x.where)}</span>` : ''}</p>`).join('')}</div>` : ''}`,
  );
  if (PV.open === 'log') {
    const l = f.foot.querySelector('.pvlog');
    if (l) l.scrollTop = l.scrollHeight;
  }
}

$('main').addEventListener('submit', (e) => {
  if (e.target.matches('[data-pvgo]')) {
    e.preventDefault();
    const i = e.target.querySelector('input');
    const v = i.value;
    i.defaultValue = v;
    i.blur();
    goPreview(v);
  }
  if (e.target.matches('[data-pvset]')) {
    e.preventDefault();
    const v = new FormData(e.target);
    const kind = v.get('pvkind');
    if (!kind) return;
    previewDo('set', {
      kind,
      cmd: v.get('cmd'),
      dir: String(v.get('dir') || '').replace(/^\/+|\/+$/g, ''),
      url: v.get('url'),
    }).then((ok) => {
      if (ok) {
        PV.setup = false;
        PV.at = '/';
        FR.preview.src = '';
        if (kind === 'files' && !PV.s.pages.includes('/index.html')) PV.at = PV.s.pages[0] || '/';
        drawPreview();
      }
    });
  }
});
/* Typing a command or an address also chooses that line */
$('main').addEventListener('input', (e) => {
  const l = e.target.closest('.pvkind');
  if (l && e.target.type === 'text') l.querySelector('[type=radio]').checked = true;
});
$('main').addEventListener('click', (e) => {
  const t = e.target.closest('.framep button');
  if (!t) return;
  const d = t.dataset;
  const id = t.closest('.pane').dataset.pane;
  const s = PV.s;
  const r = t.getBoundingClientRect();
  const menu = (l) => {
    e.stopPropagation();
    openMenu(r.left, r.bottom + 4, l);
  };
  if (d.size) {
    store.set('size:' + id, d.size);
    fitFrame(id);
    return id === 'preview' ? drawPreview() : drawDesign();
  }
  if ('point' in d) return pickIn(id, !FR[id].pick);
  if (d.pvurl) return previewDo('other', { url: d.pvurl });
  if (d.stop) return api('stop', { id: d.stop }).catch(() => {});
  if (d.ds) return designClick(d, menu);
  if ('mode' in d) return setMode(d.mode);
  if (!d.pv) return;
  if (d.pv === 'reload') {
    PV.errs = [];
    FR.preview.src = '';
    drawPreview();
  } else if (d.pv === 'setup') {
    PV.setup = !PV.setup;
    drawPreview();
  } else if (d.pv === 'files') previewDo('set', { kind: 'files' });
  else if (['start', 'stop', 'install'].includes(d.pv)) previewDo(d.pv);
  else if (d.pv === 'errs' || d.pv === 'log') {
    PV.open = PV.open === d.pv ? '' : d.pv;
    drawPreview();
  } else if (d.pv === 'pages') menu(s.pages.slice(0, 40).map((p) => ['', () => goPreview(p), '', esc(p)]));
  else if (d.pv === 'fix')
    sayInChat({
      mode: 'code',
      text: `${w('pv_fixSay')} ${PV.at}:\n${PV.errs
        .slice(0, 8)
        .map((x) => `- ${x.text}${x.where ? ` (${x.where})` : ''}`)
        .join('\n')}`,
    });
  else if (d.pv === 'asklog')
    sayInChat({
      mode: 'code',
      text: `${w('pv_logSay')} \`${s.cmd}\`:\n\`\`\`\n${s.log.split('\n').slice(-30).join('\n')}\n\`\`\``,
    });
  else if (d.pv === 'more')
    menu([
      ['pv_browser', () => openPage((s.kind === 'files' ? s.origin : s.real) + PV.at)],
      ...(s.kind === 'run'
        ? [
            [
              'pv_log',
              () => {
                PV.open = 'log';
                drawPreview();
              },
            ],
          ]
        : []),
      [
        'pv_change',
        () => {
          PV.setup = true;
          drawPreview();
        },
      ],
      ...(s.kind === 'run' ? [null, ['pv_stop', () => previewDo('stop')]] : []),
    ]);
});

// ---------- Design ----------
const screens = () => (D.d?.screens || []).filter((s) => s.versions.length || s.busy);
const screenNow = () => screens().find((s) => s.id === D.screen) || null;
const screenName = (s) => s.name || w('ds_new');
const verNow = (s) => s?.versions.find((v) => v.id === s.now) || s?.versions.at(-1) || null;
const drawing = () => {
  const r = running();
  return r?.turn.mode === 'design' ? r.turn : null;
};

async function loadDesign() {
  if (D.asked) return;
  D.asked = true;
  try {
    D.d = await (await fetch('api/design' + location.search)).json();
  } catch {
    D.asked = false;
    return;
  }
  const k = store.get('design:' + here(), null);
  if (!D.screen) D.screen = screens().some((s) => s.id === k) ? k : screens()[0]?.id || null;
  drawDesign();
  drawTalk();
}

function pickScreen(id, tell = true) {
  D.screen = id;
  store.set('design:' + here(), id);
  if (tell) toAll({ do: 'screen', id });
  drawDesign();
  drawTalk();
  drawTitles();
}

function seeVersion(sid, v) {
  const s = D.d?.screens.find((x) => x.id === sid);
  if (!s) return say(w('ds_gone'), 4000);
  if (v && s.versions.some((x) => x.id === v)) {
    s.now = v;
    api('design', { do: 'see', screen: sid, version: v }).catch(() => {});
  }
  pickScreen(sid);
}

function showDesign(ref) {
  const [sid, v] = ref.split(':');
  if (!elsewhere('design', { do: 'see', sid, v })) showPane('design');
  seeVersion(sid, v);
}

function drawDesign() {
  if (!P || !bodyOf('design')) return;
  if (!Tiles.has(S.tree, 'design')) {
    if (FR.design) showIn('design', '');
    return;
  }
  const f = frameOf('design');
  if (!D.d) {
    f.box.hidden = f.top.hidden = f.foot.hidden = true;
    put(f.note, `<p class="dim">${w('loading')}</p>`);
    loadDesign();
    return;
  }
  const s = screenNow();
  const v = verNow(s);
  const all = screens();
  const t = drawing();
  const mine = t && s && t.design.screen === s.id ? t : null;
  const takes = s ? [...new Set(s.versions.map((x) => x.take))] : [];
  const same = v ? s.versions.filter((x) => x.take === v.take) : [];
  const at = same.indexOf(v);
  f.top.hidden = !s && !all.length;
  f.box.hidden = !v;
  f.note.hidden = !!v;
  if (!f.top.hidden)
    put(
      f.top,
      `<div class="fbar"><button class="pick1 big" data-ds="screens" title="${w('ds_screens')}"><span>${esc(s ? screenName(s) : w('ds_new'))}</span> v</button>${takes.length > 1 ? `<div class="seg" role="group" aria-label="${w('ds_takes')}">${takes.map((x) => `<button data-ds="take" data-take="${x}" aria-pressed="${x === v.take}">${x}</button>`).join('')}</div>` : ''}<span class="gap"></span>${v && same.length < 2 ? `<button class="pick1" data-ds="versions" title="${w('ds_versions')}">${v.id}</button>` : v ? `<button data-ds="prev" aria-label="${w('ds_prev')}" title="${w('ds_prev')}"${at ? '' : ' disabled'}>&lt;</button><button class="pick1" data-ds="versions" title="${w('ds_versions')}">${v.id} <span class="dim">${at + 1} / ${same.length}</span></button><button data-ds="next" aria-label="${w('ds_next')}" title="${w('ds_next')}"${at < same.length - 1 ? '' : ' disabled'}>&gt;</button>` : ''}${v ? `<button data-ds="more" aria-label="${w('f_more')}" title="${w('f_more')}">...</button>` : ''}</div>${v ? `<div class="fbar">${sizeSeg('design')}<span class="gap"></span>${pickBtn('design')}<button data-ds="another"${t ? ' disabled' : ''}>+ ${w('ds_another')}</button><button class="main" data-ds="use"${t ? ' disabled' : ''}>${w('ds_use')}</button></div>` : ''}`,
    );
  if (v) {
    const url = `${D.d.origin}/__pl0t/m/${s.id}/${v.id}`;
    if (f.src !== url) {
      showIn('design', url);
      fitFrame('design');
    }
  } else {
    showIn('design', '');
    put(
      f.note,
      mine
        ? `<div class="blank"><p class="hi">${esc(mine.text)}</p>${doing(mine.doing || { k: 'draw' }, mine.at, mine.id)}</div>`
        : `<div class="blank">${smallLogo()}<p class="hi">${w('ds_empty')}</p><ol class="how">${[1, 2, 3].map((n) => `<li>${w('ds_how' + n)}</li>`).join('')}</ol><div class="acts"><button class="main" data-mode="design">${w('ds_describe')}</button></div></div>`,
    );
  }
  f.foot.hidden = !v;
  if (v)
    put(
      f.foot,
      mine
        ? doing(mine.doing || { k: 'draw' }, mine.at, mine.id)
        : `<div class="dim two">${v.id}: ${esc(v.ask)}</div>`,
    );
}

function designClick(d, menu) {
  const s = screenNow();
  const v = verNow(s);
  const step1 = (n) => {
    const l = s.versions.filter((x) => x.take === v.take);
    const to = l[l.indexOf(v) + n];
    if (to) seeVersion(s.id, to.id);
  };
  if (d.ds === 'screens')
    menu([
      ...screens().map((x) => [
        '',
        () => pickScreen(x.id),
        '',
        `${x === s ? '&gt;' : '&nbsp;'} ${esc(screenName(x))} <small>${num(x.versions.length, 'ds_versionsN')}</small>`,
      ]),
      null,
      [
        'ds_new',
        () => {
          pickScreen(null);
          setMode('design');
        },
      ],
    ]);
  else if (d.ds === 'versions')
    menu(
      [...s.versions]
        .reverse()
        .slice(0, 30)
        .map((x) => [
          '',
          () => seeVersion(s.id, x.id),
          '',
          `${x === v ? '&gt;' : '&nbsp;'} ${x.id} <small>${esc(x.ask.slice(0, 60))}</small>`,
        ]),
    );
  else if (d.ds === 'take') seeVersion(s.id, s.versions.filter((x) => x.take === d.take).at(-1).id);
  else if (d.ds === 'prev') step1(-1);
  else if (d.ds === 'next') step1(1);
  else if (d.ds === 'another')
    askFor(w('ds_another'), [{ hint: w('ds_anotherHint'), free: true }], w('ds_draw')).then((x) => {
      if (x)
        sendDesign({ text: x[0].trim() || 'Another version.', screen: s.id, version: v.id, fresh: true });
    });
  else if (d.ds === 'more')
    menu([
      ['pv_browser', () => openPage(`${D.d.origin}/__pl0t/m/${s.id}/${v.id}`)],
      [
        'ds_rename',
        async () => {
          const x = await askFor(w('ds_rename'), [{ value: screenName(s) }], w('g_save'));
          if (x) api('design', { do: 'rename', screen: s.id, name: x[0] }).catch(() => {});
        },
      ],
      null,
      [
        'ds_drop',
        async () => {
          if (await sure(`${w('ds_dropSure')} ${screenName(s)}`, w('g_drop'))) {
            const r = await api('design', { do: 'drop', screen: s.id }).catch(() => ({}));
            if (r.busy) say(w('busy'));
            else pickScreen(screens().find((x) => x.id !== s.id)?.id || null);
          }
        },
      ],
    ]);
  else if (d.ds === 'use') {
    const c = chatNow();
    const left = c?.plan?.steps.map((x, i) => [x, i]).filter(([x]) => !x.done) || [];
    if (!left.length) return useDesign(s, v, null);
    menu([
      ...left
        .slice(0, 20)
        .map(([x, i]) => ['', () => useDesign(s, v, x.id), '', `${i + 1}. ${esc(x.title)}`]),
      null,
      ['', () => useDesign(s, v, null), '', `+ ${esc(w('ds_newStep'))} ${esc(screenName(s))}`],
    ]);
  }
}

async function useDesign(s, v, step) {
  const r = await api('use', { chat: T.chat, screen: s.id, version: v.id, step }).catch((e) => {
    say(e.message, 5000);
    return null;
  });
  if (!r) return;
  if (r.busy || r.empty) return say(w('busy'));
  pickChat(r.chat);
  say(w('ds_used'), 5000);
  setMode('code', false);
}

/* Sends to the chat, wherever it is shown, so everything about a screen stays in one conversation */
async function sendDesign(x) {
  if (elsewhere('chat', { do: 'draw', x })) return true;
  return sendChat(x.text, { refs: [], mode: 'design', design: x });
}

const designChip = (d) =>
  d?.version
    ? `<button class="chip" data-showdesign="${esc(d.screen)}:${esc(d.version)}">${esc(d.name || w('p_design'))} ${esc(d.version)}</button>`
    : '';
$('main').addEventListener('click', (e) => {
  const t = e.target.closest('[data-showdesign]');
  if (t) showDesign(t.dataset.showdesign);
});

function heardDesign(x) {
  D.d = x;
  if (D.screen && !x.screens.some((s) => s.id === D.screen)) D.screen = null;
  drawDesign();
  drawTalk();
  drawTitles();
}

const frameTitle = (id) =>
  id === 'preview'
    ? PV.title || (PV.s && livePage(PV.s) ? PV.at : '')
    : screenNow()
      ? screenName(screenNow())
      : '';
