/* First pass: every function and every name, and where each name can be seen. */
import * as ts from '../../../vendor/typescript.js';
import { nameOf } from './names.js';
import { K, comment, isFn } from './source.js';

export class Scope {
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

const opensScope = (n) =>
  ts.isBlock(n) ||
  ts.isForStatement(n) ||
  ts.isForOfStatement(n) ||
  ts.isForInStatement(n) ||
  ts.isCaseBlock(n) ||
  ts.isCatchClause(n);

export class Scopes {
  constructor(source) {
    this.source = source;
    this.top = new Scope(null, true);
    this.top.owner = null;
    this.file = this.top; // what counts as the file itself: the wrapper, if there is one
    this.at = new Map([[source.sf, this.top]]);
    this.walk(source.sf, this.top, null);
  }

  /** The scope a piece of code is in. */
  of(n) {
    for (let p = n; p; p = p.parent) if (this.at.has(p)) return this.at.get(p);
    return this.top;
  }

  declare(scope, id, kind, value, how) {
    if (scope.vars.has(id.text)) {
      const v = scope.vars.get(id.text);
      if (!v.value && value) v.value = value;
      return v;
    }
    const v = {
      name: id.text,
      kind,
      line: this.source.line(id),
      refs: [],
      value,
      how,
      scope,
      owner: scope.owner,
      node: id,
    };
    scope.vars.set(id.text, v);
    return v;
  }

  /* const { a: { b } } = x makes b, out of x by way of a. how: that way */
  declareAll(scope, nameNode, kind, value, how = []) {
    if (ts.isIdentifier(nameNode))
      return this.declare(scope, nameNode, kind, value, how.length ? how : undefined);
    for (const el of nameNode.elements || []) {
      if (!el.name) continue;
      const key = ts.isObjectBindingPattern(nameNode) ? el.propertyName || el.name : null;
      this.declareAll(scope, el.name, kind, value, [...how, key && ts.isIdentifier(key) ? key.text : '*']);
    }
  }

  walk(n, scope, owner) {
    if (isFn(n)) return this.enterFunction(n, scope, owner);
    let s = scope;
    if (opensScope(n)) {
      s = new Scope(scope, false);
      s.owner = scope.owner;
      s.inline = scope.inline;
      this.at.set(n, s);
    }
    if (ts.isCatchClause(n) && n.variableDeclaration)
      this.declareAll(s, n.variableDeclaration.name, 'caught', null);
    if (ts.isVariableDeclarationList(n)) this.declareList(n, s);
    if (ts.isClassDeclaration(n) && n.name) this.declare(s, n.name, 'class', n);
    if (ts.isImportDeclaration(n) && n.importClause) this.declareImports(n, s);
    ts.forEachChild(n, (c) => this.walk(c, s, owner));
  }

  declareList(n, s) {
    const lexical = n.flags & ts.NodeFlags.BlockScoped;
    const loop = ts.isForOfStatement(n.parent) || ts.isForInStatement(n.parent);
    const kind = loop ? 'loop' : n.flags & ts.NodeFlags.Const ? 'const' : lexical ? 'let' : 'var';
    for (const d of n.declarations) this.declareAll(lexical ? s : s.fn(), d.name, kind, d.initializer);
  }

  declareImports(n, s) {
    const spec = n.moduleSpecifier.text;
    const { name, namedBindings } = n.importClause;
    const add = (id, member) => {
      this.declare(s, id, 'import', null).from = { spec, member };
    };
    if (name) add(name, 'default');
    if (!namedBindings) return;
    if (ts.isNamespaceImport(namedBindings)) add(namedBindings.name, null);
    else for (const e of namedBindings.elements) add(e.name, (e.propertyName || e.name).text);
  }

  enterFunction(n, scope, owner) {
    const { source } = this;
    if (ts.isFunctionDeclaration(n) && n.name) this.declare(scope, n.name, 'function', n);
    const isWrap = n === source.wrapper?.fn;
    const named = isWrap ? null : nameOf(source, n);
    const rec = named ? this.record(n, named, owner) : owner;
    source.recordOf.set(n, rec || null);
    const inner = new Scope(scope, true);
    inner.owner = isWrap ? null : rec;
    inner.inline = !named && !isWrap;
    if (isWrap) this.file = inner;
    this.at.set(n, inner);
    if (n.name && ts.isFunctionExpression(n)) this.declare(inner, n.name, 'function', n);
    n.parameters.forEach((p, i) => {
      this.declareAll(inner, p.name, named ? 'input' : isWrap ? 'wrapper' : 'callback', null);
      if (isWrap && ts.isIdentifier(p.name)) this.fillWrapper(inner.vars.get(p.name.text), n, i);
      if (p.initializer) this.walk(p.initializer, inner, inner.owner);
    });
    ts.forEachChild(n.body, (c) => this.walk(c, inner, inner.owner));
    if (!ts.isBlock(n.body)) this.walk(n.body, inner, inner.owner);
  }

  /* What the wrapper is called with: the page itself, or some value */
  fillWrapper(v, n, i) {
    const { args } = this.source.wrapper;
    const a = args[i + (args.length > n.parameters.length ? 1 : 0)];
    if (a && /\b(self|window|globalThis|this)\b(?!\.)/.test(a.getText(this.source.sf)))
      v.isGlobalObject = true;
    else if (a) v.value = a;
  }

  record(n, named, owner) {
    const { source } = this;
    const rec = {
      id: source.idBase + source.funcs.length,
      name: named.name,
      on: named.on,
      kind: named.kind || 'function',
      line: source.line(n),
      end: source.endLine(n),
      parent: owner ? owner.id : null,
      params: n.parameters.map((p) => source.src(p, 40)),
      vars: [],
      flow: [],
      node: n,
    };
    const notes = ts.getLeadingCommentRanges(source.text, statementOf(n).getFullStart());
    if (notes?.length) rec.note = comment(source.text.slice(notes.at(-1).pos, notes.at(-1).end));
    source.funcs.push(rec);
    return rec;
  }
}

/* The comment about a function stands above the line it is on, which may start before the function does */
function statementOf(n) {
  const p = n.parent;
  if (ts.isVariableDeclaration(p)) return p.parent.parent;
  if (ts.isPropertyAssignment(p)) return p;
  return ts.isBinaryExpression(p) ? p.parent : n;
}

/** Whether a name gets another value here. */
export function isWrite(n) {
  const p = n.parent;
  if (ts.isBinaryExpression(p) && p.left === n) {
    const { kind } = p.operatorToken;
    if (kind >= K.FirstAssignment && kind <= K.LastAssignment) return true;
  }
  if (ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p))
    return p.operator === K.PlusPlusToken || p.operator === K.MinusMinusToken;
  return (ts.isForOfStatement(p) || ts.isForInStatement(p)) && p.initializer === n;
}
