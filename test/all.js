'use strict';

/* Runs every test that needs nothing installed: `npm test`. The screen tests are apart, in test/screens. */
const { spawnSync } = require('child_process');
const path = require('path');

const tests = 'names run plan blueprint agent git github plane prep preview codex window prompts'.split(' ');
const failed = [];
let passed = 0;

for (const name of tests) {
  const result = spawnSync(process.execPath, [path.join(__dirname, `${name}.js`)], { encoding: 'utf8' });
  const output = result.stdout + result.stderr;
  const count = output.split('\n').filter((line) => line.startsWith('ok')).length;
  passed += count;
  console.log(`${result.status === 0 ? 'ok  ' : 'FAIL'} ${name}: ${count} checks`);
  if (result.status === 0) continue;
  failed.push(name);
  console.log(output);
}

console.log(`\n${passed} checks passed${failed.length ? `, failed: ${failed.join(', ')}` : ''}`);
process.exit(failed.length ? 1 : 0);
