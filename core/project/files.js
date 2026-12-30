/* Which files a project has, what kind they are, and what git says about them. */
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { MOST } from '../config.js';

export const SKIP = new Set([
  '.git',
  '.pl0t',
  'node_modules',
  '__pycache__',
  '.next',
  '.nuxt',
  'dist',
  'build',
  'out',
  'coverage',
  'vendor',
  '.venv',
  'venv',
  '.idea',
  '.vscode',
  '.DS_Store',
  '.cache',
  'target',
  'Pods',
]);
export const LANG = {
  js: 'JavaScript',
  mjs: 'JavaScript',
  cjs: 'JavaScript',
  jsx: 'JavaScript',
  ts: 'TypeScript',
  tsx: 'TypeScript',
  mts: 'TypeScript',
  html: 'HTML',
  htm: 'HTML',
  css: 'CSS',
  sql: 'SQL',
  py: 'Python',
  md: 'Text',
  txt: 'Text',
  json: 'Data',
  webmanifest: 'Data',
  yml: 'Data',
  yaml: 'Data',
  xml: 'Data',
  toml: 'Data',
  csv: 'Data',
  svg: 'Image',
  png: 'Image',
  jpg: 'Image',
  jpeg: 'Image',
  gif: 'Image',
  webp: 'Image',
  ico: 'Image',
  woff: 'Font',
  woff2: 'Font',
  ttf: 'Font',
  otf: 'Font',
};
export const BINARY = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'ico',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'pdf',
  'zip',
  'mp4',
  'mp3',
  'bin',
  'pyc',
  'wasm',
]);
export const SECRET = /(^|\/)(\.env(\..*)?|.*\.(pem|key|p12|pfx)|id_(rsa|ed25519).*|credentials.*\.json)$/i;

const git = (root, ...args) => {
  try {
    return execFileSync(
      'git',
      ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=off', '-C', root, ...args],
      {
        encoding: 'utf8',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
        maxBuffer: MOST.output,
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
      },
    );
  } catch {
    return null;
  }
};

export function listFiles(root) {
  const g = git(root, 'ls-files', '-co', '--exclude-standard', '-z');
  let list = g != null ? [...new Set(g.split('\0').filter(Boolean))] : null;
  if (!list) {
    list = [];
    const walk = (dir) => {
      for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        if (SKIP.has(e.name)) continue;
        const p = dir ? dir + '/' + e.name : e.name;
        if (e.isDirectory()) walk(p);
        else if (e.isFile()) list.push(p);
      }
    };
    walk('');
  }
  return list
    .filter((p) => !p.split('/').some((s) => SKIP.has(s)) && !/\.pyc$/.test(p))
    .filter((p) => {
      try {
        return fs.lstatSync(path.join(root, p)).isFile();
      } catch {
        return false;
      }
    })
    .sort();
}

export function gitInfo(root) {
  const branch = git(root, 'rev-parse', '--abbrev-ref', 'HEAD');
  if (branch == null) return null;
  const st = (git(root, 'status', '--porcelain', '-z', '-uall') || '').split('\0').filter(Boolean);
  const changed = {};
  for (let i = 0; i < st.length; i++) {
    const c = st[i].slice(0, 2);
    const p = st[i].slice(3);
    changed[p] = /\?|A/.test(c) ? 'new' : /D/.test(c) ? 'gone' : 'changed';
    if (/R|C/.test(c)) i++;
  }
  const log = (
    git(
      root,
      'log',
      '-n',
      '12',
      '--no-merges',
      '--format=%x01%h%x02%s%x02%an%x02%ad',
      '--date=short',
      '--name-only',
    ) || ''
  )
    .split('\x01')
    .filter(Boolean)
    .map((b) => {
      const [head, ...files] = b.split('\n').filter(Boolean);
      const [id, title, who, date] = head.split('\x02');
      return { id, title, who, date, files };
    });
  return { branch: branch.trim(), changed, log };
}
