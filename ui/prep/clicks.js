/* What the buttons in Prep do, and its keys. */
import { T, agentOptions } from '../panels/chat/state.js';
import { talkKey } from '../panels/chat/talk.js';
import { $, esc } from '../shared/dom.js';
import { openMenu, say } from '../shared/menu.js';
import { askFor, sure, tall } from '../shared/parts.js';
import { SOLO } from '../shared/store.js';
import { ago, w } from '../shared/text.js';
import { comboOf } from '../shell/commands.js';
import { HEAR } from '../shell/window-talk.js';
import { PREP, elsewhere, popPrep, post, prepWhat } from '../shell/windows.js';
import { blankKey, newKey, typed } from './boxes.js';
import { NOTEKIND, findStep } from './plan.js';
import { drawPrep } from './prep.js';
import { dropBlank, focusBlank, regionNotes, seeTurn } from './space.js';
import { R, keepPrep, nameOfTurn, newPrep, prepDo, prepNow, prepOfTurn } from './state.js';

// ---------- saying something ----------
/* what: { from, words, pos, key, reply }. True when it's on its way. */
export async function prepSay(p, text, what = {}) {
  text = text.trim();
  if (!p || !text) return false;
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
export const prepEdit = (change) => {
  const p = prepNow();
  const plan = structuredClone(p.plan);
  if (change(plan) === false) return;
  p.plan = plan;
  prepDo('edit', { prep: p.id, plan });
  drawPrep();
};

/* Puts words in the box you're typing in, or in a new one, in whichever window the space is */
export function prepAsk(text) {
  if (PREP?.part === 'plan') return void elsewhere('main', { do: 'prepask', text });
  if (!SOLO && elsewhere(prepWhat('space'), { do: 'prepask', text })) return;
  if (!R.blanks.some((x) => !x.sent)) R.plane?.ask();
  const b = R.blanks.findLast((x) => !x.sent);
  const k = b && blankKey(b);
  const f = b && $('prep').querySelector(`[data-keep="${k}"]`);
  if (!f) return;
  if (text) {
    f.value = T.draft[k] = [typed(b), text].filter(Boolean).join('\n');
    tall(f);
    keepPrep();
  }
  focusBlank(b);
  f.setSelectionRange(f.value.length, f.value.length);
}

export async function prepClick(what, d, p, t) {
  const pl = R.plane;
  if (what === 'newask') return pl.ask();
  if (what === 'zin' || what === 'zout') return pl.zoom(what === 'zin' ? 1.25 : 0.8);
  if (what === 'fit') return pl.fit();
  if (what === 'tidy') return pl.tidy();
  if (what === 'newregion') return pl.sketch();
  if (what === 'regionnotes') return regionNotes(d.id);
  if (what === 'regionmenu') {
    const b = t.getBoundingClientRect();
    pl.chooseArea(d.id);
    return pl.on.areaMenu(d.id, b.left, b.bottom + 4);
  }
  if (what === 'toregion' || what === 'toline') {
    const see = { do: 'prepbox', id: what === 'toline' ? 'q' + d.id : d.id };
    return elsewhere(PREP?.part === 'plan' ? 'main' : prepWhat('space'), see) ? undefined : HEAR.prepbox(see);
  }
  if (what === 'notekind') {
    const b = t.getBoundingClientRect();
    return openMenu(
      b.left,
      b.bottom + 4,
      Object.entries(NOTEKIND).map(([k, v]) => [v, () => prepDo('note', { prep: p.id, id: d.id, kind: k })]),
    );
  }
  if (what === 'goturn') return seeTurn(d.id);
  if (what === 'showspace') return elsewhere(prepWhat('space'), { do: 'prepask' });
  if (what === 'boxmenu') {
    const b = t.getBoundingClientRect();
    const id = t.closest('[data-box]').dataset.box;
    pl.choose(id);
    return pl.on.menu(id, b.left, b.bottom + 4);
  }
  if (what === 'lines') {
    const b = t.getBoundingClientRect();
    openMenu(
      b.left,
      b.top,
      [...p.turns]
        .filter((x) => !x.from)
        .sort((x, y) => y.at - x.at)
        .slice(0, 20)
        .map((x) => [
          '',
          () => {
            pl.choose('q' + x.id);
            pl.show('q' + x.id, 200);
          },
          '',
          `${x.running ? '* ' : ''}${esc(nameOfTurn(x))} <small>${ago(x.at)}</small>`,
        ]),
    );
    $('menu').style.top = Math.max(6, b.top - $('menu').offsetHeight - 4) + 'px';
    return;
  }
  if (what === 'popout') popPrep(d.id);
  else if (what === 'comeback') close();
  else if (what === 'showplan') elsewhere(prepWhat('plan'), { do: 'prepsee', tab: R.tab });
  else if (what === 'step') {
    R.more.has(d.id) ? R.more.delete(d.id) : R.more.add(d.id);
    if (R.edit?.id === d.id) R.edit = null;
    drawPrep();
  } else if (what === 'edit') {
    R.edit = { id: d.id };
    drawPrep();
    $('prepPlan').querySelector('.gform input')?.focus();
  } else if (what === 'noedit') {
    R.edit = null;
    document.activeElement.blur();
    drawPrep();
  } else if (what === 'cut')
    prepEdit((x) => {
      const [a, i] = findStep(x, d.id);
      a.steps.splice(i, 1);
    });
  else if (what === 'up' || what === 'down')
    prepEdit((x) => {
      const [a, i] = findStep(x, d.id);
      const k = x.parts.indexOf(a);
      const to = i + (what === 'up' ? -1 : 1);
      const [s] = a.steps.splice(i, 1);
      if (to >= 0 && to <= a.steps.length) a.steps.splice(to, 0, s);
      else {
        const b = x.parts[k + (what === 'up' ? -1 : 1)];
        if (!b) return false;
        what === 'up' ? b.steps.push(s) : b.steps.unshift(s);
      }
    });
  else if (what === 'addstep') {
    const v = await askFor(
      w('r_newstep'),
      [{ label: w('r_title') }, { label: w('r_detail'), tall: true, free: true }],
      w('r_add'),
    );
    if (v?.[0].trim())
      prepEdit((x) => {
        x.parts.find((y) => y.id === d.id).steps.push({ title: v[0], detail: v[1], check: '', files: [] });
      });
  } else if (what === 'addpart') {
    const v = await askFor(w('r_newpart'), [{ label: w('r_title') }], w('r_add'));
    if (v?.[0].trim())
      prepEdit((x) => {
        x.parts.push({ title: v[0], steps: [] });
      });
  } else if (what === 'about') {
    const [a, i] = findStep(p.plan, d.id);
    prepAsk(`${w('r_aboutText')} "${a.steps[i].title}": `);
  } else if (what === 'version') {
    R.v = R.v === +d.v ? null : +d.v;
    drawPrep();
  } else if (what === 'see' || what === 'seenotes') {
    const m = { do: 'prepsee', tab: what === 'see' ? 'log' : 'notes', v: +d.v || 0 };
    if (!elsewhere(prepWhat('plan'), m)) HEAR.prepsee(m);
  } else if (what === 'back') {
    if (await sure(`${w('r_backSure')} ${d.v}?`, w('r_back'))) {
      R.tab = 'plan';
      prepDo('back', { prep: p.id, v: +d.v });
    }
  } else if (what === 'dropnote') prepDo('note', { prep: p.id, id: d.id, drop: true });
  else if (what === 'again') {
    prepDo('again', { prep: p.id, turn: d.id, options: agentOptions() }).then((x) => {
      if (x.trouble) say(w('pf_' + x.trouble), 6000);
    });
  } else if (what === 'new') newPrep();
  else if (what === 'menu') {
    const b = t.getBoundingClientRect();
    openMenu(b.left, b.bottom + 4, [
      ['r_new', () => prepClick('new', {})],
      [
        'r_rename',
        async () => {
          const v = await askFor(w('r_rename'), [{ value: p.title }], w('r_save'));
          if (v) prepDo('rename', { prep: p.id, title: v[0] });
        },
      ],
      [
        'r_drop',
        async () => {
          if (await sure(w('r_dropSure'), w('g_drop'))) prepDo('drop', { prep: p.id });
        },
      ],
    ]);
  }
}

export function prepKey(e, cmd, typing, hot) {
  const done = () => {
    e.preventDefault();
    return true;
  };
  const c = e.code;
  const id = cmd?.id;
  const inPlan = $('prepPlan').contains(document.activeElement);
  const pl = R.plane;
  if (id === 'popout' || (SOLO && id === 'close')) {
    done();
    if (SOLO) close();
    else popPrep(inPlan ? 'plan' : 'space');
    return true;
  }
  if (SOLO && id === 'projects') {
    done();
    post({ to: 'main', do: 'run', id });
    opener?.focus();
    return true;
  }
  if (typing && !hot) {
    if (e.target.dataset.note || e.target.dataset.region) {
      if (c === 'Enter' && !e.isComposing) {
        e.target.blur();
        return done();
      }
      if (c === 'Escape') {
        e.target.blur();
        pl?.pane.focus({ preventScroll: true });
        return done();
      }
      return true;
    }
    if (talkKey(e)) return true;
    if (c === 'Escape') {
      const b = R.blanks.find((x) => blankKey(x) === e.target.dataset.keep);
      if (b && !typed(b)) dropBlank(b);
      else {
        e.target.blur();
        if (b) pl.pane.focus({ preventScroll: true });
      }
      return done();
    }
    return true;
  }
  if (['settings', 'projects', 'more', 'less', 'stop'].includes(id)) {
    done();
    if (id === 'stop') {
      const l = prepNow().turns.filter((x) => x.running);
      const t = l.find((x) => x.id === R.at?.slice(1)) || l.at(-1);
      if (t) prepDo('stop', { id: t.id });
    } else cmd.run();
    return true;
  }
  const bp = R.tab === 'blue' && $('prepPlan').querySelector('.bpbox')?.bp;
  const button = e.target.matches('button,a') && /Enter|Space/.test(c);
  if (
    bp &&
    bp.host.contains(document.activeElement) &&
    (!hot || comboOf(e) === 'Mod+KeyZ') &&
    !button &&
    bp.key1(e, comboOf(e))
  )
    return true;
  if (!prepNow()) return true;
  if (id === 'focusLeft') {
    done();
    (
      $('prepPlan').querySelector('.bpbox:not([hidden]) .bpview') || $('prepPlan').querySelector('.scroll')
    ).focus({ preventScroll: true });
    return true;
  }
  if (id === 'focusRight') {
    done();
    pl?.pane.focus({ preventScroll: true });
    return true;
  }
  if (id === 'prompt') {
    done();
    if (pl?.zone) return (pl.ask(), true);
    const from = pl?.pick && pl.source(pl.pick);
    if (from) pl.ask({ from });
    else prepAsk('');
    return true;
  }
  if (typing && comboOf(e) === 'Mod+KeyZ') return true;
  if (pl && !inPlan && !button && (!hot || comboOf(e) === 'Mod+KeyZ')) pl.press(e, comboOf(e));
  return true;
}
