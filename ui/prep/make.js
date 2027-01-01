/* Making a plan in Prep: from a line up to here, from an idea, from what you picked, or from a whole region. The plan belongs to where it was made. */
import { prepSay } from './ask.js';
import { partsOf } from './boxes.js';
import { spotBeside } from './ideas.js';
import { R, prepNow } from './state.js';
import { say } from '../shared/menu.js';
import { w } from '../shared/text.js';

/* id: an answer or an idea. Everything asked from the new answer knows the plan; other branches don't. */
export function planFrom(id) {
  const from = id?.[0] === 'i' ? id : R.plane.source(id || '');
  const { kind, turn, idea } = partsOf(from);
  if (!from || kind === 'f') return say(w('pl_pick'), 5000);
  return prepSay(prepNow(), w(kind === 'i' ? 'pl_sayIdea' : 'pl_sayLine'), {
    from: turn,
    ...(idea ? { idea } : {}),
    make: 'line',
    pos: spotBeside(from),
  });
}

/* A new line in the region, which knows what every line there noted. The plan is the region's. */
export function planOfRegion(id) {
  const pl = R.plane;
  return prepSay(prepNow(), w('pl_sayRegion'), {
    region: id,
    make: 'region',
    pos: pl.freeSpot(null, null, id),
  });
}

/* Asks something from a box right away */
export function sayFrom(id, text) {
  const { turn, idea } = partsOf(id);
  return prepSay(prepNow(), text, {
    from: turn,
    ...(idea ? { idea } : {}),
    pos: spotBeside(id),
  });
}
