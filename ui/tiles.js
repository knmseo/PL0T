/* Tiling panes, like a tiling window manager: panes always fill the screen and never overlap.
   The layout is a tree. A leaf is a pane name; a split is { dir: 'row' | 'col', r: share of the first half, a, b }. */
const Tiles = (() => {
  const leaves = (t) => (!t ? [] : typeof t === 'string' ? [t] : [...leaves(t.a), ...leaves(t.b)]);
  const has = (t, id) => leaves(t).includes(id);

  /* Take a pane out; whatever was beside it fills the space. Also says where it was, so it can come back there. */
  function remove(t, id) {
    if (t === id) return { tree: null, was: null };
    if (!t || typeof t === 'string') return { tree: t, was: null };
    for (const [me, other] of [
      ['a', 'b'],
      ['b', 'a'],
    ])
      if (t[me] === id)
        return {
          tree: t[other],
          was: {
            by: leaves(t[other]),
            side: t.dir === 'row' ? (me === 'a' ? 'left' : 'right') : me === 'a' ? 'top' : 'bottom',
            share: me === 'a' ? t.r : 1 - t.r,
          },
        };
    const k = has(t.a, id) ? 'a' : has(t.b, id) ? 'b' : null;
    if (!k) return { tree: t, was: null };
    const x = remove(t[k], id);
    return { tree: { ...t, [k]: x.tree }, was: x.was };
  }

  const join = (t, id, side, share = 0.5) => {
    const first = side === 'left' || side === 'top';
    const dir = side === 'left' || side === 'right' ? 'row' : 'col';
    return first ? { dir, r: share, a: id, b: t } : { dir, r: 1 - share, a: t, b: id };
  };

  /* Put a pane beside another pane, a group of panes, or (target null) the whole screen */
  function insert(t, id, target, side, share) {
    if (!t) return id;
    if (!target) return join(t, id, side, share ?? 0.35);
    const want = (Array.isArray(target) ? target : [target]).filter((x) => has(t, x));
    if (!want.length) return join(t, id, side, share ?? 0.35);
    const go = (n) => {
      if (typeof n !== 'string')
        for (const k of ['a', 'b']) if (want.every((x) => has(n[k], x))) return { ...n, [k]: go(n[k]) };
      return join(n, id, side, share);
    };
    return go(t);
  }

  const swap = (t, x, y) =>
    typeof t === 'string'
      ? t === x
        ? y
        : t === y
          ? x
          : t
      : { ...t, a: swap(t.a, x, y), b: swap(t.b, x, y) };
  const move = (t, id, target, side) =>
    id === target
      ? t
      : side === 'middle'
        ? swap(t, id, target)
        : insert(remove(t, id).tree, id, target, side, target ? 0.5 : undefined);
  /* Pixel boxes for every pane and every border between panes */
  let space = 6;

  function place(t, box, gap = space) {
    const panes = {};
    const bars = [];
    const go = (n, b, path) => {
      if (!n) return;
      if (typeof n === 'string') {
        panes[n] = b;
        return;
      }
      const row = n.dir === 'row';
      const full = (row ? b.w : b.h) - gap;
      const first = Math.round(full * n.r);
      const A = row ? { ...b, w: first } : { ...b, h: first };
      const B = row
        ? { ...b, x: b.x + first + gap, w: full - first }
        : { ...b, y: b.y + first + gap, h: full - first };
      bars.push({
        path,
        dir: n.dir,
        box: b,
        x: row ? b.x + first : b.x,
        y: row ? b.y : b.y + first,
        w: row ? gap : b.w,
        h: row ? b.h : gap,
      });
      go(n.a, A, path + 'a');
      go(n.b, B, path + 'b');
    };
    go(t, box, '');
    return { panes, bars };
  }

  const setRatio = (t, path, r) =>
    path
      ? { ...t, [path[0]]: setRatio(t[path[0]], path.slice(1), r) }
      : { ...t, r: Math.max(0.12, Math.min(0.88, r)) };
  /* Make a pane bigger or smaller by moving the border nearest to it */
  const grow = (t, id, by) => {
    if (!t || typeof t === 'string') return t;
    const k = has(t.a, id) ? 'a' : 'b';
    if (typeof t[k] !== 'string') return { ...t, [k]: grow(t[k], id, by) };
    return { ...t, r: Math.max(0.12, Math.min(0.88, t.r + (k === 'a' ? by : -by))) };
  };

  /* The pane you'd reach by going left, right, up or down */
  function beside(panes, id, dx, dy) {
    const m = panes[id];
    let best = null;
    let score = Infinity;
    if (!m) return null;
    for (const [k, p] of Object.entries(panes)) {
      if (k === id) continue;
      const gone =
        dx > 0
          ? p.x - (m.x + m.w)
          : dx < 0
            ? m.x - (p.x + p.w)
            : dy > 0
              ? p.y - (m.y + m.h)
              : m.y - (p.y + p.h);
      if (gone < -1) continue;
      const over = dx
        ? Math.min(m.y + m.h, p.y + p.h) - Math.max(m.y, p.y)
        : Math.min(m.x + m.w, p.x + p.w) - Math.max(m.x, p.x);
      if (over <= 0) continue;
      const s = gone * 1000 - over;
      if (s < score) {
        score = s;
        best = k;
      }
    }
    return best;
  }

  /* Where a dragged pane would land for a pointer at x, y */
  function dropAt(panes, box, id, x, y) {
    const edge = 16;
    if (Object.keys(panes).length > 1) {
      if (x < box.x + edge) return { target: null, side: 'left' };
      if (x > box.x + box.w - edge) return { target: null, side: 'right' };
      if (y < box.y + edge) return { target: null, side: 'top' };
      if (y > box.y + box.h - edge) return { target: null, side: 'bottom' };
    }
    for (const [k, p] of Object.entries(panes)) {
      if (x < p.x || y < p.y || x > p.x + p.w || y > p.y + p.h) continue;
      if (k === id) return null;
      const fx = (x - p.x) / p.w;
      const fy = (y - p.y) / p.h;
      const near = [
        ['left', fx],
        ['right', 1 - fx],
        ['top', fy],
        ['bottom', 1 - fy],
      ].sort((a, b) => a[1] - b[1])[0];
      return { target: k, side: near[1] > 0.3 ? 'middle' : near[0] };
    }
    return null;
  }

  const preview = (b, side, share = 0.5) =>
    side === 'middle'
      ? b
      : side === 'left'
        ? { ...b, w: b.w * share }
        : side === 'right'
          ? { ...b, x: b.x + b.w * (1 - share), w: b.w * share }
          : side === 'top'
            ? { ...b, h: b.h * share }
            : { ...b, y: b.y + b.h * (1 - share), h: b.h * share };
  const valid = (t, names) => {
    const l = leaves(t);
    const ok = (n) =>
      typeof n === 'string'
        ? names.includes(n)
        : !!n && (n.dir === 'row' || n.dir === 'col') && n.r > 0 && n.r < 1 && ok(n.a) && ok(n.b);
    return ok(t) && new Set(l).size === l.length;
  };
  return {
    space: (n) => {
      space = n;
    },
    leaves,
    has,
    remove,
    insert,
    swap,
    move,
    place,
    setRatio,
    grow,
    beside,
    dropAt,
    preview,
    valid,
  };
})();
if (typeof module !== 'undefined') module.exports = Tiles;
