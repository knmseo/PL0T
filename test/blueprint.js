'use strict';

/* Checks where things go in a blueprint: no block covers another, and no wire runs through a block, for many made-up plans. */
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const PLAN = require('../core/plan.js');
const { bpLayout, bpWires, bpFree, BPS } = vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, '../ui/blueprint-layout.js'), 'utf8') +
    ';({ bpLayout, bpWires, bpFree, BPS })',
  { PLAN },
);
let seed = 7;
const rnd = (n) => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed % n;
};

function made(steps, branchy) {
  const l = ['pl0t 1 | g'];
  const ids = [];
  let n = 1;
  for (let s = 1; s <= steps; s++) {
    if (branchy && s % 3 === 1) l.push(`part p${s} | Part`);
    l.push(`step s${s} | Step`);
    for (let i = rnd(9); i >= 0; i--) {
      l.push(`fn a${n} f${n}.js#x() > v | r | w`);
      ids.push('a' + n++);
    }
  }
  for (let i = 0; branchy && i < ids.length / 2; i++) {
    const a = rnd(ids.length);
    const b = rnd(ids.length);
    if (a < b) l.push(rnd(2) ? `wire ${ids[a]} > ${ids[b]}` : `pass ${ids[a]}.v > ${ids[b]}.v`);
  }
  return PLAN.parse(l.join('\n')).doc;
}

const tall = (id) => 90 + (id.charCodeAt(id.length - 1) % 5) * 17;
const pin = (id, which) => (which === 'in' || which === 'out' ? 13 : tall(id) - 14);
const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
const through = (pts, b) =>
  pts.slice(1).some(([x2, y2], i) => {
    const [x1, y1] = pts[i];
    const lx = Math.min(x1, x2);
    const hx = Math.max(x1, x2);
    const ly = Math.min(y1, y2);
    const hy = Math.max(y1, y2);
    return lx < b.x + b.w - 0.5 && hx > b.x + 0.5 && ly < b.y + b.h - 0.5 && hy > b.y + 0.5;
  });
const tests = {
  'blocks never cover each other, and stay in their frame'() {
    for (let i = 0; i < 120; i++) {
      const doc = made(1 + rnd(7), i % 2);
      const L = bpLayout(doc, tall, { cols: 2 + rnd(4) });
      const l = [...L.box.values()];
      assert.equal(l.length, PLAN.actsOf(doc).length);
      for (let a = 0; a < l.length; a++) {
        const f = l[a].f;
        assert(
          l[a].x >= f.x &&
            l[a].y >= f.y + BPS.head &&
            l[a].x + l[a].w <= f.x + f.w &&
            l[a].y + l[a].h <= f.y + f.h,
        );
        for (let b = a + 1; b < l.length; b++) assert(apart(l[a], l[b]));
      }
      L.frames.slice(1).forEach((f, k) => assert(f.y >= L.frames[k].y + L.frames[k].h));
    }
  },
  'wires never run through a block'() {
    let n = 0;
    for (let i = 0; i < 200; i++) {
      const doc = made(1 + rnd(7), true);
      const shut = new Set(
        PLAN.stepsOf(doc)
          .filter(() => rnd(5) === 0)
          .map((s) => s.id),
      );
      const L = bpLayout(doc, tall, { cols: 2 + rnd(4), shut: (id) => shut.has(id) });
      const open = [...L.box.values()].filter((b) => !b.shut);
      for (const x of bpWires(doc, L, pin)) {
        n++;
        assert(x.pts, 'routed');
        for (const b of open) assert(!through(x.pts, b), `${x.a} > ${x.b}`);
      }
    }
    assert(n > 1500, String(n));
  },
  'actions side by side share a column, and a circle doesn’t hang it'() {
    const doc = PLAN.parse(
      'pl0t 1 | g\nstep s1 | x\nfn a1 a.js#a() | r | w\nfn a2 a.js#b() | r | w\nfn a3 a.js#c() | r | w\nfn a4 a.js#d() | r | w\nwire a1 > a3\nwire a2 > a4\nwire a3 > a4',
    ).doc;
    const L = bpLayout(doc, tall, { cols: 4 });
    assert.equal(L.box.get('a2').x, L.box.get('a3').x);
    assert.notEqual(L.box.get('a2').y, L.box.get('a3').y);
    assert(L.box.get('a4').x > L.box.get('a3').x);
    bpLayout(
      PLAN.parse('pl0t 1 | g\nstep s1 | x\ntest a1 t | r | w\ntest a2 t | r | w\nwire a2 > a1').doc,
      tall,
    );
  },
  'a step you arranged yourself stays that way, and a new block finds room'() {
    const doc = made(2, false);
    const ids = PLAN.stepsOf(doc)[0].blocks.map((b) => b.id);
    const at = { [ids[0]]: [300, 200] };
    const L = bpLayout(doc, tall, { at });
    assert.deepEqual([L.box.get(ids[0]).x, L.box.get(ids[0]).y - L.box.get(ids[0]).f.y], [300, 200]);
    const [x, y] = bpFree(300, 200, 236, 100, [{ x: 280, y: 190, w: 236, h: 100 }]);
    assert(apart({ x, y, w: 236, h: 100 }, { x: 280, y: 190, w: 236, h: 100 }));
  },
  'a large plan is quick'() {
    const doc = made(60, true);
    const t = Date.now();
    const L = bpLayout(doc, tall, { cols: 4 });
    bpWires(doc, L, pin);
    assert(Date.now() - t < 400, `${Date.now() - t}ms`);
  },
};
let bad = 0;
for (const [n, t] of Object.entries(tests))
  try {
    t();
    console.log('ok   ' + n);
  } catch (e) {
    bad++;
    console.log('FAIL ' + n + '\n     ' + String(e.stack).split('\n').slice(0, 8).join('\n     '));
  }
process.exit(bad ? 1 : 0);
