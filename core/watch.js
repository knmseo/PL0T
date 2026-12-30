'use strict';

/* Calls back with a path whenever something in the folder changes. Windows and macOS can watch a whole tree at once.
   On Linux, Node loses a file once it's saved by replacing it (as editors and git do), so there each folder is watched by itself. */
const fs = require('fs');
const path = require('path');

function watch(root, skip, tell) {
  if (process.platform !== 'linux') {
    const w = fs.watch(root, { recursive: true }, (_, name) => tell(String(name || '')));
    w.on('error', () => {});
    return () => w.close();
  }
  const all = new Map();
  const leave = (rel) => {
    const p = rel.split(path.sep);
    return p[0] === '.git' ? /^(objects|hooks|lfs|modules)$/.test(p[1] || '') : p.some((s) => skip.has(s));
  };
  const add = (rel) => {
    if (all.has(rel) || leave(rel) || all.size > 8000) return;
    const dir = path.join(root, rel);
    try {
      const w = fs.watch(dir, (_, name) => {
        const p = path.join(rel, String(name || ''));
        try {
          if (name && fs.lstatSync(path.join(root, p)).isDirectory()) add(p);
        } catch {
          drop(p);
        }
        tell(p);
      });
      w.on('error', () => drop(rel));
      all.set(rel, w);
      for (const e of fs.readdirSync(dir, { withFileTypes: true }))
        if (e.isDirectory()) add(path.join(rel, e.name));
    } catch {
      /* gone already */
    }
  };
  const drop = (rel) => {
    for (const [k, w] of all)
      if (k === rel || k.startsWith(rel + path.sep)) {
        w.close();
        all.delete(k);
      }
  };
  add('');
  return () => {
    for (const w of all.values()) w.close();
    all.clear();
  };
}

module.exports = { watch };
