'use strict';

/* Puts test/fake-claude.js, fake-codex.js or fake-gh.js where PL0T looks for the real program, on every system. */
const fs = require('fs');
const path = require('path');

const WINDOWS = process.platform === 'win32';

function install(name, bin) {
  const file = path.join(bin, WINDOWS ? `${name}.js` : name);
  fs.mkdirSync(bin, { recursive: true });
  fs.copyFileSync(path.join(__dirname, `fake-${name}.js`), file);
  fs.chmodSync(file, 0o755);
  if (WINDOWS) fs.writeFileSync(path.join(bin, `${name}.cmd`), `@node "%~dp0\\${name}.js" %*\r\n`); // the same shape npm makes
}

module.exports = { install };
