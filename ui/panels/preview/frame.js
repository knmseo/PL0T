/* A page inside a frame. It has an address of its own and can't reach PL0T. What it tells PL0T (core/preview/inside.js) is only ever shown as text. */
import { $, esc } from '../../shared/dom.js';
import { hideMenu, say } from '../../shared/menu.js';
import { tall } from '../../shared/parts.js';
import { store } from '../../shared/store.js';
import { w } from '../../shared/text.js';
import { commandFor, runCommand } from '../../shell/commands.js';
import { here } from '../../shell/home.js';
import { drawTitles, setFocus } from '../../shell/pane-view.js';
import { openPage } from '../../shell/start.js';
import { P, S, bodyOf } from '../../shell/state.js';
import { elsewhere } from '../../shell/windows.js';
import { focusPrompt } from '../chat/refs.js';
import { T } from '../chat/state.js';
import { appTitle } from './app.js';
import { drawDesign, screenName, screenNow } from './design.js';
import { PV, drawPreview } from './preview.js';

const SIZES = { fill: null, phone: [390, 844], tablet: [820, 1180], desktop: [1440, 900] };
export const FR = {}; // the frames, by panel

const sizeOf = (id) => store.get('size:' + id);

export function frameOf(id) {
  const host = bodyOf(id);
  if (FR[id]) return FR[id];
  host.innerHTML = `<div class="t1"></div><div class="fbox" hidden><iframe title="${esc(w('p_' + id))}" referrerpolicy="no-referrer" sandbox="allow-scripts${id === 'preview' ? ' allow-same-origin allow-forms allow-modals allow-popups allow-downloads' : ''}"${id === 'preview' ? ' allow="clipboard-write; fullscreen"' : ''}></iframe></div><div class="scroll fnote" tabindex="-1"></div><div class="t4"></div>`;
  const [top, box, note, foot] = host.children;
  const f = (FR[id] = { host, top, box, note, foot, el: box.firstChild, src: '', pick: false });
  new ResizeObserver(() => fitFrame(id)).observe(box);
  return f;
}

/* A phone or a desktop is shown at its real width, made smaller when the panel is narrower than that */
export function fitFrame(id) {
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

export const showIn = (id, url) => {
  const f = FR[id];
  if (f.src === url) return;
  f.src = url;
  f.pick = false;
  if (url) f.el.src = url;
  else f.el.removeAttribute('src');
};
const tellFrame = (id, m) => FR[id]?.el.contentWindow?.postMessage({ pl0t: 1, ...m }, '*');

export function pickIn(id, on) {
  FR[id].pick = on;
  tellFrame(id, { do: 'pick', on });
  id === 'preview' ? drawPreview() : drawDesign();
  if (on) {
    FR[id].el.focus();
    say(w('f_pointHint'), 4000);
  }
}

export const sizeSeg = (id) =>
  `<div class="seg" role="group" aria-label="${w('f_size')}">${Object.keys(SIZES)
    .map((k) => `<button data-size="${k}" aria-pressed="${sizeOf(id) === k}">${w('f_' + k)}</button>`)
    .join('')}</div>`;
export const pickBtn = (id) =>
  `<button data-point aria-pressed="${!!FR[id].pick}" class="${FR[id].pick ? 'on' : ''}" title="${w('f_pointWhy')}">${w(FR[id].pick ? 'f_pointing' : 'f_point')}</button>`;

// ---------- what the page in the frame says ----------
let outAt = 0;
let errSoon = 0;

/* The part you clicked goes to the chat, where you say what should change */
function pointed(id, el) {
  if (id === 'design') el.at = '';
  focus();
  sayInChat({
    refs: [{ path: '', el }],
    mode: id === 'design' ? 'design' : S.mode === 'design' ? 'code' : null,
  });
}

export function sayInChat({ refs = [], text = '', mode = null }) {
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

// ---------- Preview ----------
export const livePage = (s) =>
  s.kind === 'address' ||
  (s.kind === 'files' && s.pages.length > 0) ||
  (s.kind === 'run' && s.status === 'running');

export const frameTitle = (id) =>
  id === 'preview'
    ? PV.s?.kind === 'app'
      ? appTitle(PV.s.app)
      : PV.title || (PV.s && livePage(PV.s) ? PV.at : '')
    : screenNow()
      ? screenName(screenNow())
      : '';

const cutText = (x, n) => (typeof x === 'string' ? x.slice(0, n) : '');

/* What a page inside a frame can tell PL0T, by the word in k. Nothing it says is trusted: only text, and cut short. */
const HEARD = {
  ready(id) {
    if (id === 'preview' && PV.errs.length) {
      PV.errs = [];
      drawPreview();
    }
    if (FR[id].pick) tellFrame(id, { do: 'pick', on: true });
  },
  at(id, m) {
    if (id !== 'preview' || !/^\//.test(m.at)) return;
    const was = PV.at;
    PV.title = cutText(m.title, 120);
    PV.at = cutText(m.at, 500);
    if (was !== PV.at) {
      store.set('preview:' + here(), PV.at);
      drawPreview();
    }
    drawTitles();
  },
  error(id, m) {
    if (id !== 'preview') return;
    const x = { text: cutText(m.text, 600), where: cutText(m.where, 200) };
    const had = PV.errs.find((y) => y.text === x.text && y.where === x.where);
    if (had) had.n++;
    else if (PV.errs.length < 30) PV.errs.push({ ...x, n: 1 });
    if (!errSoon)
      errSoon = setTimeout(() => {
        errSoon = 0;
        drawPreview();
      }, 200);
  },
  out(id, m) {
    if (Date.now() - outAt <= 1000 || !/^https?:\/\//.test(m.url)) return;
    outAt = Date.now();
    openPage(cutText(m.url, 2000));
  },
  key(id, m) {
    const c = commandFor('Alt+' + (m.shift === true ? 'Shift+' : '') + cutText(m.code, 30));
    if (c?.group !== 'panes') return;
    focus();
    runCommand(c.id);
  },
  picked(id, m) {
    if (!FR[id].pick) return;
    FR[id].pick = false;
    $('note').classList.remove('on');
    id === 'preview' ? drawPreview() : drawDesign();
    if (!m.el || typeof m.el !== 'object') return;
    const kept = ['name', 'tag', 'text', 'sel', 'html', 'in', 'look', 'at'];
    pointed(id, Object.fromEntries(kept.map((k) => [k, cutText(m.el[k], 1200)])));
  },
};

export function hearFrames() {
  addEventListener('message', (e) => {
    const id = Object.keys(FR).find((k) => FR[k].el.contentWindow === e.source);
    const m = e.data;
    if (!id || !m || m.pl0t !== 1 || e.origin !== (id === 'preview' ? PV.s?.origin : 'null')) return;
    if (Object.hasOwn(HEARD, m.k)) HEARD[m.k](id, m);
  });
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
}
