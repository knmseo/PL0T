/* Finds out how a project with a program of its own is built, which program comes out, and what went wrong in a build. */
import fs from 'fs';
import path from 'path';
import { MOST, WINDOWS } from '../config.js';

const read = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};
const inside = (dir) => {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
};

// ---------- how it is built ----------
const KINDS = [
  { file: 'CMakeLists.txt', tool: 'cmake', build: 'cmake -S . -B build && cmake --build build' },
  { file: 'Cargo.toml', tool: 'cargo', build: 'cargo build' },
  { file: 'Makefile', tool: 'make', build: 'make' },
];

/** -> { build, dir, tool }, or null. A Makefile counts only beside C or C++, as many other projects have one too. */
export function appOf(root) {
  const isC = (dir) =>
    [dir, path.join(dir, 'src')].some((d) => inside(d).some((e) => /\.(c|cc|cpp|cxx)$/i.test(e.name)));
  for (const { file, tool, build } of KINDS)
    if (fs.existsSync(path.join(root, file)) && (tool !== 'make' || isC(root)))
      return { build, tool, dir: '' };
  return null;
}

/* The names of the programs, as far as the project's files say them. Tests come last. */
function namesIn(dir) {
  const out = [];
  const files = [dir, ...inside(dir).map((e) => e.isDirectory() && path.join(dir, e.name))];
  const top = read(path.join(dir, 'CMakeLists.txt'));
  const project = /\bproject\s*\(\s*"?([\w.-]+)/i.exec(top)?.[1] || '';
  for (const d of files.filter(Boolean))
    for (const m of read(path.join(d, 'CMakeLists.txt')).matchAll(
      /^\s*add_executable\s*\(\s*"?([^\s")]+)/gim,
    ))
      out.push(m[1].replace(/\$\{(CMAKE_)?PROJECT_NAME\}/, project));
  for (const m of read(path.join(dir, 'Cargo.toml')).matchAll(/^\s*name\s*=\s*"([^"]+)"/gm)) out.push(m[1]);
  const test = (x) => /test|bench|example/i.test(x);
  return out.sort((a, b) => test(a) - test(b));
}

// ---------- the program that came out ----------
/* Mac and Linux programs have no ending, so their first bytes tell */
function isProgram(file) {
  if (WINDOWS) return /\.exe$/i.test(file);
  if (/\.(so|dylib|o|a|bin|out\.old)(\.|$)/.test(path.basename(file))) return false;
  const head = Buffer.alloc(4);
  let f;
  try {
    fs.accessSync(file, fs.constants.X_OK);
    f = fs.openSync(file, 'r');
    fs.readSync(f, head, 0, 4, 0);
  } catch {
    return false;
  } finally {
    if (f !== undefined) fs.closeSync(f);
  }
  return ['7f454c46', 'cffaedfe', 'cafebabe'].includes(head.toString('hex'));
}

const NOT_HERE = /^(CMakeFiles|_deps|node_modules|deps|incremental|src|assets|\..*)$/;

/** The program a build made: the one the project names, else the newest. build: the command, which may name a folder */
export function programIn(dir, build) {
  const names = namesIn(dir);
  const named = /(?:\s-B\s*|--build\s+)"?([^\s"]+)/.exec(build)?.[1];
  const found = [];
  const look = (d, deep) => {
    for (const e of inside(d)) {
      const file = path.join(d, e.name);
      if (e.isDirectory()) {
        if (deep < 6 && !NOT_HERE.test(e.name)) look(file, deep + 1);
      } else if (e.isFile() && isProgram(file)) found.push({ file, at: fs.statSync(file).mtimeMs });
    }
  };
  look(named ? path.resolve(dir, named) : dir, 0);
  const rank = (x) => {
    const n = names.indexOf(path.basename(x.file).replace(/\.exe$/i, ''));
    return n < 0 ? names.length : n;
  };
  return found.sort((a, b) => rank(a) - rank(b) || b.at - a.at)[0]?.file || null;
}

/** Marks that change when the program does, or a library beside it */
export function stampOf(program) {
  const one = (file) => {
    try {
      const s = fs.statSync(file);
      return `${s.mtimeMs}.${s.size}`;
    } catch {
      return '';
    }
  };
  const dir = path.dirname(program);
  const libraries = inside(dir)
    .map((e) => e.name)
    .filter((n) => /\.(dll|dylib|so)$/i.test(n) && !/\.hot\d+\./.test(n));
  return { program: one(program), libraries: libraries.map((n) => n + one(path.join(dir, n))).join() };
}

// ---------- what went wrong ----------
const SHAPES = [
  // MSVC: C:\game\main.cpp(3,5): error C2065: 'x': undeclared identifier [C:\game\build\game.vcxproj]
  /^\s*(?:\d+>)?(.+?)\((\d+)(?:,(\d+))?\)\s*:\s*(?:fatal )?error\s*(.+?)(?:\s\[[^\]]+proj\])?$/,
  // gcc and clang: ../main.cpp:3:5: error: 'x' was not declared
  /^\s*(.+?):(\d+)(?::(\d+))?:\s*(?:fatal )?error:\s*(.+)$/,
  // CMake Error at CMakeLists.txt:5 (add_library):
  /^CMake Error at (.+?):(\d+)()\s*(.*)$/,
];
/* These belong to no line */
const LINKING =
  /\b(LNK\d{4}\b.*|undefined reference to .*|Undefined symbols? .*|cannot find -l.*|ld: .*(?:not found|error).*)/;

/* One folder can have two names, such as RUNNER~1 on Windows or /tmp on a Mac */
function realPath(file) {
  try {
    return fs.realpathSync.native(file);
  } catch {
    return '';
  }
}

/** -> [{ path, line, col, text }]. path is '' when it isn't a file of this project. */
export function problemsIn(lines, root, dirs) {
  const home = realPath(root);
  const out = new Map();
  const ours = (name) => {
    for (const d of dirs) {
      const rel = path.relative(home, realPath(path.resolve(d, name)) || '..');
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
    }
    /* Windows writes ? for letters its own language doesn't have, as in a folder with a Korean name. The end of the path is left then. */
    const parts = name.split(/[\\/]/);
    const lost = parts.findLastIndex((x) => /[?\uFFFD]/.test(x));
    for (let i = lost + 1; lost >= 0 && i < parts.length; i++)
      if (fs.existsSync(path.join(root, ...parts.slice(i)))) return parts.slice(i).join('/');
    return '';
  };
  const add = (name, line, col, text) => {
    const file = name && ours(name);
    const x = { path: file, line: +line || 0, col: +col || 0, text: text.trim().slice(0, 400) };
    if (name && !file) x.text = `${path.basename(name)}:${line} ${x.text}`;
    out.set([x.path, x.line, x.text].join('|'), x);
  };
  lines.forEach((l, i) => {
    const m = SHAPES.map((r) => r.exec(l)).find(Boolean);
    if (m)
      return add(
        m[1],
        m[2],
        m[3],
        m[4].replace(/^:\s*/, '') + (/^CMake/.test(l) ? ` ${(lines[i + 1] || '').trim()}` : ''),
      );
    // Rust says what first, and where on the next line
    const rust = /^error(?:\[\w+\])?: (.+)/.exec(l);
    const at = rust && /^\s*--> (.+?):(\d+):(\d+)/.exec(lines[i + 1] || '');
    if (at) return add(at[1], at[2], at[3], rust[1]);
    const link = LINKING.exec(l);
    if (link) add('', 0, 0, link[1].replace(/\s\[[^\]]+proj\]$/, ''));
  });
  return [...out.values()].slice(0, MOST.appErrors);
}
