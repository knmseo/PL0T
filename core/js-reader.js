'use strict';

/* Reads one JavaScript or TypeScript file into variables, functions and an outline.
   Links to other files are left as "wants" here and settled in link.js, once every file has been read. */
const ts = require('../vendor/typescript.js');
const K = ts.SyntaxKind;
const GLOBAL_OBJECTS = new Set(['window', 'self', 'globalThis', 'global', 'top']);
const isFn = (n) => ts.isFunctionLike(n) && !!n.body;
const clean = (s, max = 90) => {
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};
const unwrap = (n) => {
  while (
    n &&
    (ts.isParenthesizedExpression(n) ||
      ts.isAwaitExpression(n) ||
      ts.isAsExpression?.(n) ||
      ts.isNonNullExpression(n))
  )
    n = n.expression;
  return n;
};

function scriptKind(file) {
  if (/\.tsx$/.test(file)) return ts.ScriptKind.TSX;
  if (/\.(ts|mts|cts)$/.test(file)) return ts.ScriptKind.TS;
  return ts.ScriptKind.JSX;
}

class Scope {
  constructor(parent, isFunction) {
    this.parent = parent;
    this.isFunction = isFunction;
    this.vars = new Map();
  }

  fn() {
    let s = this;
    while (s.parent && !s.isFunction) s = s.parent;
    return s;
  }

  find(name) {
    for (let s = this; s; s = s.parent) if (s.vars.has(name)) return s.vars.get(name);
    return null;
  }
}

/* offset: how many lines come before this script (scripts written inside an HTML page) */
function readScript(file, text, offset = 0, idBase = 0) {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
  const line = (n) => sf.getLineAndCharacterOfPosition(n.getStart ? n.getStart(sf) : n).line + 1 + offset;
  const endLine = (n) => sf.getLineAndCharacterOfPosition(n.getEnd()).line + 1 + offset;
  const src = (n, max) => clean(n.getText(sf), max);
  const isModule = sf.statements.some(
    (s) =>
      ts.isImportDeclaration(s) ||
      ts.isExportDeclaration(s) ||
      ts.isExportAssignment(s) ||
      s.modifiers?.some((m) => m.kind === K.ExportKeyword),
  );

  /* One wrapper function around the whole file is packaging, not a function anyone wrote on purpose */
  let wrapper = null;
  const iife = (st) => {
    if (!ts.isExpressionStatement(st)) return null;
    let e = unwrap(st.expression);
    if (ts.isPrefixUnaryExpression(e) || ts.isVoidExpression(e)) e = unwrap(e.operand || e.expression);
    if (!ts.isCallExpression(e)) return null;
    let c = unwrap(e.expression);
    if (ts.isPropertyAccessExpression(c) && c.name.text === 'call') c = unwrap(c.expression);
    return isFn(c) ? { fn: c, args: e.arguments } : null;
  };
  const real = sf.statements.filter(
    (s) => !(ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression)) && !ts.isEmptyStatement(s),
  );
  const wraps = real.map(iife).filter(Boolean);
  if (wraps.length === 1 && endLine(wraps[0].fn) - line(wraps[0].fn) > 0.6 * (endLine(sf) - offset))
    wrapper = wraps[0];
  if (real.length === 1 && wraps.length === 1) wrapper = wraps[0];

  // ---- names for the functions worth showing ----
  const funcs = [];
  const fnRecord = new Map();

  function nameOf(n) {
    if (n.name && !ts.isComputedPropertyName(n.name)) return { name: n.name.text };
    if (ts.isConstructorDeclaration(n)) return { name: 'constructor' };
    let p = n.parent;
    while (ts.isParenthesizedExpression(p)) p = p.parent;
    if (ts.isVariableDeclaration(p)) return { name: src(p.name, 40) };
    if (ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p))
      return { name: src(p.name, 40).replace(/^['"]|['"]$/g, '') };
    if (ts.isBinaryExpression(p) && p.operatorToken.kind === K.EqualsToken) {
      const left = src(p.left, 48).replace(/^(window|self|globalThis|root|module\.exports)\./, '');
      const ev = /^(.*)\.on([a-z]+)$/.exec(left) || /^()on([a-z]+)$/.exec(left);
      return ev ? { name: ev[2], on: ev[1] || 'this file', kind: 'event' } : { name: left };
    }
    if (ts.isExportAssignment(p)) return { name: 'default' };
    if (ts.isCallExpression(p)) {
      const c = unwrap(p.expression);
      if (c === n || (ts.isPropertyAccessExpression(c) && unwrap(c.expression) === n))
        return { name: '', kind: 'block' };
      const m = ts.isPropertyAccessExpression(c) ? c.name.text : ts.isIdentifier(c) ? c.text : '';
      const first = p.arguments[0];
      if (m === 'addEventListener' && first && ts.isStringLiteralLike(first))
        return {
          name: first.text,
          on: ts.isPropertyAccessExpression(c) ? src(c.expression, 40) : 'window',
          kind: 'event',
        };
      if (
        (m === 'test' || m === 'it' || m === 'describe' || m === 'check') &&
        first &&
        ts.isStringLiteralLike(first)
      )
        return { name: clean(first.text, 60), kind: 'test' };
      if (/^Deno\.serve$/.test(src(c, 20)) || m === 'serve')
        return { name: 'request', on: 'the server', kind: 'event' };
    }
    return null;
  }

  // ---- pass 1: scopes and declarations ----
  const top = new Scope(null, true);
  top.owner = null;
  const scopeAt = new Map([[sf, top]]);
  let fileScope = top;
  const declare = (scope, id, kind, value, how) => {
    if (scope.vars.has(id.text)) {
      const v = scope.vars.get(id.text);
      if (!v.value && value) v.value = value;
      return v;
    }
    const v = {
      name: id.text,
      kind,
      line: line(id),
      refs: [],
      value,
      how,
      scope,
      owner: scope.owner,
      node: id,
    };
    scope.vars.set(id.text, v);
    return v;
  };
  const bindNames = (scope, nameNode, kind, value, path = []) => {
    if (ts.isIdentifier(nameNode))
      return declare(scope, nameNode, kind, value, path.length ? path : undefined);
    for (const el of nameNode.elements || []) {
      if (!el.name) continue;
      const key = ts.isObjectBindingPattern(nameNode) ? el.propertyName || el.name : null;
      bindNames(scope, el.name, kind, value, [...path, key && ts.isIdentifier(key) ? key.text : '*']);
    }
  };

  function walk1(n, scope, owner) {
    if (isFn(n)) {
      if (ts.isFunctionDeclaration(n) && n.name) declare(scope, n.name, 'function', n);
      const isWrap = wrapper && n === wrapper.fn;
      const named = isWrap ? null : nameOf(n);
      const inner = new Scope(scope, true);
      let rec = owner;
      if (named) {
        rec = {
          id: idBase + funcs.length,
          name: named.name,
          on: named.on,
          kind: named.kind || 'function',
          line: line(n),
          end: endLine(n),
          parent: owner ? owner.id : null,
          params: n.parameters.map((p) => src(p, 40)),
          vars: [],
          flow: [],
          node: n,
        };
        const doc = ts.getLeadingCommentRanges(
          text,
          (ts.isVariableDeclaration(n.parent)
            ? n.parent.parent.parent
            : ts.isPropertyAssignment(n.parent)
              ? n.parent
              : ts.isBinaryExpression(n.parent)
                ? n.parent.parent
                : n
          ).getFullStart(),
        );
        if (doc?.length) rec.note = comment(text.slice(doc[doc.length - 1].pos, doc[doc.length - 1].end));
        funcs.push(rec);
      }
      fnRecord.set(n, rec || null);
      inner.owner = isWrap ? null : rec;
      inner.inline = !named && !isWrap;
      if (isWrap) fileScope = inner;
      scopeAt.set(n, inner);
      if (n.name && ts.isFunctionExpression(n)) declare(inner, n.name, 'function', n);
      n.parameters.forEach((p, i) => {
        bindNames(inner, p.name, named ? 'input' : isWrap ? 'wrapper' : 'callback', null);
        if (isWrap && ts.isIdentifier(p.name)) {
          const a = wrapper.args[i + (wrapper.args.length > n.parameters.length ? 1 : 0)];
          const v = inner.vars.get(p.name.text);
          if (a && /\b(self|window|globalThis|this)\b(?!\.)/.test(a.getText(sf))) v.isGlobalObject = true;
          else if (a) v.value = a;
        }
        if (p.initializer) walk1(p.initializer, inner, inner.owner);
      });
      ts.forEachChild(n.body, (c) => walk1(c, inner, inner.owner));
      if (!ts.isBlock(n.body)) walk1(n.body, inner, inner.owner);
      return;
    }
    let s = scope;
    if (
      ts.isBlock(n) ||
      ts.isForStatement(n) ||
      ts.isForOfStatement(n) ||
      ts.isForInStatement(n) ||
      ts.isCaseBlock(n) ||
      ts.isCatchClause(n)
    ) {
      s = new Scope(scope, false);
      s.owner = scope.owner;
      s.inline = scope.inline;
      scopeAt.set(n, s);
    }
    if (ts.isCatchClause(n) && n.variableDeclaration)
      bindNames(s, n.variableDeclaration.name, 'caught', null);
    if (ts.isVariableDeclarationList(n)) {
      const lexical = n.flags & ts.NodeFlags.BlockScoped;
      const kind = n.flags & ts.NodeFlags.Const ? 'const' : lexical ? 'let' : 'var';
      const loop = ts.isForOfStatement(n.parent) || ts.isForInStatement(n.parent);
      for (const d of n.declarations)
        bindNames(lexical ? s : s.fn(), d.name, loop ? 'loop' : kind, d.initializer);
    }
    if (ts.isClassDeclaration(n) && n.name) declare(s, n.name, 'class', n);
    if (ts.isImportDeclaration(n) && n.importClause) {
      const from = n.moduleSpecifier.text;
      const c = n.importClause;
      const imp = (id, member) => {
        declare(s, id, 'import', null).from = { spec: from, member };
      };
      if (c.name) imp(c.name, 'default');
      if (c.namedBindings)
        ts.isNamespaceImport(c.namedBindings)
          ? imp(c.namedBindings.name, null)
          : c.namedBindings.elements.forEach((e) => imp(e.name, (e.propertyName || e.name).text));
    }
    ts.forEachChild(n, (c) => walk1(c, s, owner));
  }

  walk1(sf, top, null);

  // ---- working out what an expression refers to ----
  const scopeOf = (n) => {
    for (let p = n; p; p = p.parent) if (scopeAt.has(p)) return scopeAt.get(p);
    return top;
  };
  const isGlobalObj = (n) => {
    n = unwrap(n);
    if (!n) return false;
    if (n.kind === K.ThisKeyword) return false;
    if (!ts.isIdentifier(n)) return false;
    const v = scopeOf(n).find(n.text);
    return v ? !!v.isGlobalObject : GLOBAL_OBJECTS.has(n.text);
  };
  const specOf = (call) => {
    const a = call.arguments[0];
    if (!a) return null;
    if (ts.isStringLiteralLike(a)) return { spec: a.text };
    if (ts.isBinaryExpression(a)) {
      const m = a.getText(sf).match(/^(['"])(.*?)\1.*(['"])(.*?)\3$/s);
      if (m && /[./]/.test(m[2])) return { spec: m[2] + '*' + m[4] };
    }
    if (ts.isTemplateExpression(a) && /^\.{1,2}\//.test(a.head.text))
      return { spec: a.head.text + '*' + a.templateSpans[a.templateSpans.length - 1].literal.text };
    return null;
  };
  const member = (r, m) => (!r ? null : r.local ? null : r.m ? null : { ...r, m });

  function refersTo(n, depth = 0) {
    n = unwrap(n);
    if (!n || depth > 8) return null;
    if (ts.isIdentifier(n)) {
      const v = scopeOf(n).find(n.text);
      if (!v) return GLOBAL_OBJECTS.has(n.text) ? null : { g: n.text };
      if (v.from) return v.from.member ? { spec: v.from.spec, m: v.from.member } : { spec: v.from.spec };
      const f = v.value && isFn(unwrap(v.value)) && fnRecord.get(unwrap(v.value));
      if (f) return { fn: f.id };
      if (v.kind === 'function' && fnRecord.get(v.value)) return { fn: fnRecord.get(v.value).id };
      if (v.value && v.kind !== 'loop') {
        let r = refersTo(v.value, depth + 1);
        for (const k of v.how || []) r = member(r, k);
        if (r) return r;
      }
      return { local: v };
    }
    if (
      ts.isPropertyAccessExpression(n) ||
      (ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression))
    ) {
      const m = ts.isPropertyAccessExpression(n) ? n.name.text : n.argumentExpression.text;
      if (isGlobalObj(n.expression)) return { g: m };
      const base = refersTo(n.expression, depth + 1);
      if (base?.local) {
        const o = objectOf(base.local.value);
        if (o) {
          const p = propertyIn(o, m);
          if (p) return p;
        }
        return null;
      }
      return member(base, m);
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.EqualsToken)
      return refersTo(n.left, depth + 1) || refersTo(n.right, depth + 1); // const A = window.A = …
    if (ts.isConditionalExpression(n)) {
      const a = refersTo(n.whenTrue, depth + 1);
      const b = refersTo(n.whenFalse, depth + 1);
      return a?.spec ? { ...a, alt: b } : b?.spec ? b : a || b;
    }
    if (
      ts.isBinaryExpression(n) &&
      (n.operatorToken.kind === K.BarBarToken ||
        n.operatorToken.kind === K.QuestionQuestionToken ||
        n.operatorToken.kind === K.AmpersandAmpersandToken)
    )
      return n.operatorToken.kind === K.AmpersandAmpersandToken
        ? refersTo(n.right, depth + 1)
        : refersTo(n.left, depth + 1) || refersTo(n.right, depth + 1);
    if (ts.isCallExpression(n)) {
      const c = unwrap(n.expression);
      if ((ts.isIdentifier(c) && c.text === 'require') || c.kind === K.ImportKeyword) return specOf(n);
      const f = ts.isIdentifier(c) && scopeOf(c).find(c.text)?.value;
      const body = f && isFn(unwrap(f)) && unwrap(f).body;
      if (body && !ts.isBlock(body)) return refersTo(body, depth + 1);
    }
    return null;
  }

  const objectOf = (n) => {
    n = unwrap(n);
    if (!n) return null;
    if (ts.isObjectLiteralExpression(n)) return n;
    if (ts.isIdentifier(n)) {
      const v = scopeOf(n).find(n.text);
      return v?.value && v.value !== n ? objectOf(v.value) : null;
    }
    if (ts.isCallExpression(n) && /^Object\.(assign|freeze)$/.test(n.expression.getText(sf)))
      return objectOf(n.arguments[n.arguments.length - 1]);
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.BarBarToken) return objectOf(n.right);
    return null;
  };
  const propValue = (p) => {
    if (ts.isShorthandPropertyAssignment(p)) {
      const v = scopeOf(p.parent).find(p.name.text);
      const f = v?.value && fnRecord.get(unwrap(v.value));
      return f ? { fn: f.id, line: f.line } : { line: line(p), as: refersTo(p.name) };
    }
    if (ts.isMethodDeclaration(p)) return { fn: fnRecord.get(p)?.id, line: line(p) };
    if (ts.isPropertyAssignment(p)) {
      const e = unwrap(p.initializer);
      if (isFn(e)) return { fn: fnRecord.get(e)?.id, line: line(p) };
      const r = refersTo(e);
      return r?.fn != null
        ? { fn: r.fn, line: line(p) }
        : { line: line(p), as: r && !r.local ? r : undefined };
    }
    return { line: line(p) };
  };
  const propertyIn = (o, m) => {
    for (const p of o.properties)
      if (p.name && p.name.text === m) {
        const v = propValue(p);
        return v.fn != null ? { fn: v.fn } : v.as || null;
      }
    return null;
  };
  const membersOf = (o) => {
    const out = {};
    for (const p of o?.properties || [])
      if (p.name?.text) {
        const v = propValue(p);
        out[p.name.text] = { fn: v.fn, line: v.line };
      }
    return out;
  };
  const valueOf = (n) => {
    const e = unwrap(n);
    if (isFn(e)) return { fn: fnRecord.get(e)?.id };
    const r = refersTo(e);
    return r?.fn != null ? { fn: r.fn } : {};
  };

  // ---- pass 2: every use of every name ----
  const wants = [];
  const defs = [];
  const exportsOf = {};
  const strings = [];
  let exportSelf = null;
  const recAt = (n) => {
    for (let p = n.parent; p; p = p.parent) if (fnRecord.has(p)) return fnRecord.get(p);
    return null;
  };
  const isWrite = (n) => {
    const p = n.parent;
    if (
      ts.isBinaryExpression(p) &&
      p.left === n &&
      p.operatorToken.kind >= K.FirstAssignment &&
      p.operatorToken.kind <= K.LastAssignment
    )
      return true;
    if (ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p))
      return p.operator === K.PlusPlusToken || p.operator === K.MinusMinusToken;
    return (ts.isForOfStatement(p) || ts.isForInStatement(p)) && p.initializer === n;
  };
  const want = (r, n) => {
    if (r && (r.spec || (r.g && !(r.alt && r.alt.spec))))
      wants.push({ ...r, line: line(n), from: recAt(n)?.id ?? null });
  };

  function walk2(n) {
    if (ts.isStringLiteralLike(n)) {
      if (n.text.length > 2 && n.text.length < 300)
        strings.push({
          t: n.text,
          line: line(n),
          call: ts.isCallExpression(n.parent)
            ? src(n.parent.expression, 60).replace(/^.*\./, '.')
            : ts.isNewExpression(n.parent)
              ? 'new ' + src(n.parent.expression, 30)
              : '',
          from: recAt(n)?.id ?? null,
        });
    }
    if (ts.isIdentifier(n)) {
      const p = n.parent;
      const isName =
        (ts.isPropertyAccessExpression(p) && p.name === n) ||
        (ts.isPropertyAssignment(p) && p.name === n) ||
        (ts.isMethodDeclaration(p) && p.name === n) ||
        (ts.isBindingElement(p) && (p.name === n || p.propertyName === n)) ||
        (ts.isParameter(p) && p.name === n) ||
        (ts.isVariableDeclaration(p) && p.name === n) ||
        (isFn(p) && p.name === n) ||
        ts.isImportSpecifier(p) ||
        ts.isImportClause(p) ||
        ts.isNamespaceImport(p) ||
        ts.isLabeledStatement(p) ||
        ts.isBreakOrContinueStatement(p) ||
        ts.isTypeNode(p) ||
        ts.isPropertySignature?.(p) ||
        (ts.isPropertyDeclaration(p) && p.name === n) ||
        (ts.isClassDeclaration(p) && p.name === n) ||
        ts.isInterfaceDeclaration(p) ||
        ts.isTypeAliasDeclaration(p) ||
        ts.isJsxAttribute(p);
      if (!isName) {
        const v = scopeOf(n).find(n.text);
        if (v) {
          v.refs.push([line(n), isWrite(n) ? 1 : 0]);
        }
        const holder =
          (ts.isPropertyAccessExpression(p) || ts.isElementAccessExpression(p)) && p.expression === n ? p : n;
        if (!v || v.from || (v.value && !isFn(unwrap(v.value)))) {
          if (!isGlobalObj(n)) want(refersTo(holder) || refersTo(n), n);
          else if (holder !== n && !isWrite(holder)) {
            const up = holder.parent;
            want(refersTo(ts.isPropertyAccessExpression(up) && up.expression === holder ? up : holder), n);
          }
        }
      }
    }
    if (ts.isCallExpression(n)) {
      const c = unwrap(n.expression);
      if ((ts.isIdentifier(c) && c.text === 'require') || c.kind === K.ImportKeyword) want(specOf(n), n);
      if (ts.isIdentifier(c) && c.text === 'importScripts')
        n.arguments.forEach(
          (a) =>
            ts.isStringLiteralLike(a) &&
            wants.push({ load: a.text, line: line(a), from: null, how: 'loads' }),
        );
      if (/^Object\.assign$/.test(n.expression.getText(sf)) && n.arguments.length > 1) {
        const t = refersTo(n.arguments[0]);
        if (t?.g && !t.m)
          for (const a of n.arguments.slice(1))
            for (const [m, v] of Object.entries(membersOf(objectOf(a)))) defs.push({ g: t.g, m, ...v });
      }
    }
    if (ts.isImportDeclaration(n)) want({ spec: n.moduleSpecifier.text }, n);
    if (ts.isExportDeclaration(n) && n.moduleSpecifier) want({ spec: n.moduleSpecifier.text }, n);
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.EqualsToken) {
      const left = unwrap(n.left);
      const txt = left.getText(sf);
      if (txt === 'module.exports') {
        const o = objectOf(n.right);
        Object.assign(exportsOf, membersOf(o));
        const v = valueOf(n.right);
        if (v.fn != null) exportSelf = v.fn;
      } else if (/^(module\.)?exports\.\w+$/.test(txt))
        exportsOf[left.name.text] = { ...valueOf(n.right), line: line(n) };
      else if (ts.isPropertyAccessExpression(left)) {
        if (
          isGlobalObj(left.expression) &&
          !/^on[a-z]+$|^(window|location|innerHTML)$/.test(left.name.text)
        ) {
          const g = left.name.text;
          const right = n.right.getText(sf);
          const weak = new RegExp('\\b' + g.replace(/\$/g, '\\$') + '\\b\\s*\\|\\|').test(right);
          defs.push({ g, weak, line: line(n), ...valueOf(n.right) });
          for (const [m, v] of Object.entries(membersOf(objectOf(n.right)))) defs.push({ g, m, ...v });
        } else {
          const r = refersTo(left.expression);
          if (r?.g && !r.m) defs.push({ g: r.g, m: left.name.text, line: line(n), ...valueOf(n.right) });
        }
      }
    }
    if (n.modifiers?.some((m) => m.kind === K.ExportKeyword)) {
      const nm = n.modifiers.some((m) => m.kind === K.DefaultKeyword) ? 'default' : n.name?.text;
      if (nm) exportsOf[nm] = { fn: fnRecord.get(n)?.id, line: line(n) };
      if (ts.isVariableStatement(n))
        for (const d of n.declarationList.declarations)
          if (ts.isIdentifier(d.name))
            exportsOf[d.name.text] = { ...(d.initializer ? valueOf(d.initializer) : {}), line: line(d) };
    }
    if (ts.isExportAssignment(n)) {
      exportsOf.default = { ...valueOf(n.expression), line: line(n) };
    }
    ts.forEachChild(n, walk2);
  }

  walk2(sf);

  /* Top-level names of a plain script are visible to every other script on the same page */
  if (!isModule)
    for (const v of top.vars.values())
      if (v.kind !== 'wrapper')
        defs.push({ g: v.name, line: v.line, plain: true, ...(v.value ? valueOf(v.value) : {}) });

  // ---- pass 3: the outline of each function ----
  const skipped = new Set([...fnRecord].filter(([n, r]) => r && r.node === n).map(([n]) => n));

  function outline(root) {
    const out = [];
    const put = (d, item) => {
      const last = out[out.length - 1];
      if (last && item.k === 'call' && last.k === 'call' && last.t === item.t && last.d === d) return;
      out.push({ ...item, d });
    };
    const kids = (n, d) => ts.forEachChild(n, (c) => go(c, d));
    const only = (n, d) => (ts.isBlock(n) ? kids(n, d) : go(n, d));
    let inline = 0; // inside a small callback, where "return" doesn't end the function being shown

    function go(n, d) {
      if (skipped.has(n) && n !== root) return;
      if (isFn(n) && n !== root) {
        inline++;
        kids(n, d);
        inline--;
        return;
      }
      if (ts.isIfStatement(n)) {
        put(d, { k: 'if', t: src(n.expression), line: line(n) });
        go(n.expression, d + 1);
        only(n.thenStatement, d + 1);
        let e = n.elseStatement;
        while (e) {
          if (ts.isIfStatement(e)) {
            put(d, { k: 'elseif', t: src(e.expression), line: line(e) });
            go(e.expression, d + 1);
            only(e.thenStatement, d + 1);
            e = e.elseStatement;
          } else {
            const at = out.length;
            put(d, { k: 'else', t: '', line: line(e) });
            only(e, d + 1);
            if (out.length === at + 1) out.pop();
            e = null;
          }
        }
        return;
      }
      if (ts.isForOfStatement(n) || ts.isForInStatement(n)) {
        put(d, {
          k: 'each',
          t: ts.isVariableDeclarationList(n.initializer)
            ? src(n.initializer.declarations[0].name, 40)
            : src(n.initializer, 40),
          of: src(n.expression, 60),
          line: line(n),
        });
        go(n.expression, d + 1);
        only(n.statement, d + 1);
        return;
      }
      if (ts.isForStatement(n)) {
        put(d, { k: 'while', t: n.condition ? src(n.condition, 70) : '', line: line(n) });
        only(n.statement, d + 1);
        return;
      }
      if (ts.isWhileStatement(n) || ts.isDoStatement(n)) {
        put(d, { k: 'while', t: src(n.expression, 70), line: line(n) });
        go(n.expression, d + 1);
        only(n.statement, d + 1);
        return;
      }
      if (ts.isSwitchStatement(n)) {
        put(d, { k: 'switch', t: src(n.expression, 60), line: line(n) });
        for (const c of n.caseBlock.clauses) {
          if (ts.isCaseClause(c)) put(d + 1, { k: 'case', t: src(c.expression, 40), line: line(c) });
          c.statements.forEach((s) => go(s, d + 2));
        }
        return;
      }
      if (ts.isTryStatement(n)) {
        kids(n.tryBlock, d);
        if (n.catchClause) {
          const at = out.length;
          put(d, { k: 'catch', t: '', line: line(n.catchClause) });
          kids(n.catchClause.block, d + 1);
          if (out.length === at + 1) out[at].t = 'nothing';
        }
        if (n.finallyBlock) kids(n.finallyBlock, d);
        return;
      }
      if (ts.isReturnStatement(n) && inline) {
        kids(n, d);
        return;
      }
      if (ts.isReturnStatement(n)) {
        put(d, { k: 'return', t: n.expression ? src(n.expression) : '', line: line(n) });
        if (n.expression) go(n.expression, d + 1);
        return;
      }
      if (ts.isThrowStatement(n)) {
        put(d, { k: 'throw', t: src(n.expression), line: line(n) });
        return;
      }
      if (ts.isNewExpression(n) && /Worker$/.test(n.expression.getText(sf)))
        put(d, {
          k: 'out',
          what: 'worker',
          t: n.arguments?.[0] ? src(n.arguments[0], 60).replace(/['"]|\?v=.*/g, '') : '',
          line: line(n),
        });
      if (ts.isCallExpression(n)) {
        const c = unwrap(n.expression);
        const t = src(c, 60);
        const isEach =
          ts.isPropertyAccessExpression(c) &&
          c.name.text === 'forEach' &&
          n.arguments[0] &&
          isFn(unwrap(n.arguments[0]));
        if (isEach) {
          const f = unwrap(n.arguments[0]);
          put(d, {
            k: 'each',
            t: f.parameters[0] ? src(f.parameters[0].name, 40) : 'item',
            of: src(c.expression, 60),
            line: line(n),
          });
          go(c.expression, d + 1);
          inline++;
          only(f.body, d + 1);
          inline--;
          return;
        }
        const r = refersTo(c);
        if (r?.fn != null) put(d, { k: 'call', t, line: line(n), fn: r.fn });
        else if (r && (r.spec || r.g) && !/^(require|importScripts)$/.test(t))
          put(d, { k: 'call', t, line: line(n), ask: r });
        const root0 = t.replace(/^(window|self|root)\./, '');
        if (root0 === 'fetch')
          put(d, {
            k: 'out',
            what: 'network',
            t: n.arguments[0] ? src(n.arguments[0], 60) : '',
            line: line(n),
          });
        const st = /(localStorage|sessionStorage)\.(setItem|getItem|removeItem)$/.exec(t);
        if (st)
          put(d, {
            k: 'out',
            what: st[2] === 'getItem' ? 'storageRead' : 'storageWrite',
            t: n.arguments[0] ? src(n.arguments[0], 50) : '',
            line: line(n),
          });
        if (/\.postMessage$|^postMessage$/.test(t))
          put(d, {
            k: 'out',
            what: 'message',
            t: n.arguments[0] ? src(n.arguments[0], 60) : '',
            line: line(n),
          });
      }
      kids(n, d);
    }

    const body = root === sf ? (wrapper ? wrapper.fn.body : sf) : root.body;
    if (ts.isBlock(body) || body === sf) {
      if (root === sf && wrapper)
        sf.statements.forEach((s) => {
          if (iife(s)?.fn !== wrapper.fn) go(s, 0);
        });
      kids(body, 0);
    } else {
      put(0, { k: 'return', t: src(body), line: line(body) });
      go(body, 1);
    }
    return out;
  }

  for (const f of funcs) f.flow = outline(f.node);
  const load = outline(sf);

  // ---- variables, sorted to their owners ----
  const globals = [];
  const seen = new Set();
  for (const s of scopeAt.values())
    for (const v of s.vars.values()) {
      if (seen.has(v) || v.kind === 'wrapper' || v.kind === 'callback' || v.kind === 'caught') continue;
      seen.add(v);
      if (v.kind === 'function' || (v.value && isFn(unwrap(v.value)))) continue;
      const row = { name: v.name, k: v.kind, line: v.line, refs: v.refs };
      if (v.value && !v.how && s === fileScope) row.value = src(v.value, 60);
      if (s === fileScope || s === top) globals.push(row);
      else if (v.owner) v.owner.vars.push(row);
      else {
        row.inner = true;
        globals.push(row);
      }
    }
  globals.sort((a, b) => a.line - b.line);
  const names = globals.filter((g) => !g.inner);
  const errors = (sf.parseDiagnostics || []).length;
  for (const f of funcs) {
    f.vars.sort((a, b) => a.line - b.line);
    delete f.node;
  }
  const lead = ts.getLeadingCommentRanges(text, 0);
  return {
    globals: names,
    funcs,
    load,
    wants,
    defs,
    exportsOf,
    exportSelf,
    strings,
    isModule,
    errors,
    note: lead ? comment(text.slice(lead[0].pos, lead[0].end)) : '',
  };
}

/* First real sentence of a comment */
function comment(c) {
  c = c
    .replace(/^\/\*+|\*+\/$|^\/\/+/g, '')
    .replace(/^\s*\*+ ?/gm, '')
    .replace(/^\s*\/\/+ ?/gm, '')
    .trim();
  if (/^(-|=|─|eslint|@ts-|global |!)/.test(c)) c = c.replace(/^[-=─\s]+|[-=─\s]+$/g, '');
  if (/^(eslint|@ts-|global |#!)/.test(c)) return '';
  return clean(c.split(/\n\s*\n/)[0], 220);
}

module.exports = { readScript, comment, clean, ts };
