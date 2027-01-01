/* What every screen test needs: a server with a stand-in for Claude or Codex, a real browser, and a way to count what passed. */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
import { isDeepStrictEqual } from 'util';
import * as playwright from 'playwright';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));

const root = path.join(here, '..', '..');
const results = [];

const pageFiles = () =>
  walk(path.join(root, 'ui'))
    .filter(
      (file) =>
        file.endsWith('.js') && !file.endsWith('main.js') && !file.includes(`${path.sep}words${path.sep}`),
    )
    .concat(
      path.join(root, 'ui', 'words', 'words.js'),
      path.join(root, 'shared', 'plan.js'),
      path.join(root, 'shared', 'ideas.js'),
    )
    .map((file) => `/${path.relative(root, file).split(path.sep).join('/')}`);

/** Lets the tests use what the page's files share by name, such as S or gitDo(). It is added to the end of ui/main.js on its way to the browser; the page itself never has this. */
function openUp() {
  const files = pageFiles();
  return `
${files.map((file, i) => `import * as file${i} from '${file}';`).join('\n')}
for (const file of [${files.map((_, i) => `file${i}`)}])
  for (const name of Object.keys(file).filter((name) => !(name in window)))
    Object.defineProperty(window, name, { get: () => file[name], configurable: true });
`;
}

const openPages = (context) =>
  context.route('**/ui/main.js', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) + openUp() });
  });

/** The same for a page that was open before the test found it. */
const openNow = (page) =>
  page.evaluate(async (files) => {
    for (const file of await Promise.all(files.map((name) => import(name))))
      for (const name of Object.keys(file).filter((name) => !(name in window)))
        Object.defineProperty(window, name, { get: () => file[name], configurable: true });
  }, pageFiles());

/** The browser. Every page in it is opened up for the tests. */
const chromium = {
  async launch(options) {
    const browser = await playwright.chromium.launch(options);
    const { newContext } = browser;
    browser.newContext = async (...args) => {
      const context = await newContext.apply(browser, args);
      await openPages(context);
      return context;
    };
    return browser;
  },
  async connectOverCDP(...args) {
    const browser = await playwright.chromium.connectOverCDP(...args);
    await openPages(browser.contexts()[0]);
    return browser;
  },
};

/** Prints one line per check. An empty list counts as a failure. */
function check(name, passed) {
  const ok = Array.isArray(passed) ? passed.length > 0 : Boolean(passed);
  results.push(ok);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
}

function noErrors(all) {
  const errors = all.filter((x) => !/status of 409/.test(x)); // asked just when its project closed: "No project is open"
  check('no errors on the page', errors.length === 0);
  for (const error of errors.slice(0, 5)) console.log(`     ${error}`);
}

/** A new, empty folder for one test. */
function tempDir(name) {
  const dir = path.join(fs.realpathSync(os.tmpdir()), 'pl0t-screens', name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  return dir;
}

/** Where a test's pictures go. They are for looking at, never compared. */
function shotPath(test, name) {
  const dir = path.join(os.tmpdir(), 'pl0t-shots');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${test}-${name}.png`);
}

/** Puts test/fakes/<name>.cjs where the server will look for the real program. */
function fake(name, bin) {
  fs.copyFileSync(path.join(root, 'test', 'fakes', `${name}.cjs`), path.join(bin, name));
  fs.chmodSync(path.join(bin, name), 0o755);
}

/** Starts PL0T without opening a window. Everything it started is ended when the test is over. */
const servers = new Set();

function startServer(args, env, cwd) {
  const file = path.join(root, 'core', 'server.js');
  const server = spawn(process.execPath, [file, ...args, '--no-open'], {
    env,
    cwd,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  servers.add(server);
  return new Promise((resolve, reject) => {
    server.once('exit', (code) => reject(new Error(`the server ended with ${code}`)));
    server.stdout.once('data', (text) => resolve({ server, url: /http\S+/.exec(text)[0] }));
  });
}

const exited = (child) =>
  child.exitCode !== null || child.signalCode !== null
    ? null
    : new Promise((resolve) => child.once('exit', resolve));

function run([command, ...args], { check: must = false, ...options } = {}) {
  const result = spawnSync(command, args, { encoding: 'utf8', ...options });
  if (must && result.status !== 0) throw new Error(`${command} ${args.join(' ')}: ${result.stderr}`);
  return result;
}

const shell = (line, options) => run(['sh', '-c', line], options);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const same = (a, b) => isDeepStrictEqual(a, b);
const times = (text, part) => text.split(part).length - 1;

/** Every file under a folder. */
function walk(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath ?? entry.path, entry.name));
}

/** A git project with enough files and folders to need the map: 60 scripts, with imports between them. */
function bigProject(dir) {
  const areas = ['cards', 'games', 'shop', 'users', 'admin', 'mail'];
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  };
  for (const [i, area] of areas.entries()) {
    for (let n = 1; n <= 9; n++) {
      const next = n < 9 ? `import { step${n + 1} } from './part${n + 1}.js';\n` : '';
      write(
        `src/${area}/part${n}.js`,
        `${next}export function step${n}(x) {\n  return ${n < 9 ? `step${n + 1}(x)` : 'x'} + ${n};\n}\n`,
      );
    }
    write(
      `pages/${area}.html`,
      `<!doctype html><title>${area}</title><script type="module" src="../src/${area}/part1.js"></script>\n`,
    );
    write(`styles/${area}.css`, `.${area} { order: ${i}; }\n`);
  }
  write(
    'share-worker.js',
    `const seen = new Map();\nexport function share(id) {\n  seen.set(id, Date.now());\n  return seen.size;\n}\n`,
  );
  write(
    'index.html',
    `<!doctype html><title>Home</title><link rel="stylesheet" href="styles/cards.css"><script type="module" src="share-worker.js"></script>\n`,
  );
  write('README.md', '# A bigger project\n');
  shell(
    'git init -q -b main && git add -A && git -c user.name=t -c user.email=t@t commit -qm "First version"',
    { cwd: dir },
  );
}

const endServers = () => servers.forEach((server) => server.kill('SIGKILL'));

/** Runs a test, then says how it went. */
async function screenTest(main) {
  process.once('SIGTERM', () => {
    endServers();
    process.exit(1);
  });
  let failed = false;
  try {
    await main();
  } catch (error) {
    failed = true;
    console.error(error);
  }
  endServers();
  const passed = results.filter(Boolean).length;
  console.log(`${passed} / ${results.length}`);
  process.exit(failed || passed < results.length ? 1 : 0);
}

export {
  bigProject,
  check,
  chromium,
  exited,
  fake,
  noErrors,
  openNow,
  root,
  run,
  same,
  screenTest,
  shell,
  shotPath,
  sleep,
  startServer,
  tempDir,
  times,
  walk,
};
