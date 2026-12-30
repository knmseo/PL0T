'use strict';

/* A folder of plan files: .pl0t/plans in a project, so they travel with git, or PL0T's own folder for Prep.
   It remembers what each file said when PL0T last read or wrote it. That is how it knows somebody else changed one. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { parse, write, merge } = require('./plan.js');
const same = (a, b) => a.normalize('NFC') === b.normalize('NFC');

class PlanFiles {
  constructor(dir, inside = null) {
    this.dir = dir;
    this.inside = inside;
    this.was = new Map();
  }

  /* A project can come from anyone. If its .pl0t is a link to somewhere else, PL0T stays out of it. */
  get ok() {
    if (!this.inside) return true;
    let at = this.dir;
    while (!fs.existsSync(at) && path.dirname(at) !== at) at = path.dirname(at);
    try {
      const r = path.relative(fs.realpathSync(this.inside), fs.realpathSync(at));
      return !r.startsWith('..') && !path.isAbsolute(r);
    } catch {
      return false;
    }
  }

  at(name) {
    return path.join(this.dir, path.basename(name));
  }

  names() {
    if (!this.ok) return [];
    try {
      return fs
        .readdirSync(this.dir, { withFileTypes: true })
        .filter((e) => e.isFile() && /\.md$/i.test(e.name))
        .map((e) => e.name)
        .slice(0, 500);
    } catch {
      return [];
    }
  }

  text(name) {
    try {
      const s = fs.lstatSync(this.at(name));
      return this.ok && s.isFile() && s.size < 1e6 ? fs.readFileSync(this.at(name), 'utf8') : null;
    } catch {
      return null;
    }
  }

  /* -> null when there is no file, { same } when nothing changed, otherwise what it says now */
  look(name, again = false) {
    const t = this.text(name);
    if (t == null) return null;
    if (!again && t === this.was.get(name)?.t) return { same: true };
    const p = parse(t);
    if (p.conflict) return { trouble: 'conflict' };
    if (p.version == null) return { trouble: 'notplan' };
    if (p.version > 1) return { trouble: 'newer' };
    this.was.set(name, { t, norm: write(p.doc, { notes: p.notes, odd: p.odd, done: true }) });
    return p;
  }

  name(goal) {
    const s = String(goal || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '');
    const short = [...s].slice(0, 40).join('').replace(/-+$/, '') || 'plan';
    let n;
    do n = `${short}-${crypto.randomBytes(2).toString('hex')}.md`;
    while (fs.existsSync(this.at(n)));
    return n;
  }

  /* Writes when it says something else. If the file was changed from outside meanwhile, both changes are kept: -> what the plan is now */
  save(name, doc, extra = {}) {
    if (!this.ok) return { failed: 'outside' };
    let out = write(doc, { ...extra, done: true });
    let joined = null;
    const old = this.was.get(name);
    const was = old?.t;
    if (out === old?.norm) return {};
    const now = this.text(name); // the same plan, written another way by hand, is left as it is
    if (now != null && was != null && now !== was) {
      const n = parse(now);
      if (n.conflict || n.version == null || n.version > 1)
        return { trouble: n.conflict ? 'conflict' : n.version > 1 ? 'newer' : 'notplan' };
      const base = parse(was);
      joined = { ...n, doc: merge(base.doc, n.doc, doc), base };
      out = write(joined.doc, {
        ...extra,
        ...(extra.join ? extra.join(base, n) : { odd: n.odd }),
        done: true,
      });
    }
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const t = /\r\n/.test(now || '') ? out.replace(/\n/g, '\r\n') : out;
      if (t !== now) fs.writeFileSync(this.at(name), t);
      this.was.set(name, { t, norm: out });
    } catch (e) {
      return { failed: e.code || e.message };
    }
    return { joined };
  }

  drop(name) {
    this.was.delete(name);
    if (this.ok) fs.rmSync(this.at(name), { force: true });
  }

  has(names, name) {
    return names.some((n) => same(n, name));
  }
}

module.exports = { PlanFiles };
