/* One script while it is being read, and the questions every pass asks about it. */
import * as ts from '../../../vendor/typescript.js';

export const K = ts.SyntaxKind;
export const isFn = (n) => ts.isFunctionLike(n) && !!n.body;
export const clean = (s, max = 90) => {
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
};
/* Without the brackets, await and type notes around it */
export const unwrap = (n) => {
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

const exported = (s) =>
  ts.isImportDeclaration(s) ||
  ts.isExportDeclaration(s) ||
  ts.isExportAssignment(s) ||
  s.modifiers?.some((m) => m.kind === K.ExportKeyword);

/* (function () { ... })() and its other spellings -> the function and what it is called with */
export function calledRightAway(st) {
  if (!ts.isExpressionStatement(st)) return null;
  let e = unwrap(st.expression);
  if (ts.isPrefixUnaryExpression(e) || ts.isVoidExpression(e)) e = unwrap(e.operand || e.expression);
  if (!ts.isCallExpression(e)) return null;
  let c = unwrap(e.expression);
  if (ts.isPropertyAccessExpression(c) && c.name.text === 'call') c = unwrap(c.expression);
  return isFn(c) ? { fn: c, args: e.arguments } : null;
}

/* offset: how many lines come before this script. idBase: how many functions. Both for scripts written inside an HTML page. */
export class Source {
  constructor(file, text, offset, idBase) {
    Object.assign(this, { text, offset, idBase });
    this.sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
    this.isModule = this.sf.statements.some(exported);
    this.wrapper = this.findWrapper();
    this.funcs = []; // functions worth showing
    this.recordOf = new Map(); // every function -> the one in funcs it belongs to
  }

  line(n) {
    return this.sf.getLineAndCharacterOfPosition(n.getStart ? n.getStart(this.sf) : n).line + 1 + this.offset;
  }

  endLine(n) {
    return this.sf.getLineAndCharacterOfPosition(n.getEnd()).line + 1 + this.offset;
  }

  src(n, max) {
    return clean(n.getText(this.sf), max);
  }

  /* One wrapper function around the whole file is packaging, not a function anyone wrote on purpose */
  findWrapper() {
    const { sf } = this;
    const real = sf.statements.filter(
      (s) => !(ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression)) && !ts.isEmptyStatement(s),
    );
    const [first, ...more] = real.map(calledRightAway).filter(Boolean);
    if (!first || more.length) return null;
    const most = this.endLine(first.fn) - this.line(first.fn) > 0.6 * (this.endLine(sf) - this.offset);
    return most || real.length === 1 ? first : null;
  }

  /** The function a piece of code is in, as it is shown. */
  recordAt(n) {
    for (let p = n.parent; p; p = p.parent) if (this.recordOf.has(p)) return this.recordOf.get(p);
    return null;
  }
}

/* First real sentence of a comment */
export function comment(c) {
  c = c
    .replace(/^\/\*+|\*+\/$|^\/\/+/g, '')
    .replace(/^\s*\*+ ?/gm, '')
    .replace(/^\s*\/\/+ ?/gm, '')
    .trim();
  if (/^(-|=|─|eslint|@ts-|global |!)/.test(c)) c = c.replace(/^[-=─\s]+|[-=─\s]+$/g, '');
  if (/^(eslint|@ts-|global |#!)/.test(c)) return '';
  return clean(c.split(/\n\s*\n/)[0], 220);
}
