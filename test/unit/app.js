/* Checks programs with a window of their own: how they are found, what a failed build says, and with a real compiler that a running program takes new code without stopping. */
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const here = fileURLToPath(new URL('.', import.meta.url));
/* Not in the temporary folder on Windows: Microsoft's build tool doesn't look at changed headers there */
const place = process.platform === 'win32' ? os.homedir() : os.tmpdir();
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(place, 'app-')));
const { Preview } = await import('../../core/preview/preview.js');
const { hotHeader } = await import('../../core/preview/app.js');
const { appOf, problemsIn } = await import('../../core/preview/find-app.js');
const { find } = await import('../../core/shared/programs.js');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const game = path.join(tmp, '내 game');
fs.cpSync(path.join(here, '..', 'sample-app'), game, { recursive: true });
fs.writeFileSync(path.join(game, 'pl0t_hot.h'), hotHeader());

const sent = [];
const preview = new Preview(game, path.join(tmp, 'data'), (m) => sent.push(m));
const now = () => preview.state().app;
const until = async (f, ms = 180_000) => {
  for (const t = Date.now(); Date.now() - t < ms; await wait(30)) if (f(now())) return now();
  throw Error(`waited too long for ${f}\n${JSON.stringify(now(), null, 1).replace(/\\n/g, '\n')}`);
};
const change = (file, from, to) => {
  const at = path.join(game, file);
  const text = fs.readFileSync(at, 'utf8');
  assert(text.includes(from), `${file} has no ${from}`);
  fs.writeFileSync(at, text.replace(from, to));
  preview.touched(file);
};
/* What the program said: a word and how many frames it has lived, which starts over when the program does */
const said = (word) =>
  now()
    .log.split('\n')
    .map((l) => l.split(' '))
    .filter((x) => x[0] === word && x.length === 2)
    .map((x) => +x[1]);

const tests = {
  'finds CMake, Cargo and Make, and no Makefile of another language'() {
    const dir = (name, files) => {
      const d = path.join(tmp, name);
      fs.mkdirSync(d);
      for (const f of files) fs.writeFileSync(path.join(d, f), '');
      return appOf(d)?.tool;
    };
    assert.equal(dir('a', ['CMakeLists.txt']), 'cmake');
    assert.equal(dir('b', ['Cargo.toml']), 'cargo');
    assert.equal(dir('c', ['Makefile', 'main.cpp']), 'make');
    assert.equal(dir('d', ['Makefile', 'main.py']), undefined);
  },
  'says where a build went wrong, whoever compiled it'() {
    const build = path.join(game, 'build');
    const seen = (...lines) => problemsIn(lines, game, [game, build]).map((x) => [x.path, x.line, x.text]);
    assert.deepEqual(seen("../main.cpp:7:3: error: 'x' was not declared"), [
      ['main.cpp', 7, "'x' was not declared"],
    ]);
    assert.deepEqual(
      seen(
        `  ${path.join(game, 'main.cpp')}(3,5): error C2065: 'x': undeclared identifier [C:\\game\\build\\game.vcxproj]`,
      ),
      [['main.cpp', 3, "C2065: 'x': undeclared identifier"]],
    );
    assert.equal(seen('D:\\games\\? game\\main.cpp(3): error C1: x')[0][0], 'main.cpp');
    assert.deepEqual(seen('error[E0425]: cannot find value `x`', '  --> main.cpp:2:5'), [
      ['main.cpp', 2, 'cannot find value `x`'],
    ]);
    assert.deepEqual(seen('CMake Error at CMakeLists.txt:5 (add_library):', '  Cannot find source file:'), [
      ['CMakeLists.txt', 5, '(add_library): Cannot find source file:'],
    ]);
    assert.equal(
      seen('/usr/include/thing.h:1:1: error: no')[0][0],
      '',
      'a file outside the project is no link',
    );
    assert.equal(seen("main.cpp:(.text+0x5): undefined reference to `f'").length, 1);
    assert.deepEqual(seen('main.cpp:3:1: warning: unused'), []);
  },
  'a folder outside the project is refused'() {
    assert.equal(preview.app.choose({ build: 'make', dir: '..' }), 'nofolder');
    assert.equal(preview.app.choose({ build: '', run: '' }), 'nocmd');
  },
};

/* With a real compiler, one after the other */
const real = {
  async 'builds and starts it'() {
    assert.equal(preview.state().kind, 'app');
    assert.equal(now().status, 'off', 'nothing runs before you press Start');
    await preview.act({ do: 'app', what: 'start' });
    await until((s) => s.status === 'running' && s.hot && said('one').length);
    assert.match(now().program, /^counter(\.exe)?$/);
  },
  async 'new code goes into the running program, which keeps its state'() {
    const pid = preview.app.child.pid;
    change('code.cpp', 'one %d', 'two %d');
    const s = await until((x) => x.last?.how !== 'started' && said('two').length);
    assert.equal(s.last.how, 'swapped');
    assert.equal(preview.app.child.pid, pid);
    assert(said('two')[0] > said('one')[0], 'it counts on');
  },
  async 'a build that fails leaves it running, and says where'() {
    const pid = preview.app.child.pid;
    change('code.cpp', 's->frames++;', 's->frames++; nonsense;');
    const s = await until((x) => x.broken);
    assert.equal(s.status, 'running');
    assert.equal(preview.app.child.pid, pid);
    assert.deepEqual([s.problems[0].path, s.problems[0].line], ['code.cpp', 5]);
    change('code.cpp', ' nonsense;', '');
    await until((x) => !x.broken && !x.building);
  },
  async 'a change of the state or the program itself starts it again'() {
    const pid = preview.app.child.pid;
    change('state.h', 'int frames = 0;', 'int first = 0;\n  int frames = 100000;');
    const s = await until((x) => x.last.how === 'again' && said('two').some((n) => n > 100000));
    assert.equal(s.last.why, 'program');
    assert.notEqual(preview.app.child.pid, pid);
  },
  async 'a save in the middle of a build is not lost'() {
    change('code.cpp', 'two %d', 'half %d');
    await until((x) => x.building);
    change('code.cpp', 'half %d', 'two  %d');
    const file = path.join(game, 'code.cpp');
    const old = new Date(Date.now() - 50);
    fs.utimesSync(file, old, old);
    await until(() => now().log.includes('two  1'));
    change('code.cpp', 'two  %d', 'two %d');
    await until((x) => !x.building && x.last.how === 'swapped' && /two \d+$/.test(x.log));
  },
  async 'a save that changes nothing does nothing'() {
    const pid = preview.app.child.pid;
    preview.touched('README.md');
    await wait(700);
    assert(!now().building && now().last.how !== 'same', 'a file that is not code builds nothing');
    change('CMakeLists.txt', 'project(', 'project(');
    await until((x) => x.last.how === 'same');
    assert.equal(preview.app.child.pid, pid);
  },
  async 'it waits while an agent writes code'() {
    let busy = true;
    preview.coding = () => busy;
    change('code.cpp', 'two %d', 'three %d');
    await wait(1500);
    assert(!now().building && !said('three').length);
    busy = false;
    await until(() => said('three').length);
  },
  async 'after a crash the next save starts it again'() {
    change('code.cpp', 's->frames++;', 's->frames++; std::_Exit(3);');
    await until((x) => x.status === 'crashed');
    assert.equal(now().code, 3);
    change('code.cpp', ' std::_Exit(3);', '');
    await until((x) => x.status === 'running' && said('three').length);
  },
  async 'Stop ends it, and saving builds nothing then'() {
    const { pid } = preview.app.child;
    await preview.act({ do: 'app', what: 'stop' });
    await until(() => {
      try {
        process.kill(pid, 0);
        return false;
      } catch {
        return true;
      }
    }, 10_000);
    preview.touched('code.cpp');
    await wait(800);
    assert.equal(now().status, 'off');
    assert(!now().building);
  },
};

await preview.open();
if (find('cmake')) Object.assign(tests, real);
else console.log('ok   (no cmake here, so nothing was really built)');
for (const [name, run] of Object.entries(tests))
  try {
    await run();
    console.log('ok   ' + name);
  } catch (e) {
    console.log('FAIL ' + name);
    console.log(e);
    process.exitCode = 1;
    break;
  }
preview.close();
await wait(500);
fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
process.exit();
