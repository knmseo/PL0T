/* Everything the page can ask to be done, by name: POST /api/do/<name>. app is what core/server.js holds; b is what the page sent. */
import { signIn } from '../agent/accounts.js';
import { download, stopDownload } from '../git/download.js';
import { openOut } from '../shared/programs.js';
import * as desk from './desk.js';
import * as news from './update.js';

/* An answer takes minutes. The page only waits to hear whether it started; the rest comes as news. */
const soon = (go) => Promise.race([go, new Promise((ok) => setTimeout(() => ok({ started: true }), 60))]);

const PREP = {
  make: ({ prep }, b) => prep.make(b),
  rename: ({ prep }, b) => prep.rename(b),
  drop: ({ prep }, b) => prep.drop(b),
  say: ({ prep }, b) => soon(prep.say(b)),
  again: ({ prep }, b) => soon(prep.again(b)),
  place: ({ prep }, b) => prep.place(b),
  link: ({ prep }, b) => prep.link(b),
  cut: ({ prep }, b) => prep.cut(b),
  stop: ({ prep }, b) => prep.stop(b),
  edit: ({ prep }, b) => prep.edit(b),
  lines: ({ prep }, b) => prep.lines(b),
  back: ({ prep }, b) => prep.back(b),
  note: ({ prep }, b) => prep.note(b),
  mark: ({ prep }, b) => prep.mark(b),
  memo: ({ prep }, b) => prep.memo(b),
  file: ({ prep }, b) => prep.fileBox(b),
  know: ({ prep }, b) => prep.know(b),
  renamePlan: ({ prep }, b) => prep.renamePlan(b),
  dropPlan: ({ prep }, b) => prep.dropPlan(b),
  take: ({ prep, now }, b) => {
    const x = prep.get(b.prep);
    return x && now ? now.agent.take(x, b) : { empty: true };
  },
};

/* These work without a project */
const ALWAYS = {
  prep: (app, b) => (Object.hasOwn(PREP, b.do) ? PREP[b.do](app, b) : { why: 'unknown' }),
  notes: () => news.notes(),
  make: (app, b) => desk.make(b),
  download: (app, b) => download(b, app.send),
  stopDownload: () => stopDownload(),
  open: (app, b) => app.open(b),
  close: (app) => app.close(),
  forget: (app, b) => {
    desk.forget(String(b.path));
    return { list: desk.listed() };
  },
  pref: (app, b) => desk.setPref(b.k, b.v),
  bye: (app, b) => app.pages.leave(String(b.me)),
  onlyMe: (app, b) => {
    app.pages.only(String(b.me));
    app.send({ type: 'moved', to: String(b.me) });
  },
  link: (app, b) => ({ ok: openOut(b.url) }),
  version: () => news.version(),
  check: () => news.check(),
  update: (app) => app.update(),
  signin: (app, b) => ({ started: signIn(b.who, app.send) }),
};

/* These are about the project that is open */
const PROJECT = {
  preview: ({ preview }, b) => preview.act(b),
  draw: ({ agent }, b) => soon(agent.draw(b)),
  use: ({ agent }, b) => agent.use(b),
  design: ({ design }, b) =>
    ['rename', 'see', 'drop'].includes(b.do) ? design[b.do](b) : { why: 'unknown' },
  say: ({ agent }, b) => soon(agent.say(b)),
  build: ({ agent }, b) => soon(agent.build(b)),
  stop: ({ agent }, b) => agent.stop(b.id),
  plan: ({ agent }, b) => agent.setPlan(b.chat, b.plan || {}),
  lines: ({ agent }, b) => agent.lines(b),
  undo: ({ agent }, b) => agent.undoTurn(b.chat, b.turn),
  dropChat: ({ agent }, b) => agent.dropChat(b.chat),
  post: ({ agent }, b) => agent.post(b),
  reply: ({ agent }, b) => agent.reply(b),
  mark: ({ agent }, b) => agent.mark(b),
  retry: ({ agent }, b) => agent.retry(b),
  dropPost: ({ agent }, b) => agent.dropPost(b.post),
  git: ({ git }, b) => git.act(b),
  hub: ({ hub }, b) => hub.act(b),
};

/** What to run for a name: a function, 'closed' when it needs a project and none is open, or nothing when there is no such action. */
export function actionFor(app, name) {
  if (Object.hasOwn(ALWAYS, name)) return (b) => ALWAYS[name](app, b);
  if (!Object.hasOwn(PROJECT, name)) return null;
  return app.now ? (b) => PROJECT[name](app.now, b) : 'closed';
}
