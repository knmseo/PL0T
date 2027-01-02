/* One open project: its agent, its git, its preview and its folder watcher. */
import path from 'path';
import { Agent } from '../agent/agent.js';
import { sweepUploads } from '../agent/attach.js';
import { WAIT } from '../config.js';
import { Git } from '../git/git.js';
import { Hub } from '../git/github.js';
import { Design } from '../preview/design.js';
import { Preview } from '../preview/preview.js';
import { SKIP } from '../project/files.js';
import { whenQuiet } from '../shared/values.js';
import { watch } from './watch.js';

/* One open project: its agent, its git and its folder watcher */
export function openProject(dir, send) {
  const agent = new Agent(dir, send);
  const git = new Git(dir, agent, send);
  const hub = new Hub(git, send);
  agent.hold = () => git.touching;
  agent.keepPlans();
  sweepUploads(agent, agent.data);
  const preview = new Preview(dir, agent.dir, send);
  agent.look = (mode) => preview.tool(mode);
  preview.coding = () =>
    agent.data.chats.some((c) => c.building || c.turns.some((t) => t.running && t.mode === 'code'));
  const design = (agent.design = new Design(dir, agent.dir, send, () => preview.html().web));
  let unwatch = () => {};
  const poke = whenQuiet(WAIT.files, () => {
    send({ type: 'files' });
    agent.recheck();
  });
  const pokePlans = whenQuiet(WAIT.plans, () => agent.readPlans());
  const pokeGit = whenQuiet(WAIT.git, () => send({ type: 'git' }));
  try {
    unwatch = watch(dir, new Set([...SKIP].filter((x) => x !== '.pl0t')), (name) => {
      const p = name.split(path.sep);
      if (!name || p[0] === '.pl0t') pokePlans();
      if (p[0] === '.pl0t') return pokeGit();
      preview.touched(name);
      if (
        p[0] === '.git' &&
        /^(refs|packed-refs|FETCH_HEAD|MERGE_HEAD|CHERRY_PICK_HEAD|REVERT_HEAD|rebase-merge|rebase-apply)$/.test(
          p[1] || '',
        )
      )
        pokeGit();
      if (p[0] === '.git' ? /^(HEAD|index)$/.test(p[1] || '') : !p.some((s) => SKIP.has(s))) poke();
    });
  } catch {
    /* the map still works, without live updates */
  }
  return {
    dir,
    agent,
    git,
    hub,
    preview,
    design,
    close: () => {
      for (const timer of [poke, pokePlans, pokeGit]) timer.stop();
      unwatch();
      agent.stopAll();
      agent.flush();
      preview.close();
      design.close();
    },
  };
}
