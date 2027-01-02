/* The Preview panel: your project as it runs. */
import { api } from '../../shared/api.js';
import { $, esc } from '../../shared/dom.js';
import { openMenu, say } from '../../shared/menu.js';
import { put } from '../../shared/parts.js';
import { store } from '../../shared/store.js';
import { num, w } from '../../shared/text.js';
import { here } from '../../shell/home.js';
import { openPage } from '../../shell/start.js';
import { P, S, bodyOf } from '../../shell/state.js';
import { Tiles } from '../../shell/tiles.js';
import { setMode } from '../chat/chat.js';
import { APP_BUTTONS, appNote, appSetup } from './app.js';
import { designClick, drawDesign } from './design.js';
import { FR, fitFrame, frameOf, livePage, pickBtn, pickIn, sayInChat, showIn, sizeSeg } from './frame.js';

export const PV = { s: null, at: '/', title: '', errs: [], open: '', setup: false, asked: false };

async function loadPreview() {
  if (PV.asked) return;
  PV.asked = true;
  try {
    PV.s = await (await fetch('api/preview' + location.search)).json();
  } catch {
    PV.asked = false;
    return;
  }
  const kept = store.get('preview:' + here());
  if (PV.at === '/')
    PV.at = kept || (PV.s.kind === 'files' && !PV.s.pages.includes('/index.html') && PV.s.pages[0]) || '/';
  drawPreview();
}

export async function previewDo(what, more = {}) {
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
    ${line('app', 'pa_app', 'pa_appWhy', appSetup(s.app))}
    ${line('address', 'pv_address', 'pv_addressWhy', `<span class="pvrow"><input type="text" name="url" value="${esc(s.url)}" placeholder="http://localhost:3000" aria-label="${w('pv_address')}" spellcheck="false" autocomplete="off"></span>`)}
    <div class="acts"><button class="main">${w('pv_show')}</button>${now !== 'none' ? `<button type="button" data-pv="setup">${w('cancel')}</button>` : ''}</div></form>`;
}

export const logBox = (s) => (s.log ? `<pre class="pvlog">${esc(s.log)}</pre>` : '');

function previewNote(s) {
  if (PV.setup || s.kind === 'none')
    return (
      (s.kind === 'none'
        ? `<div class="blank"><p class="hi">${w('pv_none')}</p><p class="dim">${w('pv_noneWhy')}</p></div>`
        : '') + previewSetup(s)
    );
  if (s.kind === 'app') return appNote(s.app);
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

/* While you type an address, the bar is left alone */
const typingIn = (el) => {
  const a = document.activeElement;
  return el.contains(a) && a.matches('input') && a.value !== a.defaultValue;
};

const previewTop = (s) =>
  `<div class="fbar"><button data-pv="reload" title="${w('pv_reload')}" aria-label="${w('pv_reload')}">${w('pv_reload')}</button><form data-pvgo><input type="text" value="${esc(PV.at)}" aria-label="${w('pv_page')}" spellcheck="false" autocomplete="off"></form>${s.pages.length > 1 && s.kind === 'files' ? `<button data-pv="pages" class="tog" title="${w('pv_pages')}" aria-label="${w('pv_pages')}">v</button>` : ''}<button data-pv="more" aria-label="${w('f_more')}" title="${w('f_more')}">...</button></div><div class="fbar">${sizeSeg('preview')}<span class="gap"></span>${pickBtn('preview')}</div>`;

const oneError = (x) =>
  `<p>${esc(x.text)}${x.n > 1 ? ` <span class="dim">x${x.n}</span>` : ''}${x.where ? `<br><span class="dim">${esc(x.where)}</span>` : ''}</p>`;

function previewFoot(s, n) {
  if (PV.open === 'log')
    return `${logBox(s) || `<p class="dim">${w('nothing')}</p>`}<div class="acts"><button data-pv="log">${w('close')}</button></div>`;
  const open = PV.open === 'errs';
  return `<div class="r"><button class="tog" data-pv="errs" aria-expanded="${open}">${open ? '[-]' : '[+]'} <span class="warn">! ${num(n, 'pv_errors')}</span></button><button data-pv="fix">${w('pv_fix')}</button></div>${open ? `<div class="pverrs">${PV.errs.map(oneError).join('')}</div>` : ''}`;
}

/* The page itself. It is only loaded again when it comes from somewhere else. */
function showPage(f, s) {
  if (!typingIn(f.top)) put(f.top, previewTop(s));
  const key = s.origin + ' ' + (s.real || s.kind);
  if (FR.preview.src === key) return;
  FR.preview.src = key;
  FR.preview.pick = false;
  f.el.src = s.origin + PV.at;
  fitFrame('preview');
}

export function drawPreview() {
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
  if (!livePage(s)) {
    showIn('preview', '');
    PV.errs = [];
  }
  if (live) showPage(f, s);
  else {
    const was = f.note.querySelector('.pvlog');
    const up = was && was.scrollHeight - was.scrollTop - was.clientHeight > 30 ? was.scrollTop : null; // you are reading further up
    put(f.note, previewNote(s));
    const said = f.note.querySelector('.pvlog');
    if (said) said.scrollTop = up ?? said.scrollHeight;
  }
  f.foot.hidden = !live || (!n && PV.open !== 'log');
  if (f.foot.hidden) return;
  put(f.foot, previewFoot(s, n));
  const l = PV.open === 'log' && f.foot.querySelector('.pvlog');
  if (l) l.scrollTop = l.scrollHeight;
}

/* What the buttons in Preview do, by the word in data-pv. s: what the app says about the preview */
const BUTTONS = {
  reload: () => {
    PV.errs = [];
    FR.preview.src = '';
    drawPreview();
  },
  setup: () => {
    PV.setup = !PV.setup;
    drawPreview();
  },
  files: () => previewDo('set', { kind: 'files' }),
  start: ({ d }) => previewDo(d.pv),
  errs: ({ d }) => {
    PV.open = PV.open === d.pv ? '' : d.pv;
    drawPreview();
  },
  pages: ({ menu, s }) => menu(s.pages.slice(0, 40).map((p) => ['', () => goPreview(p), '', esc(p)])),
  fix: () =>
    sayInChat({
      mode: 'code',
      text: `${w('pv_fixSay')} ${PV.at}:\n${PV.errs
        .slice(0, 8)
        .map((x) => `- ${x.text}${x.where ? ` (${x.where})` : ''}`)
        .join('\n')}`,
    }),
  asklog: ({ s }) =>
    sayInChat({
      mode: 'code',
      text: `${w('pv_logSay')} \`${s.cmd}\`:\n\`\`\`\n${s.log.split('\n').slice(-30).join('\n')}\n\`\`\``,
    }),
  more: ({ menu, s }) =>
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
    ]),
};
Object.assign(BUTTONS, APP_BUTTONS);
BUTTONS.stop = BUTTONS.start;
BUTTONS.install = BUTTONS.start;
BUTTONS.log = BUTTONS.errs;

export function listenToPreview() {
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
        build: v.get('build'),
        run: v.get('run'),
        ...(kind === 'app' ? { dir: String(v.get('appdir') || '').replace(/^\/+|\/+$/g, '') } : {}),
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
  $('main').addEventListener('change', (e) => {
    if (e.target.matches('[data-pvsave]')) previewDo('app', { what: 'save', on: e.target.checked });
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
    return BUTTONS[d.pv]?.({ d, menu, s });
  });
}
