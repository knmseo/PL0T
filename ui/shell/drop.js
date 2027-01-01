/* Files that come in from outside: dropped on the window, pasted, or chosen with + File. Each goes to the box it was meant for. */
import { drawPrep } from '../prep/prep.js';
import { putFiles } from '../prep/file-boxes.js';
import { blankKey } from '../prep/boxes.js';
import { importPrep, isProject } from '../prep/share.js';
import { R, keepPrep, prepNow } from '../prep/state.js';
import { addRef, lastUsed } from '../panels/chat/refs.js';
import { T } from '../panels/chat/state.js';
import { chooseFiles, keepUploads, seeUpload } from '../shared/attach.js';
import { $ } from '../shared/dom.js';
import { P } from './state.js';
import { PREP } from './windows.js';

/* A box you are typing in. In Prep a file hangs on that box; in Dev on whatever is written next in that panel. */
const blankFor = (form) => R.blanks.find((b) => blankKey(b) === form);

/* What an element stands for. null: files can't go here */
function targetOf(el, point) {
  const form = el.closest('[data-form]')?.dataset.form;
  if (R.on) {
    if (!prepNow() || PREP?.part === 'plan') return null;
    const blank = form && blankFor(form);
    if (blank) return { blank, mark: el.closest('.pb') };
    const at = point && R.plane.pane.contains(el) ? R.plane.spotOf(point) : null;
    return { space: true, at, mark: R.plane.pane };
  }
  if (!P) return { project: true, mark: $('home').querySelector('[data-side=prep]') };
  const pane = el.closest('.pane');
  const at = /^(chat|ask)$/.test(pane?.dataset.pane) ? pane.dataset.pane : lastUsed();
  return { at, mark: $('main').querySelector(`.pane[data-pane="${at}"]`) };
}

async function takeAll(files, to) {
  if (!to || !files.length) return;
  if (to.space) return putFiles(files, to.at);
  const has = to.blank ? to.blank.refs || [] : T.refs[to.at];
  const kept = (await keepUploads(files, has)).map(({ file }) => ({ file }));
  if (!kept.length) return;
  if (!to.blank) return kept.forEach((r) => addRef(r, to.at));
  to.blank.refs = [...(to.blank.refs || []), ...kept];
  keepPrep();
  drawPrep();
}

/* Sending waits for this: Enter right after a paste must not leave without the picture */
let taking = null;
export const filesLanded = () => taking;
const take = (files, to) => (taking = Promise.all([taking, takeAll(files, to)]).catch(() => {}));

// ---------- dropping ----------
let marked = null;

function mark(el) {
  if (marked === el) return;
  marked?.classList.remove('dropat');
  marked = el || null;
  marked?.classList.add('dropat');
  document.body.classList.toggle('filesover', !!marked); // a preview would take the file for itself
}

const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');

function over(e) {
  if (!hasFiles(e)) return;
  e.preventDefault(); // without this the browser would leave PL0T and open the file
  const to = targetOf(e.target, e);
  e.dataTransfer.dropEffect = to ? 'copy' : 'none';
  mark(to?.mark);
}

function dropped(e) {
  if (!hasFiles(e)) return;
  e.preventDefault();
  mark(null);
  const files = [...e.dataTransfer.files];
  const to = targetOf(e.target, e);
  if (to?.project || (R.on && files.some(isProject)))
    return void importPrep(files.find(isProject) || files[0]);
  take(files, to);
}

// ---------- pasting ----------
/* A copied screenshot has no name worth reading */
function named(file) {
  if (!/^image\.\w+$/.test(file.name)) return file;
  const now = new Date();
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, '0'));
  return new File([file], `screenshot ${time.join('.')}.${file.name.split('.')[1]}`, { type: file.type });
}

/* Words win: a table copied from a spreadsheet brings a picture of itself along */
function pasted(e) {
  const files = [...(e.clipboardData?.files || [])];
  if (!files.length || e.clipboardData.getData('text/plain')) return;
  const el = e.target instanceof HTMLElement ? e.target : document.body;
  if (el.matches('input, textarea') && !el.closest('[data-form]')) return;
  const to = targetOf(el);
  if (!to || to.project) return;
  e.preventDefault();
  take(files.map(named), to);
}

// ---------- the buttons on a file ----------
function clicked(e) {
  const t = e.target.closest?.('[data-attach], [data-see], #prep [data-unref]');
  if (!t) return;
  e.stopPropagation();
  e.preventDefault();
  const { attach, see, kind, unref } = t.dataset;
  if (see) return seeUpload({ id: see, kind });
  if (attach != null) {
    const to = targetOf(t);
    return void chooseFiles().then((files) => take(files, to));
  }
  const blank = blankFor(t.closest('[data-form]').dataset.form);
  blank.refs.splice(+unref, 1);
  keepPrep();
  drawPrep();
}

export function listenToDrops() {
  addEventListener('dragover', over);
  addEventListener('dragleave', (e) => e.relatedTarget || mark(null));
  addEventListener('drop', dropped);
  addEventListener('paste', pasted);
  document.addEventListener('click', clicked, true);
}
