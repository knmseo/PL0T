/* A program with a window of its own, such as a game in C++: builds it, starts it, and builds again when you save.
   After a build there are three ways on:
     swapped  the program loads its code from a library (hot/pl0t_hot.h). It is told to take the new one, and keeps running
     again    the program itself changed, so it is started again
     same     nothing came out different
   A build that fails leaves the running program alone. */
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { MAC, MOST, SECOND, WAIT, WINDOWS } from '../config.js';
import { SKIP } from '../project/files.js';
import { find, places } from '../shared/programs.js';
import { str, whenQuiet } from '../shared/values.js';
import { endPage } from './command.js';
import { LookOut } from './look.js';
import { appOf, problemsIn, programIn, stampOf } from './find-app.js';

const SOURCE =
  /\.(c|cc|cpp|cxx|c\+\+|h|hh|hpp|hxx|inl|ipp|m|mm|rs|cmake)$|(^|[\\/])(CMakeLists\.txt|Makefile|Cargo\.toml)$/i;
/* Windows doesn't let a program be written while it runs */
const LOCKED = /LNK1104|LNK1168|permission denied|cannot open output file/i;
const NO_COMPILER =
  /No CMAKE_C\w*_COMPILER could be found|could not find any instance of Visual Studio|xcrun: error|xcode-select: (?:note|error)/i;

export const hotHeader = () => fs.readFileSync(new URL('./hot/pl0t_hot.h', import.meta.url), 'utf8');

/* Korean Windows has compilers that write in its own old letters */
function textOf(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('euc-kr').decode(bytes);
  }
}

/* Calls fn with every line a program writes */
function eachLine(stream, fn) {
  let rest = Buffer.alloc(0);
  const out = (b) =>
    fn(
      textOf(b)
        .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
        .trimEnd(),
    );
  stream.on('data', (d) => {
    rest = Buffer.concat([rest, d]);
    for (let at; (at = rest.indexOf(10)) >= 0; rest = rest.subarray(at + 1)) out(rest.subarray(0, at));
  });
  stream.on('end', () => rest.length && out(rest));
}

export class App {
  constructor(preview) {
    this.preview = preview;
    this.signal = path.join(path.dirname(preview.file), 'hot-signal');
    this.log = [];
    this.changed = new Set(); // saved since the last build began
    this.ended = 0; // when the last build did
    this.bumped = new Map();
    this.lookOut = new LookOut(this);
    this.waiting = []; // who wants to know what comes of a build
    this.reset();
    this.saved = whenQuiet(WAIT.app, () => this.again());
  }

  reset() {
    this.on = false; // you started it, and didn't close it
    this.status = 'off'; // off, building, running, closed, crashed, failed
    this.builder = null;
    this.child = null;
    this.hot = false;
    this.broken = false; // the last build failed
    this.problems = [];
    this.last = null; // what came of the last save: { how, at, took, why }
    this.need = null; // a program that is missing
  }

  get set() {
    return this.preview.set.app || {};
  }

  found() {
    if (!this.had || Date.now() - this.had.at > 1500)
      this.had = { at: Date.now(), app: appOf(this.preview.root) };
    return this.had.app;
  }

  state() {
    const found = this.found();
    return {
      found: !!found,
      build: this.set.build ?? found?.build ?? '',
      run: this.set.run || '',
      dir: this.set.dir || '',
      onSave: this.set.onSave !== false,
      status: this.status,
      building: !!this.builder,
      program: this.program ? path.basename(this.program) : '',
      hot: this.hot,
      broken: this.broken,
      problems: this.problems,
      last: this.last,
      need: this.need,
      code: this.code ?? null,
      log: this.log.slice(-200).join('\n'),
    };
  }

  /* -> why not, or nothing */
  choose(b) {
    const [build, run, dir] = [str(b.build, 500).trim(), str(b.run, 500).trim(), str(b.dir, 500)];
    if (!build && !run) return 'nocmd';
    if (!this.preview.holds(dir)) return 'nofolder';
    this.stop();
    this.preview.set = { ...this.preview.set, kind: 'app', app: { ...this.set, build, run, dir } };
  }

  act({ what, on }) {
    if (what === 'save') {
      this.preview.set.app = { ...this.set, onSave: !!on };
      this.preview.keep();
    } else if (what === 'stop') this.stop();
    else if (what === 'build' && this.on) this.build();
    else if (what === 'start') {
      this.fresh = true; // also when nothing changed
      this.preview.set.app = { ...this.set, trusted: true }; // from now on an agent may start it too
      this.preview.keep();
      this.on = true;
      this.build();
    }
  }

  say(line) {
    this.log.push(line.slice(0, 500));
    if (this.log.length > MOST.previewLines) this.log.splice(0, MOST.previewLines * 0.2);
    this.preview.tell();
  }

  /** Builds now, and starts it when it doesn't run. Resolves once it's clear what came of it. */
  make() {
    this.saved.stop();
    clearTimeout(this.later);
    this.on = true;
    return new Promise((ok) => {
      this.waiting.push(ok);
      this.build();
    });
  }

  /* It's clear what came of a build */
  settle() {
    this.preview.tell();
    for (const ok of this.waiting.splice(0)) ok();
  }

  touched(name) {
    if (!this.on || !SOURCE.test(name)) return;
    if (name.split(/[\\/]/).some((p) => SKIP.has(p) || p.startsWith('cmake-build'))) return;
    const at = this.timeOf(name);
    if (!at || this.bumped.get(name) === at) return; // that was us
    this.changed.add(name);
    if (this.set.onSave !== false) this.saved();
  }

  /* While an agent writes code it isn't complete, and it may build in the same folder itself */
  again() {
    if (!this.on || this.set.onSave === false) return;
    if (!this.preview.coding?.()) return this.build();
    clearTimeout(this.later);
    this.later = setTimeout(() => this.again(), WAIT.appAgent);
  }

  timeOf(name) {
    try {
      return fs.statSync(path.join(this.preview.root, name)).mtimeMs;
    } catch {
      return 0;
    }
  }

  /* A build tool goes by the time of a file. One that was saved while the last build was at it looks older than what came
     out, and would be left out. So it gets the time of now. The make of a Mac only knows whole seconds. */
  freshen() {
    const ended = MAC ? Math.floor(this.ended / SECOND) * SECOND + SECOND - 1 : this.ended;
    for (const name of this.changed) {
      const at = this.timeOf(name);
      if (!at || at > ended) continue;
      const now = new Date(Math.max(Date.now(), ended + 1));
      try {
        fs.utimesSync(path.join(this.preview.root, name), now, now);
        this.bumped.set(name, this.timeOf(name));
      } catch {
        /* a file you can't write: the tool decides */
      }
    }
    this.changed.clear();
  }

  get dir() {
    return path.join(this.preview.root, this.set.dir || '');
  }

  spawn(file, args, more) {
    const c = spawn(file, args, {
      cwd: this.dir,
      detached: !WINDOWS,
      stdio: ['ignore', 'pipe', 'pipe'],
      ...more,
      env: { ...process.env, PATH: places().join(path.delimiter), VSLANG: '1033', PL0T_HOT: this.signal },
    });
    c.on('error', (e) => this.say(e.message));
    return c;
  }

  // ---------- building ----------
  build(unlocked = false) {
    if (this.builder) return void (this.more = true); // once more after this one
    const { build } = this.state();
    if (!build) return this.built(this.last?.at || Date.now());
    const tool = /^\s*(cmake|make|cargo)\b/.exec(build)?.[1];
    this.need = tool && !find(tool) ? tool : null;
    if (this.need) {
      this.status = this.child ? 'running' : 'failed';
      return this.settle();
    }
    const from = Date.now();
    const lines = [];
    this.freshen();
    if (!this.child) this.status = 'building';
    this.more = false;
    this.say('$ ' + build);
    const c = (this.builder = this.spawn(build, [], { shell: true, windowsHide: true }));
    const hear = (l) => {
      if (this.builder !== c) return;
      lines.push(l);
      if (l.trim()) this.say(l);
    };
    eachLine(c.stdout, hear);
    eachLine(c.stderr, hear);
    c.on('close', (code) => {
      if (this.builder !== c) return;
      this.builder = null;
      this.ended = Date.now();
      if (this.more) return this.build();
      if (code === 0) return this.built(from);
      if (WINDOWS && !unlocked && this.child && this.program && lines.some((l) => LOCKED.test(l)))
        if (this.moveAway()) return this.build(true);
      this.failed(lines);
    });
  }

  /* A program that runs can't be written over on Windows, but it can be given another name */
  moveAway() {
    try {
      fs.renameSync(this.program, `${this.program}.old${Date.now()}`);
      return true;
    } catch {
      return false;
    }
  }

  failed(lines) {
    const named = /\s-B\s*"?([^\s"]+)/.exec(this.state().build)?.[1] || 'build';
    this.broken = true;
    this.problems = problemsIn(lines, this.preview.root, [this.dir, path.join(this.dir, named)]);
    if (lines.some((l) => NO_COMPILER.test(l))) this.need = 'compiler';
    this.status = this.child ? 'running' : 'failed';
    this.settle();
  }

  /* What to do with what came out */
  built(from) {
    this.broken = false;
    this.problems = [];
    const was = this.stamp;
    this.program = this.set.run ? null : programIn(this.dir, this.state().build);
    this.stamp = this.program ? stampOf(this.program) : null;
    if (!this.program && !this.set.run) {
      this.status = this.child ? 'running' : 'failed';
      this.need = 'program';
      return this.settle();
    }
    const note = (how, why = '') => {
      this.last = { how, why, at: Date.now(), took: Date.now() - from };
      this.settle();
    };
    const fresh = this.fresh;
    this.fresh = false;
    if (!this.child) return (this.launch(), note('started'));
    const same = (k) => was && this.stamp && was[k] === this.stamp[k];
    if (!fresh && same('program') && same('libraries')) return note('same');
    if (!fresh && this.hot && same('program')) return this.swap(note);
    const why = this.hot && !fresh ? 'program' : '';
    this.relaunch(() => note('again', why));
  }

  // ---------- running ----------
  swap(note) {
    clearTimeout(this.slow);
    this.swapped = (how, why) => {
      clearTimeout(this.slow);
      this.swapped = null;
      note(how, why);
    };
    this.slow = setTimeout(() => this.swapped?.('silent'), WAIT.appSwap);
    fs.writeFileSync(this.signal, String(Date.now()));
  }

  launch() {
    fs.mkdirSync(path.dirname(this.signal), { recursive: true });
    fs.writeFileSync(this.signal, String(Date.now()));
    this.hot = false;
    this.status = 'running';
    const { run } = this.set;
    this.say('$ ' + (run || path.relative(this.dir, this.program)));
    /* windowsHide would hide the window of the program too */
    const c = (this.child = run ? this.spawn(run, [], { shell: true }) : this.spawn(this.program, [], {}));
    const hear = (l) => {
      if (this.child !== c) return;
      const hot = /^\[hot\] (ready|swapped|failed)(?:: (.*))?/.exec(l);
      if (hot) this.hot = true;
      if (hot?.[1] === 'swapped' || hot?.[1] === 'failed') this.swapped?.(hot[1], hot[2] || '');
      if (l.trim()) this.say(l);
    };
    eachLine(c.stdout, hear);
    eachLine(c.stderr, hear);
    c.on('close', (code, signal) => {
      if (this.child !== c) return;
      this.child = null;
      this.code = signal || code;
      this.status = code === 0 ? 'closed' : 'crashed';
      if (code === 0) this.on = false; // you closed it. After a crash, the next save starts it again
      this.preview.tell();
    });
  }

  end() {
    const c = this.child;
    this.child = null;
    clearTimeout(this.slow);
    this.swapped = null;
    if (!c || c.exitCode != null || c.signalCode) return Promise.resolve();
    endPage(c);
    return new Promise((ok) => {
      c.on('close', ok);
      setTimeout(ok, WAIT.previewKill + 500).unref();
    });
  }

  async relaunch(then) {
    await this.end();
    if (!this.on || this.child) return;
    this.sweep();
    this.launch();
    then();
  }

  /* Programs that were moved away */
  sweep() {
    if (!WINDOWS || !this.program) return;
    const dir = path.dirname(this.program);
    for (const n of fs.readdirSync(dir).filter((x) => /\.exe\.old\d+$/.test(x)))
      fs.rm(path.join(dir, n), () => {});
  }

  stop() {
    this.saved.stop();
    clearTimeout(this.later);
    const b = this.builder;
    this.builder = null;
    if (b && b.exitCode == null) endPage(b);
    this.end();
    this.reset();
    this.settle();
  }
}
