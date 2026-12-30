/* Where things go in a blueprint. Nothing here touches the screen, so test/unit/blueprint.js can check it.
   A step is a frame. Its actions run from left to right and go on in a new row when the panel is full. Every frame uses the same columns,
   so there is a free lane between columns and between rows, all the way through. Wires only run in those lanes. */
import * as PLAN from '../../../shared/plan.js';

export const BPS = { w: 236, gx: 60, gy: 34, pad: 14, head: 42, gap: 30, part: 36, none: 44 };
const bpX = (c) => BPS.pad + BPS.gx / 2 + c * (BPS.w + BPS.gx);
const bpLane = (c) => bpX(c) - (c ? BPS.gx / 2 : 22);

/* size(id) -> height of a block. at: where you put blocks yourself, counted from the corner of their frame. shut(id): whether a step is closed */
export function bpLayout(doc, size, { cols = 3, at = {}, shut = () => false } = {}) {
  const box = new Map();
  const frames = [];
  const parts = [];
  const edges = PLAN.orderOf(doc);
  const wide = (n) => BPS.pad * 2 + Math.max(2, n) * (BPS.w + BPS.gx);
  let y = 0;
  for (const p of doc.parts) {
    if (p.title) {
      parts.push({ id: p.id, title: p.title, y });
      y += BPS.part;
    }
    for (const s of p.steps) {
      const f = { id: s.id, x: 0, y, w: wide(0), h: 36, shut: !!shut(s.id) };
      const acts = s.blocks;
      frames.push(f);
      if (f.shut)
        for (const b of acts)
          box.set(b.id, { x: 0, y, w: f.w, h: f.h, c: 0, g: y + f.h + BPS.gap / 2, f, shut: true });
      else if (!acts.length) f.h += BPS.none;
      else if (acts.some((b) => at[b.id])) {
        // you arranged this one yourself
        let right = 0;
        let low = BPS.head;
        const put = (b, x, top) => {
          const h = size(b.id);
          box.set(b.id, { x, y: y + top, w: BPS.w, h, f, free: true });
          right = Math.max(right, x + BPS.w);
          low = Math.max(low, top + h);
        };
        for (const b of acts) if (at[b.id]) put(b, at[b.id][0], at[b.id][1]);
        for (const b of acts) if (!at[b.id]) put(b, bpX(0), low + BPS.gy);
        f.w = Math.max(f.w, right + BPS.pad + BPS.gx / 2);
        f.h = low + BPS.gy;
        for (const b of acts) box.get(b.id).g = y + f.h - BPS.gy / 2;
      } else {
        const mine = new Set(acts.map((b) => b.id));
        const into = new Map(acts.map((b) => [b.id, []]));
        const lv = new Map(acts.map((b) => [b.id, 0]));
        for (const [a, b] of edges) if (mine.has(a) && mine.has(b) && a !== b) into.get(b).push(a);
        for (let i = 0; i < acts.length; i++) {
          let still = true;
          for (const b of acts)
            for (const a of into.get(b.id))
              if (lv.get(a) + 1 > lv.get(b.id) && lv.get(a) + 1 < acts.length) {
                lv.set(b.id, lv.get(a) + 1);
                still = false;
              }
          if (still) break;
        } // as many rounds as there are actions, so a circle ends too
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
        const deep = Math.max(...lv.values());
        const bands = Math.floor(deep / cols) + 1;
        let top = BPS.head;
        f.w = wide(Math.min(cols, deep + 1));
        for (let n = 0; n < bands; n++) {
          const here = acts.filter((b) => Math.floor(lv.get(b.id) / cols) === n);
          const rows = Math.max(...here.map((b) => row.get(b.id))) + 1;
          const tall = Array.from({ length: rows }, (_, r) =>
            Math.max(0, ...here.filter((b) => row.get(b.id) === r).map((b) => size(b.id))),
          );
          const tops = [];
          let t = top;
          for (const h of tall) {
            tops.push(t);
            t += h + BPS.gy;
          }
          for (const b of here)
            box.set(b.id, {
              x: bpX(lv.get(b.id) % cols),
              y: y + tops[row.get(b.id)],
              w: BPS.w,
              h: size(b.id),
              c: lv.get(b.id) % cols,
              band: s.id + ' ' + n,
              r: row.get(b.id),
              g: y + tops[row.get(b.id)] + tall[row.get(b.id)] + BPS.gy / 2,
              f,
            });
          top = t;
        }
        f.h = top;
      }
      y += f.h + BPS.gap;
    }
  }
  return { box, frames, parts, w: Math.max(0, ...frames.map((f) => f.w)), h: Math.max(0, y - BPS.gap) };
}

/* Every wire as a path. pin(id, which) -> height of a pin inside its block: 'in' and 'out' for the order, 'give' and 'get:n' for what is handed over */
export function bpWires(doc, L, pin) {
  const steps = PLAN.stepsOf(doc);
  const stepOf = new Map(steps.flatMap((s) => s.blocks.map((b) => [b.id, s.id])));
  const own = new Set((doc.wires || []).map((x) => x.join(' ')));
  const all = [];
  for (const [a, b] of PLAN.orderOf(doc)) {
    const mine = own.has(a + ' ' + b);
    if (!mine && stepOf.get(a) !== stepOf.get(b)) continue;
    all.push({ k: 'order', a, b, mine });
  } // one step after another is drawn between the frames
  const seen = new Map();
  for (const [a, x, b, z] of doc.passes || []) {
    const n = seen.get(b) || 0;
    seen.set(b, n + 1);
    all.push({ k: 'pass', a, b, x, z, n, mine: true });
  }
  const lanes = new Map();
  const book = (key, from, to) => {
    const l = lanes.get(key) || lanes.set(key, []).get(key);
    const lo = Math.min(from, to) - 6;
    const hi = Math.max(from, to) + 6;
    let i = 0;
    while (l[i]?.some(([p, q]) => p < hi && lo < q)) i++;
    (l[i] ||= []).push([lo, hi]);
    return (i % 2 ? 1 : -1) * Math.ceil(i / 2);
  };
  const off = (n, room) => Math.max(-room, Math.min(room, n * 7)); // wires in the same lane run beside each other
  const out = [];
  for (const e of all) {
    const A = L.box.get(e.a);
    const B = L.box.get(e.b);
    if (!A || !B || (A.shut && B.shut && A.f === B.f)) continue;
    const pass = e.k === 'pass';
    const x1 = A.x + A.w;
    const y1 = A.y + (A.shut ? A.h / 2 : pin(e.a, pass ? 'give' : 'out'));
    const x2 = B.x;
    const y2 = B.y + (B.shut ? B.h / 2 : pin(e.b, pass ? 'get:' + e.n : 'in'));
    let d;
    let pts = null;
    if (A.free || B.free) {
      const k = Math.max(36, Math.min(160, Math.abs(x2 - x1) * 0.5 + Math.abs(y2 - y1) * 0.12));
      d = `M${x1} ${y1}C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}`;
    } else if (!A.shut && !B.shut && A.band === B.band && B.c === A.c + 1) {
      const mid = (x1 + x2) / 2;
      const m = y1 === y2 ? mid : mid + off(book('v' + mid, y1, y2), BPS.gx / 2 - 12);
      pts = [
        [x1, y1],
        [m, y1],
        [m, y2],
        [x2, y2],
      ];
      d = y1 === y2 ? `M${x1} ${y1}H${x2}` : bpRound(pts);
    } else {
      const right = A.shut ? A.w + 14 : bpLane(A.c + 1);
      const left = B.shut ? -14 : bpLane(B.c);
      const v1 = right + off(book('v' + right, y1, A.g), BPS.gx / 2 - 12);
      const h = A.g + off(book('h' + A.g, right, left), BPS.gy / 2 - 6);
      const v2 = left + off(book('v' + left, h, y2), left < 30 ? 11 : BPS.gx / 2 - 12);
      pts = [
        [x1, y1],
        [v1, y1],
        [v1, h],
        [v2, h],
        [v2, y2],
        [x2, y2],
      ];
      d = bpRound(pts);
    }
    out.push({ ...e, d, pts, from: [x1, y1], to: [x2, y2] });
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
