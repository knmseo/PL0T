/* Third pass: what a function does, step by step, as short lines. d is how deep a line sits.
   Functions that are shown by themselves are left out of the one they are written in; small callbacks are read along with it. */
import * as ts from '../../../vendor/typescript.js';
import { calledRightAway, isFn, unwrap } from './source.js';

/* What a kind of statement becomes. Anything else is only looked through for what is inside it. */
const STATEMENTS = new Map([
  [ts.isIfStatement, 'branch'],
  [ts.isForOfStatement, 'each'],
  [ts.isForInStatement, 'each'],
  [ts.isForStatement, 'counted'],
  [ts.isWhileStatement, 'loop'],
  [ts.isDoStatement, 'loop'],
  [ts.isSwitchStatement, 'choice'],
  [ts.isTryStatement, 'attempt'],
  [ts.isReturnStatement, 'result'],
  [ts.isThrowStatement, 'failure'],
]);
const KIND = new Map(); // syntax kind -> which of these, once it was looked up

function handlerFor(n) {
  if (!KIND.has(n.kind)) KIND.set(n.kind, [...STATEMENTS].find(([is]) => is(n))?.[1] || null);
  return KIND.get(n.kind);
}

export class Outline {
  constructor(source, meaning) {
    this.source = source;
    this.meaning = meaning;
    this.shown = new Set([...source.recordOf].filter(([n, r]) => r && r.node === n).map(([n]) => n));
  }

  of(root) {
    this.root = root;
    this.out = [];
    this.inline = 0; // inside a small callback, where "return" doesn't end the function being shown
    const { sf, wrapper } = this.source;
    const body = root !== sf ? root.body : wrapper ? wrapper.fn.body : sf;
    if (root === sf && wrapper)
      for (const s of sf.statements) if (calledRightAway(s)?.fn !== wrapper.fn) this.go(s, 0);
    if (ts.isBlock(body) || body === sf) this.inside(body, 0);
    else {
      this.put(0, body, { k: 'return', t: this.source.src(body) });
      this.go(body, 1);
    }
    return this.out;
  }

  /* The same call twice in a row is one line */
  put(d, n, item) {
    const last = this.out.at(-1);
    if (last && item.k === 'call' && last.k === 'call' && last.t === item.t && last.d === d) return;
    this.out.push({ ...item, line: this.source.line(n), d });
  }

  inside(n, d) {
    ts.forEachChild(n, (c) => this.go(c, d));
  }

  body(n, d) {
    if (ts.isBlock(n)) this.inside(n, d);
    else this.go(n, d);
  }

  go(n, d) {
    if (n !== this.root) {
      if (this.shown.has(n)) return;
      if (isFn(n)) {
        this.inline++;
        this.inside(n, d);
        this.inline--;
        return;
      }
    }
    const handler = handlerFor(n);
    if (handler) return this[handler](n, d);
    if (ts.isNewExpression(n)) this.worker(n, d);
    if (ts.isCallExpression(n) && this.call(n, d)) return;
    this.inside(n, d);
  }

  branch(n, d) {
    const test = (x, k) => {
      this.put(d, x, { k, t: this.source.src(x.expression) });
      this.go(x.expression, d + 1);
      this.body(x.thenStatement, d + 1);
    };
    test(n, 'if');
    let e = n.elseStatement;
    for (; e && ts.isIfStatement(e); e = e.elseStatement) test(e, 'elseif');
    if (!e) return;
    const at = this.out.length;
    this.put(d, e, { k: 'else', t: '' });
    this.body(e, d + 1);
    if (this.out.length === at + 1) this.out.pop();
  }

  each(n, d) {
    const { source } = this;
    const one = ts.isVariableDeclarationList(n.initializer)
      ? n.initializer.declarations[0].name
      : n.initializer;
    this.put(d, n, { k: 'each', t: source.src(one, 40), of: source.src(n.expression, 60) });
    this.go(n.expression, d + 1);
    this.body(n.statement, d + 1);
  }

  counted(n, d) {
    this.put(d, n, { k: 'while', t: n.condition ? this.source.src(n.condition, 70) : '' });
    this.body(n.statement, d + 1);
  }

  loop(n, d) {
    this.put(d, n, { k: 'while', t: this.source.src(n.expression, 70) });
    this.go(n.expression, d + 1);
    this.body(n.statement, d + 1);
  }

  choice(n, d) {
    this.put(d, n, { k: 'switch', t: this.source.src(n.expression, 60) });
    for (const c of n.caseBlock.clauses) {
      if (ts.isCaseClause(c)) this.put(d + 1, c, { k: 'case', t: this.source.src(c.expression, 40) });
      for (const s of c.statements) this.go(s, d + 2);
    }
  }

  attempt(n, d) {
    this.inside(n.tryBlock, d);
    if (n.catchClause) {
      const at = this.out.length;
      this.put(d, n.catchClause, { k: 'catch', t: '' });
      this.inside(n.catchClause.block, d + 1);
      if (this.out.length === at + 1) this.out[at].t = 'nothing';
    }
    if (n.finallyBlock) this.inside(n.finallyBlock, d);
  }

  result(n, d) {
    if (this.inline) return this.inside(n, d);
    this.put(d, n, { k: 'return', t: n.expression ? this.source.src(n.expression) : '' });
    if (n.expression) this.go(n.expression, d + 1);
  }

  failure(n, d) {
    this.put(d, n, { k: 'throw', t: this.source.src(n.expression) });
  }

  worker(n, d) {
    if (!/Worker$/.test(n.expression.getText(this.source.sf))) return;
    const t = n.arguments?.[0] ? this.source.src(n.arguments[0], 60).replace(/['"]|\?v=.*/g, '') : '';
    this.put(d, n, { k: 'out', what: 'worker', t });
  }

  /* true when what is inside the call has been read as well */
  call(n, d) {
    const { source } = this;
    const c = unwrap(n.expression);
    const f = n.arguments[0] && unwrap(n.arguments[0]);
    if (ts.isPropertyAccessExpression(c) && c.name.text === 'forEach' && f && isFn(f)) {
      const t = f.parameters[0] ? source.src(f.parameters[0].name, 40) : 'item';
      this.put(d, n, { k: 'each', t, of: source.src(c.expression, 60) });
      this.go(c.expression, d + 1);
      this.inline++;
      this.body(f.body, d + 1);
      this.inline--;
      return true;
    }
    const t = source.src(c, 60);
    const r = this.meaning.of(c);
    if (r?.fn != null) this.put(d, n, { k: 'call', t, fn: r.fn });
    else if (r && (r.spec || r.g) && !/^(require|importScripts)$/.test(t))
      this.put(d, n, { k: 'call', t, ask: r });
    this.leaving(n, t, d);
    return false;
  }

  /* Calls that reach outside the program: the network, what the browser keeps, another window */
  leaving(n, t, d) {
    const say = (what, max) =>
      this.put(d, n, { k: 'out', what, t: n.arguments[0] ? this.source.src(n.arguments[0], max) : '' });
    if (t.replace(/^(window|self|root)\./, '') === 'fetch') say('network', 60);
    const kept = /(localStorage|sessionStorage)\.(setItem|getItem|removeItem)$/.exec(t);
    if (kept) say(kept[2] === 'getItem' ? 'storageRead' : 'storageWrite', 50);
    if (/\.postMessage$|^postMessage$/.test(t)) say('message', 60);
  }
}
