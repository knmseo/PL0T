'use strict';

/* An open space of boxes joined by lines. You can walk around in it, move boxes, and ask from any of them: beside it, from its edge, or about words you selected in it.
   It knows nothing about PL0T, chats or plans, so it can be used elsewhere: it's given boxes and says what you did. Where a box goes is worked out in planeLayout, which touches no screen, so test/plane.js can check it.

   A box: { id, up, side, at, grab, fresh, cls, head, body, foot, far }
     up     the box it hangs on, if any
     side   where it goes by itself: 'beside' its parent (a new thought) or 'under' it (the answer to it)
     at     where you put it: from its parent's corner, or on the space when it hangs on nothing. Leave it out for the usual place
     grab   true when you can ask from it
     fresh  a blank one you haven't sent yet: its line is dashed
     far    what it says when you're too far away to read the rest
     area   the area it sits in, for a box that hangs on nothing. What hangs on it goes along, and 'at' counts from the area's corner
     also   other boxes it's joined to, drawn as a thin line
   An area: { id, at, w, h, head }. It's always big enough for what is in it, and w and h are the least it may be. Areas never touch, and nothing that isn't in one is ever drawn inside it. */
const PLANE = { w: 460, gx: 76, gy: 28, under: 22, near: 10, low: 30, side: 26, top: 56 }; // side, top: the room an area keeps around its boxes, and for its name

/* Do two boxes touch, give or take a little air? */
const planeHit = (a, b, air = PLANE.near) =>
  a.x < b.x + b.w + air && b.x < a.x + a.w + air && a.y < b.y + b.h + air && b.y < a.y + a.h + air;

/* The first place from here down that's free */
function planeDown(r, taken) {
  const x = { ...r };
  for (;;) {
    const low = taken.filter((t) => planeHit(x, t));
    if (!low.length) return x;
    x.y = Math.max(...low.map((t) => t.y + t.h)) + PLANE.gy;
  }
}

/* The same, but to the right when it stands at the right side of what grew, and that is less far. For what stands on its own. */
function planeAway(r, taken) {
  const x = { ...r };
  for (;;) {
    const hit = taken.filter((t) => planeHit(x, t));
    if (!hit.length) return x;
    const down = Math.max(...hit.map((t) => t.y + t.h)) + PLANE.gy - x.y;
    const right = Math.max(...hit.map((t) => t.x + t.w)) + PLANE.gy - x.x;
    const beside = hit.every((t) => x.x >= t.x + t.w / 2);
    if (beside && right < down) x.x += right;
    else x.y += down;
  }
}

/* The nearest shift, any way, that puts this group on free ground */
function planeNudge(group, taken) {
  const free = (dx, dy) =>
    group.every((g) => {
      const r = { ...g, x: g.x + dx, y: g.y + dy };
      return !taken.some((t) => planeHit(r, t));
    });
  if (free(0, 0)) return [0, 0];
  const go = new Map();
  for (const g of group)
    for (const t of taken)
      for (const [k, v] of [
        ['y', t.y + t.h + PLANE.gy - g.y],
        ['y', t.y - g.h - PLANE.gy - g.y],
        ['x', t.x + t.w + PLANE.gy - g.x],
        ['x', t.x - g.w - PLANE.gy - g.x],
      ])
        go.set(k + Math.round(v), [k, v]);
  const l = [...go.values()];
  const ys = [0, ...l.filter((x) => x[0] === 'y').map((x) => x[1])];
  const xs = [0, ...l.filter((x) => x[0] === 'x').map((x) => x[1])];
  const all = [];
  for (const v of ys) all.push([0, v]);
  for (const v of xs) all.push([v, 0]);
  all.sort((a, b) => Math.abs(a[0]) + Math.abs(a[1]) - Math.abs(b[0]) - Math.abs(b[1]));
  return (
    all.find(([a, b]) => free(a, b)) || [
      0,
      Math.max(...taken.map((t) => t.y + t.h)) + PLANE.gy - Math.min(...group.map((g) => g.y)),
    ]
  );
}

/* Boxes with their size (w, h), and areas -> where each goes. Nothing ever covers anything: a box that grew pushes what is below it down, and gives the room back when it shrinks. An area grows with what is in it, and pushes in the same way.
   box, area: id -> where. org: the corner that boxes in an area count from.
   loose, looseAreas: lines and areas that have no place yet. They're stacked below the rest, and the caller should keep where they went. */
function planeLayout(boxes, areas = []) {
  const by = new Map(boxes.map((b) => [b.id, b]));
  const kids = new Map();
  const out = new Map();
  const loose = {};
  const looseAreas = {};
  const rects = new Map();
  const org = new Map();
  const known = new Set(areas.map((a) => a.id));
  const rootOf = (b) => !b.up || !by.has(b.up);
  for (const b of boxes) if (!rootOf(b)) kids.set(b.up, [...(kids.get(b.up) || []), b]);
  const sticks = (b) => (kids.get(b.id) || []).filter((k) => k.side === 'under' && !k.at); // these go along as one block
  const block = (b) => {
    const l = [[b, 0]];
    let h = b.h;
    for (const k of sticks(b)) {
      const x = block(k);
      for (const [y, d] of x.l) l.push([y, h + PLANE.under + d]);
      h += PLANE.under + x.h;
    }
    return { l, h, w: Math.max(...l.map(([y]) => y.w)) };
  };
  const run = (todo, taken, put) => {
    while (todo.length) {
      let i = 0;
      todo.forEach((t, k) => {
        if (t.y < todo[i].y || (t.y === todo[i].y && t.x < todo[i].x)) i = k;
      });
      const [t] = todo.splice(i, 1);
      if (t.solid) {
        const r = planeAway({ x: t.x, y: t.y, w: t.w, h: t.h }, taken);
        taken.push(r);
        t.solid(r);
        continue;
      }
      const k = block(t.b);
      const r = (t.root ? planeAway : planeDown)({ x: t.x, y: t.y, w: k.w, h: k.h }, taken);
      taken.push(r);
      for (const [b, d] of k.l) {
        const p = { x: r.x, y: r.y + d, w: b.w, h: b.h };
        put.set(b.id, p);
        for (const c of kids.get(b.id) || [])
          if (c.side !== 'under' || c.at)
            todo.push({ b: c, x: p.x + (c.at ? c.at[0] : b.w + PLANE.gx), y: p.y + (c.at ? c.at[1] : 0) });
      }
    }
  };
  const low = (taken) => Math.max(...taken.map((t) => t.y + t.h));
  const left = (taken) => Math.min(...taken.map((t) => t.x));
  const start = (l) => l.map((b) => ({ b, root: true, x: b.at[0], y: b.at[1] }));
  const all = boxes.filter(rootOf);
  const inside = (b) => b.area && known.has(b.area);
  const solids = areas.map((a) => {
    const mine = all.filter((b) => b.area === a.id);
    const taken = [];
    const at = new Map();
    run(start(mine.filter((b) => b.at)), taken, at);
    for (const b of mine.filter((x) => !x.at)) {
      run(
        [
          {
            b,
            root: true,
            x: taken.length ? left(taken) : PLANE.side,
            y: taken.length ? low(taken) + PLANE.gy * 3 : PLANE.top,
          },
        ],
        taken,
        at,
      );
      const p = at.get(b.id);
      loose[b.id] = [Math.round(p.x), Math.round(p.y)];
    }
    const x0 = Math.min(0, ...taken.map((t) => t.x - PLANE.side));
    const y0 = Math.min(0, ...taken.map((t) => t.y - PLANE.top));
    const x1 = Math.max(a.w || 0, 240, ...taken.map((t) => t.x + t.w + PLANE.side));
    const y1 = Math.max(a.h || 0, PLANE.top + 60, ...taken.map((t) => t.y + t.h + PLANE.side));
    return {
      a,
      x0,
      y0,
      w: x1 - x0,
      h: y1 - y0,
      solid(r) {
        rects.set(a.id, r);
        org.set(a.id, [r.x - x0, r.y - y0]);
        for (const [id, p] of at) out.set(id, { ...p, x: p.x + r.x - x0, y: p.y + r.y - y0 });
      },
    };
  });
  const taken = [];
  const free = all.filter((b) => !inside(b));
  run(
    [
      ...start(free.filter((b) => b.at)),
      ...solids.filter((s) => s.a.at).map((s) => ({ ...s, x: s.a.at[0] + s.x0, y: s.a.at[1] + s.y0 })),
    ],
    taken,
    out,
  );
  for (const s of solids.filter((x) => !x.a.at)) {
    run(
      [{ ...s, x: taken.length ? left(taken) : 0, y: taken.length ? low(taken) + PLANE.gy * 3 : 0 }],
      taken,
      out,
    );
    looseAreas[s.a.id] = org.get(s.a.id).map(Math.round);
  }
  for (const b of free.filter((x) => !x.at)) {
    run(
      [{ b, root: true, x: taken.length ? left(taken) : 0, y: taken.length ? low(taken) + PLANE.gy * 3 : 0 }],
      taken,
      out,
    );
    const p = out.get(b.id);
    loose[b.id] = [Math.round(p.x), Math.round(p.y)];
  }
  return { box: out, area: rects, org, loose, looseAreas, kids };
}

/* The line from a box to one that hangs on it: out of the side that faces it */
function planeLine(a, b) {
  const pin = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
  const curve = (x1, y1, x2, y2, flat) => {
    const k = Math.max(18, (flat ? Math.abs(x2 - x1) : Math.abs(y2 - y1)) / 2);
    const s = flat ? Math.sign(x2 - x1) || 1 : Math.sign(y2 - y1) || 1;
    return flat
      ? `M${x1} ${y1}C${x1 + k * s} ${y1} ${x2 - k * s} ${y2} ${x2} ${y2}`
      : `M${x1} ${y1}C${x1} ${y1 + k * s} ${x2} ${y2 - k * s} ${x2} ${y2}`;
  };
  const by = b.y + Math.min(18, b.h / 2);
  if (b.x >= a.x + a.w - 4) return curve(a.x + a.w, pin(by, a.y + 18, a.y + a.h - 12), b.x, by, true);
  if (b.x + b.w <= a.x + 4) return curve(a.x, pin(by, a.y + 18, a.y + a.h - 12), b.x + b.w, by, true);
  const x = b.x + 24;
  return b.y >= a.y + a.h - 4
    ? curve(pin(x, a.x + 24, a.x + a.w - 24), a.y + a.h, x, b.y, false)
    : curve(pin(x, a.x + 24, a.x + a.w - 24), a.y, x, b.y + b.h, false);
}

class Plane {
  /* on: what the owner does with it
       put(el, html)                 fills part of a box without losing what is being typed
       ask({ from, at, words, area, soft }) make a blank box here. soft: after a click that may turn into a double click, so don't walk to it at once
       leave(id)                     you pressed somewhere else (id: the box, or null): drop blank boxes with nothing in them. true when one went
       moved({ spots, into, areas }, quiet)   what to remember: { box: [x, y] or null }, { box: area or null }, { area: { at, size } or null }. An id that's new is a new area
       link(from, to)                a line was drawn from one box to another
       area(id)                      an area was picked, or none
       pick(id), drop(id), menu(id, x, y), areaMenu(id, x, y), keep(state), kept(key)
       wheel()                       'scroll', 'zoom' or 'auto'
       words                         { more, less, ask } for the few buttons it has itself */
  constructor(host, on) {
    Object.assign(this, {
      host,
      on,
      key: null,
      view: { x: 0, y: 0, z: 1 },
      el: new Map(),
      boxes: [],
      areas: [],
      box: new Map(),
      area: new Map(),
      org: new Map(),
      kids: new Map(),
      ael: new Map(),
      pick: null,
      zone: null,
      open: new Set(),
      undo: [],
    });
    host.classList.add('plane');
    host.innerHTML =
      '<div class="pview" tabindex="0"><div class="pworld"><div class="pareas"></div><svg class="plines"></svg><div class="pall"></div><div class="pghost" hidden></div></div><button class="pask" tabindex="-1" hidden></button></div>';
    this.pane = host.firstChild;
    [this.world, this.askBtn] = this.pane.children;
    [this.zones, this.svg, this.all, this.ghost] = this.world.children;
    this.sizes = new ResizeObserver(() => {
      cancelAnimationFrame(this.soon);
      this.soon = requestAnimationFrame(() => this.lay());
    });
    this.panes = new ResizeObserver(() => {
      const r = this.pane;
      const was = this.room;
      const now = r.clientWidth ? [r.clientWidth, r.clientHeight] : null;
      if (now) this.room = now;
      if (!this.shown) return this.lay();
      if (!now || !was || (was[0] === now[0] && was[1] === now[1])) return;
      this.view.x += (now[0] - was[0]) / 2;
      this.view.y += (now[1] - was[1]) / 2;
      this.look();
      if (this.pick) this.show(this.pick);
    });
    this.panes.observe(this.pane);
    this.listen();
  }

  get(id) {
    return this.boxes.find((b) => b.id === id) || null;
  }

  // ---------- drawing ----------
  draw(boxes, { key, start, areas = [] } = {}) {
    if (key !== this.key) {
      const k = this.on.kept(key) || {};
      Object.assign(this, {
        key,
        shown: false,
        view: k.view || null,
        open: new Set(k.open || []),
        pick: null,
        zone: null,
        undo: [],
      });
      for (const e of this.ael.values()) e.remove();
      this.ael.clear();
      for (const e of this.el.values()) {
        this.sizes.unobserve(e);
        e.remove();
      }
      this.el.clear();
    }
    this.areas = areas;
    const has = new Set(areas.map((a) => a.id));
    for (const [id, e] of this.ael)
      if (!has.has(id)) {
        e.remove();
        this.ael.delete(id);
      }
    if (this.zone && !has.has(this.zone)) this.zone = null;
    for (const a of areas) {
      let e = this.ael.get(a.id);
      if (!e) {
        e = document.createElement('section');
        e.className = 'parea';
        e.dataset.area = a.id;
        e.innerHTML = '<div class="pah"></div><i class="pas"></i>';
        this.zones.append(e);
        this.ael.set(a.id, e);
      }
      this.on.put(e.firstChild, a.head || '');
    }
    this.boxes = boxes;
    this.start = start;
    const now = new Set(boxes.map((b) => b.id));
    for (const [id, e] of this.el)
      if (!now.has(id)) {
        this.sizes.unobserve(e);
        e.remove();
        this.el.delete(id);
      }
    if (this.pick && !now.has(this.pick)) this.pick = null;
    for (const b of boxes) {
      let e = this.el.get(b.id);
      if (!e) {
        e = document.createElement('article');
        e.dataset.box = b.id;
        e.innerHTML =
          '<div class="pbh"></div><div class="pbb"></div><button class="pbm" tabindex="-1"></button><div class="pbf"></div><i class="pbe r"></i><i class="pbe b"></i><i class="pbe l"></i><div class="pfar" aria-hidden="true"></div>';
        e.style.width = PLANE.w + 'px';
        this.all.append(e);
        this.el.set(b.id, e);
        this.sizes.observe(e);
      }
      const c = `pb ${b.cls || ''}${b.grab ? ' grab' : ''}`;
      if (e.kind !== c) {
        const was = ['pick', 'cut', 'open', 'lifted'].filter((x) => e.classList.contains(x));
        e.className = c;
        e.classList.add(...was);
        e.kind = c;
      }
      const [h, m, , f] = e.children;
      this.on.put(h, b.head || '');
      this.on.put(m, b.body || '');
      this.on.put(f, b.foot || '');
      this.on.put(e.lastChild, b.far || '');
    }
    this.lay();
  }

  lay() {
    if (this.drag?.on || !this.key || !this.pane.clientWidth) return;
    for (const b of this.boxes) {
      const e = this.el.get(b.id);
      const m = e.children[1];
      const open = this.open.has(b.id);
      e.classList.toggle('open', open);
      const cut = !open && m.scrollHeight > m.clientHeight + 4;
      e.classList.toggle('cut', cut);
      const t = cut ? this.on.words.more : open ? this.on.words.less : '';
      if (e.children[2].textContent !== t) e.children[2].textContent = t;
    }
    for (const b of this.boxes) {
      const e = this.el.get(b.id);
      b.w = PLANE.w;
      b.h = e.offsetHeight;
    }
    const L = planeLayout(this.boxes, this.areas);
    this.box = L.box;
    this.kids = L.kids;
    this.area = L.area;
    this.org = L.org;
    for (const [id, a] of L.area)
      Object.assign(this.ael.get(id).style, {
        left: a.x + 'px',
        top: a.y + 'px',
        width: a.w + 'px',
        height: a.h + 'px',
      });
    for (const [id, r] of L.box) this.set(id, r.x, r.y);
    this.lines();
    this.mark();
    if (!this.shown) this.first();
    if (Object.keys(L.loose).length || Object.keys(L.looseAreas).length)
      this.on.moved(
        {
          spots: L.loose,
          areas: Object.fromEntries(Object.entries(L.looseAreas).map(([id, at]) => [id, { at }])),
        },
        true,
      );
  }

  set(id, x, y) {
    const s = this.el.get(id).style;
    s.left = x + 'px';
    s.top = y + 'px';
  }

  lines() {
    this.svg.innerHTML =
      this.boxes
        .filter((b) => b.up && this.box.has(b.up))
        .map(
          (b) =>
            `<path class="${b.side === 'under' ? 'u' : ''}${b.fresh ? ' new' : ''}${this.pick && (b.id === this.pick || b.up === this.pick) ? ' on' : ''}" d="${planeLine(this.box.get(b.up), this.box.get(b.id))}"/>`,
        )
        .join('') +
      this.boxes
        .flatMap((b) =>
          (b.also || [])
            .filter((x) => this.box.has(x))
            .map(
              (x) =>
                `<path class="also${this.pick && (b.id === this.pick || x === this.pick) ? ' on' : ''}" d="${planeLine(this.box.get(x), this.box.get(b.id))}"/>`,
            ),
        )
        .join('') +
      '<path class="pull" hidden/>';
  }

  mark() {
    for (const [id, e] of this.el) e.classList.toggle('pick', id === this.pick);
    for (const [id, e] of this.ael) e.classList.toggle('pick', id === this.zone);
  }

  zoneOf(id) {
    const r = this.rootOf(id);
    const a = r && this.get(r)?.area;
    return a && this.area.has(a) ? a : null;
  }

  rootOf(id) {
    let b = this.get(id);
    for (let n = 0; b?.up && this.get(b.up) && n < 999; n++) b = this.get(b.up);
    return b?.id || null;
  }

  areaAt(x, y) {
    for (const [id, a] of this.area) if (x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) return id;
    return null;
  }

  /* What a box in this area, or on open ground, may not touch */
  others(area, but = new Set(), butArea = null) {
    return [
      ...[...this.box].filter(([id]) => !but.has(id) && this.zoneOf(id) === area).map(([, r]) => r),
      ...(area ? [] : [...this.area].filter(([id]) => id !== butArea).map(([, r]) => r)),
    ];
  }

  chooseArea(id) {
    this.zone = id;
    if (id) this.pick = null;
    this.mark();
    this.lines();
    this.on.area(id);
  }

  choose(id, tell = true) {
    if (id && this.zone) this.chooseArea(null);
    if (this.pick !== id) {
      this.pick = id;
      this.mark();
      this.lines();
    }
    if (tell) this.on.pick(id);
  }

  // ---------- walking around ----------
  look() {
    const { x, y, z } = this.view;
    this.world.style.transform = `translate(${x}px,${y}px) scale(${z})`;
    this.pane.classList.toggle('far', z < 0.5);
    this.pane.style.backgroundPosition = `${x}px ${y}px`;
    const s = z < 0.5 ? 96 : z > 1.4 ? 24 : 48;
    this.pane.style.backgroundSize = `${s * z}px ${s * z}px`;
    this.hideAsk();
    clearTimeout(this.later);
    this.later = setTimeout(() => {
      this.keep();
      this.showAsk();
    }, 300);
  }

  keep() {
    if (this.key && this.view)
      this.on.keep({
        view: { x: Math.round(this.view.x), y: Math.round(this.view.y), z: +this.view.z.toFixed(3) },
        open: [...this.open].filter((id) => this.el.has(id)),
      });
  }

  first() {
    this.shown = true;
    if (this.view) return this.look();
    const r = this.pane;
    const z = Math.min(1, (r.clientWidth - 24) / PLANE.w);
    this.view = { x: Math.round(r.clientWidth * 0.08), y: 24, z };
    this.look();
    if (this.start && this.box.has(this.start)) this.show(this.start, 420);
  }

  /* Walks just far enough to see all of it; a tall one from its top. Comes closer when the text would be too small to read. */
  show(id, more = 0) {
    const b = this.box.get(id) || this.area.get(id);
    const r = this.pane;
    const v = this.view;
    const was = JSON.stringify(v);
    if (!b || !v || !r.clientWidth) return;
    if (v.z < 0.7) {
      const z = Math.min(1, (r.clientWidth - 24) / b.w);
      v.x = r.clientWidth / 2 - (b.x + b.w / 2) * z;
      v.y = r.clientHeight / 3 - b.y * z;
      v.z = z;
    }
    const x = b.x * v.z + v.x;
    const y = b.y * v.z + v.y;
    const wide = b.w * v.z;
    const tall = Math.min((b.h + more) * v.z, r.clientHeight - PLANE.low - 30);
    let dx = 0;
    let dy = 0;
    if (x < 14) dx = 14 - x;
    else if (x + wide > r.clientWidth - 14) dx = Math.max(14 - x, r.clientWidth - 14 - x - wide);
    if (y < 14) dy = 14 - y;
    else if (y + tall > r.clientHeight - PLANE.low - 12) dy = r.clientHeight - PLANE.low - 12 - y - tall;
    v.x += dx;
    v.y += dy;
    if (JSON.stringify(v) === was) return;
    this.glide();
    this.look();
  }

  glide() {
    this.world.classList.add('glide');
    clearTimeout(this.gliding);
    this.gliding = setTimeout(() => this.world.classList.remove('glide'), 220);
  }

  fit() {
    const l = [...this.box.values(), ...this.area.values()];
    const r = this.pane;
    if (!l.length) return;
    const x0 = Math.min(...l.map((b) => b.x));
    const y0 = Math.min(...l.map((b) => b.y));
    const wide = Math.max(...l.map((b) => b.x + b.w)) - x0;
    const high = Math.max(...l.map((b) => b.y + b.h)) - y0;
    const z = Math.max(
      0.1,
      Math.min(1, (r.clientWidth - 40) / wide, (r.clientHeight - PLANE.low - 40) / high),
    );
    this.glide();
    this.view = { z, x: (r.clientWidth - wide * z) / 2 - x0 * z, y: 20 - y0 * z };
    this.look();
  }

  zoom(k, cx = this.pane.clientWidth / 2, cy = this.pane.clientHeight / 2) {
    const v = this.view;
    const z = Math.max(0.1, Math.min(2, v.z * k));
    v.x = cx - ((cx - v.x) * z) / v.z;
    v.y = cy - ((cy - v.y) * z) / v.z;
    v.z = z;
    this.look();
  }

  spotOf(e) {
    const r = this.pane.getBoundingClientRect();
    const v = this.view;
    return [(e.clientX - r.left - v.x) / v.z, (e.clientY - r.top - v.y) / v.z];
  }

  middle() {
    const r = this.pane;
    const v = this.view;
    return [(r.clientWidth / 2 - v.x) / v.z - PLANE.w / 2, (r.clientHeight / 3 - v.y) / v.z];
  }

  // ---------- asking ----------
  /* A blank box: right beside a box, or at a spot. It keeps clear of what is there, with room for an answer. */
  ask({ from = null, at = null, words = '', soft = false, area } = {}) {
    if (!this.view) return;
    this.hideAsk();
    area = from ? null : area === undefined ? (at ? this.areaAt(at[0] + 20, at[1] + 20) : this.zone) : area;
    this.on.ask({ from, at: this.freeSpot(from, at, area), words, soft, area });
  }

  freeSpot(from = null, at = null, area = null) {
    const p = from && this.box.get(from);
    const zone = from ? this.zoneOf(from) : area;
    const o = (!from && zone && this.org.get(zone)) || [0, 0];
    const size = { w: PLANE.w, h: 200 };
    const taken = this.others(zone);
    const near = (r) => {
      const [dx, dy] = planeNudge([r], taken);
      return { ...r, x: r.x + dx, y: r.y + dy };
    };
    let r;
    if (at) r = near({ x: at[0], y: at[1], ...size, h: 110 });
    else if (p) r = planeDown({ x: p.x + p.w + PLANE.gx, y: p.y, ...size }, taken);
    else if (zone) {
      const a = this.area.get(zone);
      r = planeAway({ x: a.x + PLANE.side, y: a.y + PLANE.top, ...size }, taken);
    } else {
      const [x, y] = this.middle();
      r = near({ x, y, ...size });
    }
    if (!from && zone) {
      const a = this.area.get(zone);
      r.x = Math.max(r.x, a.x + 14);
      r.y = Math.max(r.y, a.y + PLANE.top - 10);
    }
    return [Math.round(r.x - (p?.x || o[0])), Math.round(r.y - (p?.y || o[1]))];
  }

  /* The box you'd ask from: this one, or the answer under it */
  source(id) {
    const b = this.get(id);
    return !b
      ? null
      : b.grab
        ? b.id
        : (this.kids.get(id) || []).find((k) => k.side === 'under' && k.grab)?.id || null;
  }

  /* What is selected, when it's inside one box you can ask from */
  chosen() {
    const s = getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return null;
    const at = (n) => (n?.nodeType === 1 ? n : n?.parentElement)?.closest('.pbb');
    const a = at(s.anchorNode);
    if (!a || a !== at(s.focusNode) || !this.all.contains(a)) return null;
    const id = a.parentElement.dataset.box;
    const words = s.toString().trim();
    return words && this.get(id)?.grab ? { id, words, range: s.getRangeAt(0) } : null;
  }

  showAsk() {
    const c = this.chosen();
    if (!c) return this.hideAsk();
    const l = [...c.range.getClientRects()];
    const e = l.at(-1);
    const r = this.pane.getBoundingClientRect();
    const b = this.askBtn;
    if (!e) return;
    b.textContent = this.on.words.ask;
    b.hidden = false;
    b.style.left =
      Math.max(6, Math.min(r.width - b.offsetWidth - 6, e.right - r.left - b.offsetWidth / 2)) + 'px';
    b.style.top = Math.max(6, Math.min(r.height - PLANE.low - b.offsetHeight, e.bottom - r.top + 6)) + 'px';
  }

  hideAsk() {
    this.askBtn.hidden = true;
  }

  // ---------- moving ----------
  tree(id) {
    const out = [id];
    for (const x of out) for (const k of this.kids.get(x) || []) out.push(k.id);
    return out;
  }

  /* A box moves with everything that hangs on it; alone, the rest stays where it is. The first box of a line can move into an area, or out of it: into says which, or leave it out to go by where it ends up. */
  shift(id, dx, dy, alone, into) {
    const b = this.get(id);
    const p = b.up && this.box.get(b.up);
    const ids = new Set(alone ? [id] : this.tree(id));
    const me = this.box.get(id);
    const was = this.zoneOf(id);
    const zone = p ? was : into === undefined ? this.areaAt(me.x + dx + me.w / 2, me.y + dy + 20) : into;
    const group = [...ids].map((x) => {
      const r = this.box.get(x);
      return { ...r, x: r.x + dx, y: r.y + dy };
    });
    const [nx, ny] = planeNudge(group, this.others(zone, ids, zone !== was ? null : was));
    const o = (!p && zone && this.org.get(zone)) || [0, 0];
    const to = [me.x + dx + nx, me.y + dy + ny];
    const spots = { [id]: [Math.round(to[0] - (p?.x || o[0])), Math.round(to[1] - (p?.y || o[1]))] };
    if (!p && zone) {
      const a = this.area.get(zone);
      spots[id] = [
        Math.max(spots[id][0], a.x - o[0] + 14),
        Math.max(spots[id][1], a.y - o[1] + PLANE.top - 10),
      ];
    }
    if (alone)
      for (const k of this.kids.get(id) || []) {
        const r = this.box.get(k.id);
        spots[k.id] = [Math.round(r.x - to[0]), Math.round(r.y - to[1])];
      }
    this.remember({ spots, ...(!p && zone !== was ? { into: { [id]: zone } } : {}) });
  }

  /* An area moves with all that is in it. It stops where another one is. */
  shiftArea(id, dx, dy) {
    const a = this.area.get(id);
    const o = this.org.get(id);
    const [nx, ny] = planeNudge([{ ...a, x: a.x + dx, y: a.y + dy }], this.others(null, new Set(), id));
    this.remember({ areas: { [id]: { at: [Math.round(o[0] + dx + nx), Math.round(o[1] + dy + ny)] } } });
  }

  sizeArea(id, w, h) {
    const a = this.area.get(id);
    const o = this.org.get(id);
    this.remember({
      areas: {
        [id]: {
          size: [
            Math.max(240, Math.round(w - (o[0] - a.x))),
            Math.max(PLANE.top + 60, Math.round(h - (o[1] - a.y))),
          ],
        },
      },
    });
  }

  /* A new area here. The lines that start inside it are in it from now on. A box dragged across another area keeps to its own side. */
  addArea(id, r) {
    const mine = this.boxes
      .filter((b) => (!b.up || !this.get(b.up)) && !this.zoneOf(b.id))
      .filter((b) => {
        const x = this.box.get(b.id);
        return x.x + x.w / 2 >= r.x && x.x + x.w / 2 <= r.x + r.w && x.y + 20 >= r.y && x.y + 20 <= r.y + r.h;
      });
    const ids = new Set(mine.flatMap((b) => this.tree(b.id)));
    if (!mine.length) {
      const [dx, dy] = planeNudge([r], this.others(null));
      r = { ...r, x: r.x + dx, y: r.y + dy };
    }
    this.remember({
      areas: { [id]: { at: [Math.round(r.x), Math.round(r.y)], size: [Math.round(r.w), Math.round(r.h)] } },
      into: Object.fromEntries(mine.map((b) => [b.id, id])),
      spots: Object.fromEntries(
        mine.map((b) => {
          const x = this.box.get(b.id);
          return [b.id, [Math.round(x.x - r.x), Math.round(x.y - r.y)]];
        }),
      ),
    });
    return ids.size;
  }

  /* Around one line, or in the middle of what you see */
  areaAround(id, box) {
    const root = box && this.rootOf(box);
    if (root && !this.zoneOf(root)) {
      const l = this.tree(root).map((x) => this.box.get(x));
      const x0 = Math.min(...l.map((r) => r.x)) - PLANE.side;
      const y0 = Math.min(...l.map((r) => r.y)) - PLANE.top;
      const me = this.box.get(root);
      this.addAreaFor(
        id,
        {
          x: Math.min(x0, me.x - PLANE.side),
          y: Math.min(y0, me.y - PLANE.top),
          w: Math.max(...l.map((r) => r.x + r.w)) + PLANE.side - x0,
          h: Math.max(...l.map((r) => r.y + r.h)) + PLANE.side - y0,
        },
        root,
      );
    } else {
      const [x, y] = this.middle();
      this.addArea(id, { x: x - 60, y: y - 40, w: PLANE.w * 1.6, h: 380 });
    }
  }

  addAreaFor(id, r, root) {
    const x = this.box.get(root);
    this.remember({
      areas: { [id]: { at: [Math.round(r.x), Math.round(r.y)], size: [Math.round(r.w), Math.round(r.h)] } },
      into: { [root]: id },
      spots: { [root]: [Math.round(x.x - r.x), Math.round(x.y - r.y)] },
    });
  }

  /* Takes an area away. What was in it stays where it is. */
  dropArea(id) {
    const mine = this.boxes.filter((b) => b.area === id && (!b.up || !this.get(b.up)));
    this.remember({
      areas: { [id]: null },
      into: Object.fromEntries(mine.map((b) => [b.id, null])),
      spots: Object.fromEntries(
        mine.map((b) => {
          const r = this.box.get(b.id);
          return [b.id, [Math.round(r.x), Math.round(r.y)]];
        }),
      ),
    });
  }

  remember(x) {
    const area = (id) => {
      const a = this.areas.find((y) => y.id === id);
      return a ? { at: a.at, size: [a.w, a.h], ...a.keep } : null;
    };
    this.undo.push({
      spots: Object.fromEntries(Object.keys(x.spots || {}).map((id) => [id, this.get(id)?.at || null])),
      into: Object.fromEntries(Object.keys(x.into || {}).map((id) => [id, this.get(id)?.area || null])),
      areas: Object.fromEntries(Object.keys(x.areas || {}).map((id) => [id, area(id)])),
    });
    if (this.undo.length > 40) this.undo.shift();
    this.on.moved(x);
  }

  takeBack() {
    const u = this.undo.pop();
    if (u) this.on.moved(u);
  }

  tidy() {
    this.remember({
      spots: Object.fromEntries(this.boxes.map((b) => [b.id, null])),
      areas: Object.fromEntries(this.areas.map((a) => [a.id, { at: null, size: [0, 0] }])),
    });
    this.fit();
  }

  more(id) {
    if (this.open.has(id)) this.open.delete(id);
    else if (this.el.get(id)?.classList.contains('cut')) this.open.add(id);
    else return;
    this.lay();
    this.keep();
  }

  // ---------- keys ----------
  go(dx, dy) {
    // to the nearest box that way
    const l = [...this.box];
    if (!l.length) return;
    const me = this.box.get(this.pick);
    if (!me) {
      const [x, y] = this.middle();
      const near = l
        .map(([id, b]) => [Math.abs(b.x - x) + Math.abs(b.y - y), id])
        .sort((a, b) => a[0] - b[0])[0][1];
      this.choose(near);
      return this.show(near);
    }
    let best = null;
    let score = Infinity;
    for (const [id, b] of l) {
      if (b === me) continue;
      const ax = b.x - me.x;
      const ay = b.y - me.y;
      const along = ax * dx + ay * dy;
      const off = Math.abs(ax * dy) + Math.abs(ay * dx);
      if (along <= 4) continue;
      const s = along + off * 2.2;
      if (s < score) {
        score = s;
        best = id;
      }
    }
    if (best) {
      this.choose(best);
      this.show(best);
    }
  }

  /* true when handled. For keys that aren't typed into something. combo: 'Shift+ArrowUp', 'KeyN' and so on */
  press(e, combo) {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const go = way[combo];
    const push = way[combo.replace('Shift+', '')];
    const p = this.pick;
    const from = p && this.source(p);
    const all = this.on;
    if (go) this.go(...go);
    else if (push && this.zone && combo.startsWith('Shift+')) {
      this.shiftArea(this.zone, push[0] * 40, push[1] * 40);
      this.show(this.zone);
    } else if (push && combo.startsWith('Shift+')) {
      if (p) {
        this.shift(p, push[0] * 40, push[1] * 40);
        this.show(p);
      }
    } else if (combo === 'Enter') {
      if (from) this.ask({ from });
      else if (!p) this.ask();
    } else if (combo === 'KeyN') this.ask();
    else if (combo === 'KeyG') all.newArea(p);
    else if (combo === 'Space') {
      if (p) this.more(p);
    } else if (combo === 'Delete' || combo === 'Backspace') {
      if (!p && !this.zone) return false;
      this.zone ? all.dropArea(this.zone) : all.drop(p);
    } else if (combo === 'Mod+KeyZ') this.takeBack();
    else if (/^(Shift\+)?Equal$/.test(combo)) this.zoom(1.25);
    else if (combo === 'Minus') this.zoom(1 / 1.25);
    else if (combo === 'Digit0') this.fit();
    else if (combo === 'Escape') {
      if (this.sketching) this.sketch(false);
      else if (this.zone) this.chooseArea(null);
      else if (p) this.choose(null);
      else return false;
    } else return false;
    e.preventDefault();
    return true;
  }

  // ---------- mouse and touch ----------
  listen() {
    const p = this.pane;
    const fingers = new Map();
    const idOf = (x) => x?.closest?.('.pb')?.dataset.box || null;
    const zoneAt = (x) => x?.closest?.('.parea')?.dataset.area || null;
    let d = null;
    const inWords = (e) => {
      const c = this.chosen();
      return c &&
        [...c.range.getClientRects()].some(
          (r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom,
        )
        ? c
        : null;
    };
    p.addEventListener('pointerdown', (e) => {
      if (e.button > 1 || e.target === this.askBtn) return;
      fingers.set(e.pointerId, e);
      const id = idOf(e.target);
      const c = e.button === 0 && inWords(e);
      const edge = e.target.closest('.pbe');
      const head = e.target.closest('.pbh');
      const live = e.target.closest('button,a,input,textarea,select,label,summary');
      const dropped = this.on.leave(id);
      const zone = !id && zoneAt(e.target);
      const grip =
        !live && zone && (e.target.closest('.pas') ? 'size' : e.target.closest('.pah') ? 'area' : null);
      if (!c) this.hideAsk();
      const what =
        this.sketching && e.button === 0
          ? 'sketch'
          : e.button === 0 && grip
            ? grip
            : live && !id
              ? null
              : e.button === 1 || !id
                ? 'view'
                : c || edge
                  ? 'pull'
                  : live
                    ? null
                    : head
                      ? 'box'
                      : e.pointerType === 'touch'
                        ? 'view'
                        : 'read';
      this.drag = d = what && {
        what,
        id,
        x: e.clientX,
        y: e.clientY,
        vx: this.view.x,
        vy: this.view.y,
        from: this.spotOf(e),
        words: c?.words || '',
        dropped,
        side: edge?.classList[1],
        alone: e.shiftKey,
        zone,
        on: false,
      };
      this.hold = /^(pull|box|area|size|sketch)$/.test(what) || e.button === 1;
      if (what === 'view') getSelection()?.removeAllRanges();
    });
    p.addEventListener('mousedown', (e) => {
      if (this.hold) {
        e.preventDefault();
        p.focus({ preventScroll: true });
      }
    });
    p.addEventListener('dragstart', (e) => e.preventDefault());
    p.addEventListener('scroll', () => {
      p.scrollLeft = p.scrollTop = 0;
    }); // the browser may try, to show what has the focus
    addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      if (fingers.size === 2) {
        const span = () => {
          const [a, b] = [...fingers.values()];
          return [
            Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
            (a.clientX + b.clientX) / 2,
            (a.clientY + b.clientY) / 2,
          ];
        };
        const was = span();
        fingers.set(e.pointerId, e);
        const now = span();
        const r = p.getBoundingClientRect();
        this.view.x += now[1] - was[1];
        this.view.y += now[2] - was[2];
        this.zoom(now[0] / (was[0] || 1), now[1] - r.left, now[2] - r.top);
        this.drag = d = null;
        return;
      }
      fingers.set(e.pointerId, e);
      if (!d) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.on && Math.hypot(dx, dy) < 5) return;
      if (!d.on) {
        d.on = true;
        if (d.what === 'read') {
          d = null;
          this.drag = null;
          return;
        }
        p.classList.add(d.what === 'pull' ? 'pulling' : d.what === 'view' ? 'drag' : 'moving');
        if (d.what === 'box') {
          d.group = d.alone ? [d.id] : this.tree(d.id);
          for (const id of d.group) this.el.get(id).classList.add('lifted');
        }
        if (d.what === 'area') {
          d.group = this.boxes.filter((b) => this.zoneOf(b.id) === d.zone).map((b) => b.id);
          this.ael.get(d.zone).classList.add('lifted');
          for (const id of d.group) this.el.get(id).classList.add('lifted');
        }
      }
      if (d.what === 'view') {
        this.view.x = d.vx + dx;
        this.view.y = d.vy + dy;
        this.look();
      } else if (d.what === 'size') {
        const a = this.area.get(d.zone);
        const s = this.ael.get(d.zone).style;
        const z = this.view.z;
        d.w = a.w + dx / z;
        d.h = a.h + dy / z;
        s.width = Math.max(240, d.w) + 'px';
        s.height = Math.max(PLANE.top + 60, d.h) + 'px';
      } else if (d.what === 'sketch') {
        const [x, y] = this.spotOf(e);
        d.r = {
          x: Math.min(x, d.from[0]),
          y: Math.min(y, d.from[1]),
          w: Math.abs(x - d.from[0]),
          h: Math.abs(y - d.from[1]),
        };
        this.ghost.hidden = false;
        Object.assign(this.ghost.style, {
          left: d.r.x + 'px',
          top: d.r.y + 'px',
          width: d.r.w + 'px',
          height: d.r.h + 'px',
        });
      } else if (d.what === 'box' || d.what === 'area') {
        const z = this.view.z;
        d.dx = dx / z;
        d.dy = dy / z;
        if (d.what === 'area') {
          const a = this.area.get(d.zone);
          const s = this.ael.get(d.zone).style;
          s.left = a.x + d.dx + 'px';
          s.top = a.y + d.dy + 'px';
        } else if (!this.get(d.id).up) {
          const [x, y] = this.spotOf(e);
          d.into = this.areaAt(x, y);
          for (const [id, q] of this.ael)
            q.classList.toggle('over', id === d.into && id !== this.zoneOf(d.id));
        }
        const was = this.box;
        this.box = new Map(was);
        for (const id of d.group) {
          const r = was.get(id);
          const n = { ...r, x: r.x + d.dx, y: r.y + d.dy };
          this.box.set(id, n);
          this.set(id, n.x, n.y);
        }
        this.lines();
        this.box = was;
      } else {
        const a = this.box.get(d.id);
        const [x, y] = this.spotOf(e);
        const g = this.spotFor(a, x, y);
        const l = this.svg.querySelector('.pull');
        l.removeAttribute('hidden');
        const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.pb');
        const to = t && this.all.contains(t) && this.canLink(d.id, t.dataset.box) ? t : null;
        if (to !== d.to) {
          d.to?.classList.remove('aim');
          to?.classList.add('aim');
          d.to = to;
        }
        if (to) {
          l.setAttribute('d', planeLine(a, this.box.get(to.dataset.box)));
          this.ghost.hidden = true;
          return;
        }
        l.setAttribute('d', planeLine(a, g));
        this.ghost.hidden = false;
        Object.assign(this.ghost.style, {
          left: g.x + 'px',
          top: g.y + 'px',
          width: g.w + 'px',
          height: g.h + 'px',
        });
      }
    });
    const up = (e, stop) => {
      if (!fingers.delete(e.pointerId) || fingers.size) return;
      const g = d;
      d = this.drag = null;
      this.hold = false;
      p.classList.remove('drag', 'moving', 'pulling');
      this.ghost.hidden = true;
      this.svg.querySelector('.pull')?.setAttribute('hidden', '');
      for (const x of this.world.querySelectorAll('.lifted,.over,.aim'))
        x.classList.remove('lifted', 'over', 'aim');
      if (!stop) setTimeout(() => this.showAsk());
      if (!g) return;
      if (stop) return this.lay();
      if (!g.on) {
        if (e.type === 'pointerup' && !(g.what === 'read' && this.chosen())) this.tap(g);
        return;
      }
      if (g.what === 'box') return this.shift(g.id, g.dx, g.dy, g.alone, g.into);
      if (g.what === 'area') return this.shiftArea(g.zone, g.dx, g.dy);
      if (g.what === 'size') return this.sizeArea(g.zone, g.w, g.h);
      if (g.what === 'sketch') {
        this.sketch(false);
        if (g.r.w > 60 && g.r.h > 40) this.on.newArea(null, g.r);
        return;
      }
      if (g.what !== 'pull') return;
      if (g.to) return this.on.link(g.id, g.to.dataset.box);
      const a = this.box.get(g.id);
      const [x, y] = this.spotOf(e);
      if (!a) return;
      const r = this.spotFor(a, x, y);
      this.ask({
        from: g.id,
        words: g.words,
        at: x > a.x && x < a.x + a.w && y > a.y && y < a.y + a.h ? null : [r.x, r.y],
      });
    };
    addEventListener('pointerup', (e) => up(e));
    addEventListener('pointercancel', (e) => up(e, true));
    addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && d?.on && d.what !== 'view') {
          e.stopPropagation();
          e.preventDefault();
          up([...fingers.values()].at(-1), true);
        }
      },
      true,
    );
    addEventListener('keyup', (e) => {
      if (e.shiftKey || e.key === 'Shift') this.showAsk();
    });
    this.all.addEventListener('click', (e) => {
      const m = e.target.closest('.pbm');
      if (m) this.more(idOf(m));
    });
    this.askBtn.addEventListener('click', () => {
      const c = this.chosen();
      if (c) this.ask({ from: c.id, words: c.words });
    });
    p.addEventListener('contextmenu', (e) => {
      const id = idOf(e.target);
      const zone = !id && zoneAt(e.target);
      if (zone) {
        e.preventDefault();
        this.chooseArea(zone);
        return this.on.areaMenu(zone, e.clientX, e.clientY);
      }
      if (!id || this.chosen() || e.target.closest('textarea,input')) return;
      e.preventDefault();
      this.choose(id);
      this.on.menu(id, e.clientX, e.clientY);
    });
    p.addEventListener(
      'wheel',
      (e) => {
        const b = e.target.closest('.pbb,textarea');
        const can =
          b &&
          !e.ctrlKey &&
          !e.metaKey &&
          b.scrollHeight > b.clientHeight + 4 &&
          (b.matches('textarea') || idOf(b) === this.pick);
        if (can) return; // the box you picked scrolls by itself
        e.preventDefault();
        const r = p.getBoundingClientRect();
        const how = this.on.wheel();
        const pad =
          !e.ctrlKey &&
          (how === 'scroll' ||
            (how === 'auto' && e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 40)));
        if (pad) {
          this.view.x -= e.deltaX;
          this.view.y -= e.deltaY;
          this.look();
        } else
          this.zoom(
            Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : e.deltaMode ? 0.05 : 0.0016)),
            e.clientX - r.left,
            e.clientY - r.top,
          );
      },
      { passive: false },
    );
  }

  /* The blank box you'd get by letting go here: on the far side of the pointer, seen from where the line comes from */
  spotFor(a, x, y) {
    const h = 90;
    return {
      w: PLANE.w,
      h,
      x: x >= a.x + a.w ? x : x <= a.x ? x - PLANE.w : x - 24,
      y: x < a.x + a.w && x > a.x ? (y > a.y ? y : y - h) : y - 18,
    };
  }

  /* A line may join two boxes of different lines. Within one line they already know each other. */
  canLink(a, b) {
    return a !== b && this.rootOf(a) !== this.rootOf(b);
  }

  /* The next drag draws an area */
  sketch(on = !this.sketching) {
    this.sketching = on;
    this.pane.classList.toggle('sketch', on);
    this.on.sketch?.(on);
  }

  /* A click: beside an answer, on an area's name, or on open ground. After a blank box went away, that was what the click was for. */
  tap(g) {
    this.pane.focus({ preventScroll: true });
    if (g.what === 'sketch') {
      this.sketch(false);
      return;
    }
    if (g.what === 'area' || g.what === 'size') return this.chooseArea(g.zone);
    if (!g.id) {
      if (this.zone) this.chooseArea(null);
      this.choose(null);
      if (!g.dropped) this.ask({ at: [g.from[0], g.from[1] - 18] });
      return;
    }
    this.choose(g.id);
    if (this.get(g.id)?.grab)
      this.ask({ from: g.id, at: null, words: g.what === 'pull' ? g.words : '', soft: g.what === 'read' });
  }
}

if (typeof module !== 'undefined')
  module.exports = { PLANE, planeHit, planeDown, planeAway, planeNudge, planeLayout, planeLine };
