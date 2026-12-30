/* Second pass: every use of every name. What this file wants from others, and what it gives them. */
import * as ts from '../../../vendor/typescript.js';
import { isWrite } from './scopes.js';
import { isRequire } from './meaning.js';
import { K, isFn, unwrap } from './source.js';

/* Places where a word is only a label or the making of a name, not a use of it */
const nameOfParent = (p) =>
  ts.isPropertyAccessExpression(p) ||
  ts.isPropertyAssignment(p) ||
  ts.isMethodDeclaration(p) ||
  ts.isBindingElement(p) ||
  ts.isParameter(p) ||
  ts.isVariableDeclaration(p) ||
  isFn(p) ||
  ts.isPropertyDeclaration(p) ||
  ts.isClassDeclaration(p);
const neverUses = (p) =>
  ts.isImportSpecifier(p) ||
  ts.isImportClause(p) ||
  ts.isNamespaceImport(p) ||
  ts.isLabeledStatement(p) ||
  ts.isBreakOrContinueStatement(p) ||
  ts.isTypeNode(p) ||
  ts.isPropertySignature?.(p) ||
  ts.isInterfaceDeclaration(p) ||
  ts.isTypeAliasDeclaration(p) ||
  ts.isJsxAttribute(p);
const isUse = (n) => {
  const p = n.parent;
  if (p.name === n && nameOfParent(p)) return false;
  return !(ts.isBindingElement(p) && p.propertyName === n) && !neverUses(p);
};

export class Uses {
  constructor(source, scopes, meaning) {
    Object.assign(this, { source, scopes, meaning });
    this.wants = [];
    this.defs = []; // shared names this file makes or changes
    this.exportsOf = {};
    this.exportSelf = null; // the function that is the whole export
    this.strings = [];
    this.walk(source.sf);
    /* Top-level names of a plain script are visible to every other script on the same page */
    if (!source.isModule)
      for (const v of scopes.top.vars.values())
        if (v.kind !== 'wrapper')
          this.defs.push({
            g: v.name,
            line: v.line,
            plain: true,
            ...(v.value ? meaning.functionIn(v.value) : {}),
          });
  }

  want(r, n) {
    if (r && (r.spec || (r.g && !(r.alt && r.alt.spec))))
      this.wants.push({ ...r, line: this.source.line(n), from: this.source.recordAt(n)?.id ?? null });
  }

  walk(n) {
    if (ts.isStringLiteralLike(n)) this.string(n);
    if (ts.isIdentifier(n) && isUse(n)) this.name(n);
    if (ts.isCallExpression(n)) this.call(n);
    if ((ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) && n.moduleSpecifier)
      this.want({ spec: n.moduleSpecifier.text }, n);
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.EqualsToken) this.assignment(n);
    if (n.modifiers?.some((m) => m.kind === K.ExportKeyword)) this.exported(n);
    if (ts.isExportAssignment(n))
      this.exportsOf.default = { ...this.meaning.functionIn(n.expression), line: this.source.line(n) };
    ts.forEachChild(n, (c) => this.walk(c));
  }

  /* Any text could be an address. call: what it is handed to, which says a lot */
  string(n) {
    if (n.text.length <= 2 || n.text.length >= 300) return;
    const { source } = this;
    const p = n.parent;
    this.strings.push({
      t: n.text,
      line: source.line(n),
      call: ts.isCallExpression(p)
        ? source.src(p.expression, 60).replace(/^.*\./, '.')
        : ts.isNewExpression(p)
          ? 'new ' + source.src(p.expression, 30)
          : '',
      from: source.recordAt(n)?.id ?? null,
    });
  }

  name(n) {
    const { meaning } = this;
    const p = n.parent;
    const v = meaning.find(n);
    if (v) v.refs.push([this.source.line(n), isWrite(n) ? 1 : 0]);
    if (v && !v.from && (!v.value || isFn(unwrap(v.value)))) return; // made here, and nothing more to follow
    const holds = (ts.isPropertyAccessExpression(p) || ts.isElementAccessExpression(p)) && p.expression === n;
    const holder = holds ? p : n;
    if (!meaning.isGlobalObject(n)) this.want(meaning.of(holder) || meaning.of(n), n);
    else if (holds && !isWrite(holder)) {
      const up = holder.parent;
      this.want(meaning.of(ts.isPropertyAccessExpression(up) && up.expression === holder ? up : holder), n);
    }
  }

  call(n) {
    const { meaning, source } = this;
    const c = unwrap(n.expression);
    if (isRequire(c)) this.want(meaning.address(n), n);
    if (ts.isIdentifier(c) && c.text === 'importScripts')
      for (const a of n.arguments)
        if (ts.isStringLiteralLike(a))
          this.wants.push({ load: a.text, line: source.line(a), from: null, how: 'loads' });
    if (n.arguments.length > 1 && /^Object\.assign$/.test(n.expression.getText(source.sf))) {
      const t = meaning.of(n.arguments[0]);
      if (t?.g && !t.m) for (const a of n.arguments.slice(1)) this.addMembers(t.g, a);
    }
  }

  addMembers(g, value) {
    const members = this.meaning.membersOf(this.meaning.objectOf(value));
    for (const [m, v] of Object.entries(members)) this.defs.push({ g, m, ...v });
  }

  assignment(n) {
    const { meaning, source } = this;
    const left = unwrap(n.left);
    const text = left.getText(source.sf);
    if (text === 'module.exports') {
      Object.assign(this.exportsOf, meaning.membersOf(meaning.objectOf(n.right)));
      this.exportSelf = meaning.functionIn(n.right).fn ?? this.exportSelf;
    } else if (/^(module\.)?exports\.\w+$/.test(text))
      this.exportsOf[left.name.text] = { ...meaning.functionIn(n.right), line: source.line(n) };
    else if (ts.isPropertyAccessExpression(left)) this.sharedName(left, n);
  }

  /* window.Shop = ... or Shop.open = ... weak: window.Shop = window.Shop || {} doesn't say this file made it */
  sharedName(left, n) {
    const { meaning, source } = this;
    const name = left.name.text;
    const made = { line: source.line(n), ...meaning.functionIn(n.right) };
    if (meaning.isGlobalObject(left.expression) && !/^on[a-z]+$|^(window|location|innerHTML)$/.test(name)) {
      const again = new RegExp('\\b' + name.replace(/\$/g, '\\$') + '\\b\\s*\\|\\|');
      this.defs.push({ g: name, weak: again.test(n.right.getText(source.sf)), ...made });
      this.addMembers(name, n.right);
      return;
    }
    const r = meaning.of(left.expression);
    if (r?.g && !r.m) this.defs.push({ g: r.g, m: name, ...made });
  }

  exported(n) {
    const { meaning, source } = this;
    const name = n.modifiers.some((m) => m.kind === K.DefaultKeyword) ? 'default' : n.name?.text;
    if (name) this.exportsOf[name] = { fn: source.recordOf.get(n)?.id, line: source.line(n) };
    if (!ts.isVariableStatement(n)) return;
    for (const d of n.declarationList.declarations)
      if (ts.isIdentifier(d.name))
        this.exportsOf[d.name.text] = {
          ...(d.initializer ? meaning.functionIn(d.initializer) : {}),
          line: source.line(d),
        };
  }
}
