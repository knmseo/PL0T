/* Your repositories on GitHub, and downloading one. */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { MOST, WAIT } from '../config.js';
import * as desk from '../server/desk.js';
import * as programs from '../shared/programs.js';
import { atMost } from '../shared/values.js';
import { NWO, ghKey, pages, text, when } from './gh.js';

/* The projects you can download, and downloading one */
export async function repos() {
  const r = await pages('user/repos?sort=pushed&affiliation=owner,collaborator,organization_member', 2);
  return r.why
    ? r
    : {
        rows: r.map((x) => ({
          repo: x.full_name,
          note: text(x.description, 140),
          private: !!x.private,
          fork: !!x.fork,
          at: when(x.pushed_at),
          ssh: false,
        })),
        into: into(),
      };
}

const into = () => {
  const last = desk.listed().find((x) => !x.gone);
  return last
    ? path.dirname(last.path)
    : ['Projects', 'Documents', 'Desktop'].map((n) => path.join(os.homedir(), n)).find(desk.isDir) ||
        os.homedir();
};
let getting = null;

export async function download({ from, to }, send) {
  from = String(from || '')
    .trim()
    .replace(/\/+$/, '');
  if (getting) return { why: 'busy' };
  const m = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:\/.*)?$/i.exec(from);
  const url = NWO.test(from)
    ? `https://github.com/${from}.git`
    : m
      ? `https://github.com/${m[1]}.git`
      : /^(https:\/\/|git@|ssh:\/\/)[^\s]+$/.test(from)
        ? from
        : null;
  if (!url) return { why: 'badurl' };
  const dir = desk.clean(to);
  const name = url
    .replace(/\.git$/, '')
    .split(/[/:]/)
    .pop();
  if (!desk.isDir(dir)) return { why: 'nofolder' };
  if (!name || /^\.+$/.test(name)) return { why: 'badurl' };
  const dest = path.join(dir, name);
  if (fs.existsSync(dest)) return { why: 'there', dest };
  const go = (extra) =>
    new Promise((done) => {
      const c = programs.start('git', [...extra, 'clone', '--progress', '--', url, dest], {
        stdio: ['ignore', 'ignore', 'pipe'],
        env: {
          GIT_TERMINAL_PROMPT: '0',
          GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND || 'ssh -o BatchMode=yes',
        },
      });
      if (!c) return done({ why: 'nogit' });
      getting = c;
      let err = '';
      let part = null;
      const tell = atMost(WAIT.download, () =>
        send({ type: 'download', download: { name, part: part[1], n: +part[2] } }),
      );
      c.stderr.setEncoding('utf8');
      c.stderr.on('data', (d) => {
        err = (err + d).slice(-MOST.errors);
        part = [...d.matchAll(/(Receiving objects|Resolving deltas|Updating files):\s+(\d+)%/g)].pop();
        if (part) tell();
      });
      c.on('error', () => done({ why: 'nogit' }));
      c.on('close', (code) =>
        done(
          code === 0
            ? { ok: true, path: dest }
            : {
                why: /could not read|Authentication failed|Permission denied|terminal prompts|not found|403/i.test(
                  err,
                )
                  ? 'noentry'
                  : /resolve host|unable to access/i.test(err)
                    ? 'network'
                    : 'failed',
                said: err.trim().slice(-1500),
              },
        ),
      );
    });
  try {
    let r = await go([]);
    if (r.why === 'noentry') {
      const k = await ghKey();
      if (k) {
        fs.rmSync(dest, { recursive: true, force: true });
        r = await go(k);
      }
    }
    return r;
  } finally {
    getting = null;
  }
}

export const stopDownload = () => programs.kill(getting);
export const downloading = () => !!getting;
