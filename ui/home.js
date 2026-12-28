'use strict';
/* Getting started, one small choice at a time: first a project, then a layout. Nothing opens that you didn't pick. */
const H = { list: [], at: null, get: null, error: '' };
const here = () => P?.root || P?.name || '';
const session = { get: () => { try { return sessionStorage.getItem('in'); } catch { return null; } }, set: (v) => { try { v ? sessionStorage.setItem('in', v) : sessionStorage.removeItem('in'); } catch { /* not kept */ } } };

// ---------- choosing a project ----------
const busyNow = () => running() || T.chats.some((c) => c.building) || T.posts.some((p) => stateOf(p) === 'answering');
async function openProject(path) {
  if (T.offline) return enterProject(); if (busyNow() && !await sure(w('h_running'), w('h_leave'))) return;
  const r = await api('open', { path }).catch((e) => ({ why: 'failed', said: e.message })); if (r.ok) { session.set(null); location.reload(); return; } if (P) return say(w('h_' + r.why), 4000); H.error = r.why; drawHome();
}
async function allProjects() { if (T.offline) return say(w('offline'), 5000); if (busyNow() && !await sure(w('h_running'), w('h_leave'))) return; session.set(null); await api('close').catch(() => {}); location.reload(); }
async function projectMenu() { const r = $('name').getBoundingClientRect(); if (!T.offline) try { H.list = (await (await fetch('api/home' + location.search)).json()).list; } catch { /* keep the old list */ } openMenu(r.left, r.bottom + 4, [...H.list.filter((x) => !x.gone && x.path !== here()).slice(0, 8).map((x) => ['', () => openProject(x.path), '', `${esc(x.name)} <small>${esc(x.in)}</small>`]), null, ['h_all', allProjects, keyText('projects')]].filter((x, i) => x || i)); }
async function goBrowse(path) { const r = await fetch('api/browse?' + new URLSearchParams([...new URLSearchParams(location.search), ['path', path]])).then((x) => x.json()).catch(() => ({ error: 'nofolder' })); H.error = r.error || ''; if (r.dirs) H.at = r; drawHome(); if (r.dirs) { $('home').querySelector('.hlist')?.scrollTo(0, 0); ($('home').querySelector('.hlist .hrow') || $('home').querySelector('[data-hopen]'))?.focus(); } }
function drawHome() {
  const el = $('home'), a = H.at, g = H.get; document.body.classList.add('nohome'); el.hidden = false; for (const e of document.querySelectorAll('[data-w]')) e.textContent = w(e.dataset.w); document.title = 'PL0T'; const bad = H.error ? `<p class="warn">! ${w('h_' + H.error)}</p>` : '';
  el.innerHTML = '<div class="hin">' + (g ? getHtml(g, bad) : a ? `<h1>${w('h_browse')}</h1><form data-hform><input type="text" id="hpath" value="${esc(a.path)}" aria-label="${w('h_path')}" spellcheck="false" autocomplete="off"></form><div class="seg">${a.places.map((p) => `<button data-hgo="${esc(p.path)}" aria-pressed="${p.path === a.path}">${esc(p.name)}</button>`).join('')}</div>${bad}
    <div class="hlist">${a.up ? `<button class="hrow" data-hgo="${esc(a.up)}"><span class="dim">..</span></button>` : ''}${a.dirs.map((d) => `<div class="hline"><button class="hrow" data-hgo="${esc(d.path)}"><span class="${d.git ? 'hi' : ''}">${esc(d.name)}/</span>${d.git ? ' <span class="tag solved">git</span>' : ''}</button>${d.git ? `<button data-hopen="${esc(d.path)}">${w('open')}</button>` : ''}</div>`).join('') || `<p class="dim">${w('h_nofolders')}</p>`}</div>
    <div class="acts"><button data-hback>${w('back')}</button><button class="main" data-hopen="${esc(a.path)}"${a.big ? ` disabled title="${w('h_big')}"` : ''}>${w('h_openThis')} ${esc(base(a.path.replace(/\\/g, '/')) || a.path)}</button></div>`
    : `<pre class="logo" aria-hidden="true">${esc(LOGO)}</pre>${H.list.length ? `<p class="dim">${w('h_pick')}</p><div class="hlist">${H.list.map((x) => `<div class="hline"><button class="hrow" data-hopen="${esc(x.path)}"${x.gone ? ' disabled' : ''}><b>${esc(x.name)}</b> <span class="dim">${esc(x.in)}${x.gone ? `, ${w('h_gone')}` : ''}</span></button><span class="dim">${x.at ? ago(x.at) : ''}</span><button class="ic" data-hforget="${esc(x.path)}" title="${w('h_forget')}" aria-label="${w('h_forget')}: ${esc(x.name)}">x</button></div>`).join('')}</div>` : `<p class="hi">${w('h_first')}</p><p class="dim">${w('h_firstWhy')}</p>`}${bad}<div class="acts"><button${H.list.length ? '' : ' class="main"'} data-hbrowse>${w('h_browse')}</button><button data-hget>${w('h_get')}</button></div>`) + '</div>';
  if (document.activeElement === document.body) ((g && el.querySelector('input')) || el.querySelector('.hrow:not(:disabled)') || el.querySelector('[data-hbrowse]'))?.focus();
}
$('home').addEventListener('click', async (e) => { const t = e.target.closest('button'); if (!t) return; const d = t.dataset; if ('hopen' in d) openProject(d.hopen); else if ('hgo' in d) goBrowse(d.hgo); else if ('hbrowse' in d) { if (T.offline) say(w('offline'), 5000); else goBrowse(H.list[0] ? H.list[0].path.replace(/[\\/][^\\/]+$/, '') || '~' : '~'); } else if ('hback' in d) { if (H.get?.busy) { api('stopDownload').catch(() => {}); return; } H.at = H.get = null; H.error = ''; drawHome(); } else if ('hget' in d) startGet(); else if ('hrepo' in d) { H.get.from = d.hrepo; getIt(); } else if ('hrepoGo' in d) { H.get.from = $('hfrom').value; getIt(); } else if ('hforget' in d) { if (T.offline) return say(w('offline'), 5000); H.list = (await api('forget', { path: d.hforget })).list; drawHome(); } });
$('home').addEventListener('submit', (e) => { e.preventDefault(); if (H.get) { H.get.from = $('hfrom').value; getIt(); } else goBrowse($('hpath').value); });
$('home').addEventListener('input', (e) => { if (e.target.id === 'hfrom') { H.get.from = e.target.value; $('hrepos').innerHTML = repoRows(H.get); } if (e.target.id === 'hinto') H.get.into = e.target.value; });

// ---------- downloading a project from GitHub ----------
const repoRows = (g) => { if (g.busy) return ''; const q = g.from.trim().toLowerCase(), l = (g.rows || []).filter((x) => !q || x.repo.toLowerCase().includes(q)); return !g.rows ? `<p class="dim"><span class="spin"></span> ${w('checking')}</p>` : l.slice(0, 60).map((x) => `<div class="hline"><button class="hrow" type="button" data-hrepo="${esc(x.repo)}"><b>${esc(x.repo)}</b> <span class="dim">${esc(x.note)}</span></button><span class="dim">${x.private ? w('h_private') : ''}</span><span class="dim">${ago(x.at)}</span></div>`).join(''); };
const getHtml = (g, bad) => `<h1>${w('h_get')}</h1><form><label><span class="dim">${w('h_from')}</span><input type="text" id="hfrom" value="${esc(g.from)}" placeholder="owner/project" spellcheck="false" autocomplete="off"${g.busy ? ' disabled' : ''}></label><label><span class="dim">${w('h_into')}</span><input type="text" id="hinto" value="${esc(g.into)}" spellcheck="false" autocomplete="off"${g.busy ? ' disabled' : ''}></label><button hidden></button></form>${bad}${g.said ? `<pre>${esc(g.said)}</pre>` : ''}${g.note ? `<p class="dim">${w(g.note)}</p>` : ''}<p id="hpart">${g.busy ? `<span class="spin"></span> ${w('h_getting')}` : ''}</p><div class="hlist" id="hrepos">${repoRows(g)}</div><div class="acts"><button data-hback>${w(g.busy ? 'stop' : 'back')}</button>${g.busy ? '' : `<button class="main" data-hrepo-go>${w('h_download')}</button>`}</div>`;
async function startGet() { if (T.offline) return say(w('offline'), 5000); H.at = null; H.error = ''; const g = H.get = { from: '', into: '', rows: null }; drawHome(); $('hfrom').focus(); const r = await fetch('api/repos' + location.search).then((x) => x.json()).catch(() => ({ why: 'failed' })); if (H.get !== g) return; g.rows = r.rows || []; g.into ||= r.into || H.list.find((x) => !x.gone)?.path.replace(/[\\/][^\\/]+$/, '') || '~'; if (r.why) g.note = r.why === 'nogh' || r.why === 'signedout' ? 'h_signin' : ''; g.from = $('hfrom').value; drawHome(); const f = $('hfrom'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
async function getIt() { const g = H.get; if (!g || g.busy || !g.from.trim()) return; g.into = $('hinto').value; g.busy = true; g.said = ''; H.error = ''; drawHome(); const r = await api('download', { from: g.from, to: g.into }).catch((e) => ({ why: 'failed', said: e.message })); g.busy = false; if (r.ok) return openProject(r.path); if (r.why === 'there') { H.error = 'there'; g.said = r.dest; } else { H.error = r.why; g.said = r.said || ''; } if (H.get === g) drawHome(); }
function downloadNews(d) { const el = $('hpart'); if (el && H.get?.busy) el.innerHTML = `<span class="spin"></span> ${w('h_getting')} ${esc(d.name)} ${d.part === 'Receiving objects' ? d.n + '%' : ''}`; }
function homeKey(e) { // arrows move through the rows
  const el = $('home'), l = [...el.querySelectorAll('.hrow:not(:disabled)')], i = l.indexOf(document.activeElement), c = e.code; if (c === 'ArrowDown' || c === 'ArrowUp') { e.preventDefault(); l[Math.max(0, Math.min(l.length - 1, i + (c === 'ArrowDown' ? 1 : -1)))]?.focus(); } else if (c === 'Escape' && (H.at || (H.get && !H.get.busy))) { e.preventDefault(); H.at = H.get = null; H.error = ''; drawHome(); } else if (c === 'Backspace' && H.at?.up && !e.target.matches('input')) { e.preventDefault(); goBrowse(H.at.up); }
}

// ---------- choosing a layout ----------
const PRESETS = [
  { id: 'look', tree: 'map' }, { id: 'build', tree: { dir: 'row', r: .5, a: 'map', b: 'chat' } }, { id: 'ask', tree: { dir: 'row', r: .5, a: 'map', b: 'ask' } }, { id: 'commit', tree: { dir: 'row', r: .4, a: 'git', b: 'diff' } },
];
const named = () => store.get('layouts', []).filter((l) => l && l.name && Tiles.valid(l.tree, FIXED));
const paneNames = (tree) => Tiles.leaves(tree).filter((x) => FIXED.includes(x)).map((x) => w('p_' + x)).join(', ');
/* On a tall, narrow window, side by side becomes one above the other */
const turn = (t) => (typeof t === 'string' || $('main').clientWidth >= 820 ? t : { ...t, dir: 'col', a: turn(t.a), b: turn(t.b) });
function useLayout(tree, code = false) {
  Object.assign(S, { full: null, docs: [], act: null, last: null, was: {}, auto: true, tree: turn(tree), off: new Set(FIXED.filter((id) => !Tiles.has(tree, id) && !(id === 'code' && code))) }); S.pins.clear();
  syncPanes(); drawAll(); frameMap(); focusPane(Tiles.has(tree, 'chat') ? 'chat' : Tiles.leaves(S.tree)[0]); if (Tiles.has(tree, 'git')) loadGit();
}
function carryOnLayout() { const k = S.saved; if (!k?.tree) return; restorePanes(k); drawAll(); frameMap(); focusPane(S.focus); }
function closeAll() { S.saved = store.get('tiles:' + here(), null); Object.assign(S, { full: null, docs: [], act: null, last: null, tree: null, off: new Set(FIXED) }); S.pins.clear(); document.activeElement?.blur?.(); syncPanes(); drawAll(); }
async function saveLayout() {
  let tree = S.tree; for (const id of Tiles.leaves(tree)) if (!FIXED.includes(id) || id === 'code') tree = Tiles.remove(tree, id).tree; if (!tree) return say(w('y_nothing'));
  const v = await askFor(w('y_save'), [{ hint: w('y_hint') }], w('g_save')); if (!v) return; store.set('layouts', [...named().filter((l) => l.name !== v[0]), { name: v[0].slice(0, 60), tree }]); say(`${w('y_saved')}: ${v[0]}`);
}
/* What you see while no panel is open */
function drawStart() {
  const el = $('empty'); if (el.hidden || !P) return; const k = S.saved?.tree ? S.saved : null, mine = named(); let n = 0;
  const row = (attr, name, what, extra = '') => `<div class="hline"><button class="hrow" ${attr} data-n="${++n}"><span class="acc">${n < 10 ? n : ' '}</span> <b>${esc(name)}</b> <span class="dim">${esc(what)}</span></button>${extra}</div>`;
  const html = `<div class="hin"><h1>${esc(P.name)}</h1><p class="dim">${w('y_what')}</p><div class="hlist">${k ? row('data-lay="last"', w('y_last'), [paneNames(k.tree), ...(k.docs || []).map((d) => base(d.path))].filter(Boolean).join(', ')) : ''}${PRESETS.map((p) => row(`data-lay="${p.id}"`, w('y_' + p.id), paneNames(p.tree))).join('')}${mine.map((l, i) => row(`data-mine="${i}"`, l.name, paneNames(l.tree), `<button class="ic" data-unlay="${i}" title="${w('y_delete')}" aria-label="${w('y_delete')}: ${esc(l.name)}">x</button>`)).join('')}</div><p class="dim">${w('y_one')}</p><div class="seg">${FIXED.filter((id) => id !== 'code' && id !== 'diff').map((id) => `<button data-show="${id}">${w('p_' + id)}</button>`).join('')}</div></div>`;
  if (el.last !== html) { el.last = html; el.innerHTML = html; } if (document.activeElement === document.body) el.querySelector('.hrow')?.focus();
}
$('empty').addEventListener('click', (e) => { const t = e.target.closest('button'); if (!t) return; const d = t.dataset; if (d.lay) d.lay === 'last' ? carryOnLayout() : useLayout(PRESETS.find((p) => p.id === d.lay).tree); else if (d.mine) useLayout(named()[d.mine].tree); else if (d.unlay) { store.set('layouts', named().filter((_, i) => i !== +d.unlay)); drawStart(); } });
function startKey(e) { const el = $('empty'), l = [...el.querySelectorAll('.hrow')], i = l.indexOf(document.activeElement), m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code); if (m) { const b = el.querySelector(`[data-n="${m[1]}"]`); if (!b) return false; e.preventDefault(); b.click(); return true; } if (e.code === 'ArrowDown' || e.code === 'ArrowUp') { e.preventDefault(); l[Math.max(0, Math.min(l.length - 1, i + (e.code === 'ArrowDown' ? 1 : -1)))]?.focus(); return true; } return false; }
function layoutMenu() {
  const r = $('bPanes').getBoundingClientRect(), open = !!S.tree, item = (name, tree) => ['', () => useLayout(tree), '', `${esc(name)} <small>${esc(paneNames(tree))}</small>`];
  const items = [...PRESETS.map((p) => item(w('y_' + p.id), p.tree)), ...named().map((l) => item(l.name, l.tree)), null, ['y_save', open ? saveLayout : null], ['y_close', open ? closeAll : null], null, ['c_less', level() > 0 ? () => setLevel(level() - 1) : null, keyText('less')], ['c_more', level() < 2 ? () => setLevel(level() + 1) : null, keyText('more')]];
  if (S.docs.length) items.push(null, ...S.docs.map((d, i) => ['', () => focusPane(d.id), keyText('file_' + (i + 1)), `${d.id === S.act ? '&gt;' : '&nbsp;'} ${esc(base(d.path))} <small>${esc(dirOf(d.path))}</small>`]), ['closeFiles', () => { S.docs = []; S.pins.clear(); S.act = null; S.full = null; S.focus = 'map'; syncPanes(); drawAll(); if (S.auto) fit(); focusPane('map'); }]);
  openMenu(r.left, r.bottom + 4, items);
}
$('bPanes').onclick = (e) => { e.stopPropagation(); $('menu').hidden ? layoutMenu() : hideMenu(); };
$('name').onclick = (e) => { e.stopPropagation(); $('menu').hidden ? projectMenu() : hideMenu(); };
