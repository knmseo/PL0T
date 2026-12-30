/* Things you attach to a message: a file, a function, a line, a value. */
import { say } from '../../shared/menu.js';
import { base, w } from '../../shared/text.js';
import { focusPane, placed, showPane } from '../../shell/pane-view.js';
import { S, bodyOf, files } from '../../shell/state.js';
import { Tiles } from '../../shell/tiles.js';
import { elsewhere } from '../../shell/windows.js';
import { plainTitle } from '../file/inside.js';
import { visible } from '../map/links.js';
import { drawLegend } from '../map/map.js';
import { T } from './state.js';
import { drawTalk } from './talk.js';

// ---------- pointing at things ----------
export const refFor = (path, fn) => {
  const x = fn != null && files.get(path)?.funcs.find((k) => k.id === fn);
  return x ? { path, fn: plainTitle(x).trim().replace(/\(.*/, '') || w('runsNow'), line: x.line } : { path };
};
const tidyRef = (r) => ({ ...r, path: r.path.replace(/\/$/, '') || '.' });

/* Goes to whichever of Chat and Inquiries you used last */
export function addRef(r) {
  r = tidyRef(r);
  const at = Tiles.has(S.tree, S.into) ? S.into : Tiles.has(S.tree, 'chat') ? 'chat' : S.into;
  const l = T.refs[at];
  if (elsewhere(at, { do: 'ref', pane: at, r })) return;
  if (!l.some((x) => x.path === r.path && x.fn === r.fn)) l.push(r);
  if (at === 'ask' && !T.post) T.writing = true;
  if (!Tiles.has(S.tree, at)) showPane(at);
  drawTalk();
  say(`${w('attachedTo')} ${w('p_' + at)}: ${r.fn ? r.fn + ', ' : ''}${base(r.path)}`);
}

export function askAbout(r) {
  if (elsewhere('ask', { do: 'askabout', r })) return;
  T.post = null;
  T.writing = true;
  if (r) T.refs.ask = [tidyRef(r)];
  focusPrompt('ask');
}

export function focusPrompt(id = Tiles.has(S.tree, S.into) ? S.into : 'chat') {
  if (elsewhere(id, { do: 'prompt', pane: id })) return;
  if (!placed.panes[id]) showPane(id);
  if (id === 'ask' && !T.post) T.writing = true;
  drawTalk();
  focusPane(id);
  bodyOf(id)
    .querySelector(
      id === 'ask' && !T.post ? '[data-keep="title"]' : id === 'ask' ? 'textarea' : '.t4 textarea',
    )
    ?.focus({ preventScroll: true });
}

/* Pointing at a step shows its files on the map */
export const hintFiles = (list, n) => {
  const want = new Set(list.filter((f) => files.has(f)).map(visible));
  for (const b of document.querySelectorAll('.blk')) b.classList.toggle('hint', want.has(b.dataset.id));
  const on = want.size ? n : 0;
  if (on !== hinted) {
    hinted = on;
    drawLegend(on);
  }
};
let hinted = 0;
