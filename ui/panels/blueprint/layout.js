/* Where things go in a blueprint. Nothing here touches the screen, so test/unit/blueprint.js can check it.
   A step is a frame. Its actions run from left to right and go on in a new row when the panel is full. Every frame uses the same columns,
   so there is a free lane between columns and between rows, all the way through. Wires only run in those lanes. */
import * as PLAN from '../../../shared/plan.js';

export const BPS = { w: 236, gx: 60, gy: 34, pad: 14, head: 42, gap: 30, part: 36, none: 44 };
const bpX = (c) => BPS.pad + BPS.gx / 2 + c * (BPS.w + BPS.gx);
const bpLane = (c) => bpX(c) - (c ? BPS.gx / 2 : 22);

/* size(id) -> height of a block. at: where you put blocks yourself, counted from the corner of their frame. shut(id): whether a step is closed */
const bpWide = (n) => BPS.pad * 2 + Math.max(2, n) * (BPS.w + BPS.gx);

/* How far each action is from the start of its step: one more than the last one it waits for */
function bpLevels(acts, into) {
  const lv = new Map(acts.map((b) => [b.id, 0]));
  /* as many rounds as there are actions, so a circle ends too */
  for (let i = 0; i < acts.length; i++) {
    let still = true;
    for (const b of acts)
      for (const a of into.get(b.id)) {
        const next = lv.get(a) + 1;
        if (next <= lv.get(b.id) || next >= acts.length) continue;
        lv.set(b.id, next);
        still = false;
      }
    if (still) break;
  }
  return lv;
}

/* An action goes in the row of the one it follows, if that place is free */
function bpRows(acts, into, lv) {
  const row = new Map();
  const used = new Set();
  for (const b of [...acts].sort((a, c) => lv.get(a.id) - lv.get(c.id))) {
    const l = lv.get(b.id);
    const up = into.get(b.id).find((a) => lv.get(a) === l - 1);
    let r = up ? row.get(up) : 0;
    while (used.has(l + ' ' + r)) r++;
    used.add(l + ' ' + r);
    row.set(b.id, r);
  }
  return row;
}

/* A step you arranged yourself. Blocks without a place of their own go below the rest. */
function bpArranged(f, acts, size, at, box) {
  let right = 0;
  let low = BPS.head;
  const put = (b, x, top) => {
    const h = size(b.id);
    box.set(b.id, { x, y: f.y + top, w: BPS.w, h, f, free: true });
    right = Math.max(right, x + BPS.w);
    low = Math.max(low, top + h);
  };
  for (const b of acts) if (at[b.id]) put(b, at[b.id][0], at[b.id][1]);
  for (const b of acts) if (!at[b.id]) put(b, bpX(0), low + BPS.gy);
  f.w = Math.max(f.w, right + BPS.pad + BPS.gx / 2);
  f.h = low + BPS.gy;
  for (const b of acts) box.get(b.id).g = f.y + f.h - BPS.gy / 2;
}

/* Left to right in the order they happen. When the panel is full they go on in a new band of rows. */
function bpFlowing(f, acts, size, cols, edges, box) {
  const into = new Map(acts.map((b) => [b.id, []]));
  for (const [a, b] of edges) if (into.has(a) && into.has(b) && a !== b) into.get(b).push(a);
  const lv = bpLevels(acts, into);
  const row = bpRows(acts, into, lv);
  const deep = Math.max(...lv.values());
  f.w = bpWide(Math.min(cols, deep + 1));
  let top = BPS.head;
  for (let n = 0; n <= Math.floor(deep / cols); n++) {
    const here = acts.filter((b) => Math.floor(lv.get(b.id) / cols) === n);
    const tall = [];
    for (const b of here) tall[row.get(b.id)] = Math.max(tall[row.get(b.id)] || 0, size(b.id));
    const tops = [];
    for (let r = 0; r < tall.length; r++) {
      tops.push(top);
      top += (tall[r] || 0) + BPS.gy;
    }
    for (const b of here) {
      const r = row.get(b.id);
      const c = lv.get(b.id) % cols;
      const y = f.y + tops[r];
      const g = y + tall[r] + BPS.gy / 2; // the lane below its row
      box.set(b.id, { x: bpX(c), y, w: BPS.w, h: size(b.id), c, band: f.id + ' ' + n, r, g, f });
    }
  }
  f.h = top;
}

/* size(id) -> height of a block. at: where you put blocks yourself, counted from the corner of their frame. shut(id): whether a step is closed */
export function bpLayout(doc, size, { cols = 3, at = {}, shut = () => false } = {}) {
  const box = new Map();
  const frames = [];
  const parts = [];
  const edges = PLAN.orderOf(doc);
  let y = 0;
  for (const p of doc.parts) {
    if (p.title) {
      parts.push({ id: p.id, title: p.title, y });
      y += BPS.part;
    }
    for (const s of p.steps) {
      const f = { id: s.id, x: 0, y, w: bpWide(0), h: 36, shut: !!shut(s.id) };
      const acts = s.blocks;
      frames.push(f);
      if (f.shut)
        for (const b of acts)
          box.set(b.id, { x: 0, y, w: f.w, h: f.h, c: 0, g: y + f.h + BPS.gap / 2, f, shut: true });
      else if (!acts.length) f.h += BPS.none;
      else if (acts.some((b) => at[b.id])) bpArranged(f, acts, size, at, box);
      else bpFlowing(f, acts, size, cols, edges, box);
      y += f.h + BPS.gap;
    }
  }
  return { box, frames, parts, w: Math.max(0, ...frames.map((f) => f.w)), h: Math.max(0, y - BPS.gap) };
}

/* Which wires there are: your own, the ones that follow from the order inside a step, and what is handed over.
   One step after another is drawn between the frames instead. */
function bpWireList(doc) {
  const stepOf = new Map(PLAN.stepsOf(doc).flatMap((s) => s.blocks.map((b) => [b.id, s.id])));
  const own = new Set((doc.wires || []).map((x) => x.join(' ')));
  const order = PLAN.orderOf(doc)
    .map(([a, b]) => ({ k: 'order', a, b, mine: own.has(a + ' ' + b) }))
    .filter((e) => e.mine || stepOf.get(e.a) === stepOf.get(e.b));
  const seen = new Map();
  const passes = (doc.passes || []).map(([a, x, b, z]) => {
    const n = seen.get(b) || 0;
    seen.set(b, n + 1);
    return { k: 'pass', a, b, x, z, n, mine: true };
  });
  return [...order, ...passes];
}

/* Wires in the same lane run beside each other. key: the lane, from..to: the part of it that is used, room: how far a wire may move aside */
function bpLanes() {
  const lanes = new Map();
  return (key, from, to, room) => {
    const l = lanes.get(key) || lanes.set(key, []).get(key);
    const lo = Math.min(from, to) - 6;
    const hi = Math.max(from, to) + 6;
    let i = 0;
    while (l[i]?.some(([p, q]) => p < hi && lo < q)) i++;
    (l[i] ||= []).push([lo, hi]);
    const n = (i % 2 ? 1 : -1) * Math.ceil(i / 2);
    return Math.max(-room, Math.min(room, n * 7));
  };
}

const bpCurve = ([x1, y1], [x2, y2]) => {
  const k = Math.max(36, Math.min(160, Math.abs(x2 - x1) * 0.5 + Math.abs(y2 - y1) * 0.12));
  return `M${x1} ${y1}C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}`;
};

/* The corners of a wire between two blocks that are in the lanes */
function bpCorners(A, B, [x1, y1], [x2, y2], aside) {
  const room = BPS.gx / 2 - 12;
  if (!A.shut && !B.shut && A.band === B.band && B.c === A.c + 1) {
    const mid = (x1 + x2) / 2;
    const m = y1 === y2 ? mid : mid + aside('v' + mid, y1, y2, room);
    return [
      [x1, y1],
      [m, y1],
      [m, y2],
      [x2, y2],
    ];
  }
  const right = A.shut ? A.w + 14 : bpLane(A.c + 1);
  const left = B.shut ? -14 : bpLane(B.c);
  const v1 = right + aside('v' + right, y1, A.g, room);
  const h = A.g + aside('h' + A.g, right, left, BPS.gy / 2 - 6);
  const v2 = left + aside('v' + left, h, y2, left < 30 ? 11 : room);
  return [
    [x1, y1],
    [v1, y1],
    [v1, h],
    [v2, h],
    [v2, y2],
    [x2, y2],
  ];
}

/* Every wire as a path. pin(id, which) -> height of a pin inside its block: 'in' and 'out' for the order, 'give' and 'get:n' for what is handed over */
export function bpWires(doc, L, pin) {
  const aside = bpLanes();
  const out = [];
  for (const e of bpWireList(doc)) {
    const A = L.box.get(e.a);
    const B = L.box.get(e.b);
    if (!A || !B || (A.shut && B.shut && A.f === B.f)) continue;
    const pass = e.k === 'pass';
    const from = [A.x + A.w, A.y + (A.shut ? A.h / 2 : pin(e.a, pass ? 'give' : 'out'))];
    const to = [B.x, B.y + (B.shut ? B.h / 2 : pin(e.b, pass ? 'get:' + e.n : 'in'))];
    const pts = A.free || B.free ? null : bpCorners(A, B, from, to, aside);
    const straight = pts?.length === 4 && from[1] === to[1];
    const d = !pts ? bpCurve(from, to) : straight ? `M${from[0]} ${from[1]}H${to[0]}` : bpRound(pts);
    out.push({ ...e, d, pts, from, to });
  }
  return out;
}

function bpRound(p, r = 9) {
  let d = `M${p[0][0]} ${p[0][1]}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [ax, ay] = p[i - 1];
    const [bx, by] = p[i];
    const [cx, cy] = p[i + 1];
    const l1 = Math.hypot(bx - ax, by - ay);
    const l2 = Math.hypot(cx - bx, cy - by);
    const k = Math.min(r, l1 / 2, l2 / 2);
    if (k < 0.5) {
      d += `L${bx} ${by}`;
      continue;
    }
    d += `L${bx - ((bx - ax) / l1) * k} ${by - ((by - ay) / l1) * k}Q${bx} ${by} ${bx + ((cx - bx) / l2) * k} ${by + ((cy - by) / l2) * k}`;
  }
  const z = p.at(-1);
  return d + `L${z[0]} ${z[1]}`;
}

/* The nearest spot where a block covers no other */
export function bpFree(x, y, w, h, others) {
  const hit = (a, b) =>
    others.some((o) => a < o.x + o.w + 12 && o.x < a + w + 12 && b < o.y + o.h + 12 && o.y < b + h + 12);
  if (!hit(x, y)) return [x, y];
  for (let r = 8; r < 3000; r += 8)
    for (const [i, j] of [
      [0, 1],
      [1, 0],
      [0, -1],
      [-1, 0],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      const a = x + i * r;
      const b = y + j * r;
      if (a >= BPS.pad && b >= BPS.head && !hit(a, b)) return [a, b];
    }
  return [x, y];
}
