/* Runs the screen tests: all of them, or only the ones you name. `npm run test:screens -- git prep` */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));

const HELPERS = new Set(['lib.js', 'run.js']);
const LONGEST = 240_000;
const all = fs
  .readdirSync(here)
  .filter((file) => file.endsWith('.js') && !HELPERS.has(file))
  .map((file) => file.slice(0, -3));
const asked = process.argv.slice(2);
const unknown = asked.filter((name) => !all.includes(name));
if (unknown.length) {
  console.error(`No such screen test: ${unknown.join(', ')}\nThere are: ${all.join(', ')}`);
  process.exit(1);
}

/** Only what went wrong is printed, unless you asked for one test. */
function runTest(name) {
  return new Promise((resolve) => {
    let output = '';
    const child = spawn(process.execPath, [path.join(here, `${name}.js`)], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => {
      output += '\nIt took too long.\n';
      child.kill('SIGTERM');
    }, LONGEST);
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => (output += text));
    child.on('close', (code) => {
      clearTimeout(timer);
      const lines = output.trim().split('\n');
      const passed = lines.filter((line) => line.startsWith('ok ')).length;
      console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name}: ${passed} checks`);
      if (code !== 0 || asked.length === 1)
        console.log(lines.filter((line) => asked.length === 1 || !line.startsWith('ok ')).join('\n'));
      resolve({ passed, failed: code !== 0 });
    });
  });
}

async function main() {
  const queue = asked.length ? [...asked] : [...all];
  const results = [];
  const worker = async () => {
    while (queue.length) results.push(await runTest(queue.shift()));
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(4, os.cpus().length >> 1)) }, worker));
  const failed = results.filter((result) => result.failed).length;
  console.log(
    `\n${results.reduce((n, result) => n + result.passed, 0)} checks passed, ${failed} tests failed`,
  );
  process.exit(failed ? 1 : 0);
}

main();
