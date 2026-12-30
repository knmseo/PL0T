/* Works out what an expression refers to, as far as one file can tell:
     { fn }        a function of this file          { spec, m }   something (m) from another file
     { g, m }      a shared name, or m of it        { local }     a value of this file
   alt: what else it could be. Nothing: it can't tell, and says so rather than guess. */
import * as ts from '../../../vendor/typescript.js';
import { K, isFn, unwrap } from './source.js';

const GLOBAL_OBJECTS = new Set(['window', 'self', 'globalThis', 'global', 'top']);
const DEEPEST = 8;
const isOperator = (n, ...kinds) => ts.isBinaryExpression(n) && kinds.includes(n.operatorToken.kind);
const memberOf = (r, m) => (!r || r.local || r.m ? null : { ...r, m });
export const isRequire = (c) => (ts.isIdentifier(c) && c.text === 'require') || c.kind === K.ImportKeyword;

export class Meaning {
  constructor(source, scopes) {
    this.source = source;
    this.scopes = scopes;
  }

  find(id) {
    return this.scopes.of(id).find(id.text);
  }

  recordOf(n) {
    return this.source.recordOf.get(unwrap(n));
  }

  /** window, self and the like, also when a wrapper gives it another name. */
  isGlobalObject(n) {
    n = unwrap(n);
    if (!n || !ts.isIdentifier(n)) return false;
    const v = this.find(n);
    return v ? !!v.isGlobalObject : GLOBAL_OBJECTS.has(n.text);
  }

  /** The address in require('...') or import('...'). A part that is worked out while running becomes a *. */
  address(call) {
    const a = call.arguments[0];
    if (!a) return null;
    if (ts.isStringLiteralLike(a)) return { spec: a.text };
    if (ts.isBinaryExpression(a)) {
      const m = a.getText(this.source.sf).match(/^(['"])(.*?)\1.*(['"])(.*?)\3$/s);
      if (m && /[./]/.test(m[2])) return { spec: m[2] + '*' + m[4] };
    }
    if (ts.isTemplateExpression(a) && /^\.{1,2}\//.test(a.head.text))
      return { spec: a.head.text + '*' + a.templateSpans.at(-1).literal.text };
    return null;
  }

  of(n, depth = 0) {
    n = unwrap(n);
    if (!n || depth > DEEPEST) return null;
    const next = (x) => this.of(x, depth + 1);
    if (ts.isIdentifier(n)) return this.ofName(n, next);
    if (ts.isPropertyAccessExpression(n)) return this.ofMember(n.expression, n.name.text, next);
    if (ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression))
      return this.ofMember(n.expression, n.argumentExpression.text, next);
    if (isOperator(n, K.EqualsToken, K.BarBarToken, K.QuestionQuestionToken))
      return next(n.left) || next(n.right); // also: const A = window.A = ...
    if (isOperator(n, K.AmpersandAmpersandToken)) return next(n.right);
    if (ts.isConditionalExpression(n)) {
      const a = next(n.whenTrue);
      const b = next(n.whenFalse);
      return a?.spec ? { ...a, alt: b } : b?.spec ? b : a || b;
    }
    return ts.isCallExpression(n) ? this.ofCall(n, next) : null;
  }

  ofName(n, next) {
    const v = this.find(n);
    if (!v) return GLOBAL_OBJECTS.has(n.text) ? null : { g: n.text };
    if (v.from) return v.from.member ? { spec: v.from.spec, m: v.from.member } : { spec: v.from.spec };
    const f = v.value && isFn(unwrap(v.value)) && this.recordOf(v.value);
    if (f) return { fn: f.id };
    if (v.kind === 'function' && this.source.recordOf.get(v.value))
      return { fn: this.source.recordOf.get(v.value).id };
    if (v.value && v.kind !== 'loop') {
      let r = next(v.value);
      for (const k of v.how || []) r = memberOf(r, k);
      if (r) return r;
    }
    return { local: v };
  }

  ofMember(object, m, next) {
    if (this.isGlobalObject(object)) return { g: m };
    const r = next(object);
    if (!r?.local) return memberOf(r, m);
    const o = this.objectOf(r.local.value);
    return (o && this.propertyIn(o, m)) || null;
  }

  ofCall(n, next) {
    const c = unwrap(n.expression);
    if (isRequire(c)) return this.address(n);
    const f = ts.isIdentifier(c) && this.find(c)?.value;
    const body = f && isFn(unwrap(f)) && unwrap(f).body;
    return body && !ts.isBlock(body) ? next(body) : null;
  }

  /** The { ... } an expression stands for, if it is written in this file. */
  objectOf(n) {
    n = unwrap(n);
    if (!n) return null;
    if (ts.isObjectLiteralExpression(n)) return n;
    if (ts.isIdentifier(n)) {
      const v = this.find(n);
      return v?.value && v.value !== n ? this.objectOf(v.value) : null;
    }
    if (ts.isCallExpression(n) && /^Object\.(assign|freeze)$/.test(n.expression.getText(this.source.sf)))
      return this.objectOf(n.arguments[n.arguments.length - 1]);
    return isOperator(n, K.BarBarToken) ? this.objectOf(n.right) : null;
  }

  ofProperty(p) {
    const line = this.source.line(p);
    if (ts.isShorthandPropertyAssignment(p)) {
      const v = this.scopes.of(p.parent).find(p.name.text);
      const f = v?.value && this.recordOf(v.value);
      return f ? { fn: f.id, line: f.line } : { line, as: this.of(p.name) };
    }
    if (ts.isMethodDeclaration(p)) return { fn: this.source.recordOf.get(p)?.id, line };
    if (!ts.isPropertyAssignment(p)) return { line };
    const e = unwrap(p.initializer);
    if (isFn(e)) return { fn: this.recordOf(e)?.id, line };
    const r = this.of(e);
    return r?.fn != null ? { fn: r.fn, line } : { line, as: r && !r.local ? r : undefined };
  }

  propertyIn(o, m) {
    const p = o.properties.find((x) => x.name && x.name.text === m);
    if (!p) return null;
    const v = this.ofProperty(p);
    return v.fn != null ? { fn: v.fn } : v.as || null;
  }

  /** Every property of an object -> { name: { fn, line } } */
  membersOf(o) {
    const out = {};
    for (const p of o?.properties || [])
      if (p.name?.text) {
        const { fn, line } = this.ofProperty(p);
        out[p.name.text] = { fn, line };
      }
    return out;
  }

  /** { fn } when a value is a function of this file, else {} */
  functionIn(n) {
    const e = unwrap(n);
    if (isFn(e)) return { fn: this.recordOf(e)?.id };
    const r = this.of(e);
    return r?.fn != null ? { fn: r.fn } : {};
  }
}
