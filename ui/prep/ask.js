/* Asking in Prep: sending a question, answering one, and putting words in a box. */
import { T, agentOptions } from '../panels/chat/state.js';
import { blankKey, newKey, typed } from './boxes.js';
import { drawPrep } from './prep.js';
import { focusBlank } from './space.js';
import { R, keepPrep, prepDo, prepOfTurn } from './state.js';
import { cannotOpen, wordsFor } from '../shared/attach.js';
import { $ } from '../shared/dom.js';
import { say } from '../shared/menu.js';
import { tall } from '../shared/parts.js';
import { SOLO } from '../shared/store.js';
import { w } from '../shared/text.js';
import { PREP, elsewhere, prepWhat } from '../shell/windows.js';

// ---------- saying something ----------
/* what: { from, idea, words, about, refs, on, pos, key, reply, plan, make, region }: see core/prep/answers.js. True when it's on its way. */
export async function prepSay(p, text, what = {}) {
  text = wordsFor(text, what.refs);
  if (!p || !text || cannotOpen(what.refs)) return false;
  if (what.from && p.turns.find((t) => t.id === what.from)?.running) {
    say(w('busy'));
    return false;
  }
  const key = what.key || newKey();
  if (R.id === p.id) R.next = 'a' + key;
  const r = await prepDo('say', { prep: p.id, ...what, key, text, options: agentOptions() });
  const ok = !!(r.started || r.turn || r.gone);
  if (r.trouble) say(w('pf_' + r.trouble), 6000);
  else if (r.busy) say(w('busy'));
  if (!ok && R.next === 'a' + key) R.next = null;
  return ok;
}

/* Picked answers go on from the answer that asked */
export const prepReply = (id, text) => {
  const p = prepOfTurn(id);
  return prepSay(p, text, {
    from: id,
    reply: true,
    ...(R.id === p?.id && R.plane?.box.has('a' + id) ? { pos: R.plane.freeSpot('a' + id) } : {}),
  });
};

/* The box to put words in: the one you're typing in, or a new one. With a plan it starts a line that knows that plan. */
function boxFor(plan) {
  const mine = (x) => !x.sent && (!plan || (!x.from && x.plan === plan));
  const b = R.blanks.findLast(mine);
  if (b) return b;
  if (!plan) {
    R.plane?.ask();
    return R.blanks.findLast(mine);
  }
  const made = { id: newKey(), from: null, plan, at: R.plane.freeSpot() };
  R.blanks = [...R.blanks.filter(typed), made];
  drawPrep();
  return made;
}

/* Puts words in a box, in whichever window the space is */
export function prepAsk(text, plan) {
  if (PREP?.part === 'plan') return void elsewhere('main', { do: 'prepask', text, plan });
  if (!SOLO && elsewhere(prepWhat('space'), { do: 'prepask', text, plan })) return;
  const b = boxFor(plan);
  const k = b && blankKey(b);
  const f = b && $('prep').querySelector(`[data-keep="${k}"]`);
  if (!f) return;
  if (text) {
    f.value = T.draft[k] = [typed(b).trim(), text].filter(Boolean).join('\n');
    tall(f);
    keepPrep();
  }
  focusBlank(b);
  f.setSelectionRange(f.value.length, f.value.length);
}
