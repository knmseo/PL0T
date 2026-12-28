'use strict';
const assert = require('node:assert/strict'), path = require('path');
const { readProject } = require('../core/project.js');
const T = require('../ui/tiles.js');
const { buildTree, quietFolders, layoutTree } = require('../ui/layout.js');
const P = readProject(path.join(__dirname, 'sample')), f = (p) => P.files.find((x) => x.path === p), link = (a, b) => P.links.find((l) => l.from === a && l.to === b);
const tests = {
  'a page links to its scripts, styles and other pages'() { assert(link('index.html', 'page.js').how.loads); assert(link('index.html', 'look.css').how.loads); assert(link('index.html', 'about.html').how.opens); },
  'shared globals become links, with the names used'() { assert.deepEqual(link('page.js', 'lib/store.js').names.map((n) => n[0]).sort(), ['Store.add', 'Store.all']); assert.equal(link('page.js', 'lib/shop.js').names[0][0], 'APP.total'); },
  'scripts that never share a page are not linked'() { assert(!link('other.js', 'lib/store.js')); assert(!link('other.js', 'page.js')); },
  'a call points at the function it runs'() { const d = f('page.js').funcs.find((x) => x.name === 'draw'), c = d.flow.find((i) => i.t === 'APP.total'); assert.equal(f(c.to[0]).funcs[c.to[1]].name, 'APP.total'); },
  'globals, locals, loops and conditions are found'() { assert.deepEqual(f('page.js').globals.map((v) => v.name || v.n), ['APP', 'box']); const t = f('lib/shop.js').funcs[0]; assert.deepEqual(t.vars.map((v) => v.n), ['list', 'sum', 'i']); assert.deepEqual(t.flow.map((i) => i.k), ['each', 'if', 'return']); },
  'changes to a variable are told apart from reads'() { const sum = f('lib/shop.js').funcs[0].vars.find((v) => v.n === 'sum'); assert(sum.r.some((r) => r[1] === 1) && sum.r.some((r) => r[1] === 0)); },
  'event handlers say what they wait for'() { const e = f('page.js').funcs.find((x) => x.kind === 'event'); assert.equal(e.name, 'click'); assert.equal(e.on, 'box'); },
  'a callback\'s own return is not shown as the function\'s'() { const { readScript } = require('../core/js-reader.js'); const r = readScript('x.js', 'function a(l){ l.map(function(x){ return x + 1; }); return l; }'); assert.deepEqual(r.funcs[0].flow.map((i) => i.k + i.t), ['returnl']); },
  'a file name built while running is linked but not claimed as one call'() { const e = f('page2.js'); assert(link('page2.js', 'lib/shop.js')); assert(!e.load.some((i) => i.to && i.to[0])); },
  'TypeScript imports'() { assert(link('a.ts', 'b.ts').how.imports); assert.equal(f('a.ts').funcs[0].flow[1].to[0], 'b.ts'); },
  'Python imports, loops and calls'() { assert(link('main.py', 'tool.py').how.imports); const r = f('main.py').funcs[0]; assert.deepEqual(r.flow.map((i) => i.k), ['each', 'call', 'return']); assert.equal(f('tool.py').globals[0].n, 'LIMIT'); },
  'secret files never send their contents'() { assert(f('.env').hidden); assert.equal(f('.env').text, undefined); },
  'panes always fill the screen without overlapping, whatever you do'() {
    let t = { dir: 'row', r: .7, a: 'a', b: 'b' }, seed = 7; const rnd = (n) => (seed = (seed * 16807) % 2147483647) % n, box = { x: 0, y: 0, w: 1400, h: 800 }, names = ['a', 'b', 'c', 'd', 'e'], sides = ['left', 'right', 'top', 'bottom', 'middle'];
    for (let i = 0; i < 3000; i++) {
      const l = T.leaves(t), id = names[rnd(5)];
      if (!l.includes(id)) t = T.insert(t, id, l[rnd(l.length)], sides[rnd(4)]); else if (l.length > 2 && rnd(3) === 0) t = T.remove(t, id).tree; else { const to = rnd(5) ? l[rnd(l.length)] : null; t = T.move(t, id, to, sides[rnd(to ? 5 : 4)]); }
      if (rnd(4) === 0) t = T.grow(t, T.leaves(t)[0], .1); assert(T.valid(t, names));
      const { panes, bars } = T.place(t, box), area = Object.values(panes).reduce((s, p) => s + p.w * p.h, 0) + bars.reduce((s, b) => s + b.w * b.h, 0); assert.equal(area, box.w * box.h);
    }
  },
  'a closed pane comes back where it was'() { const t = { dir: 'row', r: .6, a: 'map', b: { dir: 'col', r: .4, a: 'info', b: 'code' } }, x = T.remove(t, 'code'); assert.deepEqual(T.insert(x.tree, 'code', x.was.by, x.was.side, x.was.share), t); },
  'a calm map opens the busy folders first, and none when asked for the least'() { const t = buildTree(P.files), dirs = []; const walk = (n) => { for (const d of n.dirs.values()) { dirs.push(d.path); walk(d); } }; walk(t); assert.equal(quietFolders(t, P.links, 0).size, dirs.length); assert(!quietFolders(t, P.links, 40).has('lib')); },
  'no two blocks overlap on the map'() { const t = buildTree(P.files), m = layoutTree(t, quietFolders(t, P.links)); for (const a of m.blocks) for (const b of m.blocks) if (a !== b) assert(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, a.id + ' / ' + b.id); },
};
let bad = 0; for (const [n, t] of Object.entries(tests)) try { t(); console.log('ok   ' + n); } catch (e) { bad++; console.log('FAIL ' + n + '\n     ' + e.message.split('\n').slice(0, 12).join('\n     ')); }
process.exit(bad ? 1 : 0);
