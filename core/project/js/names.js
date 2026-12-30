/* What to call a function that is worth showing. Small callbacks get no name, and are shown as part of the function they are in. */
import * as ts from '../../../vendor/typescript.js';
import { K, clean, unwrap } from './source.js';

const TESTS = new Set(['test', 'it', 'describe', 'check']);

export function nameOf(source, n) {
  if (n.name && !ts.isComputedPropertyName(n.name)) return { name: n.name.text };
  if (ts.isConstructorDeclaration(n)) return { name: 'constructor' };
  let p = n.parent;
  while (ts.isParenthesizedExpression(p)) p = p.parent;
  if (ts.isVariableDeclaration(p)) return { name: source.src(p.name, 40) };
  if (ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p))
    return { name: source.src(p.name, 40).replace(/^['"]|['"]$/g, '') };
  if (ts.isBinaryExpression(p) && p.operatorToken.kind === K.EqualsToken) return nameOfTarget(source, p.left);
  if (ts.isExportAssignment(p)) return { name: 'default' };
  return ts.isCallExpression(p) ? nameInCall(source, n, p) : null;
}

/* button.onclick = ... is an event; anything else is called what it is put in */
function nameOfTarget(source, target) {
  const left = source.src(target, 48).replace(/^(window|self|globalThis|root|module\.exports)\./, '');
  const ev = /^(.*)\.on([a-z]+)$/.exec(left) || /^()on([a-z]+)$/.exec(left);
  return ev ? { name: ev[2], on: ev[1] || 'this file', kind: 'event' } : { name: left };
}

/* A function handed to another: an event, a test, a server, or nothing special */
function nameInCall(source, n, call) {
  const c = unwrap(call.expression);
  const dotted = ts.isPropertyAccessExpression(c);
  if (c === n || (dotted && unwrap(c.expression) === n)) return { name: '', kind: 'block' };
  const called = dotted ? c.name.text : ts.isIdentifier(c) ? c.text : '';
  const first = call.arguments[0];
  const said = first && ts.isStringLiteralLike(first);
  if (called === 'addEventListener' && said)
    return { name: first.text, on: dotted ? source.src(c.expression, 40) : 'window', kind: 'event' };
  if (TESTS.has(called) && said) return { name: clean(first.text, 60), kind: 'test' };
  if (/^Deno\.serve$/.test(source.src(c, 20)) || called === 'serve')
    return { name: 'request', on: 'the server', kind: 'event' };
  return null;
}
