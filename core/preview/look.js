/* Lets Claude and Codex see your app: builds it with their changes, and hands them a picture of its window.
   They ask through a small tool (core/agent/look-tool.js), which comes here over this computer only, with a key of its own. */
import crypto from 'crypto';
import http from 'http';
import path from 'path';
import { HOST, ROOT, WAIT } from '../config.js';
import { pictureOf } from './picture.js';

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

const WENT = {
  started: 'The app was built and started.',
  again: 'The app was built and started again.',
  swapped:
    'The app was built, and the running app took the new code. Its state is still the one from before.',
  same: 'The build came out the same as before, so the app just goes on.',
  silent: 'The app was built, but the running app did not take the new code.',
  failed: 'The app was built, but the running app could not load the new code:',
};
const NO_PICTURE = {
  none: 'There is no picture: the app has no window on the screen.',
  small: 'There is no picture: the window is minimised. Ask the user to open it.',
  notAllowed:
    'There is no picture: macOS does not allow it yet. The user has to turn on Screen Recording for PL0T (or the terminal or browser that started it) in System Settings, Privacy & Security, and then restart PL0T.',
  system: 'There is no picture: this only works on Windows and Mac.',
  failed: 'There is no picture: taking it failed.',
};

const said = (app, n) => app.log.slice(-n).join('\n') || 'nothing';
const problems = (app) =>
  app.problems.length
    ? app.problems.map((x) => (x.path ? `${x.path}:${x.line}: ${x.text}` : x.text)).join('\n')
    : said(app, 40);

/* A window can take a moment to appear */
async function take(app) {
  for (const from = Date.now(); ; await wait(400)) {
    const r = await pictureOf(app.child.pid, path.join(path.dirname(app.signal), 'look.png'));
    if (r.why !== 'none' || !app.child || Date.now() - from > WAIT.window) return r;
  }
}

/** build: false only looks. seconds: how long it runs before the picture. -> { text, png } */
export async function see(app, { build, seconds }) {
  const { build: how, run } = app.state();
  if (!how && !run) return { text: 'PL0T knows no app to run in this project.' };
  if (build && !app.on && !app.set.trusted)
    return {
      text: 'The user has not started this app yet. Ask them to press Build and run in the Preview panel once; after that you can do it yourself.',
    };
  const out = [];
  if (build) {
    await app.make();
    if (app.need === 'program')
      return {
        text: 'The build worked, but PL0T did not find the program that came out. The user can type how to start it in Preview, under Something else.',
      };
    if (app.need)
      return {
        text: `This is missing on the user's computer: ${app.need}. They see in Preview how to get it.`,
      };
    if (app.broken)
      return {
        text: `The build failed.${app.child ? ' The app still runs the code from before.' : ''}\n${problems(app)}`,
      };
    const { how: went, why } = app.last || {};
    out.push(`${WENT[went] || ''}${went === 'failed' ? ` ${why}` : ''}`);
  }
  if (app.child) await wait(Math.min(20, Math.max(0.5, +seconds || 1)) * 1000);
  if (!app.child)
    return {
      text: `${out.join('\n')}\nThe app is not running${app.status === 'crashed' ? `: it crashed (${app.code})` : ''}. The last it said:\n${said(app, 40)}`.trim(),
    };
  const picture = await take(app);
  if (picture.why) out.push(NO_PICTURE[picture.why] + (picture.said ? ` ${picture.said.slice(0, 300)}` : ''));
  if (picture.flat) out.push('The whole window has one colour.');
  out.push('The last it said:\n' + said(app, 15));
  return { text: out.join('\n'), png: picture.png };
}

/** The place the tool asks at. Started when it's first needed. */
export class LookOut {
  constructor(app) {
    this.app = app;
    this.key = crypto.randomBytes(16).toString('hex');
    this.last = Promise.resolve();
  }

  /* -> how to start the tool. Only Code may build. */
  async tool(mode) {
    this.server ||= http.createServer((q, r) => this.answer(q, r));
    if (!this.server.listening)
      await new Promise((ok, no) => this.server.once('error', no).listen(0, HOST, ok));
    this.server.unref();
    const at = `http://${HOST}:${this.server.address().port}/${this.key}/${mode === 'code' ? 'build' : 'look'}`;
    return {
      command: process.execPath,
      args: [path.join(ROOT, 'core', 'agent', 'look-tool.js')],
      env: { PL0T_LOOK: at },
    };
  }

  answer(req, res) {
    const url = new URL(req.url, 'http://x');
    const [, key, how] = url.pathname.split('/');
    if (key !== this.key || req.headers.origin || req.method !== 'POST') return void res.writeHead(403).end();
    /* One after the other: two builds at once would get in each other's way */
    this.last = this.last
      .then(() => see(this.app, { build: how === 'build', seconds: url.searchParams.get('seconds') }))
      .catch((e) => ({ text: `PL0T could not look: ${e.message}` }))
      .then(({ text, png }) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ text, png: png?.toString('base64') }));
      });
  }

  close() {
    this.server?.close();
    this.server?.closeAllConnections?.();
  }
}
