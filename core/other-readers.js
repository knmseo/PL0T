'use strict';

/* Lighter readers for HTML, CSS, SQL and Python. Any other text file is shown as plain text. */
const { readScript, comment, clean } = require('./js-reader.js');
const lineAt = (text) => {
  const at = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') at.push(i + 1);
  return (pos) => {
    let a = 0;
    let b = at.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (at[m] <= pos) a = m;
      else b = m - 1;
    }
    return a + 1;
  };
};
const blank = (s) => s.replace(/[^\n]/g, ' ');
const base = () => ({
  globals: [],
  funcs: [],
  load: [],
  wants: [],
  defs: [],
  exportsOf: {},
  strings: [],
  errors: 0,
  note: '',
});

function html(file, text) {
  const out = base();
  const at = lineAt(text);
  out.scripts = [];
  const body = text.replace(/<!--[\s\S]*?-->/g, blank);
  const attr = (tag, n) => {
    const m = new RegExp('\\s' + n + '\\s*=\\s*("([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag);
    return m ? (m[2] ?? m[3] ?? m[4]) : null;
  };
  const noScript = body.replace(
    /(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi,
    (all, open, code, close, pos) => {
      const src = attr(open, 'src');
      const type = attr(open, 'type');
      if (src) {
        out.wants.push({ load: src, line: at(pos), how: 'loads', from: null });
        out.scripts.push({ src });
      } else if (code.trim() && (!type || /javascript|module/.test(type))) {
        const line = at(pos + open.length);
        const r = readScript(file.replace(/\.html?$/, '.js'), code, line - 1, out.funcs.length);
        const hasFn = r.funcs.length;
        const one = {
          id: out.funcs.length + hasFn,
          name: '',
          kind: 'inline',
          line,
          end: line + code.split('\n').length - 1,
          parent: null,
          params: [],
          vars: r.globals,
          flow: r.load,
        };
        out.funcs.push(...r.funcs, one);
        out.errors += r.errors;
        for (const w of r.wants) {
          if (w.from == null) w.from = one.id;
          out.wants.push(w);
        }
        for (const s of r.strings) {
          if (s.from == null) s.from = one.id;
          out.strings.push(s);
        }
        out.defs.push(...r.defs);
      }
      return open + blank(code) + close;
    },
  );
  for (const m of noScript.matchAll(/<(link|a|img|source|iframe|form)\b[^>]*>/gi)) {
    const t = m[1].toLowerCase();
    const rel = attr(m[0], 'rel') || '';
    const url = attr(m[0], t === 'link' || t === 'a' ? 'href' : t === 'form' ? 'action' : 'src');
    if (!url || /^(https?:|mailto:|tel:|data:|#|javascript:)/.test(url)) continue;
    if (t === 'link' && /canonical|alternate/.test(rel)) continue;
    out.wants.push({
      load: url,
      line: at(m.index),
      how: t === 'a' || t === 'form' || t === 'iframe' ? 'opens' : 'loads',
      from: null,
    });
  }
  for (const m of noScript.matchAll(/<([a-z][\w-]*)\b[^>]*\sid\s*=\s*["']?([\w-]+)[^>]*>/gi))
    out.load.push({ k: 'part', t: '#' + m[2], of: m[1].toLowerCase(), line: at(m.index), d: 0 });
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text);
  const desc = /<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)/i.exec(text);
  out.note = clean([title && title[1], desc && desc[1]].filter(Boolean).join('. '), 220);
  return out;
}

function css(file, text) {
  const out = base();
  const at = lineAt(text);
  out.note = comment((/^\s*\/\*[\s\S]*?\*\//.exec(text) || [''])[0]);
  const code = text.replace(/\/\*[\s\S]*?\*\//g, blank);
  for (const m of code.matchAll(/@import\s+(?:url\()?["']?([^"')\s;]+)/g))
    out.wants.push({ load: m[1], line: at(m.index), how: 'loads', from: null });
  for (const m of code.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g))
    if (!/^(data:|#|https?:)/.test(m[1]))
      out.wants.push({ load: m[1], line: at(m.index), how: 'loads', from: null });
  const vars = new Map();
  for (const m of code.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)) {
    if (!vars.has(m[1]))
      vars.set(m[1], { name: m[1], k: 'const', line: at(m.index), value: clean(m[2], 60), refs: [] });
    else vars.get(m[1]).refs.push([at(m.index), 1]);
  }
  for (const m of code.matchAll(/var\(\s*(--[\w-]+)/g)) vars.get(m[1])?.refs.push([at(m.index), 0]);
  out.globals = [...vars.values()];
  const heads = [...text.matchAll(/(^|\n)[ \t]*\/\*([\s\S]*?)\*\//g)]
    .map((m) => ({ pos: m.index + m[1].length, name: comment('/*' + m[2] + '*/') }))
    .filter((h) => h.name);
  let depth = 0;
  let start = 0;
  const rules = [];
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === '{') {
      const t = clean(code.slice(start, i), 90);
      if (t)
        rules.push({
          k: t[0] === '@' ? 'atrule' : 'rule',
          t,
          line: at(start + code.slice(start, i).search(/\S/)),
          d: depth,
          pos: start,
        });
      depth++;
      start = i + 1;
    } else if (c === '}') {
      depth = Math.max(0, depth - 1);
      start = i + 1;
    } else if (c === ';') start = i + 1;
  }
  const inFrames = [];
  let kf = -1;
  for (const r of rules) {
    if (kf >= 0 && r.d > kf) continue;
    kf = -1;
    if (/^@(-\w+-)?keyframes/.test(r.t)) kf = r.d;
    inFrames.push(r);
  }
  if (heads.length < 2) out.load = inFrames.map(({ pos, ...r }) => r);
  else {
    const last = text.split('\n').length;
    heads.forEach((h, i) => {
      const to = heads[i + 1]?.pos ?? Infinity;
      const flow = inFrames.filter((r) => r.pos >= h.pos - 1 && r.pos < to).map(({ pos, ...r }) => r);
      if (flow.length)
        out.funcs.push({
          id: out.funcs.length,
          name: clean(h.name, 70),
          kind: 'section',
          line: at(h.pos),
          end: to === Infinity ? last : at(to) - 1,
          parent: null,
          params: [],
          vars: [],
          flow,
        });
    });
    out.load = inFrames.filter((r) => r.pos < heads[0].pos).map(({ pos, ...r }) => r);
  }
  return out;
}

function sql(file, text) {
  const out = base();
  const at = lineAt(text);
  out.note = comment((/^\s*(--[^\n]*\n?)+/.exec(text) || [''])[0].replace(/^\s*--/gm, ''));
  const code = text.replace(/--[^\n]*/g, blank);
  const re =
    /\b(create\s+(?:or\s+replace\s+)?(?:unique\s+)?(table|function|view|materialized\s+view|policy|trigger|index|type|schema)\s+(?:if\s+not\s+exists\s+)?|alter\s+(table)\s+(?:if\s+exists\s+)?(?:only\s+)?|drop\s+(table|function|view|policy|trigger)\s+(?:if\s+exists\s+)?)("?[\w.]+"?)/gi;
  const found = [...code.matchAll(re)];
  found.forEach((m) => {
    const verb = /^(\w+)/.exec(m[1])[1].toLowerCase();
    const what = (m[2] || m[3] || m[4]).toLowerCase().replace(/\s+/g, ' ');
    const name = m[5].replace(/"/g, '');
    let end = m.index;
    const rest = code.slice(m.index);
    const dollar = /\$(\w*)\$/.exec(rest);
    const semi = rest.indexOf(';');
    if (what === 'function' && dollar && dollar.index < (semi < 0 ? Infinity : semi) + 400) {
      const close = rest.indexOf(dollar[0], dollar.index + dollar[0].length);
      end += close > 0 ? close : semi;
    } else end += semi < 0 ? rest.length : semi;
    const f = {
      id: out.funcs.length,
      name,
      kind: verb === 'create' ? what : verb,
      line: at(m.index),
      end: at(end),
      parent: null,
      params: [],
      vars: [],
      flow: [],
    };
    const chunk = code.slice(m.index, end);
    if (verb === 'create' && what === 'table') {
      let dep = 0;
      const pos = chunk.indexOf('(');
      let s0 = pos + 1;
      for (let i = pos; i < chunk.length && pos >= 0; i++) {
        const c = chunk[i];
        if (c === '(') dep++;
        if (c === ')') dep--;
        if ((c === ',' && dep === 1) || (c === ')' && dep === 0)) {
          const t = chunk.slice(s0, i);
          const n = /^\s*"?(\w+)"?\s+(.+)/s.exec(t);
          if (n && !/^(primary|unique|constraint|check|foreign)$/i.test(n[1]))
            f.vars.push({
              name: n[1],
              k: 'column',
              value: clean(n[2], 60),
              line: at(m.index + s0 + t.search(/\S/)),
              refs: [],
            });
          s0 = i + 1;
          if (dep === 0) break;
        }
      }
    }
    if (what === 'function' && verb === 'create') {
      const p = /\(([\s\S]*?)\)\s*returns/i.exec(chunk);
      if (p && p[1].trim()) f.params = p[1].split(',').map((x) => clean(x, 40));
    }
    for (const x of chunk.matchAll(
      /\b(insert\s+into|update|delete\s+from|from|join|references)\s+("?[a-z_][\w.]*"?)/gi,
    )) {
      const t = x[2].replace(/"/g, '');
      if (!/^(set|select|now|unnest|generate_series|jsonb\w*)$/i.test(t)) {
        f.flow.push({
          k: 'sql',
          what: x[1].toLowerCase().replace(/\s+/g, ' '),
          t,
          line: at(m.index + x.index),
          d: 0,
          table: t,
        });
      }
    }
    f.flow = f.flow.filter((a, i, all) => i === all.findIndex((b) => b.what === a.what && b.t === a.t));
    out.funcs.push(f);
    if (verb === 'create' && /table|function|view/.test(what))
      (out.sqlDefs ||= []).push({ name: name.replace(/^\w+\./, ''), fn: f.id, line: f.line });
  });
  return out;
}

function python(file, text) {
  const out = base();
  const doc = /^\s*(?:#![^\n]*\n)?\s*(?:"""|''')([\s\S]*?)(?:"""|''')/.exec(text);
  const hash = /^(?:#![^\n]*\n)?((?:#[^\n]*\n)+)/.exec(text);
  out.note = clean((doc ? doc[1] : hash ? hash[1].replace(/^#+ ?/gm, '') : '').split(/\n\s*\n/)[0], 220);
  const code = text.replace(/("""|''')[\s\S]*?\1/g, blank).replace(/#[^\n]*/g, blank);
  const rows = code.split('\n');
  const stack = [];
  let last = 0;
  const top = { flow: out.load, vars: out.globals, ind: -4, line: 1 };
  const cur = () => stack[stack.length - 1] || top;
  rows.forEach((raw, i) => {
    if (!raw.trim()) return;
    const ind = raw.match(/^\s*/)[0].length;
    const s = raw.trim();
    const line = i + 1;
    while (stack.length && ind <= cur().ind) ((cur().end = last), stack.pop());
    last = line;
    let m;
    if ((m = /^(?:async\s+)?(def|class)\s+(\w+)\s*(?:\((.*?)\)?)?\s*(?:->.*)?:?/.exec(s))) {
      const f = {
        id: out.funcs.length,
        name: m[2],
        kind: m[1] === 'class' ? 'class' : 'function',
        line,
        end: line,
        parent: stack.length ? cur().id : null,
        params: (m[3] || '')
          .split(',')
          .map((x) => x.trim())
          .filter((x) => x && x !== 'self'),
        vars: [],
        flow: [],
        ind,
      };
      if (!stack.length) out.exportsOf[m[2]] = { fn: f.id, line };
      out.funcs.push(f);
      stack.push(f);
      return;
    }
    if ((m = /^(?:from\s+([\w.]+)\s+import\s+(.+)|import\s+([\w.]+))/.exec(s))) {
      out.wants.push({ py: m[1] || m[3], names: m[2], line, from: null });
      return;
    }
    const f = cur();
    const d = Math.max(0, Math.round((ind - f.ind) / 4) - 1);
    if ((m = /^for\s+(.+?)\s+in\s+(.+?):/.exec(s)))
      f.flow.push({ k: 'each', t: m[1], of: clean(m[2], 60), line, d });
    else if ((m = /^while\s+(.+?):/.exec(s))) f.flow.push({ k: 'while', t: clean(m[1], 70), line, d });
    else if ((m = /^(if|elif)\s+(.+?):/.exec(s)))
      f.flow.push({ k: m[1] === 'if' ? 'if' : 'elseif', t: clean(m[2]), line, d });
    else if (/^else\s*:/.test(s)) f.flow.push({ k: 'else', t: '', line, d });
    else if (/^except/.test(s)) f.flow.push({ k: 'catch', t: '', line, d });
    else if ((m = /^return\b\s*(.*)/.exec(s))) f.flow.push({ k: 'return', t: clean(m[1]), line, d });
    else if ((m = /^raise\b\s*(.*)/.exec(s))) f.flow.push({ k: 'throw', t: clean(m[1]), line, d });
    if ((m = /^([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*(?::[^=]+)?=(?!=)\s*(.*)/.exec(s)))
      for (const n of m[1].split(/\s*,\s*/))
        if (!f.vars.some((v) => v.name === n)) {
          const v = { name: n, k: f === top ? 'const' : 'let', line, refs: [] };
          if (f === top) v.value = clean(m[2], 60);
          f.vars.push(v);
        }
    for (const c of s.matchAll(/\b([A-Za-z_][\w.]*)\s*\(/g))
      f.flow.push({ k: 'call', t: c[1], line, d, py: c[1] });
  });
  while (stack.length) ((cur().end = last), stack.pop());
  const byName = new Map(out.funcs.map((f) => [f.name, f.id]));
  const lists = [out.load, ...out.funcs.map((f) => f.flow)];
  for (const l of lists)
    for (const it of l)
      if (it.py && byName.has(it.py)) {
        it.fn = byName.get(it.py);
        delete it.py;
      }
  const refs = (v, a, b) => {
    const re = new RegExp('(?<![\\w.])' + v.name + '(?!\\w)', 'g');
    for (let i = a; i <= b; i++)
      if (i !== v.line && re.test(rows[i - 1] || ''))
        (v.refs.push([i, new RegExp('^\\s*' + v.name + '\\s*[-+*/]?=(?!=)').test(rows[i - 1]) ? 1 : 0]),
          (re.lastIndex = 0));
  };
  out.globals.forEach((v) => refs(v, 1, rows.length));
  out.funcs.forEach((f) => {
    f.vars.forEach((v) => refs(v, f.line, f.end));
    delete f.ind;
  });
  for (const m of text.matchAll(/(['"])([^'"\n]{3,200})\1/g))
    out.strings.push({ t: m[2], line: 0, call: '', from: null });
  return out;
}

module.exports = { html, css, sql, python, base };
