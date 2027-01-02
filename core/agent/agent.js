/* Runs Claude Code (claude.js) or Codex (codex.js) in the background, one mode at a time:
   plan  reads and proposes steps     design  draws a screen as a mockup, read-only (preview/design.js)     code  edits files
   ask  answers inquiries, read-only     prep  thinks a project through (core/prep)
   This file holds the conversations and who is working. What it does with them is next to it: chat.js, building.js, inquiries.js and plan-store.js.
   Everything is kept on this computer, in the .pl0t folder of your home folder. */
import path from 'path';
import { WAIT } from '../config.js';
import { dataDir } from '../server/desk.js';
import { readJson, writeJson } from '../shared/disk.js';
import * as programs from '../shared/programs.js';
import { id } from '../shared/values.js';
import { readyToSend } from './attach.js';
import { buildPlan, dropChat, editPlan, setPlan, takePlan, undoTurn } from './building.js';
import { drawScreen, say, useScreen } from './chat.js';
import * as claude from './claude.js';
import * as codex from './codex.js';
import { dropPost, markComment, post, reply, retry } from './inquiries.js';
import { keepPlan, keepPlans, readPlans, recheckPlans } from './plan-store.js';
import { split } from './reply.js';
import { SYSTEM } from './rules.js';
import { result } from './run-agent.js';

/* Claude and Codex each remember only their own part of a conversation. When you switch, the other one is told what it missed. */
export const engineOf = (o) => (o?.engine === 'codex' ? 'codex' : 'claude');

export class Agent {
  constructor(root, send) {
    this.root = root;
    this.send = send;
    this.live = new Map(); // the program behind each answer that is being made
    this.halted = new Set(); // stopped before there was a program
    this.sent = new Map();
    this.kept = new Map();
    this.look = null; // how it sees your app, set by the server for code projects
    this.design = null; // set by the server for code projects
    this.dir = dataDir(root);
    this.file = path.join(this.dir, 'talk.json');
    const kept = readJson(this.file);
    this.data = Array.isArray(kept?.chats) && Array.isArray(kept.posts) ? kept : { chats: [], posts: [] };
    for (const c of this.data.chats) delete c.building;
    for (const t of this.data.chats.flatMap((c) => c.turns))
      if (t.running) {
        t.running = false;
        t.error = 'stopped';
      }
    for (const c of this.data.posts.flatMap((p) => p.comments))
      if (c.running) {
        c.running = false;
        c.error = 'stopped';
      }
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), WAIT.save);
  }

  keepPlans() {
    return keepPlans(this);
  }

  readPlans(quiet) {
    return readPlans(this, quiet);
  }

  keep(c) {
    return keepPlan(this, c);
  }

  recheck() {
    return recheckPlans(this);
  }

  flush() {
    clearTimeout(this.timer);
    writeJson(this.file, this.data);
  }

  tell(type, thing) {
    if (type === 'chat') keepPlan(this, thing);
    this.send({ type, [type]: thing });
    this.save();
  }

  plain(text) {
    return split(text).text;
  }

  /* Something is being answered, drawn or built. One thing at a time: they work in the same files. */
  get busy() {
    return this.data.chats.some((c) => c.building || c.turns.some((t) => t.running));
  }

  /* One run. files: what you added that this conversation hasn't seen. on(): small updates while it works. Resolves with what came out. */
  async run(key, mode, prompt, { session, fork, allow = [], options = {}, files = [] }, on) {
    const me = engineOf(options);
    const { words, media } = await readyToSend(this, files, me === 'codex');
    if (this.halted.delete(key)) return { ...result(), error: 'stopped' };
    const engine = me === 'codex' ? codex : claude;
    const whole = words ? `${words}\n\n${prompt}` : prompt;
    const look = this.look ? await this.look(mode) : null;
    if (this.halted.delete(key)) return { ...result(), error: 'stopped' };
    const more = { session, fork, allow, options, media, look };
    return engine.run(this, key, mode, whole, more, on, SYSTEM[mode]);
  }

  /* Stops one answer. Just after you sent something there is no program yet: the project is still being saved for undo. Then it won't start. */
  stop(key, running = this.isRunning(key)) {
    const chat = this.data.chats.find((x) => x.turns.some((t) => t.id === key));
    if (chat) delete chat.building;
    const child = this.live.get(key);
    if (child) {
      child.stoppedByUser = true;
      programs.kill(child);
    } else if (running) this.halted.add(key);
  }

  isRunning(key) {
    const answers = [
      ...this.data.chats.flatMap((c) => c.turns),
      ...this.data.posts.flatMap((p) => p.comments),
    ];
    return answers.some((x) => x.id === key && x.running);
  }

  stopAll() {
    for (const k of this.live.keys()) this.stop(k);
  }

  // ---------- plan and code share one conversation, so building remembers the plan ----------
  chat(cid) {
    let c = this.data.chats.find((x) => x.id === cid);
    if (!c) {
      c = { id: id(), title: '', at: Date.now(), session: null, plan: null, turns: [] };
      this.data.chats.unshift(c);
    }
    return c;
  }

  say(options, step) {
    return say(this, options, step);
  }

  draw(options) {
    return drawScreen(this, options);
  }

  use(options) {
    return useScreen(this, options);
  }

  build(options) {
    return buildPlan(this, options);
  }

  setPlan(cid, plan) {
    return setPlan(this, cid, plan);
  }

  lines(options) {
    return editPlan(this, options);
  }

  take(prep, more) {
    return takePlan(this, prep, more);
  }

  undoTurn(cid, tid) {
    return undoTurn(this, cid, tid);
  }

  dropChat(cid) {
    return dropChat(this, cid);
  }

  post(options) {
    return post(this, options);
  }

  reply(options) {
    return reply(this, options);
  }

  mark(options) {
    return markComment(this, options);
  }

  retry(options) {
    return retry(this, options);
  }

  dropPost(pid) {
    return dropPost(this, pid);
  }
}
