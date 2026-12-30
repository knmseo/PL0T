/* Memos: notes on the open space that are only yours. No agent ever reads them. Nothing that builds a message may use this file or p.memos; test/unit/prep.js checks that. */
import { MOST } from '../config.js';
import { str } from '../shared/values.js';
import { id } from './prep.js';
import { placeMemo } from './space.js';

/* key: the page's own name for a new one, so it stays the same box while you type. up: the box it hangs on */
export function changeMemo(preps, { prep, id: mid, text, drop, key, up, pos, region }) {
  const p = preps.get(prep);
  if (!p) return;
  const m = p.memos.find((x) => x.id === mid);
  if (drop) p.memos = p.memos.filter((x) => x !== m);
  else if (m) m.text = str(text, MOST.message);
  else {
    if (p.memos.length >= MOST.memos) return;
    const own = /^[a-z0-9]{6,16}$/.test(key || '') && !p.memos.some((x) => x.id === key);
    const made = {
      id: own ? key : id(),
      text: str(text, MOST.message),
      at: Date.now(),
      ...(/^[qai][\w.]{4,40}$/.test(up || '') ? { up } : {}),
    };
    p.memos.push(made);
    placeMemo(p, made.id, { pos, region });
  }
  preps.tell(p);
}
