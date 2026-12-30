/* Checks how the files hang together: each stays small, and the parts that should stand on their own do. */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WORDS } from '../../ui/words/words.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const LONGEST = 400;
const TOO_LONG = new Set(['core/project/js-reader.js']); // one long function, still to be broken up
const files = ['core', 'shared', 'ui', 'desktop'].flatMap((dir) =>
  fs
    .readdirSync(path.join(root, dir), { recursive: true })
    .map((name) => `${dir}/${name.split(path.sep).join('/')}`)
    .filter((name) => /\.(js|css)$/.test(name)),
);
const text = new Map(files.map((file) => [file, fs.readFileSync(path.join(root, file), 'utf8')]));
const importsOf = (file) =>
  [...text.get(file).matchAll(/(?:from|import) '([^']+)'/g)].map(([, name]) =>
    name.startsWith('.') ? path.posix.join(path.posix.dirname(file), name) : name,
  );
let failed = false;

/** wrong: what breaks the rule, or nothing. */
function check(rule, wrong) {
  console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${rule}${wrong.map((line) => `\n     ${line}`).join('')}`);
  if (wrong.length) failed = true;
}

/** Files in one folder that use something outside the folders they may use. */
const strays = (dir, ...allowed) =>
  files
    .filter((file) => file.startsWith(dir))
    .flatMap((file) =>
      importsOf(file)
        .filter((name) => ![dir, ...allowed].some((start) => name.startsWith(start)))
        .map((name) => `${file} uses ${name}`),
    );

check(
  `no file is longer than ${LONGEST} lines`,
  files.filter((file) => !TOO_LONG.has(file) && text.get(file).split('\n').length > LONGEST),
);
check('the open space (ui/space) uses nothing else, so it can become an app of its own', strays('ui/space/'));
check(
  'the plan format (shared) uses nothing else, so the app and the page can both read it',
  strays('shared/'),
);
check('the page never uses files of the app', strays('ui/', 'shared/'));
check(
  'every menu text is there in English and Korean',
  [...new Set([...Object.keys(WORDS.en), ...Object.keys(WORDS.ko)])].filter(
    (key) => !(key in WORDS.en) || !(key in WORDS.ko),
  ),
);
process.exit(failed ? 1 : 0);
