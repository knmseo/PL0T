/* Which files are folded, changed or linked, and how much the map starts with. */
import { nameWindow } from '../../shell/notice.js';
import { say } from '../../shared/menu.js';
import { SOLO, store } from '../../shared/store.js';
import { dirOf, w } from '../../shared/text.js';
import { drawAll } from '../../shell/bars.js';
import { here } from '../../shell/home.js';
import { frameMap, placePanes } from '../../shell/pane-view.js';
import { startPanes, syncPanes } from '../../shell/panes.js';
import { P, S, doc, files, setFiles, setProject, setTree, tree } from '../../shell/state.js';
import { applyLook, lookPref } from '../../shell/themes.js';
import { PANE } from '../../shell/windows.js';
import { resetTalk } from '../chat/state.js';
import { buildTree, quietFolders } from './layout.js';
import { inside } from './map.js';

export let spots = new Map();

export let shutFolders;
export let map;
export let out;
export let into;
export let callers;
export let defaultClosed;

/* How much to show: 0 minimal, 1 relaxed, 2 dense. The map starts with that many files at most; you can open any folder. */
export const level = () => lookPref().dense;
const FOLD = [0, 40, 84];

export function setLevel(n) {
  n = Math.max(0, Math.min(2, n));
  const now = lookPref();
  const was = now.dense;
  store.set('look', { ...now, dense: n });
  applyLook();
  if (P && n !== was) {
    defaultClosed = quietFolders(tree, P.links, FOLD[n]);
    shutFolders = new Set(defaultClosed);
    spots.clear();
    keepClosed();
    S.auto = true;
    resetTalk();
    placePanes();
    drawAll();
    frameMap();
  }
  say(`${w('y_dense')}: ${w('y_d' + n)}`);
}

// ---------- project ----------
const listIn = (map, k) => map.get(k) || map.set(k, []).get(k);

/* Who uses whom, and who calls which function, looked up from both sides */
function indexLinks() {
  out = new Map();
  into = new Map();
  callers = new Map();
  for (const l of P.links) {
    listIn(out, l.from).push(l);
    listIn(into, l.to).push(l);
  }
  for (const f of P.files)
    for (const [id, flow] of [[null, f.load], ...f.funcs.map((x) => [x.id, x.flow])])
      for (const i of flow)
        if (i.to?.[1] != null)
          listIn(callers, `${i.to[0] || f.path}#${i.to[1]}`).push({ file: f.path, fn: id, line: i.l });
}

/* The first look at a project: folders closed as they were left, or the quiet ones */
function firstLook() {
  defaultClosed = quietFolders(tree, P.links, FOLD[level()]);
  const kept = store.get('closed:' + here());
  shutFolders = new Set(kept || defaultClosed);
  spots = new Map(kept ? Object.entries(store.get('spots:' + here())) : []);
  startPanes();
}

/* Files that are gone aren't open or picked any more */
function letGoOfGone() {
  if (S.pick && !S.pick.endsWith('/') && !files.has(S.pick)) S.pick = null;
  S.docs = S.docs.filter((d) => files.has(d.path));
  if (!doc()) S.act = S.docs[0]?.id ?? null;
}

export function take(project) {
  const first = !P;
  const before = files;
  setProject(project);
  setFiles(new Map(P.files.map((f) => [f.path, f])));
  indexLinks();
  setTree(buildTree(P.files));
  if (first) firstLook();
  else for (const f of P.files) if (before.get(f.path)?.text !== f.text) S.fresh.add(f.path);
  letGoOfGone();
  if (!first) syncPanes();
  if (SOLO && /^(f1|code)$/.test(PANE) && !S.docs.length) return close();
  if (S.litName === 'changed') S.lit = changedSet().set;
  nameWindow(P.name);
  drawAll();
  if (first) frameMap();
}

export const changedSet = () => {
  const now = new Set([...Object.keys(P.git?.changed || {}), ...S.fresh].filter((p) => files.has(p)));
  return now.size
    ? { set: now, why: 'notYet' }
    : { set: new Set((P.git?.log?.[0]?.files || []).filter((p) => files.has(p))), why: 'inCommit' };
};

// ---------- map ----------
export const visible = (p) => {
  let d = p;
  while (d) {
    d = dirOf(d);
    if (shutFolders.has(d)) {
      let top = d;
      for (let u = dirOf(d); u; u = dirOf(u)) if (shutFolders.has(u)) top = u;
      return top + '/';
    }
  }
  return p;
};

export function near(id) {
  // everything one step away from a file or folder
  const uses = new Map();
  const used = new Map();
  const add = (m, k, l) => (m.get(k) || m.set(k, []).get(k)).push(l);
  if (id.endsWith('/')) {
    for (const l of P.links) {
      const a = inside(id, l.from);
      const b = inside(id, l.to);
      if (a && !b) add(uses, l.to, l);
      if (b && !a) add(used, l.from, l);
    }
  } else {
    for (const l of out.get(id) || []) add(uses, l.to, l);
    for (const l of into.get(id) || []) add(used, l.from, l);
  }
  return { uses, used };
}

export const keepClosed = () => store.set('closed:' + here(), [...shutFolders]);
export const keepSpots = () => store.set('spots:' + here(), Object.fromEntries(spots)); // where things are on the map, so they are still there next time

export function setShutFolders(value) {
  shutFolders = value;
}

export function setSpots(value) {
  spots = value;
}

export function setMap(value) {
  map = value;
}
