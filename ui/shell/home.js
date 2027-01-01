/* Choosing a project: the list, a folder on this computer, or one from GitHub. arrange.js takes over once a project is open. */
import { nameWindow } from './notice.js';
import { T, running, stateOf } from '../panels/chat/state.js';
import { stepCount } from '../prep/plan.js';
import { chooseProject } from '../prep/share.js';
import { R, newPrep, openPrep, pageSession, prepDo, prepTitle } from '../prep/state.js';
import { api } from '../shared/api.js';
import { $, esc } from '../shared/dom.js';
import { openMenu, say } from '../shared/menu.js';
import { sure } from '../shared/parts.js';
import { ago, base, num, w } from '../shared/text.js';
import { keyText } from './commands.js';
import { drawNew } from './news.js';
import { P } from './state.js';

export const H = { list: [], at: null, get: null, make: null, error: '' };
/* The logo: large on the main page, where the T comes apart, and small everywhere else */
const LOGO = String.raw`       ___________ ____    __________ ______________   ___       /\   .
      /           \   /   /          /             /  /   /  _   \/
     /    ___     /  /   /    __     \_____     ___\  \__/  /_/     '
    /    /__/    /  /   /    / /__    /   /    /           '   .
   /            /  /   /    / // /   /   /    /
  /    ________/  /   /    /_// /   /   /__  /   '    .
 /    /     /    /____       /_/   /   __  \/    _
/    /     /          \           /   /  \__    /_/  .
\___/      \__________/__________/    \____/  '`;
export const smallLogo = () =>
  `<pre class="logo" aria-hidden="true">${esc(String.raw` ___ _     ___ _____
| _ \ |   / __|_   _|
|  _/ |__/ // / | |
|_| |____|___/  |_|`)}</pre>`;
export const here = () => P?.root || P?.name || (R.on ? 'prep:' + R.id : '');
export const session = {
  get: () => {
    try {
      return sessionStorage.getItem('in');
    } catch {
      return null;
    }
  },
  set: (v) => {
    try {
      v ? sessionStorage.setItem('in', v) : sessionStorage.removeItem('in');
    } catch {
      /* not kept */
    }
  },
};

// ---------- choosing a project ----------
const busyNow = () =>
  running() || T.chats.some((c) => c.building) || T.posts.some((p) => stateOf(p) === 'answering');

export async function openProject(path) {
  if (busyNow() && !(await sure(w('h_running'), w('h_leave')))) return;
  const r = await api('open', { path }).catch((e) => ({ why: 'failed', said: e.message }));
  if (r.ok) {
    session.set('-');
    pageSession.set('');
    location.reload();
    return;
  }
  if (P) return say(w('h_' + r.why), 4000);
  H.error = r.why;
  drawHome();
}

export async function allProjects() {
  if (busyNow() && !(await sure(w('h_running'), w('h_leave')))) return;
  session.set(null);
  pageSession.set('');
  await api('close').catch(() => {});
  location.reload();
}

export async function projectMenu() {
  const r = $('name').getBoundingClientRect();
  if (R.on)
    return openMenu(
      r.left,
      r.bottom + 4,
      [
        ...R.preps
          .filter((x) => x.id !== R.id)
          .slice(0, 8)
          .map((x) => ['', () => openPrep(x.id), '', esc(prepTitle(x))]),
        null,
        ['r_new', newPrep],
        ['h_all', allProjects, keyText('projects')],
      ].filter((x, i) => x || i),
    );
  try {
    H.list = (await (await fetch('api/home' + location.search)).json()).list;
  } catch {
    /* keep the old list */
  }
  openMenu(
    r.left,
    r.bottom + 4,
    [
      ...H.list
        .filter((x) => !x.gone && x.path !== here())
        .slice(0, 8)
        .map((x) => ['', () => openProject(x.path), '', `${esc(x.name)} <small>${esc(x.in)}</small>`]),
      null,
      ['h_all', allProjects, keyText('projects')],
    ].filter((x, i) => x || i),
  );
}

async function goBrowse(path) {
  const r = await fetch(
    'api/browse?' + new URLSearchParams([...new URLSearchParams(location.search), ['path', path]]),
  )
    .then((x) => x.json())
    .catch(() => ({ error: 'nofolder' }));
  H.error = r.error || '';
  if (r.dirs) H.at = r;
  drawHome();
  if (r.dirs) {
    $('home').querySelector('.hlist')?.scrollTo(0, 0);
    ($('home').querySelector('.hlist .hrow') || $('home').querySelector('[data-hopen]'))?.focus();
  }
}

/* The start page: code projects on the left, projects still being thought through on the right. They have nothing to do with each other. */
const side = (page, rows, first, acts) =>
  `<section data-side="${page}" aria-labelledby="h${page}"><h1 id="h${page}">${w('pg_' + page)}</h1><p class="dim">${w('pg_' + page + '_why')}</p>${rows ? `<div class="hlist">${rows}</div>` : `<p class="hi">${w(first)}</p>`}<div class="acts">${acts}</div></section>`;
const hrow = (open, name, note, right, x, off = '') =>
  `<div class="hline"><button class="hrow" ${open}${off}><b>${esc(name)}</b> <span class="dim">${note}</span></button><span class="dim">${right}</span>${x}</div>`;
const devSide = (bad) =>
  side(
    'dev',
    H.list
      .map((x) =>
        hrow(
          `data-hopen="${esc(x.path)}"`,
          x.name,
          esc(x.in) + (x.gone ? `, ${w('h_gone')}` : ''),
          x.at ? ago(x.at) : '',
          `<button class="ic" data-hforget="${esc(x.path)}" title="${w('h_forget')}" aria-label="${w('h_forget')}: ${esc(x.name)}">x</button>`,
          x.gone ? ' disabled' : '',
        ),
      )
      .join('') + bad,
    'h_first',
    `<button data-hmake>${w('h_make')}</button><button data-hbrowse${H.list.length ? '' : ' class="main"'}>${w('h_browse')}</button><button data-hget>${w('h_get')}</button>`,
  );
const prepSide = () =>
  side(
    'prep',
    [...R.preps]
      .sort((a, b) => b.active - a.active)
      .map((p) => {
        const n = p.plans.reduce((k, x) => k + stepCount(x.plan), 0);
        const on = p.turns.some((t) => t.running);
        return hrow(
          `data-hprep="${p.id}"`,
          prepTitle(p),
          on
            ? w('pl_working')
            : !n
              ? w('r_noplan2')
              : (p.plans.length > 1 ? num(p.plans.length, 'pl_plansN') + ', ' : '') + num(n, 'stepsN'),
          ago(p.active),
          `<button class="ic" data-hdrop="${p.id}" title="${w('r_drop')}" aria-label="${w('r_drop')}: ${esc(prepTitle(p))}">x</button>`,
        );
      })
      .join(''),
    'h_firstPrep',
    `<button data-hprepnew${R.preps.length ? '' : ' class="main"'}>${w('r_new')}</button><button data-hprepfile title="${w('sh_openWhy')}">${w('sh_open')}</button>`,
  );
/* A new project starts as an empty folder */
const makeHtml = (m, bad) =>
  `<h1>${w('h_make')}</h1><form><label><span class="dim">${w('h_name')}</span><input type="text" id="hname" value="${esc(m.name)}" spellcheck="false" autocomplete="off"></label><label><span class="dim">${w('h_into')}</span><input type="text" id="hinto" value="${esc(m.into)}" spellcheck="false" autocomplete="off"></label><button hidden></button></form>${bad}<div class="acts"><button data-hback>${w('back')}</button><button class="main" data-hmakeit>${w('h_makeit')}</button></div>`;

async function makeIt() {
  const m = H.make;
  m.name = $('hname').value;
  m.into = $('hinto').value;
  const r = await api('make', m).catch((e) => ({ why: 'failed' }));
  if (r.ok) return openProject(r.path);
  H.error = r.why === 'there' ? 'thereAlready' : r.why;
  drawHome();
  $('hname').focus();
}

const parentOf = () => (H.list.find((x) => !x.gone)?.path || '').replace(/[\\/][^\\/]+$/, '') || '~';

export function drawHome() {
  if (P || R.on) return; // something on the main page can finish after you've gone somewhere else
  const el = $('home');
  const a = H.at;
  const g = H.get;
  document.body.classList.add('nohome');
  el.hidden = false;
  for (const e of document.querySelectorAll('[data-w]')) e.textContent = w(e.dataset.w);
  nameWindow('PL0T');
  const bad = H.error ? `<p class="warn">! ${w('h_' + H.error)}</p>` : '';
  const start = !g && !a && !H.make;
  el.innerHTML =
    `<div class="hin${start ? ' first' : ''}">${start ? '' : smallLogo()}` +
    (g
      ? getHtml(g, bad)
      : a
        ? `<h1>${w('h_browse')}</h1><form data-hform><input type="text" id="hpath" value="${esc(a.path)}" aria-label="${w('h_path')}" spellcheck="false" autocomplete="off"></form><div class="seg">${a.places.map((p) => `<button data-hgo="${esc(p.path)}" aria-pressed="${p.path === a.path}">${esc(p.name)}</button>`).join('')}</div>${bad}
    <div class="hlist">${a.up ? `<button class="hrow" data-hgo="${esc(a.up)}"><span class="dim">..</span></button>` : ''}${a.dirs.map((d) => `<div class="hline"><button class="hrow" data-hgo="${esc(d.path)}"><span class="${d.git ? 'hi' : ''}">${esc(d.name)}/</span>${d.git ? ' <span class="tag solved">git</span>' : ''}</button>${d.git ? `<button data-hopen="${esc(d.path)}">${w('open')}</button>` : ''}</div>`).join('') || `<p class="dim">${w('h_nofolders')}</p>`}</div>
    <div class="acts"><button data-hback>${w('back')}</button><button class="main" data-hopen="${esc(a.path)}"${a.big ? ` disabled title="${w('h_big')}"` : ''}>${w('h_openThis')} ${esc(base(a.path.replace(/\\/g, '/')) || a.path)}</button></div>`
        : H.make
          ? makeHtml(H.make, bad)
          : `<div class="mast"><pre class="logo big" role="img" aria-label="PL0T">${esc(LOGO)}</pre>${window.VERSION ? `<span class="ver">v${esc(window.VERSION)}</span>` : ''}</div><div class="two1">${devSide(bad)}${prepSide()}</div>`) +
    '</div>';
  drawNew();
  if (document.activeElement === document.body)
    (
      ((g || H.make) && el.querySelector('input')) ||
      el.querySelector('.hrow:not(:disabled)') ||
      el.querySelector('[data-hbrowse]')
    )?.focus();
}

// ---------- downloading a project from GitHub ----------
const repoRows = (g) => {
  if (g.busy) return '';
  const q = g.from.trim().toLowerCase();
  const l = (g.rows || []).filter((x) => !q || x.repo.toLowerCase().includes(q));
  return !g.rows
    ? `<p class="dim"><span class="spin"></span> ${w('checking')}</p>`
    : l
        .slice(0, 60)
        .map(
          (x) =>
            `<div class="hline"><button class="hrow" type="button" data-hrepo="${esc(x.repo)}"><b>${esc(x.repo)}</b> <span class="dim">${esc(x.note)}</span></button><span class="dim">${x.private ? w('h_private') : ''}</span><span class="dim">${ago(x.at)}</span></div>`,
        )
        .join('');
};
const getHtml = (g, bad) =>
  `<h1>${w('h_get')}</h1><form><label><span class="dim">${w('h_from')}</span><input type="text" id="hfrom" value="${esc(g.from)}" placeholder="owner/project" spellcheck="false" autocomplete="off"${g.busy ? ' disabled' : ''}></label><label><span class="dim">${w('h_into')}</span><input type="text" id="hinto" value="${esc(g.into)}" spellcheck="false" autocomplete="off"${g.busy ? ' disabled' : ''}></label><button hidden></button></form>${bad}${g.said ? `<pre>${esc(g.said)}</pre>` : ''}${g.note ? `<p class="dim">${w(g.note)}</p>` : ''}<p id="hpart">${g.busy ? `<span class="spin"></span> ${w('h_getting')}` : ''}</p><div class="hlist" id="hrepos">${repoRows(g)}</div><div class="acts"><button data-hback>${w(g.busy ? 'stop' : 'back')}</button>${g.busy ? '' : `<button class="main" data-hrepo-go>${w('h_download')}</button>`}</div>`;

async function startGet() {
  H.at = null;
  H.error = '';
  const g = (H.get = { from: '', into: '', rows: null });
  drawHome();
  $('hfrom').focus();
  const r = await fetch('api/repos' + location.search)
    .then((x) => x.json())
    .catch(() => ({ why: 'failed' }));
  if (H.get !== g) return;
  g.rows = r.rows || [];
  g.into ||= r.into || H.list.find((x) => !x.gone)?.path.replace(/[\\/][^\\/]+$/, '') || '~';
  if (r.why) g.note = r.why === 'nogh' || r.why === 'signedout' ? 'h_signin' : '';
  g.from = $('hfrom').value;
  drawHome();
  const f = $('hfrom');
  f.focus();
  f.setSelectionRange(f.value.length, f.value.length);
}

async function getIt() {
  const g = H.get;
  if (!g || g.busy || !g.from.trim()) return;
  g.into = $('hinto').value;
  g.busy = true;
  g.said = '';
  H.error = '';
  drawHome();
  const r = await api('download', { from: g.from, to: g.into }).catch((e) => ({
    why: 'failed',
    said: e.message,
  }));
  g.busy = false;
  if (r.ok) return openProject(r.path);
  if (r.why === 'there') {
    H.error = 'there';
    g.said = r.dest;
  } else {
    H.error = r.why;
    g.said = r.said || '';
  }
  if (H.get === g) drawHome();
}

export function downloadNews(d) {
  const el = $('hpart');
  if (el && H.get?.busy)
    el.innerHTML = `<span class="spin"></span> ${w('h_getting')} ${esc(d.name)} ${d.part === 'Receiving objects' ? d.n + '%' : ''}`;
}

export function homeKey(e) {
  // up and down move through the rows, left and right change sides
  const el = $('home');
  const c = e.code;
  const side = document.activeElement?.closest('[data-side]') || el.querySelector('[data-side]');
  const box = side || el;
  const l = [...box.querySelectorAll('.hrow:not(:disabled),[data-side] .acts button')];
  const i = l.indexOf(document.activeElement);
  if (c === 'ArrowDown' || c === 'ArrowUp') {
    e.preventDefault();
    l[Math.max(0, Math.min(l.length - 1, i + (c === 'ArrowDown' ? 1 : -1)))]?.focus();
  } else if ((c === 'ArrowLeft' || c === 'ArrowRight') && side && !e.target.matches('input')) {
    e.preventDefault();
    const o = el.querySelector(`[data-side="${c === 'ArrowLeft' ? 'dev' : 'prep'}"]`);
    const m = [...o.querySelectorAll('.hrow:not(:disabled),.acts button')];
    if (o !== side) m[Math.max(0, Math.min(i, m.length - 1))]?.focus();
  } else if (c === 'Escape' && (H.at || H.make || (H.get && !H.get.busy))) {
    e.preventDefault();
    H.at = H.get = H.make = null;
    H.error = '';
    drawHome();
  } else if (c === 'Backspace' && H.at?.up && !e.target.matches('input')) {
    e.preventDefault();
    goBrowse(H.at.up);
  }
}

export function listenToHome() {
  $('home').addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const d = t.dataset;
    if ('hopen' in d) openProject(d.hopen);
    else if ('hprep' in d) openPrep(d.hprep);
    else if ('hprepnew' in d) newPrep();
    else if ('hprepfile' in d) chooseProject();
    else if ('hdrop' in d) {
      if (await sure(w('r_dropSure'), w('g_drop'))) {
        await prepDo('drop', { prep: d.hdrop });
        R.preps = R.preps.filter((p) => p.id !== d.hdrop);
        drawHome();
      }
    } else if ('hgo' in d) goBrowse(d.hgo);
    else if ('hmakeit' in d) makeIt();
    else if ('hmake' in d) {
      H.error = '';
      H.make = { name: '', into: parentOf() };
      drawHome();
      $('hname').focus();
    } else if ('hbrowse' in d) {
      goBrowse(H.list[0] ? H.list[0].path.replace(/[\\/][^\\/]+$/, '') || '~' : '~');
    } else if ('hback' in d) {
      if (H.get?.busy) {
        api('stopDownload').catch(() => {});
        return;
      }
      H.at = H.get = H.make = null;
      H.error = '';
      drawHome();
    } else if ('hget' in d) startGet();
    else if ('hrepo' in d) {
      H.get.from = d.hrepo;
      getIt();
    } else if ('hrepoGo' in d) {
      H.get.from = $('hfrom').value;
      getIt();
    } else if ('hforget' in d) {
      H.list = (await api('forget', { path: d.hforget })).list;
      drawHome();
    }
  });
  $('home').addEventListener('submit', (e) => {
    e.preventDefault();
    if (H.make) makeIt();
    else if (H.get) {
      H.get.from = $('hfrom').value;
      getIt();
    } else goBrowse($('hpath').value);
  });
  $('home').addEventListener('input', (e) => {
    if (e.target.id === 'hfrom') {
      H.get.from = e.target.value;
      $('hrepos').innerHTML = repoRows(H.get);
    }
    if (e.target.id === 'hinto') H.get.into = e.target.value;
  });
}
