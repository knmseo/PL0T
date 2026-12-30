'use strict';

/* The page's scripts share one set of names, so a name used twice silently replaces the first one.
   That broke "press a function, see its code" in 1.10.0. This stops it from happening again. */
const fs = require('fs');
const path = require('path');
const ts = require('../vendor/typescript.js');

const ui = path.join(__dirname, '..', 'ui');
const owner = new Map();
const twice = [];

function own(name, file) {
  if (owner.has(name)) twice.push(`${name}: ui/${owner.get(name)} and ui/${file}`);
  else owner.set(name, file);
}

for (const file of fs.readdirSync(ui).filter((name) => name.endsWith('.js'))) {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(path.join(ui, file), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement))
      own(statement.name.text, file);
    if (!ts.isVariableStatement(statement)) continue;
    for (const { name } of statement.declarationList.declarations) {
      if (ts.isIdentifier(name)) own(name.text, file);
      else for (const element of name.elements) if (element.name) own(element.name.text, file);
    }
  }
}

console.log(
  twice.length ? `FAIL names used twice:\n${twice.join('\n')}` : `ok   ${owner.size} names, none used twice`,
);
process.exit(twice.length ? 1 : 0);
