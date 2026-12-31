/* Files as boxes of their own on the open space. Only the questions you ask from one get to see it. */
import { tidyRefs } from '../agent/attach.js';
import { MOST } from '../config.js';
import { str } from '../shared/values.js';
import { id } from './prep.js';
import { letGo, placeOwn } from './space.js';

/* key: the page's own name for the box. file: as it was kept. start: how a text begins, to show on the box */
export function changeFile(preps, { prep, id: fid, drop, key, file, start, pos, region }) {
  const p = preps.get(prep);
  if (!p) return;
  if (drop) {
    p.files = p.files.filter((x) => x.id !== fid);
    letGo(p, new Set([fid]));
    for (const t of p.turns)
      if (t.on === fid) {
        delete t.on; // the questions stay, and so does what they were told
        delete t.pos; // it counted from the box
      }
    return void preps.tell(p);
  }
  const [known] = tidyRefs(preps.agent, [{ file }]);
  if (!known || p.files.length >= MOST.files) return;
  const own = /^[a-z0-9]{6,16}$/.test(key || '') && !p.files.some((x) => x.id === key);
  const made = {
    id: own ? key : id(),
    ...known,
    at: Date.now(),
    ...(start ? { start: str(start, 400) } : {}),
  };
  p.files.push(made);
  placeOwn(p, made, { pos, region });
  preps.tell(p);
}
