/* Turns file paths into nested folder boxes with a position for every block. */
const SIZE = { w: 178, h: 26, gap: 7, pad: 13, head: 42, folderW: 178, folderH: 46 };

function buildTree(files) {
  const root = { path: '', name: '', dirs: new Map(), files: [] };
  for (const f of files) {
    const parts = f.path.split('/'); let n = root;
    for (let i = 0; i < parts.length - 1; i++) { const p = parts.slice(0, i + 1).join('/'); if (!n.dirs.has(parts[i])) n.dirs.set(parts[i], { path: p, name: parts[i], dirs: new Map(), files: [], up: n }); n = n.dirs.get(parts[i]); }
    n.files.push(f);
  }
  const squash = (n) => { for (const [k, d] of [...n.dirs]) { let x = d, label = d.name; while (!x.files.length && x.dirs.size === 1) { x = [...x.dirs.values()][0]; label += '/' + x.name; } x.name = label; x.up = n; n.dirs.set(k, x); squash(x); } };
  squash(root);
  const count = (n) => { n.all = [...n.files]; for (const d of n.dirs.values()) { count(d); n.all.push(...d.all); } }; count(root);
  return root;
}

/* For a calmer map: start with every folder closed, then open the busiest ones while there is room for what's inside */
function calmFolders(root, links, most) {
  const all = [], walk = (n) => { for (const d of n.dirs.values()) { all.push(d); walk(d); } }; walk(root); const closed = new Set(all.map((d) => d.path)), busy = new Map(), code = (f) => /JavaScript|TypeScript|HTML|CSS|SQL|Python/.test(f.lang);
  for (const l of links) if (l.how.uses || l.how.imports || l.how.starts) for (const p of [l.from, l.to]) busy.set(p, (busy.get(p) || 0) + 1);
  const worth = (d) => (!d.all.some(code) || /(^|\/)(tests?|__tests__|spec|docs?|migrations|fixtures|examples|\.\w+)$/i.test(d.path) ? 0 : d.all.reduce((s, f) => s + (busy.get(f.path) || 0), 0)), adds = (d) => d.files.length + d.dirs.size - 1;
  let shown = root.files.length + root.dirs.size, next = [...root.dirs.values()];
  while (next.length) { next.sort((a, b) => worth(b) - worth(a)); const d = next.shift(); if (!worth(d) || shown + adds(d) > most) continue; closed.delete(d.path); shown += adds(d); next.push(...d.dirs.values()); }
  return closed;
}

/* Folders that rarely matter while reading code start closed. Big projects close more of them. */
function quietFolders(root, links, most = 84) {
  if (most < 84) return calmFolders(root, links, most);
  const closed = new Set(), code = (f) => /JavaScript|TypeScript|HTML|CSS|SQL|Python/.test(f.lang), busy = new Map();
  for (const l of links) if (l.how.uses || l.how.imports || l.how.starts) { busy.set(l.from, (busy.get(l.from) || 0) + 1); busy.set(l.to, (busy.get(l.to) || 0) + 1); }
  const list = []; const walk = (n) => { for (const d of n.dirs.values()) { list.push(d); walk(d); } }; walk(root);
  for (const d of list) if (!d.all.some(code) || /(^|\/)(tests?|__tests__|spec|docs?|migrations|fixtures|examples|\.\w+)$/i.test(d.path)) closed.add(d.path);
  const shown = () => { let n = 0; const w = (x) => { n += x.files.length; for (const d of x.dirs.values()) if (!closed.has(d.path)) w(d); }; w(root); return n; };
  const leaves = list.filter((d) => !closed.has(d.path)).sort((a, b) => score(a) - score(b));
  function score(d) { return d.all.reduce((s, f) => s + (busy.get(f.path) || 0) + (f.funcs || []).length / 4, 0) / d.all.length; }
  while (shown() > most && leaves.length > 3) closed.add(leaves.shift().path);
  return closed;
}

function layoutTree(root, closed) {
  const S = SIZE, blocks = [], frames = [];
  const measure = (n) => {
    const boxes = [];
    if (n.files.length) { const c = Math.max(1, Math.min(6, Math.round(Math.sqrt(n.files.length * (S.h + S.gap) * 1.3 / (S.w + S.gap))))), r = Math.ceil(n.files.length / c); boxes.push({ files: n.files, c, w: c * (S.w + S.gap) - S.gap, h: r * (S.h + S.gap) - S.gap }); }
    const dirs = [...n.dirs.values()].map((d) => closed.has(d.path) ? { dir: d, shut: true, w: S.folderW, h: S.folderH } : { dir: d, ...measure(d) });
    dirs.sort((a, b) => (a.shut ? 1 : 0) - (b.shut ? 1 : 0) || b.h - a.h || a.dir.path.localeCompare(b.dir.path)); boxes.push(...dirs);
    const g = S.pad + 3, area = boxes.reduce((s, b) => s + (b.w + g) * (b.h + g), 0), maxW = Math.max(...boxes.map((b) => b.w), Math.sqrt(area * 2.3));
    /* shelves: fill a row, stacking short boxes under each other where they fit */
    let x = 0, y = 0, rowH = 0, W = 0, col = null;
    for (const b of boxes) {
      if (col && b.w <= col.w && col.y + g + b.h <= y + rowH) { b.x = col.x; b.y = col.y + g; col.y = b.y + b.h; continue; }
      if (x && x + b.w > maxW + 1) { x = 0; y += rowH + g; rowH = 0; }
      b.x = x; b.y = y; col = { x, w: b.w, y: y + b.h }; x += b.w + g; rowH = Math.max(rowH, b.h); W = Math.max(W, b.x + b.w);
    }
    return { boxes, w: W + S.pad * 2, h: y + rowH + S.pad + S.head };
  };
  const place = (n, m, ox, oy, depth) => {
    frames.push({ path: n.path, name: n.name, x: ox, y: oy, w: m.w, h: m.h, depth, count: n.all.length });
    for (const b of m.boxes) {
      const bx = ox + S.pad + b.x, by = oy + S.head + b.y;
      if (b.files) b.files.forEach((f, i) => blocks.push({ id: f.path, file: f, x: bx + (i % b.c) * (S.w + S.gap), y: by + Math.floor(i / b.c) * (S.h + S.gap), w: S.w, h: S.h }));
      else if (b.shut) blocks.push({ id: b.dir.path + '/', dir: b.dir, x: bx, y: by, w: b.w, h: b.h });
      else place(b.dir, b, bx, by, depth + 1);
    }
  };
  const m = measure(root); place(root, m, 0, 0, 0);
  return { blocks, frames, w: m.w, h: m.h };
}
if (typeof module !== 'undefined') module.exports = { buildTree, quietFolders, layoutTree, SIZE };
