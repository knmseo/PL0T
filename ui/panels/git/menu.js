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

const s = () => G.s;
const remote = () => s().remotes.length > 0;
const done = () => w('g_done');
const mark = (name) => `<span class="ok">${esc(name)}</span>`;
const mergeLine = (name) => [
  '',
  () => gitDo('merge', { name }, done()),
  '',
  `${w('g_mergeInto')} ${mark(s().head)}`,
];
/* Does it only after you said yes */
const afterYes = (text, yes, go) => async () => {
  if (await sure(text, w(yes))) go();
};

/* What each menu shows: [word, what it does (null: greyed out)], and null for a line between */
const MENUS = {
  top() {
    const { files, upstream, tracked, oid, doing } = s();
    return [
      ...(upstream && tracked
        ? [
            ['g_sync', () => gitDo('sync', {}, w('g_pushed'))],
            ['g_pullRebase', () => gitDo('pull', { rebase: true }, w('g_pulled'))],
            ['g_force', forcePush],
            null,
          ]
        : []),
      ['g_all2', files.length ? () => gitDo('stage', { all: true }) : null],
      ['g_none2', files.some((f) => f.staged) ? () => gitDo('unstage', { all: true }) : null],
      [
        'g_dropAll',
        files.some((f) => f.work)
          ? afterYes(w('g_dropSure'), 'g_discard', () => gitDo('discard', { all: true }))
          : null,
      ],
      null,
      ['g_newBranch', () => newBranch()],
      ['g_stash', files.length ? GIT.stash : null],
      ['g_uncommit', oid && !doing ? uncommit : null],
      ['g_setWho', GIT.who],
      ...(remote() ? [['g_addRemote', GIT.addRemote]] : []),
    ];
  },
  head(name) {
    const b = s().heads.find((x) => x.name === name);
    if (!b) return [];
    const me = name === s().head && !s().detached;
    const other = [
      mergeLine(name),
      ['', () => gitDo('rebase', { name }, done()), '', `${mark(s().head)} ${w('g_rebaseOnto')}`],
    ];
    const mine = remote() ? [[b.up && !b.gone ? 'g_push' : 'g_publish', GIT.push]] : [];
    return [
      ...(me ? mine : other),
      ['g_newFrom', () => newBranch(name)],
      [
        'g_rename',
        async () => {
          const v = await askFor(w('g_rename'), [{ value: name }], w('g_rename'));
          if (v && v[0] !== name) gitDo('rename', { name, to: v[0] });
        },
      ],
      ...(me ? [] : [['g_drop', () => dropBranch(b)]]),
    ];
  },
  away: (name) => [
    mergeLine(name),
    ['g_newFrom', () => newBranch(name)],
    [
      'g_drop',
      afterYes(`${name}: ${w('g_farSure')}`, 'g_drop', () =>
        gitDo('dropRemoteBranch', { name }, w('g_dropped')),
      ),
    ],
  ],
  tag: (name) => [
    ...(remote() ? [['g_pushTag', () => gitDo('pushTag', { name }, w('g_pushed'))]] : []),
    ['g_newFrom', () => newBranch(s().tags.find((x) => x.name === name).hash)],
    [
      'g_drop',
      afterYes(`${name}: ${w('g_tagSure')}`, 'g_drop', () => gitDo('dropTag', { name }, w('g_dropped'))),
    ],
  ],
  stash(name) {
    const x = s().stashes.find((y) => y.ref === name);
    if (!x) return [];
    return [
      ['g_apply', () => gitDo('unstash', { ...x, keep: true }, done())],
      [
        'g_drop',
        async () => {
          const y = await gitDo('dropStash', x);
          if (!y.ok) return;
          G.lost = y.stash;
          drawGit();
        },
      ],
    ];
  },
  remote: (name) => [
    [
      'g_drop',
      afterYes(`${name}: ${w('g_remoteSure')}`, 'g_drop', () =>
        gitDo('dropRemote', { name }, w('g_dropped')),
      ),
    ],
  ],
  file(name) {
    const f = s().files.find((x) => x.path === name);
    const m = inMap(name);
    return [
      ...(m
        ? [
            ['open', () => openFile(m)],
            ['attach', () => addRef({ path: m })],
            ['askAbout', () => askAbout({ path: m })],
          ]
        : []),
      ['g_fileHistory', () => fileHistory(name)],
      ...(f && !f.conflict ? [null, ...changeLines(f)] : []),
    ];
  },
  commit(name) {
    const head = name === s().oid;
    return [
      ['g_copyHash', () => copyText(name)],
      null,
      ['g_newHere', () => newBranch(name)],
      [
        'g_tagHere',
        async () => {
          const v = await askFor(w('g_tagHere'), [{ hint: 'v1.0' }], w('g_create'));
          if (v) gitDo('tag', { name: v[0], hash: name }, done());
        },
      ],
      [
        'g_checkout',
        head ? null : afterYes(w('g_detachSure'), 'g_checkout', () => gitDo('switch', { hash: name })),
      ],
      null,
      ['g_cherry', head ? null : () => gitDo('cherry', { hash: name }, done())],
      ['g_revert', () => gitDo('revert', { hash: name }, done())],
      ...(head
        ? [['g_uncommit', uncommit]]
        : [
            [
              'g_resetKeep',
              afterYes(`${s().head}: ${w('g_resetSure')}`, 'g_move', () =>
                gitDo('reset', { hash: name }, done()),
              ),
            ],
            [
              'g_resetHard',
              afterYes(`${s().head}: ${w('g_hardSure')}`, 'g_move', () =>
                gitDo('reset', { hash: name, hard: true }, done()),
              ),
            ],
          ]),
    ];
  },
  hub: () => hubMenu(),
};

const changeLines = (f) => [
  [f.work ? 'g_stage' : 'g_unstage', () => gitDo(f.work ? 'stage' : 'unstage', { paths: both(f) })],
  ...(f.work ? [['g_discard', () => gitDo('discard', { paths: [f.path] })]] : []),
  ...(f.work === '?' ? [['g_ignore', () => gitDo('ignore', { path: f.path })]] : []),
];

/* A branch with commits that are nowhere else is only dropped after asking */
async function dropBranch({ name, hash }) {
  const gone = `${w('g_dropped')}: ${name} (${hash})`;
  const x = await gitDo('dropBranch', { name });
  if (x.ok) return say(gone, 5000);
  if (x.why !== 'unmerged') return;
  G.err = null;
  drawGit();
  if (await sure(`${name}: ${w('g_unmergedSure')}`, w('g_drop')))
    gitDo('dropBranch', { name, force: true }, gone);
}

export function gitMenu(kind, name, el) {
  const r = el.getBoundingClientRect();
  const items = Object.hasOwn(MENUS, kind) ? MENUS[kind](name) : [];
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
