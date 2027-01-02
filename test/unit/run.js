/* Runs every test that needs nothing installed: `npm test`. The screen tests are apart, in test/screens. */
import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const testDir = fileURLToPath(new URL('..', import.meta.url));

const tests =
  'modules project plan blueprint agent git github plane shape prep preview app look codex window uploads share themes prompts'.split(
    ' ',
  );
const failed = [];
let passed = 0;

for (const name of tests) {
  const result = spawnSync(process.execPath, [path.join(testDir, 'unit', `${name}.js`)], {
    encoding: 'utf8',
  });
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
