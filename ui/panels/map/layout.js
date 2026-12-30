/* Turns file paths into nested folder boxes with a position for every block. */
export const SIZE = { w: 178, h: 26, gap: 7, pad: 13, head: 42, folderW: 178, folderH: 46 };

export function buildTree(files) {
  const root = { path: '', name: '', dirs: new Map(), files: [] };
  for (const f of files) {
    const parts = f.path.split('/');
    let n = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const p = parts.slice(0, i + 1).join('/');
      if (!n.dirs.has(parts[i]))
        n.dirs.set(parts[i], { path: p, name: parts[i], dirs: new Map(), files: [], up: n });
      n = n.dirs.get(parts[i]);
    }
    n.files.push(f);
  }
  const squash = (n) => {
    for (const [k, d] of [...n.dirs]) {
      let x = d;
      let label = d.name;
      while (!x.files.length && x.dirs.size === 1) {
        x = [...x.dirs.values()][0];
        label += '/' + x.name;
      }
      x.name = label;
      x.up = n;
      n.dirs.set(k, x);
      squash(x);
    }
  };
  squash(root);
  const count = (n) => {
    n.all = [...n.files];
    for (const d of n.dirs.values()) {
      count(d);
      n.all.push(...d.all);
    }
  };
  count(root);
  return root;
}

/* For a calmer map: start with every folder closed, then open the busiest ones while there is room for what's inside */
function calmFolders(root, links, most) {
  const all = [];
  const walk = (n) => {
    for (const d of n.dirs.values()) {
      all.push(d);
      walk(d);
    }
  };
  walk(root);
  const closed = new Set(all.map((d) => d.path));
  const busy = new Map();
  const code = (f) => /JavaScript|TypeScript|HTML|CSS|SQL|Python/.test(f.lang);
  for (const l of links)
    if (l.how.uses || l.how.imports || l.how.starts)
      for (const p of [l.from, l.to]) busy.set(p, (busy.get(p) || 0) + 1);
  const worth = (d) =>
    !d.all.some(code) ||
    /(^|\/)(tests?|__tests__|spec|docs?|migrations|fixtures|examples|\.\w+)$/i.test(d.path)
      ? 0
      : d.all.reduce((s, f) => s + (busy.get(f.path) || 0), 0);
  const adds = (d) => d.files.length + d.dirs.size - 1;
  let shown = root.files.length + root.dirs.size;
  const next = [...root.dirs.values()];
  while (next.length) {
    next.sort((a, b) => worth(b) - worth(a));
    const d = next.shift();
    if (!worth(d) || shown + adds(d) > most) continue;
    closed.delete(d.path);
    shown += adds(d);
    next.push(...d.dirs.values());
  }
  return closed;
}

/* Folders that rarely matter while reading code start closed. Big projects close more of them. */
export function quietFolders(root, links, most = 84) {
  if (most < 84) return calmFolders(root, links, most);
  const closed = new Set();
  const code = (f) => /JavaScript|TypeScript|HTML|CSS|SQL|Python/.test(f.lang);
  const busy = new Map();
  for (const l of links)
    if (l.how.uses || l.how.imports || l.how.starts) {
      busy.set(l.from, (busy.get(l.from) || 0) + 1);
      busy.set(l.to, (busy.get(l.to) || 0) + 1);
    }
  const list = [];
  const walk = (n) => {
    for (const d of n.dirs.values()) {
      list.push(d);
      walk(d);
    }
  };
  walk(root);
  for (const d of list)
    if (
      !d.all.some(code) ||
      /(^|\/)(tests?|__tests__|spec|docs?|migrations|fixtures|examples|\.\w+)$/i.test(d.path)
    )
      closed.add(d.path);
  const shown = () => {
    let n = 0;
    const w = (x) => {
      n += x.files.length;
      for (const d of x.dirs.values()) if (!closed.has(d.path)) w(d);
    };
    w(root);
    return n;
  };
  const leaves = list.filter((d) => !closed.has(d.path)).sort((a, b) => score(a) - score(b));

  function score(d) {
    return d.all.reduce((s, f) => s + (busy.get(f.path) || 0) + (f.funcs || []).length / 4, 0) / d.all.length;
  }

  while (shown() > most && leaves.length > 3) closed.add(leaves.shift().path);
  return closed;
}

/* Where everything goes. The first time a folder is shown, its contents are packed neatly, and from then on each thing keeps that spot (spots).
   A folder that opens grows right and down from its corner and pushes away only what it would cover; closing it lets those go back.
   So the same folders open always give the same map, and nothing jumps. Forgetting the spots packs the map again. */
/* Between things in a folder. Asked each time: SIZE changes with how tight you want the app. */
const gap = () => SIZE.pad + 3;

/* Packs boxes on shelves: fill a row, stacking short boxes under each other where they fit */
function pack(boxes) {
  const GAP = gap();
  const l = [...boxes].sort(
    (a, b) =>
      (b.files ? 1 : 0) - (a.files ? 1 : 0) ||
      (a.shut ? 1 : 0) - (b.shut ? 1 : 0) ||
      b.h - a.h ||
      a.key.localeCompare(b.key),
  );
  const area = l.reduce((s, b) => s + (b.w + GAP) * (b.h + GAP), 0);
  const maxW = Math.max(...l.map((b) => b.w), Math.sqrt(area * 2.3));
  const at = {};
  let x = 0;
  let y = 0;
  let rowH = 0;
  let col = null;
  for (const b of l) {
    if (col && b.w <= col.w && col.y + GAP + b.h <= y + rowH) {
      at[b.key] = spotOf(b, col.x, col.y + GAP);
      col.y += GAP + b.h;
      continue;
    }
    if (x && x + b.w > maxW + 1) {
      x = 0;
      y += rowH + GAP;
      rowH = 0;
    }
    at[b.key] = spotOf(b, x, y);
    col = { x, w: b.w, y: y + b.h };
    x += b.w + GAP;
    rowH = Math.max(rowH, b.h);
  }
  return at;
}

const spotOf = (b, x, y) => ({ x, y, w: b.w, h: b.h, ...(b.c ? { c: b.c } : {}) });

/* Too close, with the room there should be between them */
const tooClose = (a, b, GAP) =>
  a.x + a.w + GAP > b.x && b.x + b.w + GAP > a.x && a.y + a.h + GAP > b.y && b.y + b.h + GAP > a.y;

/* Start from the kept spots and push apart what overlaps now. Things only ever move right or down, away from what was there first. */
function spread(boxes, at) {
  const GAP = gap();
  for (const b of boxes) Object.assign(b, { x: at[b.key].x, y: at[b.key].y });
  const push = (a, b) => {
    const A = at[a.key];
    const B = at[b.key];
    const right = A.x + A.w <= B.x ? a.x + a.w + GAP - b.x : Infinity;
    const down = A.y + A.h <= B.y ? a.y + a.h + GAP - b.y : Infinity;
    if (right === Infinity && down === Infinity) return false; // the pair comes round again the other way, so one of the two always knows where to go
    if (down <= right) b.y += down;
    else b.x += right;
    return true;
  };
  for (let turn = 0, moved = true; moved && turn < 400; turn++) {
    moved = false;
    for (const a of boxes)
      for (const b of boxes) if (a !== b && tooClose(a, b, GAP) && push(a, b)) moved = true;
  }
}

/* The files of a folder as one box, in columns */
function filesBox(files, c) {
  const S = SIZE;
  c ||= Math.max(1, Math.min(6, Math.round(Math.sqrt((files.length * (S.h + S.gap) * 1.3) / (S.w + S.gap)))));
  const r = Math.ceil(files.length / c);
  return { key: 'files', files, c, w: c * (S.w + S.gap) - S.gap, h: r * (S.h + S.gap) - S.gap };
}

/* How big a folder is with everything in it, and where each thing goes inside */
function measure(n, closed, spots) {
  const GAP = gap();
  const S = SIZE;
  const kept = spots.get(n.path);
  const boxes = n.files.length ? [filesBox(n.files, kept?.files?.c)] : [];
  for (const d of n.dirs.values()) {
    const key = '/' + d.path;
    boxes.push(
      closed.has(d.path)
        ? { key, dir: d, shut: true, w: S.folderW, h: S.folderH }
        : { key, dir: d, ...measure(d, closed, spots) },
    );
  }
  const at = kept || pack(boxes);
  if (!kept) spots.set(n.path, at);
  for (const b of boxes) {
    if (at[b.key]) continue; // new since then: below the rest
    at[b.key] = spotOf(b, 0, Math.max(0, ...Object.values(at).map((k) => k.y + k.h + GAP)));
  }
  spread(boxes, at);
  return {
    boxes,
    w: Math.max(0, ...boxes.map((b) => b.x + b.w)) + S.pad * 2,
    h: Math.max(0, ...boxes.map((b) => b.y + b.h)) + S.pad + S.head,
  };
}

/* From sizes to places on the map */
function place(out, n, m, ox, oy, depth) {
  const S = SIZE;
  out.frames.push({ path: n.path, name: n.name, x: ox, y: oy, w: m.w, h: m.h, depth, count: n.all.length });
  for (const b of m.boxes) {
    const x = ox + S.pad + b.x;
    const y = oy + S.head + b.y;
    if (b.files)
      b.files.forEach((file, i) =>
        out.blocks.push({
          id: file.path,
          file,
          x: x + (i % b.c) * (S.w + S.gap),
          y: y + Math.floor(i / b.c) * (S.h + S.gap),
          w: S.w,
          h: S.h,
        }),
      );
    else if (b.shut) out.blocks.push({ id: b.dir.path + '/', dir: b.dir, x, y, w: b.w, h: b.h });
    else place(out, b.dir, b, x, y, depth + 1);
  }
}

/* Where everything goes. The first time a folder is shown, its contents are packed neatly, and from then on each thing keeps that spot (spots).
   A folder that opens grows right and down from its corner and pushes away only what it would cover; closing it lets those go back.
   So the same folders open always give the same map, and nothing jumps. Forgetting the spots packs the map again. */
export function layoutTree(root, closed, spots = new Map()) {
  const m = measure(root, closed, spots);
  const out = { blocks: [], frames: [], w: m.w, h: m.h };
  place(out, root, m, 0, 0, 0);
  return out;
}
