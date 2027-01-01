/* Checks where boxes go on Prep's open space: nothing covers anything, and nothing moves without a reason. */
import assert from 'node:assert/strict';
const { PLANE, fromBox, toBox, planeHit, planeNudge, planeLayout, planeLine } =
  await import('../../ui/space/layout.js');
let seed = 7;
const rnd = (n) => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed % n;
};
const size = (l) => l.map((b) => ({ w: PLANE.w, h: 60, ...b }));
const at = (r, id) => [r.box.get(id).x, r.box.get(id).y];
const clear = (r) => {
  const l = [...r.box];
  for (let i = 0; i < l.length; i++)
    for (let j = i + 1; j < l.length; j++)
      assert(!planeHit(l[i][1], l[j][1], 0), `${l[i][0]} covers ${l[j][0]}`);
};
const turn = (n, from, qh = 60, ah = 300, more = {}) => [
  { id: 'q' + n, up: from && 'a' + from, side: 'beside', h: qh, ...more },
  { id: 'a' + n, up: 'q' + n, side: 'under', h: ah },
];
const tests = {
  'an answer goes under its question, the next question beside the answer'() {
    const r = planeLayout(size([...turn(1, null, 60, 300, { at: [100, 50] }), ...turn(2, 1)]));
    assert.deepEqual(at(r, 'q1'), [100, 50]);
    assert.deepEqual(at(r, 'a1'), [100, 110 + PLANE.under]);
    assert.deepEqual(at(r, 'q2'), [100 + PLANE.w + PLANE.gx, 110 + PLANE.under]);
  },
  'what stands beside a box stays as far from it when the box gets wider'() {
    const at = toBox({ x: 100, y: 50, w: 300 }, 480, 70);
    assert.deepEqual(at, [80, 20, 1]);
    assert.deepEqual(fromBox({ x: 100, y: 50, w: 500 }, at), [680, 70]);
    const mk = (w) =>
      at2(
        planeLayout(
          size([
            { id: 'a', at: [0, 0], w },
            { id: 'b', up: 'a', side: 'beside', at: [76, 5, 1] },
          ]),
        ),
      );
    const at2 = (r) => [r.box.get('b').x, r.box.get('b').y];
    assert.deepEqual(
      [mk(300), mk(600)],
      [
        [376, 5],
        [676, 5],
      ],
    );
  },
  'what stands under or left of a box counts from its corner'() {
    assert.deepEqual(toBox({ x: 100, y: 50, w: 300 }, 120, 400), [20, 350]);
    assert.deepEqual(toBox({ x: 100, y: 50, w: 300 }, -200, 50), [-300, 0]);
  },
  'boxes of any width never cover each other'() {
    for (let k = 0; k < 40; k++) {
      const l = [];
      for (let n = 1; n < 9; n++)
        l.push(
          ...turn(n, n > 1 && rnd(3) ? 1 + rnd(n - 1) : null, 40 + rnd(90), 40 + rnd(500)).map((b) => ({
            ...b,
            w: 200 + rnd(500),
          })),
        );
      clear(planeLayout(size(l)));
    }
  },
  'a second branch goes below the first, answer and all'() {
    const r = planeLayout(size([...turn(1, null, 60, 300, { at: [0, 0] }), ...turn(2, 1), ...turn(3, 1)]));
    assert(at(r, 'q3')[1] >= r.box.get('a2').y + 300);
    clear(r);
  },
  'an answer that grows pushes down what is below it, and gives the room back'() {
    const mk = (h) =>
      planeLayout(
        size([
          ...turn(1, null, 60, h, { at: [0, 0] }),
          ...turn(2, null, 60, 100, { at: [0, 400] }),
          ...turn(3, null, 60, 100, { at: [900, 400] }),
        ]),
      );
    const a = mk(200);
    const b = mk(900);
    const c = mk(200);
    assert.deepEqual(at(a, 'q2'), [0, 400]);
    assert(at(b, 'q2')[1] > 900);
    assert.deepEqual(at(b, 'q3'), [900, 400]);
    assert.deepEqual([...c.box], [...a.box]);
  },
  'lines without a place are stacked below the rest'() {
    const r = planeLayout(size([...turn(1), ...turn(2, 1), ...turn(3), ...turn(4, 3)]));
    clear(r);
    assert.deepEqual(Object.keys(r.loose), ['q1', 'q3']);
    assert(r.loose.q3[1] > r.box.get('a2').y + 300 - 1);
    const kept = planeLayout(
      size([
        ...turn(1, null, 60, 300, { at: r.loose.q1 }),
        ...turn(2, 1),
        ...turn(3, null, 60, 300, { at: r.loose.q3 }),
        ...turn(4, 3),
      ]),
    );
    assert.deepEqual([...kept.box].sort(), [...r.box].sort());
    assert.deepEqual(kept.loose, {});
  },
  'an answer you moved stays where you put it, and what hangs on it follows'() {
    const l = [...turn(1, null, 60, 300, { at: [0, 0] }), ...turn(2, 1)];
    l[1].at = [600, -200];
    const r = planeLayout(size(l));
    assert.deepEqual(at(r, 'a1'), [600, -200]);
    assert.deepEqual(at(r, 'q2'), [600 + PLANE.w + PLANE.gx, -200]);
  },
  'a box whose parent is gone still shows'() {
    const r = planeLayout(size([{ id: 'x', up: 'gone', side: 'beside' }]));
    assert(r.box.has('x'));
  },
  'nothing covers anything, whatever you build'() {
    for (let k = 0; k < 300; k++) {
      const l = [];
      const n = 1 + rnd(14);
      for (let i = 1; i <= n; i++) {
        const from = i > 1 && rnd(4) ? 1 + rnd(i - 1) : null;
        const t = turn(
          i,
          from,
          40 + rnd(120),
          40 + rnd(900),
          rnd(3) ? { at: from ? [rnd(1400) - 700, rnd(900) - 450] : [rnd(2000), rnd(2000)] } : {},
        );
        if (!rnd(4)) t[1].at = [rnd(900) - 450, rnd(900) - 450];
        l.push(...t);
      }
      const r = planeLayout(size(l));
      assert.equal(r.box.size, l.length);
      clear(r);
    }
  },
  'an area is as big as what is in it, and moves its boxes along'() {
    const l = [...turn(1, null, 60, 300, { at: [40, 70], area: 'r' }), ...turn(2, 1)];
    const a = planeLayout(size(l), [{ id: 'r', at: [100, 200], w: 0, h: 0 }]);
    assert.deepEqual(at(a, 'q1'), [140, 270]);
    const r = a.area.get('r');
    const q = a.box.get('a2');
    assert(r.x + r.w >= q.x + q.w + PLANE.side - 1 && r.y + r.h >= q.y + q.h);
    const b = planeLayout(size(l), [{ id: 'r', at: [600, 200], w: 0, h: 0 }]);
    assert.deepEqual(at(b, 'a2'), [at(a, 'a2')[0] + 500, at(a, 'a2')[1]]);
    const big = planeLayout(size(l), [{ id: 'r', at: [0, 0], w: 3000, h: 2000 }]);
    assert.deepEqual([big.area.get('r').w, big.area.get('r').h], [3000, 2000]);
  },
  'an area keeps strangers out, and other areas too'() {
    for (let k = 0; k < 300; k++) {
      const l = [];
      const n = 1 + rnd(10);
      const A = Array.from({ length: rnd(4) }, (_, i) => ({
        id: 'r' + i,
        at: rnd(4) ? [rnd(3000), rnd(3000)] : null,
        w: rnd(1500),
        h: rnd(900),
      }));
      for (let i = 1; i <= n; i++) {
        const from = i > 1 && rnd(3) ? 1 + rnd(i - 1) : null;
        const t = turn(
          i,
          from,
          40 + rnd(120),
          40 + rnd(700),
          rnd(3) ? { at: from ? [rnd(1200) - 600, rnd(800) - 400] : [rnd(2500), rnd(2500)] } : {},
        );
        if (!from && A.length && rnd(3)) t[0].area = 'r' + rnd(A.length);
        l.push(...t);
      }
      const s = size(l);
      const r = planeLayout(s, A);
      const by = new Map(s.map((b) => [b.id, b]));
      const root = (b) => {
        while (b.up) b = by.get(b.up);
        return b;
      };
      assert.equal(r.box.size, l.length);
      assert.equal(r.area.size, A.length);
      clear(r);
      clear({ box: r.area });
      for (const [id, b] of r.box)
        for (const [aid, a] of r.area)
          if (root(by.get(id)).area === aid)
            assert(
              b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h,
              `${id} sticks out of ${aid}`,
            );
          else assert(!planeHit(b, a, 0), `${id} is drawn in ${aid}`);
    }
  },
  'letting go on top of something moves to the nearest free ground'() {
    for (let k = 0; k < 300; k++) {
      const taken = Array.from({ length: 1 + rnd(8) }, () => ({
        x: rnd(1500),
        y: rnd(1500),
        w: PLANE.w,
        h: 50 + rnd(500),
      }));
      const g = Array.from({ length: 1 + rnd(3) }, (_, i) => ({
        x: rnd(1500),
        y: rnd(300) + i * 400,
        w: PLANE.w,
        h: 90,
      }));
      const [dx, dy] = planeNudge(g, taken);
      for (const b of g) for (const t of taken) assert(!planeHit({ ...b, x: b.x + dx, y: b.y + dy }, t, 0));
    }
    assert.deepEqual(planeNudge([{ x: 0, y: 0, w: 10, h: 10 }], [{ x: 500, y: 500, w: 10, h: 10 }]), [0, 0]);
  },
  'a line leaves from the side that faces the other box'() {
    const a = { x: 0, y: 0, w: 100, h: 100 };
    const to = (x, y) =>
      planeLine(a, { x, y, w: 100, h: 50 })
        .match(/^M(-?[\d.]+) (-?[\d.]+)/)
        .slice(1)
        .map(Number);
    assert.equal(to(300, 0)[0], 100);
    assert.equal(to(-300, 0)[0], 0);
    assert.equal(to(0, 300)[1], 100);
    assert.equal(to(0, -300)[1], 0);
  },
};
for (const [name, fn] of Object.entries(tests))
  try {
    fn();
    console.log('ok   ' + name);
  } catch (e) {
    console.log('FAIL ' + name + '\n' + e.stack);
    process.exitCode = 1;
  }
