import assert from 'node:assert/strict';
import path from 'path';
import { fileURLToPath } from 'url';

const testDir = fileURLToPath(new URL('..', import.meta.url));
const { readProject } = await import('../../core/project/project.js');
const { Tiles: T } = await import('../../ui/shell/tiles.js');
const { buildTree, quietFolders, layoutTree } = await import('../../ui/panels/map/layout.js');
const P = readProject(path.join(testDir, 'sample'));
const f = (p) => P.files.find((x) => x.path === p);
const link = (a, b) => P.links.find((l) => l.from === a && l.to === b);
const tests = {
  'a page links to its scripts, styles and other pages'() {
    assert(link('index.html', 'page.js').how.loads);
    assert(link('index.html', 'look.css').how.loads);
    assert(link('index.html', 'about.html').how.opens);
  },
  'shared globals become links, with the names used'() {
    assert.deepEqual(
      link('page.js', 'lib/store.js')
        .names.map((n) => n[0])
        .sort(),
      ['Store.add', 'Store.all'],
    );
    assert.equal(link('page.js', 'lib/shop.js').names[0][0], 'APP.total');
  },
  'scripts that never share a page are not linked'() {
    assert(!link('other.js', 'lib/store.js'));
    assert(!link('other.js', 'page.js'));
  },
  'a call points at the function it runs'() {
    const d = f('page.js').funcs.find((x) => x.name === 'draw');
    const c = d.flow.find((i) => i.t === 'APP.total');
    assert.equal(f(c.to[0]).funcs[c.to[1]].name, 'APP.total');
  },
  'globals, locals, loops and conditions are found'() {
    assert.deepEqual(
      f('page.js').globals.map((v) => v.name || v.n),
      ['APP', 'box'],
    );
    const t = f('lib/shop.js').funcs[0];
    assert.deepEqual(
      t.vars.map((v) => v.n),
      ['list', 'sum', 'i'],
    );
    assert.deepEqual(
      t.flow.map((i) => i.k),
      ['each', 'if', 'return'],
    );
  },
  'changes to a variable are told apart from reads'() {
    const sum = f('lib/shop.js').funcs[0].vars.find((v) => v.n === 'sum');
    assert(sum.r.some((r) => r[1] === 1) && sum.r.some((r) => r[1] === 0));
  },
  'event handlers say what they wait for'() {
    const e = f('page.js').funcs.find((x) => x.kind === 'event');
    assert.equal(e.name, 'click');
    assert.equal(e.on, 'box');
  },
  async "a callback's own return is not shown as the function's"() {
    const { readScript } = await import('../../core/project/js-reader.js');
    const r = readScript('x.js', 'function a(l){ l.map(function(x){ return x + 1; }); return l; }');
    assert.deepEqual(
      r.funcs[0].flow.map((i) => i.k + i.t),
      ['returnl'],
    );
  },
  'a file name built while running is linked but not claimed as one call'() {
    const e = f('page2.js');
    assert(link('page2.js', 'lib/shop.js'));
    assert(!e.load.some((i) => i.to && i.to[0]));
  },
  'TypeScript imports'() {
    assert(link('a.ts', 'b.ts').how.imports);
    assert.equal(f('a.ts').funcs[0].flow[1].to[0], 'b.ts');
  },
  'Python imports, loops and calls'() {
    assert(link('main.py', 'tool.py').how.imports);
    const r = f('main.py').funcs[0];
    assert.deepEqual(
      r.flow.map((i) => i.k),
      ['each', 'call', 'return'],
    );
    assert.equal(f('tool.py').globals[0].n, 'LIMIT');
  },
  'secret files never send their contents'() {
    assert(f('.env').hidden);
    assert.equal(f('.env').text, undefined);
  },
  'panes always fill the screen without overlapping, whatever you do'() {
    let t = { dir: 'row', r: 0.7, a: 'a', b: 'b' };
    let seed = 7;
    const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n;
    const box = { x: 0, y: 0, w: 1400, h: 800 };
    const names = ['a', 'b', 'c', 'd', 'e'];
    const sides = ['left', 'right', 'top', 'bottom', 'middle'];
    for (let i = 0; i < 3000; i++) {
      const l = T.leaves(t);
      const id = names[rnd(5)];
      if (!l.includes(id)) t = T.insert(t, id, l[rnd(l.length)], sides[rnd(4)]);
      else if (l.length > 2 && rnd(3) === 0) t = T.remove(t, id).tree;
      else {
        const to = rnd(5) ? l[rnd(l.length)] : null;
        t = T.move(t, id, to, sides[rnd(to ? 5 : 4)]);
      }
      if (rnd(4) === 0) t = T.grow(t, T.leaves(t)[0], 0.1);
      assert(T.valid(t, names));
      const { panes, bars } = T.place(t, box);
      const area =
        Object.values(panes).reduce((s, p) => s + p.w * p.h, 0) + bars.reduce((s, b) => s + b.w * b.h, 0);
      assert.equal(area, box.w * box.h);
    }
  },
  'a closed pane comes back where it was'() {
    const t = { dir: 'row', r: 0.6, a: 'map', b: { dir: 'col', r: 0.4, a: 'info', b: 'code' } };
    const x = T.remove(t, 'code');
    assert.deepEqual(T.insert(x.tree, 'code', x.was.by, x.was.side, x.was.share), t);
  },
  'a calm map opens the busy folders first, and none when asked for the least'() {
    const t = buildTree(P.files);
    const dirs = [];
    const walk = (n) => {
      for (const d of n.dirs.values()) {
        dirs.push(d.path);
        walk(d);
      }
    };
    walk(t);
    assert.equal(quietFolders(t, P.links, 0).size, dirs.length);
    assert(!quietFolders(t, P.links, 40).has('lib'));
  },
  'folders open and close in place: nothing overlaps, and closing puts everything back'() {
    const file = (p) => ({ path: p, lang: 'JavaScript', funcs: [] });
    const many = (d, n) => Array.from({ length: n }, (_, i) => file(`${d}/f${i}.js`));
    const t = buildTree([
      file('a.js'),
      file('b.js'),
      ...many('app', 5),
      ...many('app/ui', 9),
      ...many('app/ui/deep', 20),
      ...many('lib', 12),
      ...many('tests', 3),
      ...many('docs', 30),
      ...many('x1', 2),
      ...many('x2', 7),
      ...many('x3', 1),
      ...many('x4', 16),
    ]);
    const all = ['app', 'app/ui', 'app/ui/deep', 'lib', 'tests', 'docs', 'x1', 'x2', 'x3', 'x4'];
    const closed = new Set(all);
    const spots = new Map();
    const at = (m) =>
      new Map([
        ...m.blocks.map((b) => [b.id, `${b.x},${b.y}`]),
        ...m.frames.map((f) => [f.path + '/', `${f.x},${f.y}`]),
      ]);
    const draw = () => {
      const m = layoutTree(t, closed, spots);
      for (const a of m.blocks)
        for (const b of m.blocks)
          if (a !== b)
            assert(
              a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
              a.id + ' / ' + b.id,
            );
      for (const a of m.frames)
        for (const b of m.frames)
          if (
            a !== b &&
            !(b.path + '/').startsWith(a.path && a.path + '/') &&
            !(a.path + '/').startsWith(b.path && b.path + '/')
          )
            assert(
              a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
              a.path + ' / ' + b.path,
            );
      return at(m);
    };
    const start = draw();
    const flip = (p) => {
      closed.has(p) ? closed.delete(p) : closed.add(p);
      return draw();
    };
    for (const p of all)
      if (!p.includes('/')) {
        const now = flip(p);
        assert.equal(now.get(p + '/'), start.get(p + '/'), p + ' itself stays');
        assert.deepEqual(flip(p), start, p + ' closes to the same map');
      }
    let n = 7;
    for (let i = 0; i < 300; i++) {
      n = (n * 1103515245 + 12345) % 2147483648;
      const p = all[n % all.length];
      const was = draw();
      const now = flip(p);
      if (was.has(p + '/')) assert(now.has(p + '/'));
      assert.deepEqual(flip(p), was);
      flip(p);
    } // whatever else is open
    closed.clear();
    for (const p of all) closed.add(p);
    assert.deepEqual(draw(), start);
    const more = buildTree([...t.all, file('new/z.js')]);
    const m = at(layoutTree(more, closed, spots));
    for (const [k, v] of start) assert.equal(m.get(k), v, k);
    assert(m.has('new/z.js') || m.has('new/'));
  },
  'no two blocks overlap on the map'() {
    const t = buildTree(P.files);
    const m = layoutTree(t, quietFolders(t, P.links));
    for (const a of m.blocks)
      for (const b of m.blocks)
        if (a !== b)
          assert(
            a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
            a.id + ' / ' + b.id,
          );
  },
};
let bad = 0;
for (const [n, t] of Object.entries(tests))
  try {
    await t();
    console.log('ok   ' + n);
  } catch (e) {
    bad++;
    console.log('FAIL ' + n + '\n     ' + e.message.split('\n').slice(0, 12).join('\n     '));
  }
process.exit(bad ? 1 : 0);
