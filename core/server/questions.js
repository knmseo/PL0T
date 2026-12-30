/* Everything the page can ask about: GET /api/<name>. Nothing here changes anything. app is what core/server.js holds; q reads what stands behind the ? */
import { accounts, installed } from '../agent/accounts.js';
import { repos } from '../git/download.js';
import { readProject } from '../project/project.js';
import * as desk from './desk.js';

/* These work without a project */
const ALWAYS = {
  home: (app) => ({ open: app.now?.dir || null, list: desk.listed(), has: installed() }),
  browse: (app, q) => desk.browse(q('path')),
  prep: ({ prep }) => prep.all(),
  repos: () => repos(),
  accounts: (app) => accounts(app.now?.dir || process.cwd()),
};

/* These are about the project that is open */
const PROJECT = {
  project: ({ dir }) => readProject(dir),
  talk: ({ agent }) => agent.data,
  preview: ({ preview }) => preview.open(),
  design: ({ design }) => design.open(),
  git: ({ git }) => git.state(),
  'git/log': ({ git }, q) =>
    git.log({
      all: q('all') === '1',
      q: (q('q') || '').slice(0, 200),
      file: q('file') || '',
      n: q('n') || '',
    }),
  'git/diff': ({ git }, q) => git.diff(q('file') || ''),
  'git/show': ({ git }, q) => git.show(q('hash') || ''),
  'hub/state': ({ hub }, q) => hub.state(q('v') === 'again'),
};
for (const name of ['prs', 'issues', 'pr', 'issue', 'draft', 'people'])
  PROJECT[`hub/${name}`] = ({ hub }, q) => hub[name](q('v') || '');

/** What to run for a name: a function, 'closed' when it needs a project and none is open, or nothing when there is no such question. */
export function questionFor(app, name) {
  if (Object.hasOwn(ALWAYS, name)) return (q) => ALWAYS[name](app, q);
  if (!Object.hasOwn(PROJECT, name)) return null;
  return app.now ? (q) => PROJECT[name](app.now, q) : 'closed';
}
