/* A project in Prep as one file: saving it, and opening one that came from another computer. What is in it: core/prep/share.js. */
import { prepTitle, loadPreps, openPrep } from './state.js';
import { chooseFiles } from '../shared/attach.js';
import { say } from '../shared/menu.js';
import { askFor, sure } from '../shared/parts.js';
import { num, w } from '../shared/text.js';

const ENDING = '.pl0t';
export const isProject = (file) => file.name.toLowerCase().endsWith(ENDING);

/* Windows and Mac both take this as a name */
const fileName = (title) =>
  (title
    .replace(/[\\/:*?"<>|\0-\x1f\s]+/g, ' ')
    .trim()
    .slice(0, 80)
    .replace(/[. ]+$/, '') || 'project') + ENDING;

function save(blob, name) {
  const link = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob),
    download: name,
  });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** Memos are yours alone, so they only go along when you say so */
export async function exportPrep(p) {
  if (p.turns.some((t) => t.running)) return say(w('sh_busy'), 5000);
  const memos = p.memos.filter((m) => !m.blank).length;
  const answer = memos
    ? await askFor(w('sh_what'), [{ check: true, label: `${w('sh_memos')} (${num(memos, 'sh_memosN')})` }], w('sh_export'))
    : await sure(w('sh_what'), w('sh_export')); // prettier-ignore
  if (!answer) return;
  const want = `&prep=${p.id}${memos && answer[0] ? '&memos=1' : ''}`;
  const r = await fetch(`api/export${location.search}${want}`).catch(() => null);
  if (!r?.ok) return say(w('sh_failed'), 6000);
  if (r.headers.get('content-type').startsWith('application/json'))
    return say(w('sh_' + ((await r.json()).why || 'failed')), 6000);
  const name = fileName(prepTitle(p));
  save(await r.blob(), name);
  say(`${name}: ${w('sh_saved')}`, 7000);
}

export async function importPrep(file) {
  if (!file) return;
  if (!isProject(file)) return say(w('sh_kind'), 7000);
  const r = await fetch(`api/import${location.search}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file,
  })
    .then((x) => (x.ok ? x.json() : {}))
    .catch(() => ({}));
  if (!r.prep) return say(w('sh_' + (r.why || 'failed')), 7000);
  await loadPreps();
  openPrep(r.prep);
}

export const chooseProject = async () =>
  importPrep((await chooseFiles({ accept: ENDING, multiple: false }))[0]);
