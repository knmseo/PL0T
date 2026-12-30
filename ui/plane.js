'use strict';
/* An open space of boxes joined by lines. You can walk around in it, move boxes, and ask from any of them: beside it, from its edge, or about words you selected in it.
   It knows nothing about PL0T, chats or plans, so it can be used elsewhere: it's given boxes and says what you did. Where a box goes is worked out in planeLayout, which touches no screen, so test/plane.js can check it.

   A box: { id, up, side, at, grab, fresh, cls, head, body, foot, far }
     up     the box it hangs on, if any
     side   where it goes by itself: 'beside' its parent (a new thought) or 'under' it (the answer to it)
     at     where you put it: from its parent's corner, or on the space when it hangs on nothing. Leave it out for the usual place
     grab   true when you can ask from it
     fresh  a blank one you haven't sent yet: its line is dashed
     far    what it says when you're too far away to read the rest */
const PLANE = { w: 460, gx: 76, gy: 28, under: 22, near: 10, low: 30 };

/* Do two boxes touch, give or take a little air? */
const planeHit = (a, b, air = PLANE.near) => a.x < b.x + b.w + air && b.x < a.x + a.w + air && a.y < b.y + b.h + air && b.y < a.y + a.h + air;
/* The first place from here down that's free */
function planeDown(r, taken) { const x = { ...r }; for (;;) { const low = taken.filter((t) => planeHit(x, t)); if (!low.length) return x; x.y = Math.max(...low.map((t) => t.y + t.h)) + PLANE.gy; } }
/* The nearest shift, any way, that puts this group on free ground */
function planeNudge(group, taken) {
  const free = (dx, dy) => group.every((g) => { const r = { ...g, x: g.x + dx, y: g.y + dy }; return !taken.some((t) => planeHit(r, t)); }); if (free(0, 0)) return [0, 0];
  const go = new Map(); for (const g of group) for (const t of taken) for (const [k, v] of [['y', t.y + t.h + PLANE.gy - g.y], ['y', t.y - g.h - PLANE.gy - g.y], ['x', t.x + t.w + PLANE.gy - g.x], ['x', t.x - g.w - PLANE.gy - g.x]]) go.set(k + Math.round(v), [k, v]);
  const l = [...go.values()], ys = [0, ...l.filter((x) => x[0] === 'y').map((x) => x[1])], xs = [0, ...l.filter((x) => x[0] === 'x').map((x) => x[1])], all = []; for (const v of ys) all.push([0, v]); for (const v of xs) all.push([v, 0]); all.sort((a, b) => Math.abs(a[0]) + Math.abs(a[1]) - Math.abs(b[0]) - Math.abs(b[1]));
  return all.find(([a, b]) => free(a, b)) || [0, Math.max(...taken.map((t) => t.y + t.h)) + PLANE.gy - Math.min(...group.map((g) => g.y))];
}
/* Boxes with their size (w, h) -> where each goes. Nothing ever covers anything: a box that grew pushes what is below it down, and gives the room back when it shrinks.
   loose: lines that have no place yet. They're stacked below the rest, and the caller should keep where they went. */
function planeLayout(boxes) {
  const by = new Map(boxes.map((b) => [b.id, b])), kids = new Map(), out = new Map(), taken = [], loose = {}, rootOf = (b) => !b.up || !by.has(b.up); for (const b of boxes) if (!rootOf(b)) kids.set(b.up, [...(kids.get(b.up) || []), b]);
  const sticks = (b) => (kids.get(b.id) || []).filter((k) => k.side === 'under' && !k.at); // these go along as one block
  const block = (b) => { const l = [[b, 0]]; let h = b.h; for (const k of sticks(b)) { const x = block(k); for (const [y, d] of x.l) l.push([y, h + PLANE.under + d]); h += PLANE.under + x.h; } return { l, h, w: Math.max(...l.map(([y]) => y.w)) }; };
  const run = (todo) => { while (todo.length) {
    let i = 0; todo.forEach((t, k) => { if (t.y < todo[i].y || (t.y === todo[i].y && t.x < todo[i].x)) i = k; }); const [t] = todo.splice(i, 1), k = block(t.b), r = planeDown({ x: t.x, y: t.y, w: k.w, h: k.h }, taken); taken.push(r);
    for (const [b, d] of k.l) { const p = { x: r.x, y: r.y + d, w: b.w, h: b.h }; out.set(b.id, p); for (const c of kids.get(b.id) || []) if (c.side !== 'under' || c.at) todo.push({ b: c, x: p.x + (c.at ? c.at[0] : b.w + PLANE.gx), y: p.y + (c.at ? c.at[1] : 0) }); }
  } };
  const roots = boxes.filter(rootOf); run(roots.filter((b) => b.at).map((b) => ({ b, x: b.at[0], y: b.at[1] })));
  for (const b of roots.filter((x) => !x.at)) { const x = taken.length ? Math.min(...taken.map((t) => t.x)) : 0, y = taken.length ? Math.max(...taken.map((t) => t.y + t.h)) + PLANE.gy * 3 : 0; run([{ b, x, y }]); const p = out.get(b.id); loose[b.id] = [Math.round(p.x), Math.round(p.y)]; }
  return { box: out, loose, kids };
}
/* The line from a box to one that hangs on it: out of the side that faces it */
function planeLine(a, b) {
  const pin = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v)), curve = (x1, y1, x2, y2, flat) => { const k = Math.max(18, (flat ? Math.abs(x2 - x1) : Math.abs(y2 - y1)) / 2), s = flat ? Math.sign(x2 - x1) || 1 : Math.sign(y2 - y1) || 1; return flat ? `M${x1} ${y1}C${x1 + k * s} ${y1} ${x2 - k * s} ${y2} ${x2} ${y2}` : `M${x1} ${y1}C${x1} ${y1 + k * s} ${x2} ${y2 - k * s} ${x2} ${y2}`; }, by = b.y + Math.min(18, b.h / 2);
  if (b.x >= a.x + a.w - 4) return curve(a.x + a.w, pin(by, a.y + 18, a.y + a.h - 12), b.x, by, true); if (b.x + b.w <= a.x + 4) return curve(a.x, pin(by, a.y + 18, a.y + a.h - 12), b.x + b.w, by, true);
  const x = b.x + 24; return b.y >= a.y + a.h - 4 ? curve(pin(x, a.x + 24, a.x + a.w - 24), a.y + a.h, x, b.y, false) : curve(pin(x, a.x + 24, a.x + a.w - 24), a.y, x, b.y + b.h, false);
}

class Plane {
  /* on: what the owner does with it
       put(el, html)                 fills part of a box without losing what is being typed
       ask({ from, at, words, soft }) make a blank box here. soft: after a click that may turn into a double click, so don't walk to it at once
       leave(id)                     you pressed somewhere else (id: the box, or null): drop blank boxes with nothing in them. true when one went
       moved(spots, quiet)           { id: [x, y] or null } to remember
       pick(id), drop(id), menu(id, x, y), keep(state), kept(key)
       wheel()                       'scroll', 'zoom' or 'auto'
       words                         { more, less, ask } for the few buttons it has itself */
  constructor(host, on) {
    Object.assign(this, { host, on, key: null, view: { x: 0, y: 0, z: 1 }, el: new Map(), boxes: [], box: new Map(), kids: new Map(), pick: null, open: new Set(), undo: [] }); host.classList.add('plane');
    host.innerHTML = '<div class="pview" tabindex="0"><div class="pworld"><svg class="plines"></svg><div class="pall"></div><div class="pghost" hidden></div></div><button class="pask" tabindex="-1" hidden></button></div>'; this.pane = host.firstChild; [this.world, this.askBtn] = this.pane.children; [this.svg, this.all, this.ghost] = this.world.children;
    this.sizes = new ResizeObserver(() => { cancelAnimationFrame(this.soon); this.soon = requestAnimationFrame(() => this.lay()); }); this.panes = new ResizeObserver(() => { const r = this.pane, was = this.room, now = r.clientWidth ? [r.clientWidth, r.clientHeight] : null; if (now) this.room = now; if (!this.shown) return this.lay(); if (!now || !was || (was[0] === now[0] && was[1] === now[1])) return; this.view.x += (now[0] - was[0]) / 2; this.view.y += (now[1] - was[1]) / 2; this.look(); if (this.pick) this.show(this.pick); }); this.panes.observe(this.pane); this.listen();
  }
  get(id) { return this.boxes.find((b) => b.id === id) || null; }

  // ---------- drawing ----------
  draw(boxes, { key, start } = {}) {
    if (key !== this.key) { const k = this.on.kept(key) || {}; Object.assign(this, { key, shown: false, view: k.view || null, open: new Set(k.open || []), pick: null, undo: [] }); for (const e of this.el.values()) { this.sizes.unobserve(e); e.remove(); } this.el.clear(); }
    this.boxes = boxes; this.start = start; const now = new Set(boxes.map((b) => b.id)); for (const [id, e] of this.el) if (!now.has(id)) { this.sizes.unobserve(e); e.remove(); this.el.delete(id); } if (this.pick && !now.has(this.pick)) this.pick = null;
    for (const b of boxes) {
      let e = this.el.get(b.id); if (!e) { e = document.createElement('article'); e.dataset.box = b.id; e.innerHTML = '<div class="pbh"></div><div class="pbb"></div><button class="pbm" tabindex="-1"></button><div class="pbf"></div><i class="pbe r"></i><i class="pbe b"></i><i class="pbe l"></i><div class="pfar" aria-hidden="true"></div>'; e.style.width = PLANE.w + 'px'; this.all.append(e); this.el.set(b.id, e); this.sizes.observe(e); }
      const c = `pb ${b.cls || ''}${b.grab ? ' grab' : ''}`; if (e.kind !== c) { const was = ['pick', 'cut', 'open', 'lifted'].filter((x) => e.classList.contains(x)); e.className = c; e.classList.add(...was); e.kind = c; } const [h, m, , f] = e.children; this.on.put(h, b.head || ''); this.on.put(m, b.body || ''); this.on.put(f, b.foot || ''); this.on.put(e.lastChild, b.far || '');
    }
    this.lay();
  }
  lay() {
    if (this.drag?.on || !this.key || !this.pane.clientWidth) return;
    for (const b of this.boxes) { const e = this.el.get(b.id), m = e.children[1], open = this.open.has(b.id); e.classList.toggle('open', open); const cut = !open && m.scrollHeight > m.clientHeight + 4; e.classList.toggle('cut', cut); const t = cut ? this.on.words.more : open ? this.on.words.less : ''; if (e.children[2].textContent !== t) e.children[2].textContent = t; }
    for (const b of this.boxes) { const e = this.el.get(b.id); b.w = PLANE.w; b.h = e.offsetHeight; } const L = planeLayout(this.boxes); this.box = L.box; this.kids = L.kids;
    for (const [id, r] of L.box) this.set(id, r.x, r.y); this.lines(); this.mark(); if (!this.shown) this.first(); if (Object.keys(L.loose).length && this.boxes.length) this.on.moved(L.loose, true);
  }
  set(id, x, y) { const s = this.el.get(id).style; s.left = x + 'px'; s.top = y + 'px'; }
  lines() { this.svg.innerHTML = this.boxes.filter((b) => b.up && this.box.has(b.up)).map((b) => `<path class="${b.side === 'under' ? 'u' : ''}${b.fresh ? ' new' : ''}${this.pick && (b.id === this.pick || b.up === this.pick) ? ' on' : ''}" d="${planeLine(this.box.get(b.up), this.box.get(b.id))}"/>`).join('') + '<path class="pull" hidden/>'; }
  mark() { for (const [id, e] of this.el) e.classList.toggle('pick', id === this.pick); }
  choose(id, tell = true) { if (this.pick !== id) { this.pick = id; this.mark(); this.lines(); } if (tell) this.on.pick(id); }

  // ---------- walking around ----------
  look() { const { x, y, z } = this.view; this.world.style.transform = `translate(${x}px,${y}px) scale(${z})`; this.pane.classList.toggle('far', z < .5); this.pane.style.backgroundPosition = `${x}px ${y}px`; const s = z < .5 ? 96 : z > 1.4 ? 24 : 48; this.pane.style.backgroundSize = `${s * z}px ${s * z}px`; this.hideAsk(); clearTimeout(this.later); this.later = setTimeout(() => { this.keep(); this.showAsk(); }, 300); }
  keep() { if (this.key && this.view) this.on.keep({ view: { x: Math.round(this.view.x), y: Math.round(this.view.y), z: +this.view.z.toFixed(3) }, open: [...this.open].filter((id) => this.el.has(id)) }); }
  first() { this.shown = true; if (this.view) return this.look(); const r = this.pane, z = Math.min(1, (r.clientWidth - 24) / PLANE.w); this.view = { x: Math.round(r.clientWidth * .08), y: 24, z }; this.look(); if (this.start && this.box.has(this.start)) this.show(this.start, 420); }
  /* Walks just far enough to see all of it; a tall one from its top. Comes closer when the text would be too small to read. */
  show(id, more = 0) {
    const b = this.box.get(id), r = this.pane, v = this.view, was = JSON.stringify(v); if (!b || !v || !r.clientWidth) return; if (v.z < .7) { const z = Math.min(1, (r.clientWidth - 24) / b.w); v.x = r.clientWidth / 2 - (b.x + b.w / 2) * z; v.y = r.clientHeight / 3 - b.y * z; v.z = z; }
    const x = b.x * v.z + v.x, y = b.y * v.z + v.y, wide = b.w * v.z, tall = Math.min((b.h + more) * v.z, r.clientHeight - PLANE.low - 30); let dx = 0, dy = 0; if (x < 14) dx = 14 - x; else if (x + wide > r.clientWidth - 14) dx = Math.max(14 - x, r.clientWidth - 14 - x - wide); if (y < 14) dy = 14 - y; else if (y + tall > r.clientHeight - PLANE.low - 12) dy = r.clientHeight - PLANE.low - 12 - y - tall;
    v.x += dx; v.y += dy; if (JSON.stringify(v) === was) return; this.glide(); this.look();
  }
  glide() { this.world.classList.add('glide'); clearTimeout(this.gliding); this.gliding = setTimeout(() => this.world.classList.remove('glide'), 220); }
  fit() { const l = [...this.box.values()], r = this.pane; if (!l.length) return; const x0 = Math.min(...l.map((b) => b.x)), y0 = Math.min(...l.map((b) => b.y)), wide = Math.max(...l.map((b) => b.x + b.w)) - x0, high = Math.max(...l.map((b) => b.y + b.h)) - y0, z = Math.max(.1, Math.min(1, (r.clientWidth - 40) / wide, (r.clientHeight - PLANE.low - 40) / high)); this.glide(); this.view = { z, x: (r.clientWidth - wide * z) / 2 - x0 * z, y: 20 - y0 * z }; this.look(); }
  zoom(k, cx = this.pane.clientWidth / 2, cy = this.pane.clientHeight / 2) { const v = this.view, z = Math.max(.1, Math.min(2, v.z * k)); v.x = cx - (cx - v.x) * z / v.z; v.y = cy - (cy - v.y) * z / v.z; v.z = z; this.look(); }
  spotOf(e) { const r = this.pane.getBoundingClientRect(), v = this.view; return [(e.clientX - r.left - v.x) / v.z, (e.clientY - r.top - v.y) / v.z]; }
  middle() { const r = this.pane, v = this.view; return [(r.clientWidth / 2 - v.x) / v.z - PLANE.w / 2, (r.clientHeight / 3 - v.y) / v.z]; }

  // ---------- asking ----------
  /* A blank box: right beside a box, or at a spot. It keeps clear of what is there, with room for an answer. */
  ask({ from = null, at = null, words = '', soft = false } = {}) { if (!this.view) return; this.hideAsk(); this.on.ask({ from, at: this.freeSpot(from, at), words, soft }); }
  freeSpot(from = null, at = null) {
    const p = from && this.box.get(from), size = { w: PLANE.w, h: 200 }, taken = [...this.box.values()]; let r; if (at) { r = { x: at[0], y: at[1], ...size, h: 110 }; const [dx, dy] = planeNudge([r], taken); r.x += dx; r.y += dy; } else if (p) r = planeDown({ x: p.x + p.w + PLANE.gx, y: p.y, ...size }, taken); else { const [x, y] = this.middle(); r = { x, y, ...size }; const [dx, dy] = planeNudge([r], taken); r.x += dx; r.y += dy; }
    return [Math.round(r.x - (p?.x || 0)), Math.round(r.y - (p?.y || 0))];
  }
  /* The box you'd ask from: this one, or the answer under it */
  source(id) { const b = this.get(id); return !b ? null : b.grab ? b.id : (this.kids.get(id) || []).find((k) => k.side === 'under' && k.grab)?.id || null; }
  /* What is selected, when it's inside one box you can ask from */
  chosen() { const s = getSelection(); if (!s || s.isCollapsed || !s.rangeCount) return null; const at = (n) => (n?.nodeType === 1 ? n : n?.parentElement)?.closest('.pbb'), a = at(s.anchorNode); if (!a || a !== at(s.focusNode) || !this.all.contains(a)) return null; const id = a.parentElement.dataset.box, words = s.toString().trim(); return words && this.get(id)?.grab ? { id, words, range: s.getRangeAt(0) } : null; }
  showAsk() { const c = this.chosen(); if (!c) return this.hideAsk(); const l = [...c.range.getClientRects()], e = l.at(-1), r = this.pane.getBoundingClientRect(), b = this.askBtn; if (!e) return; b.textContent = this.on.words.ask; b.hidden = false; b.style.left = Math.max(6, Math.min(r.width - b.offsetWidth - 6, e.right - r.left - b.offsetWidth / 2)) + 'px'; b.style.top = Math.max(6, Math.min(r.height - PLANE.low - b.offsetHeight, e.bottom - r.top + 6)) + 'px'; }
  hideAsk() { this.askBtn.hidden = true; }

  // ---------- moving ----------
  tree(id) { const out = [id]; for (const x of out) for (const k of this.kids.get(x) || []) out.push(k.id); return out; }
  /* A box moves with everything that hangs on it; alone, the rest stays where it is */
  shift(id, dx, dy, alone) {
    const b = this.get(id), ids = new Set(alone ? [id] : this.tree(id)), group = [...ids].map((x) => ({ ...this.box.get(x), x: this.box.get(x).x + dx, y: this.box.get(x).y + dy })), others = [...this.box].filter(([x]) => !ids.has(x)).map(([, r]) => r), [nx, ny] = planeNudge(group, others), at = this.box.get(id), to = [at.x + dx + nx, at.y + dy + ny], p = b.up && this.box.get(b.up), spots = { [id]: [Math.round(to[0] - (p?.x || 0)), Math.round(to[1] - (p?.y || 0))] };
    if (alone) for (const k of this.kids.get(id) || []) { const r = this.box.get(k.id); spots[k.id] = [Math.round(r.x - to[0]), Math.round(r.y - to[1])]; } this.remember(spots);
  }
  remember(spots) { this.undo.push(Object.fromEntries(Object.keys(spots).map((id) => [id, this.get(id)?.at || null]))); if (this.undo.length > 40) this.undo.shift(); this.on.moved(spots); }
  takeBack() { const u = this.undo.pop(); if (u) this.on.moved(u); }
  tidy() { this.remember(Object.fromEntries(this.boxes.map((b) => [b.id, null]))); this.fit(); }
  more(id) { if (this.open.has(id)) this.open.delete(id); else if (this.el.get(id)?.classList.contains('cut')) this.open.add(id); else return; this.lay(); this.keep(); }

  // ---------- keys ----------
  go(dx, dy) { // to the nearest box that way
    const l = [...this.box]; if (!l.length) return; const me = this.box.get(this.pick); if (!me) { const [x, y] = this.middle(), near = l.map(([id, b]) => [Math.abs(b.x - x) + Math.abs(b.y - y), id]).sort((a, b) => a[0] - b[0])[0][1]; this.choose(near); return this.show(near); }
    let best = null, score = Infinity; for (const [id, b] of l) { if (b === me) continue; const ax = b.x - me.x, ay = b.y - me.y, along = ax * dx + ay * dy, off = Math.abs(ax * dy) + Math.abs(ay * dx); if (along <= 4) continue; const s = along + off * 2.2; if (s < score) { score = s; best = id; } } if (best) { this.choose(best); this.show(best); }
  }
  /* true when handled. For keys that aren't typed into something. combo: 'Shift+ArrowUp', 'KeyN' and so on */
  press(e, combo) {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }, go = way[combo], push = way[combo.replace('Shift+', '')], p = this.pick, from = p && this.source(p), all = this.on;
    if (go) this.go(...go); else if (push && combo.startsWith('Shift+')) { if (p) { this.shift(p, push[0] * 40, push[1] * 40); this.show(p); } } else if (combo === 'Enter') { if (from) this.ask({ from }); else if (!p) this.ask(); } else if (combo === 'KeyN') this.ask(); else if (combo === 'Space') { if (p) this.more(p); } else if (combo === 'Delete' || combo === 'Backspace') { if (!p) return false; all.drop(p); }
    else if (combo === 'Mod+KeyZ') this.takeBack(); else if (/^(Shift\+)?Equal$/.test(combo)) this.zoom(1.25); else if (combo === 'Minus') this.zoom(1 / 1.25); else if (combo === 'Digit0') this.fit(); else if (combo === 'Escape') { if (!p) return false; this.choose(null); } else return false; e.preventDefault(); return true;
  }

  // ---------- mouse and touch ----------
  listen() {
    const p = this.pane, fingers = new Map(), idOf = (x) => x?.closest?.('.pb')?.dataset.box || null; let d = null;
    const inWords = (e) => { const c = this.chosen(); return c && [...c.range.getClientRects()].some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) ? c : null; };
    p.addEventListener('pointerdown', (e) => {
      if (e.button > 1 || e.target === this.askBtn) return; fingers.set(e.pointerId, e); const id = idOf(e.target), c = e.button === 0 && inWords(e), edge = e.target.closest('.pbe'), head = e.target.closest('.pbh'), live = e.target.closest('button,a,input,textarea,select,label,summary'), dropped = this.on.leave(id); if (!c) this.hideAsk();
      const what = e.button === 1 || !id ? 'view' : c || edge ? 'pull' : live ? null : head ? 'box' : e.pointerType === 'touch' ? 'view' : 'read';
      this.drag = d = what && { what, id, x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y, from: this.spotOf(e), words: c?.words || '', dropped, side: edge?.classList[1], alone: e.shiftKey, on: false }; this.hold = what === 'pull' || what === 'box' || e.button === 1; if (what === 'view') getSelection()?.removeAllRanges();
    });
    p.addEventListener('mousedown', (e) => { if (this.hold) { e.preventDefault(); p.focus({ preventScroll: true }); } }); p.addEventListener('dragstart', (e) => e.preventDefault()); p.addEventListener('scroll', () => { p.scrollLeft = p.scrollTop = 0; }); // the browser may try, to show what has the focus
    addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return; if (fingers.size === 2) { const span = () => { const [a, b] = [...fingers.values()]; return [Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2]; }, was = span(); fingers.set(e.pointerId, e); const now = span(), r = p.getBoundingClientRect(); this.view.x += now[1] - was[1]; this.view.y += now[2] - was[2]; this.zoom(now[0] / (was[0] || 1), now[1] - r.left, now[2] - r.top); this.drag = d = null; return; }
      fingers.set(e.pointerId, e); if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.on && Math.hypot(dx, dy) < 5) return; if (!d.on) { d.on = true; if (d.what === 'read') { d = null; this.drag = null; return; } p.classList.add(d.what === 'pull' ? 'pulling' : d.what === 'view' ? 'drag' : 'moving'); if (d.what === 'box') { d.group = d.alone ? [d.id] : this.tree(d.id); for (const id of d.group) this.el.get(id).classList.add('lifted'); } }
      if (d.what === 'view') { this.view.x = d.vx + dx; this.view.y = d.vy + dy; this.look(); }
      else if (d.what === 'box') { const z = this.view.z; d.dx = dx / z; d.dy = dy / z; const was = this.box; this.box = new Map(was); for (const id of d.group) { const r = was.get(id), n = { ...r, x: r.x + d.dx, y: r.y + d.dy }; this.box.set(id, n); this.set(id, n.x, n.y); } this.lines(); this.box = was; }
      else { const a = this.box.get(d.id), [x, y] = this.spotOf(e), g = this.spotFor(a, x, y), l = this.svg.querySelector('.pull'); l.removeAttribute('hidden'); l.setAttribute('d', planeLine(a, g)); this.ghost.hidden = false; Object.assign(this.ghost.style, { left: g.x + 'px', top: g.y + 'px', width: g.w + 'px', height: g.h + 'px' }); }
    });
    const up = (e, stop) => {
      if (!fingers.delete(e.pointerId) || fingers.size) return; const g = d; d = this.drag = null; this.hold = false; p.classList.remove('drag', 'moving', 'pulling'); this.ghost.hidden = true; this.svg.querySelector('.pull')?.setAttribute('hidden', ''); for (const x of this.all.querySelectorAll('.lifted')) x.classList.remove('lifted'); if (!stop) setTimeout(() => this.showAsk()); if (!g) return;
      if (stop) return this.lay(); if (!g.on) { if (e.type === 'pointerup' && !(g.what === 'read' && this.chosen())) this.tap(g); return; } if (g.what === 'box') return this.shift(g.id, g.dx, g.dy, g.alone); if (g.what !== 'pull') return;
      const a = this.box.get(g.id), [x, y] = this.spotOf(e); if (!a) return; const r = this.spotFor(a, x, y); this.ask({ from: g.id, words: g.words, at: x > a.x && x < a.x + a.w && y > a.y && y < a.y + a.h ? null : [r.x, r.y] });
    };
    addEventListener('pointerup', (e) => up(e)); addEventListener('pointercancel', (e) => up(e, true)); addEventListener('keydown', (e) => { if (e.key === 'Escape' && d?.on && d.what !== 'view') { e.stopPropagation(); e.preventDefault(); up([...fingers.values()].at(-1), true); } }, true); addEventListener('keyup', (e) => { if (e.shiftKey || e.key === 'Shift') this.showAsk(); });
    this.all.addEventListener('click', (e) => { const m = e.target.closest('.pbm'); if (m) this.more(idOf(m)); }); this.askBtn.addEventListener('click', () => { const c = this.chosen(); if (c) this.ask({ from: c.id, words: c.words }); });
    p.addEventListener('contextmenu', (e) => { const id = idOf(e.target); if (!id || this.chosen() || e.target.closest('textarea,input')) return; e.preventDefault(); this.choose(id); this.on.menu(id, e.clientX, e.clientY); });
    p.addEventListener('wheel', (e) => {
      const b = e.target.closest('.pbb,textarea'), can = b && !e.ctrlKey && !e.metaKey && b.scrollHeight > b.clientHeight + 4 && (b.matches('textarea') || idOf(b) === this.pick); if (can) return; // the box you picked scrolls by itself
      e.preventDefault(); const r = p.getBoundingClientRect(), how = this.on.wheel(), pad = !e.ctrlKey && (how === 'scroll' || (how === 'auto' && e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 40))); if (pad) { this.view.x -= e.deltaX; this.view.y -= e.deltaY; this.look(); } else this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : e.deltaMode ? .05 : .0016)), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
  }
  /* The blank box you'd get by letting go here: on the far side of the pointer, seen from where the line comes from */
  spotFor(a, x, y) { const h = 90; return { w: PLANE.w, h, x: x >= a.x + a.w ? x : x <= a.x ? x - PLANE.w : x - 24, y: x < a.x + a.w && x > a.x ? (y > a.y ? y : y - h) : y - 18 }; }
  /* A click: beside an answer, or on open ground. After a blank box went away, that was what the click was for. */
  tap(g) { this.pane.focus({ preventScroll: true }); if (!g.id) { this.choose(null); if (!g.dropped) this.ask({ at: [g.from[0], g.from[1] - 18] }); return; } this.choose(g.id); if (this.get(g.id)?.grab) this.ask({ from: g.id, at: null, words: g.what === 'pull' ? g.words : '', soft: g.what === 'read' }); }
}
if (typeof module !== 'undefined') module.exports = { PLANE, planeHit, planeDown, planeNudge, planeLayout, planeLine };
