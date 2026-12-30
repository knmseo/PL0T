/* The menus in Git: a file, a commit, a branch, a stash. */
import { esc } from '../../shared/dom.js';
import { openMenu, say } from '../../shared/menu.js';
import { askFor, sure } from '../../shared/parts.js';
import { w } from '../../shared/text.js';
import { addRef, askAbout } from '../chat/refs.js';
import { openFile } from '../file/files.js';
import { hubMenu } from '../github/actions.js';
import { GIT, fileHistory, forcePush, newBranch, uncommit } from './actions.js';
import { drawGit } from './git.js';
import { G, gitDo, inMap } from './state.js';

export function gitMenu(kind, name, el) {
  const s = G.s;
  const items = [];
  const add = (t, fn) => items.push([t, fn]);
  const r = el.getBoundingClientRect();
  const far = (n) => sure(`${n}: ${w('g_farSure')}`, w('g_drop'));
  if (kind === 'top') {
    const on = s.remotes.length;
    if (s.upstream && s.tracked) {
      add('g_sync', () => gitDo('sync', {}, w('g_pushed')));
      add('g_pullRebase', () => gitDo('pull', { rebase: true }, w('g_pulled')));
      add('g_force', forcePush);
      items.push(null);
    }
    add('g_all2', s.files.length ? () => gitDo('stage', { all: true }) : null);
    add('g_none2', s.files.some((f) => f.staged) ? () => gitDo('unstage', { all: true }) : null);
    add(
      'g_dropAll',
      s.files.some((f) => f.work)
        ? async () => {
            if (await sure(w('g_dropSure'), w('g_discard'))) gitDo('discard', { all: true });
          }
        : null,
    );
    items.push(null);
    add('g_newBranch', () => newBranch());
    add('g_stash', s.files.length ? GIT.stash : null);
    add('g_uncommit', s.oid && !s.doing ? uncommit : null);
    add('g_setWho', GIT.who);
    if (on) add('g_addRemote', GIT.addRemote);
  }
  if (kind === 'head') {
    const b = s.heads.find((x) => x.name === name);
    const me = name === s.head && !s.detached;
    if (!b) return;
    if (!me) {
      items.push([
        '',
        () => gitDo('merge', { name }, w('g_done')),
        '',
        `${w('g_mergeInto')} <span class="ok">${esc(s.head)}</span>`,
      ]);
      items.push([
        '',
        () => gitDo('rebase', { name }, w('g_done')),
        '',
        `<span class="ok">${esc(s.head)}</span> ${w('g_rebaseOnto')}`,
      ]);
    } else if (s.remotes.length) add(b.up && !b.gone ? 'g_push' : 'g_publish', GIT.push);
    add('g_newFrom', () => newBranch(name));
    add('g_rename', async () => {
      const v = await askFor(w('g_rename'), [{ value: name }], w('g_rename'));
      if (v && v[0] !== name) gitDo('rename', { name, to: v[0] });
    });
    if (!me)
      add('g_drop', async () => {
        const x = await gitDo('dropBranch', { name });
        if (x.why === 'unmerged') {
          G.err = null;
          drawGit();
          if (await sure(`${name}: ${w('g_unmergedSure')}`, w('g_drop')))
            gitDo('dropBranch', { name, force: true }, `${w('g_dropped')}: ${name} (${b.hash})`);
        } else if (x.ok) say(`${w('g_dropped')}: ${name} (${b.hash})`, 5000);
      });
  }
  if (kind === 'away') {
    items.push([
      '',
      () => gitDo('merge', { name }, w('g_done')),
      '',
      `${w('g_mergeInto')} <span class="ok">${esc(s.head)}</span>`,
    ]);
    add('g_newFrom', () => newBranch(name));
    add('g_drop', async () => {
      if (await far(name)) gitDo('dropRemoteBranch', { name }, w('g_dropped'));
    });
  }
  if (kind === 'tag') {
    const t = s.tags.find((x) => x.name === name);
    if (s.remotes.length) add('g_pushTag', () => gitDo('pushTag', { name }, w('g_pushed')));
    add('g_newFrom', () => newBranch(t.hash));
    add('g_drop', async () => {
      if (await sure(`${name}: ${w('g_tagSure')}`, w('g_drop'))) gitDo('dropTag', { name }, w('g_dropped'));
    });
  }
  if (kind === 'stash') {
    const x = s.stashes.find((y) => y.ref === name);
    if (!x) return;
    add('g_apply', () => gitDo('unstash', { ...x, keep: true }, w('g_done')));
    add('g_drop', async () => {
      const y = await gitDo('dropStash', x);
      if (y.ok) {
        G.lost = y.stash;
        drawGit();
      }
    });
  }
  if (kind === 'remote')
    add('g_drop', async () => {
      if (await sure(`${name}: ${w('g_remoteSure')}`, w('g_drop')))
        gitDo('dropRemote', { name }, w('g_dropped'));
    });
  if (kind === 'file') {
    const f = s.files.find((x) => x.path === name);
    const m = inMap(name);
    if (m) {
      add('open', () => openFile(m));
      add('attach', () => addRef({ path: m }));
      add('askAbout', () => askAbout({ path: m }));
    }
    add('g_fileHistory', () => fileHistory(name));
    if (f && !f.conflict) {
      items.push(null);
      add(f.work ? 'g_stage' : 'g_unstage', () => gitDo(f.work ? 'stage' : 'unstage', { paths: both(f) }));
      if (f.work) add('g_discard', () => gitDo('discard', { paths: [name] }));
      if (f.work === '?') add('g_ignore', () => gitDo('ignore', { path: name }));
    }
  }
  if (kind === 'commit') {
    const head = name === s.oid;
    add('g_copyHash', () => copyText(name));
    items.push(null);
    add('g_newHere', () => newBranch(name));
    add('g_tagHere', async () => {
      const v = await askFor(w('g_tagHere'), [{ hint: 'v1.0' }], w('g_create'));
      if (v) gitDo('tag', { name: v[0], hash: name }, w('g_done'));
    });
    add(
      'g_checkout',
      head
        ? null
        : async () => {
            if (await sure(w('g_detachSure'), w('g_checkout'))) gitDo('switch', { hash: name });
          },
    );
    items.push(null);
    add('g_cherry', head ? null : () => gitDo('cherry', { hash: name }, w('g_done')));
    add('g_revert', () => gitDo('revert', { hash: name }, w('g_done')));
    if (head) add('g_uncommit', uncommit);
    else {
      add('g_resetKeep', async () => {
        if (await sure(`${s.head}: ${w('g_resetSure')}`, w('g_move')))
          gitDo('reset', { hash: name }, w('g_done'));
      });
      add('g_resetHard', async () => {
        if (await sure(`${s.head}: ${w('g_hardSure')}`, w('g_move')))
          gitDo('reset', { hash: name, hard: true }, w('g_done'));
      });
    }
  }
  if (kind === 'hub') hubMenu(add, items);
  if (items.length) openMenu(r.left, r.bottom + 4, items);
}

export const both = (f) => (f.from ? [f.path, f.from] : [f.path]);

export async function copyText(t) {
  try {
    await navigator.clipboard.writeText(t);
    say(w('copied') + ': ' + t.slice(0, 12));
  } catch {
    say(w('copyFail') + t, 6000);
  }
}
