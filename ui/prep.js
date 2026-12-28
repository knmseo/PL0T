'use strict';
/* Prep: think a project through before building it. The plan stays on the left, drawn like a git history: its parts and steps,
   every version it went through, and the notes. On the right, any number of chats side by side. They all know the same things. */
const R = { on: false, preps: [], id: null, tab: 'plan', open: [], at: null, more: new Set(), edit: null, v: null, stick: {}, wide: store.get('prepWide', 380) };
const prepNow = () => R.preps.find((p) => p.id === R.id) || null;
const chatOfTurn = (id) => { for (const p of R.preps) for (const c of p.chats) if (c.turns.some((t) => t.id === id)) return { prep: p, chat: c }; return null; };
const prepDo = (what, body = {}) => { if (T.offline) { say(w('offline'), 5000); return Promise.resolve({}); } return api('prep', { ...body, do: what }).catch((e) => { say(e.message, 5000); return {}; }); };
const keepPrep = () => store.set('prep:' + here(), { id: R.id, open: R.open, tab: R.tab });
const stepCount = (plan) => plan.parts.reduce((n, p) => n + p.steps.length, 0);
/* What Dev has already finished of this plan */
const builtSteps = (p) => new Set(T.chats.filter((c) => c.from?.prep === p.id && c.plan).flatMap((c) => c.plan.steps.filter((s) => s.done).map((s) => s.id)));

// ---------- which page is open ----------
const pageSession = { get: () => { try { return sessionStorage.getItem('page'); } catch { return null; } }, set: (v) => { try { sessionStorage.setItem('page', v); } catch { /* not kept */ } } };
async function showPage(page) {
  R.on = page === 'prep' && !!P; pageSession.set(R.on ? 'prep' : 'dev'); document.body.classList.toggle('prepping', R.on); $('prep').hidden = !R.on;
  for (const b of $('page').children) b.setAttribute('aria-pressed', (b.dataset.page === 'prep') === R.on);
  if (!R.on) { if (P) { placePanes(); drawAll(); } return; } hideMenu(); if (!R.preps.length && !T.offline) { const r = await prepDo('make'); try { R.preps = (await (await fetch('api/prep' + location.search)).json()).preps; } catch { /* the news brings it */ } R.id = r.prep; R.open = [r.chat]; } drawPrep(); focusChat();
}
$('page').onclick = (e) => { const b = e.target.closest('[data-page]'); if (b) showPage(b.dataset.page); };
function takePrep(d, root) { R.preps = d.preps || []; const k = store.get('prep:' + root, {}); R.id = R.preps.some((p) => p.id === k.id) ? k.id : R.preps[0]?.id || null; R.open = k.open || []; R.tab = k.tab || 'plan'; }
function pickPrep(id) { R.id = id; R.edit = null; R.v = null; R.open = []; keepPrep(); drawPrep(); }

// ---------- the plan, on the left ----------
const chatName = (p, id) => { const c = p.chats.find((x) => x.id === id); return c ? c.title || w('r_newchat') : ''; };
function planTree(p) {
  const done = builtSteps(p), e = R.edit;
  if (!p.plan.parts.length) return `<p class="dim r_none">${w('r_noplan')}</p>`;
  return `${p.plan.goal && p.plan.goal !== p.title ? `<p class="r_goal">${esc(p.plan.goal)}</p>` : ''}<ol class="gplan">${p.plan.parts.map((x, i) => `<li class="gpart"><span class="node">*</span><div class="gline"><input class="bare" data-part="${x.id}" value="${esc(x.title)}" aria-label="${w('r_part')} ${i + 1}"><span class="dim">${x.steps.filter((s) => done.has(s.id)).length || ''}${x.steps.some((s) => done.has(s.id)) ? '/' + x.steps.length : ''}</span></div></li>${x.steps.map((s) => stepNode(p, s, done.has(s.id), e?.id === s.id)).join('')}<li class="gadd"><button data-r="addstep" data-id="${x.id}">+ ${w('step')}</button></li>`).join('')}</ol><div class="acts"><button data-r="addpart">+ ${w('r_part')}</button></div>`;
}
function stepNode(p, s, done, edit) {
  const open = R.more.has(s.id);
  return `<li class="gstep${done ? ' done' : ''}${open ? ' open' : ''}"><span class="node">${done ? 'x' : 'o'}</span><button class="gline" data-r="step" data-id="${s.id}" aria-expanded="${open}">${esc(s.title)}</button>${!open ? '' : edit ? `<form class="gform" data-rform="step"><label>${w('r_title')}<input type="text" name="title" value="${esc(s.title)}"></label><label>${w('r_detail')}<textarea name="detail" rows="5">${esc(s.detail)}</textarea></label><label>${w('doneWhen')}<input type="text" name="check" value="${esc(s.check)}"></label><label>${w('r_files')}<input type="text" name="files" value="${esc(s.files.join(', '))}"></label><div class="acts"><button class="main">${w('r_save')}</button><button type="button" data-r="noedit">${w('cancel')}</button></div></form>`
    : `<div class="gmore">${s.detail ? `<div class="md">${md(s.detail)}</div>` : ''}${s.check ? `<p><span class="lab">${w('doneWhen')}</span><br>${esc(s.check)}</p>` : ''}${s.files.length ? `<div class="chips">${s.files.map((f) => fileChip(f)).join('')}</div>` : ''}<div class="acts"><button data-r="about" data-id="${s.id}">${w('r_about')}</button><button data-r="edit" data-id="${s.id}">${w('y_edit')}</button><button data-r="up" data-id="${s.id}" aria-label="${w('r_up')}" title="${w('r_up')}">^</button><button data-r="down" data-id="${s.id}" aria-label="${w('r_down')}" title="${w('r_down')}">v</button><button data-r="cut" data-id="${s.id}">${w('remove')}</button></div></div>`}</li>`;
}
/* Newest first, like git log. Opening one shows what it changed and lets you go back to it. */
const planLog = (p) => p.log.length ? `<ol class="gplan glog">${[...p.log].reverse().map((v, i) => { const open = R.v === v.v; return `<li class="gstep${open ? ' open' : ''}"><span class="node">*</span><button class="gline" data-r="version" data-v="${v.v}" aria-expanded="${open}"><span class="hi">${esc(v.message)}</span><br><span class="dim">v${v.v}, ${v.by === 'you' ? w('you') : 'Claude'}${v.chat && chatName(p, v.chat) ? `, ${esc(chatName(p, v.chat))}` : ''}, ${ago(v.at)}</span></button>${open ? `<div class="gmore">${v.diff.map((d) => `<div class="gd ${{ '+': 'add', '-': 'del', '~': 'mod' }[d.k]}"><b>${d.k}</b><span>${d.order ? w('r_order') : (d.part ? `${w('r_part')}: ` : d.goal ? `${w('goal')}: ` : '') + esc(d.t)}${d.was ? `<br><span class="dim">${w('r_was')} ${esc(d.was)}</span>` : ''}</span></div>`).join('')}${i ? `<div class="acts"><button data-r="back" data-v="${v.v}">${w('r_back')}</button></div>` : ''}</div>` : ''}</li>`; }).join('')}</ol>` : `<p class="dim r_none">${w('r_nolog')}</p>`;
const noteList = (p) => [['decision', 'r_decided'], ['fact', 'r_learned']].map(([k, t]) => { const l = p.notes.filter((n) => n.kind === k); return l.length ? `<h3>${w(t)}</h3><ul class="notes">${l.map((n) => `<li><span>${esc(n.text)}</span><button class="x2" data-r="dropnote" data-id="${n.id}" aria-label="${w('remove')}: ${esc(n.text)}" title="${w('remove')}">x</button></li>`).join('')}</ul>` : ''; }).join('') || `<p class="dim r_none">${w('r_nonotes')}</p>`;

// ---------- the chats, on the right ----------
/* As many side by side as fit; opening one more closes the oldest */
const room = () => Math.max(1, Math.floor($('prepChats').clientWidth / 400));
function chatsShown(p) { let l = R.open.map((id) => p.chats.find((c) => c.id === id)).filter(Boolean); if (!l.length && p.chats.length) l = [p.chats[p.chats.length - 1]]; return l.slice(-room()); }
function prepTurn(p, c, t, last) {
  let h = `<article class="turn">${youSaid(t)}${claudeSaid(t)}<div class="ans">`; if (t.running) return h + doing(t.doing, t.at, t.id) + '</div></article>';
  if (t.full) h += `<div class="md">${md(t.full)}</div>`; if (t.error) h += trouble(t, last ? `<button data-r="again" data-id="${t.id}">${w('again')}</button>` : '');
  const v = t.v && p.log.find((x) => x.v === t.v), n = (t.notes || []).filter((id) => p.notes.some((x) => x.id === id)).length;
  if (v || n) h += `<div class="kept">${v ? `<button data-r="see" data-v="${v.v}"><b>v${v.v}</b> ${esc(v.message)}</button>` : ''}${n ? `<button data-r="seenotes">+ ${num(n, 'r_notesN')}</button>` : ''}</div>`;
  if (t.report?.asks.length) h += asksBox(t, last); return h + '</div></article>';
}
function drawPrep() {
  if (!R.on || !P) return; const p = prepNow(), el = $('prep'); el.style.setProperty('--side', R.wide + 'px');
  if (!el.firstChild) { el.innerHTML = '<aside id="prepPlan" aria-label="Plan"><div class="r1"></div><div class="scroll" tabindex="-1"></div><div class="r3"></div></aside><div id="prepBar"></div><section id="prepChats"><div class="r1"></div><div class="cols"></div></section>'; new ResizeObserver(() => drawPrep()).observe($('prepChats')); }
  const [a, sc, d] = $('prepPlan').children, [top, cols] = $('prepChats').children; if (!p) { put(a, `<div class="acts"><button class="main" data-r="new">+ ${w('r_new')}</button></div>`); put(sc, ''); put(d, ''); put(top, ''); cols.innerHTML = ''; return; }
  const v = p.log.at(-1)?.v || 0;
  put(a, `<div class="chead">${R.preps.length > 1 ? `<select data-rpick aria-label="${w('plans')}">${R.preps.map((x) => `<option value="${x.id}"${x === p ? ' selected' : ''}>${esc(x.title || w('r_untitled'))}</option>`).join('')}</select>` : `<h1>${esc(p.title || w('r_untitled'))}</h1>`}<span class="gap"></span><button data-r="menu" aria-label="${w('r_more')}" title="${w('r_more')}">...</button></div><div class="seg" role="group">${[['plan', w('plan1')], ['log', `${w('r_history')} ${p.log.length || ''}`], ['notes', `${w('r_notes')} ${p.notes.length || ''}`]].map(([k, t]) => `<button data-rtab="${k}" aria-pressed="${R.tab === k}">${t.trim()}</button>`).join('')}</div>`);
  if (!(sc.contains(document.activeElement) && document.activeElement.matches('input,textarea'))) { const at = sc.dataset.of === p.id + R.tab ? sc.scrollTop : 0; put(sc, R.tab === 'log' ? planLog(p) : R.tab === 'notes' ? noteList(p) : planTree(p)); sc.scrollTop = at; sc.dataset.of = p.id + R.tab; }
  put(d, R.tab === 'notes' ? `<form data-rform="note" class="r"><input type="text" name="text" data-keep="note:${p.id}" placeholder="${w('r_addnote')}" aria-label="${w('r_addnote')}"><button>${w('r_add')}</button></form>` : p.plan.parts.length ? `<div class="r"><span class="dim">v${v}, ${num(stepCount(p.plan), 'stepsN')}</span><button class="main" data-r="use">${w('r_use')}</button></div>` : '');
  const shown = chatsShown(p), blank = shown.some((c) => !c.turns.length);
  put(top, `<div class="chead"><div class="seg" role="group" aria-label="${w('chats')}">${p.chats.map((c) => `<button data-rchat="${c.id}" aria-pressed="${shown.includes(c)}">${c.turns.some((t) => t.running) ? '* ' : ''}${esc(c.title || w('r_newchat'))}</button>`).join('')}</div><span class="gap"></span><button data-r="newchat"${blank ? ' disabled' : ''}>+ ${w('r_addchat')}</button></div>`);
  if (!shown.some((c) => c.id === R.at)) R.at = shown.at(-1)?.id || null;
  for (const e of [...cols.children]) if (!shown.some((c) => c.id === e.dataset.chat)) e.remove();
  shown.forEach((c, i) => {
    let e = cols.querySelector(`.pcol[data-chat="${c.id}"]`); if (!e) { e = document.createElement('article'); e.className = 'pcol talk'; e.dataset.chat = c.id; e.innerHTML = '<div class="p1"></div><div class="scroll" tabindex="-1"><div class="t3"></div></div><div class="t4"></div>'; stayDown(e.children[1], c.id); }
    if (cols.children[i] !== e) cols.insertBefore(e, cols.children[i] || null); e.classList.toggle('at', c.id === R.at && shown.length > 1); const [n, s, f] = e.children, busy = c.turns.some((t) => t.running);
    put(n, `<div class="chead"><b class="hi">${esc(c.title || w('r_newchat'))}</b><span class="gap"></span>${shown.length > 1 ? `<button class="x2" data-r="hide" data-id="${c.id}" aria-label="${w('close')}" title="${w('close')}">x</button>` : ''}</div>`);
    put(s.firstChild, c.turns.length ? c.turns.map((t, j) => prepTurn(p, c, t, j === c.turns.length - 1)).join('') : `<div class="blank">${p.chats.length > 1 ? '' : smallLogo()}<p class="hi">${w(p.chats.length > 1 ? 'r_blank2' : 'r_blank')}</p><ul class="how">${[1, 2, 3].map((k) => w((p.chats.length > 1 ? 'r_more' : 'r_how') + k)).filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul></div>`);
    put(f, composer('prep:' + c.id, w('r_hint'), busy ? w('waiting') : w('r_send'), '', '')); f.querySelector('.main').disabled = busy; if (R.stick[c.id] !== false && c.turns.length) s.scrollTop = s.scrollHeight;
  });
}
function stayDown(sc, id) { let was = 0; sc.addEventListener('scroll', () => { if (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 30) R.stick[id] = true; else if (sc.scrollTop < was) R.stick[id] = false; was = sc.scrollTop; }, { passive: true }); const o = new ResizeObserver(() => { if (R.stick[id] !== false && sc.querySelector('.turn')) sc.scrollTop = sc.scrollHeight; }); o.observe(sc); o.observe(sc.firstChild); }
const focusChat = (id = R.at) => { R.at = id; $('prepChats').querySelector(`.pcol[data-chat="${id}"] .t4 textarea`)?.focus({ preventScroll: true }); };
function openChat(id) { const p = prepNow(), shown = chatsShown(p).map((c) => c.id); R.open = [...shown.filter((x) => x !== id), id]; R.at = id; keepPrep(); drawPrep(); focusChat(id); }

// ---------- saying something ----------
async function prepSay(at, text) {
  text = text.trim(); if (!at || !text || !mayRun()) return false; if (at.chat.turns.some((t) => t.running)) { say(w('busy')); return false; }
  R.stick[at.chat.id] = true; const r = await prepDo('say', { prep: at.prep.id, chat: at.chat.id, text, options: agentOptions() }); return !!(r.started || r.chat);
}
const prepEdit = (change) => { const p = prepNow(), plan = structuredClone(p.plan); if (change(plan) === false) return; p.plan = plan; prepDo('edit', { prep: p.id, plan }); drawPrep(); };
const findStep = (plan, id) => { for (const x of plan.parts) { const i = x.steps.findIndex((s) => s.id === id); if (i >= 0) return [x, i]; } return []; };

// ---------- taking a plan into Dev ----------
async function pickParts(p) { if (p.plan.parts.length < 2) return []; const v = await askFor(w('r_which'), p.plan.parts.map((x) => ({ check: true, on: true, label: `${x.title} (${num(x.steps.length, 'stepsN')})` })), w('r_use')); return v && p.plan.parts.filter((_, i) => v[i]).map((x) => x.id); }
async function takePlan(prep, parts, chat = null) { if (!mayRun()) return; const r = await prepDo('take', { prep, parts, chat }); if (r.busy) return say(w('busy')); if (!r.chat) return say(w('r_nothing')); if (!T.chats.some((c) => c.id === r.chat)) await new Promise((ok) => setTimeout(ok, 120)); pickChat(r.chat); T.steps = true; S.mode = 'plan'; if (R.on) await showPage('dev'); if (!S.tree) useLayout({ dir: 'row', r: .5, a: 'map', b: 'chat' }); else showPane('chat'); keepPanes(); drawTalk(); }
async function importPlan(id) { const p = R.preps.find((x) => x.id === id), parts = await pickParts(p); if (!parts || (p.plan.parts.length > 1 && !parts.length)) return; takePlan(id, parts); }

// ---------- clicks, typing and keys ----------
$('prep').addEventListener('click', async (e) => {
  const t = e.target.closest('button'); if (!t) { const c = e.target.closest('.pcol'); if (c && R.at !== c.dataset.chat) { R.at = c.dataset.chat; drawPrep(); } return; }
  const d = t.dataset, p = prepNow(), at = t.closest('.pcol') && chatOfTurnOr(t.closest('.pcol').dataset.chat);
  if (d.rtab) { R.tab = d.rtab; R.edit = null; keepPrep(); drawPrep(); } else if (d.rchat) { const shown = chatsShown(p).map((c) => c.id); if (shown.includes(d.rchat) && shown.length > 1) { R.open = shown.filter((x) => x !== d.rchat); keepPrep(); drawPrep(); } else openChat(d.rchat); }
  else if (d.pick) { const [id, i, j] = d.pick.split(':'), x = turnOf2(id), a = x.report.asks[i]; if (x.report.asks.length > 1) { const k = T.picks[id] ||= {}; if (k[i] === +j) delete k[i]; else k[i] = +j; drawPrep(); } else prepSay(chatOfTurn(id), `${a.question}\n${a.options[j].label}`); }
  else if (d.answers) sendAnswers(turnOf2(d.answers)); else if (d.stop) api('stop', { id: d.stop }).catch(() => {}); else if ('accounts' in d) openSettings('accounts'); else if (d.go) { await showPage('dev'); openFile(d.go, null, +d.line || null); }
  else if (d.r) prepClick(d.r, d, p, at, t);
});
const chatOfTurnOr = (id) => { const p = prepNow(), c = p?.chats.find((x) => x.id === id); return c ? { prep: p, chat: c } : null; };
async function prepClick(what, d, p, at, t) {
  if (what === 'step') { R.more.has(d.id) ? R.more.delete(d.id) : R.more.add(d.id); if (R.edit?.id === d.id) R.edit = null; drawPrep(); } else if (what === 'edit') { R.edit = { id: d.id }; drawPrep(); $('prepPlan').querySelector('.gform input')?.focus(); } else if (what === 'noedit') { R.edit = null; document.activeElement.blur(); drawPrep(); }
  else if (what === 'cut') prepEdit((x) => { const [a, i] = findStep(x, d.id); a.steps.splice(i, 1); }); else if (what === 'up' || what === 'down') prepEdit((x) => { const [a, i] = findStep(x, d.id), k = x.parts.indexOf(a), to = i + (what === 'up' ? -1 : 1), [s] = a.steps.splice(i, 1); if (to >= 0 && to <= a.steps.length) a.steps.splice(to, 0, s); else { const b = x.parts[k + (what === 'up' ? -1 : 1)]; if (!b) return false; what === 'up' ? b.steps.push(s) : b.steps.unshift(s); } });
  else if (what === 'addstep') { const v = await askFor(w('r_newstep'), [{ label: w('r_title') }, { label: w('r_detail'), tall: true, free: true }], w('r_add')); if (v?.[0].trim()) prepEdit((x) => { x.parts.find((y) => y.id === d.id).steps.push({ title: v[0], detail: v[1], check: '', files: [] }); }); }
  else if (what === 'addpart') { const v = await askFor(w('r_newpart'), [{ label: w('r_title') }], w('r_add')); if (v?.[0].trim()) prepEdit((x) => { x.parts.push({ title: v[0], steps: [] }); }); }
  else if (what === 'about') { const [a, i] = findStep(p.plan, d.id), c = R.at || chatsShown(p)[0].id, k = 'prep:' + c; T.draft[k] = `${w('r_aboutText')} "${a.steps[i].title}": `; const f = $('prepChats').querySelector(`[data-keep="${k}"]`); f.value = T.draft[k]; tall(f); f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
  else if (what === 'version') { R.v = R.v === +d.v ? null : +d.v; drawPrep(); } else if (what === 'see') { R.tab = 'log'; R.v = +d.v; drawPrep(); } else if (what === 'seenotes') { R.tab = 'notes'; drawPrep(); } else if (what === 'back') { if (await sure(`${w('r_backSure')} ${d.v}?`, w('r_back'))) { R.tab = 'plan'; prepDo('back', { prep: p.id, v: +d.v }); } }
  else if (what === 'dropnote') prepDo('note', { prep: p.id, id: d.id, drop: true }); else if (what === 'newchat') { const r = await prepDo('chat', { prep: p.id }); if (r.chat) { await new Promise((ok) => setTimeout(ok, 60)); openChat(r.chat); } } else if (what === 'hide') { R.open = chatsShown(p).map((c) => c.id).filter((x) => x !== d.id); keepPrep(); drawPrep(); }
  else if (what === 'again') { const x = turnOf2(d.id); prepSay(at, x.text); } else if (what === 'use') importPlan(p.id); else if (what === 'new') { const r = await prepDo('make'); if (r.prep) { await new Promise((ok) => setTimeout(ok, 60)); pickPrep(r.prep); focusChat(chatsShown(prepNow())[0].id); } }
  else if (what === 'menu') { const b = t.getBoundingClientRect(), c = p.chats.find((x) => x.id === R.at); openMenu(b.left, b.bottom + 4, [['r_new', () => prepClick('new', {})], ['r_rename', async () => { const v = await askFor(w('r_rename'), [{ value: p.title }], w('r_save')); if (v) prepDo('rename', { prep: p.id, title: v[0] }); }], ['r_drop', async () => { if (await sure(w('r_dropSure'), w('g_drop'))) prepDo('drop', { prep: p.id }); }], null, ['r_renameChat', c ? async () => { const v = await askFor(w('r_renameChat'), [{ value: c.title }], w('r_save')); if (v) prepDo('rename', { prep: p.id, chat: c.id, title: v[0] }); } : null], ['r_dropChat', c && p.chats.length > 1 ? async () => { if (await sure(w('r_dropChatSure'), w('g_drop'))) prepDo('dropChat', { prep: p.id, chat: c.id }); } : null]]); }
}
$('prep').addEventListener('input', (e) => { const k = e.target.dataset.keep; if (!k) return; T.draft[k] = e.target.value; if (k.startsWith('answer:')) countAnswers(turnOf2(k.split(':')[1])); if (e.target.matches('textarea')) tall(e.target); });
$('prep').addEventListener('focusin', (e) => { const c = e.target.closest('.pcol'); if (c && R.at !== c.dataset.chat) { R.at = c.dataset.chat; for (const x of $('prepChats').querySelectorAll('.pcol')) x.classList.toggle('at', x === c); } });
$('prep').addEventListener('change', (e) => { const t = e.target; if ('rpick' in t.dataset) pickPrep(t.value); else if (t.dataset.part) prepEdit((x) => { const a = x.parts.find((y) => y.id === t.dataset.part); if (t.value.trim()) a.title = t.value.trim(); }); });
$('prep').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target, p = prepNow(), what = f.dataset.rform, key = f.dataset.form;
  if (what === 'step') { const v = Object.fromEntries(new FormData(f)), id = R.edit.id; R.edit = null; document.activeElement.blur(); prepEdit((x) => { const [a, i] = findStep(x, id); if (a) Object.assign(a.steps[i], { title: v.title.trim() || a.steps[i].title, detail: v.detail.trim(), check: v.check.trim(), files: v.files.split(',').map((y) => y.trim()).filter(Boolean) }); }); }
  else if (what === 'note') { const k = 'note:' + p.id, x = f.elements.text.value; f.elements.text.value = ''; delete T.draft[k]; if (x.trim()) prepDo('note', { prep: p.id, text: x, kind: 'decision' }); }
  else if (key) { const at = chatOfTurnOr(key.slice(5)), t = at.chat.turns.at(-1), set = t?.report?.asks.length > 1 ? answersText(t) : '', text = [set, (T.draft[key] || '').trim()].filter(Boolean).join('\n\n'); if (await prepSay(at, text)) { delete T.draft[key]; const x = f.querySelector('textarea'); if (x) { x.value = ''; tall(x); } if (set) dropAnswers(t); drawPrep(); } }
});
function hearPrep(m) {
  if (m.type === 'prep') { const i = R.preps.findIndex((p) => p.id === m.prep.id); if (i < 0) R.preps.unshift(m.prep); else R.preps[i] = m.prep; if (!R.id) R.id = m.prep.id; }
  else if (m.type === 'prepGone') { R.preps = R.preps.filter((p) => p.id !== m.gone); if (R.id === m.gone) { R.id = R.preps[0]?.id || null; R.open = []; } }
  else { const t = turnOf2(m.turn); if (t) t.doing = m.doing; } drawPrep(); if (m.type !== 'prepDoing') drawTalk();
}
/* The border between the plan and the chats */
$('prep').addEventListener('pointerdown', (e) => { if (e.target.id !== 'prepBar') return; e.preventDefault(); const move = (x) => { R.wide = Math.round(Math.max(260, Math.min(innerWidth - 420, x.clientX))); drawPrep(); }, up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); store.set('prepWide', R.wide); }; addEventListener('pointermove', move); addEventListener('pointerup', up); });
function prepKey(e, cmd, typing, hot) {
  const done = () => { e.preventDefault(); return true; }, c = e.code, id = cmd?.id; if (typing && !hot) { if (talkKey(e)) return true; if (c === 'Escape') { e.target.blur(); return done(); } return true; }
  if (['settings', 'projects', 'page', 'more', 'less', 'stop'].includes(id)) { done(); if (id === 'stop') { const t = prepNow()?.chats.find((x) => x.id === R.at)?.turns.find((x) => x.running); if (t) api('stop', { id: t.id }).catch(() => {}); } else cmd.run(); return true; }
  const p = prepNow(); if (!p) return true; const l = chatsShown(p), i = l.findIndex((x) => x.id === R.at), to = { focusLeft: -1, focusRight: 1 }[id]; if (to) { done(); if (l[i + to]) { focusChat(l[i + to].id); drawPrep(); } } else if (id === 'close' && l.length > 1) { done(); prepClick('hide', { id: R.at }, p); } else if (id === 'prompt') { done(); focusChat(); } return true;
}
