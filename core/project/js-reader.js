/* Reads one JavaScript or TypeScript file into variables, functions and an outline. The passes are in js/.
   Links to other files are left as "wants" here and settled in links.js, once every file has been read. */
import * as ts from '../../vendor/typescript.js';
import { Meaning } from './js/meaning.js';
import { Outline } from './js/outline.js';
import { Scopes } from './js/scopes.js';
import { Source, comment, isFn, unwrap } from './js/source.js';
import { Uses } from './js/uses.js';

const byLine = (a, b) => a.line - b.line;

/* Variables go to the function they are in. What is left belongs to the file. */
function sortVariables(source, scopes) {
  const globals = [];
  for (const s of scopes.at.values())
    for (const v of s.vars.values()) {
      if (['wrapper', 'callback', 'caught', 'function'].includes(v.kind)) continue;
      if (v.value && isFn(unwrap(v.value))) continue;
      const row = { name: v.name, k: v.kind, line: v.line, refs: v.refs };
      if (v.value && !v.how && s === scopes.file) row.value = source.src(v.value, 60);
      if (s === scopes.file || s === scopes.top) globals.push(row);
      else if (v.owner) v.owner.vars.push(row);
    }
  for (const f of source.funcs) f.vars.sort(byLine);
  return globals.sort(byLine);
}

/* offset: how many lines come before this script (scripts written inside an HTML page) */
export function readScript(file, text, offset = 0, idBase = 0) {
  const source = new Source(file, text, offset, idBase);
  const scopes = new Scopes(source);
  const meaning = new Meaning(source, scopes);
  const { wants, defs, exportsOf, exportSelf, strings } = new Uses(source, scopes, meaning);
  const outline = new Outline(source, meaning);
  for (const f of source.funcs) f.flow = outline.of(f.node);
  const load = outline.of(source.sf);
  const globals = sortVariables(source, scopes);
  for (const f of source.funcs) delete f.node;
  const lead = ts.getLeadingCommentRanges(text, 0);
  return {
    globals,
    funcs: source.funcs,
    load,
    wants,
    defs,
    exportsOf,
    exportSelf,
    strings,
    isModule: source.isModule,
    errors: (source.sf.parseDiagnostics || []).length,
    note: lead ? comment(text.slice(lead[0].pos, lead[0].end)) : '',
  };
}
