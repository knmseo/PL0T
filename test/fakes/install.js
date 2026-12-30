/* Puts claude.cjs, codex.cjs or gh.cjs where PL0T looks for the real program, on every system. */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const fakes = fileURLToPath(new URL('.', import.meta.url));

const WINDOWS = process.platform === 'win32';

function install(name, bin) {
  const file = path.join(bin, WINDOWS ? `${name}.js` : name);
  fs.mkdirSync(bin, { recursive: true });
  fs.copyFileSync(path.join(fakes, `${name}.cjs`), file);
  fs.chmodSync(file, 0o755);
  if (WINDOWS) fs.writeFileSync(path.join(bin, `${name}.cmd`), `@node "%~dp0\\${name}.js" %*\r\n`); // the same shape npm makes
}

export { install };
