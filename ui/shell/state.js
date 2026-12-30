/* What is open right now: the project, its files, and what you are looking at. Everything on screen is drawn from this. */
import { plainTitle } from '../panels/file/inside.js';
import { store } from '../shared/store.js';

export const FIXED = ['map', 'blueprint', 'info', 'chat', 'ask', 'preview', 'design', 'git', 'diff', 'code']; // plus one pane per open file (f1, f2 …) and one per pinned code (c1, c2 …)

export let P;
export let files = new Map();

export let tree;

/* mode: what the next chat message does, plan or code. into: where attached things go, chat or ask. */
export const S = {
  pick: null,
  only: null,
  lit: null,
  litName: '',
  docs: [],
  act: null,
  codeOf: null,
  pins: new Set(),
  lines: store.get('lines'),
  view: { x: 0, y: 0, z: 1 },
  fresh: new Set(),
  auto: true,
  focus: 'map',
  full: null,
  mode: 'plan',
  into: 'chat',
  tree: null,
  off: new Set(),
  was: {},
};
/* Every open file is a "doc": what it shows, what is unfolded, where you came from. S.open, S.fn and so on mean the active one. */
export const doc = () => S.docs.find((d) => d.id === S.act) || null;
for (const [k, f, none] of [
  ['open', 'path', null],
  ['fn', 'fn', null],
  ['mark', 'mark', null],
  ['shown', 'shown', new Set()],
  ['q', 'q', ''],
  ['back', 'back', []],
])
  Object.defineProperty(S, k, {
    get: () => {
      const d = doc();
      return d ? d[f] : none;
    },
    set: (v) => {
      const d = doc();
      if (d) d[f] = v;
    },
  });
export const asDoc = (d, f) => {
  const was = S.act;
  S.act = d.id;
  try {
    return f();
  } finally {
    S.act = was;
  }
};
export const bodyOf = (id) => document.querySelector(`.pane[data-pane="${id}"]>.body`);
export const docOf = (id) => S.docs.find((d) => d.id === 'f' + id.slice(1)) || null; // for f1 and c1

export const refOf = (path, x) => '@' + path + (x ? ` (${plainTitle(x).trim()}, ${'line ' + x.line})` : '');

export function setProject(value) {
  P = value;
}

export function setFiles(value) {
  files = value;
}

export function setTree(value) {
  tree = value;
}
