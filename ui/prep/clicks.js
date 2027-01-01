/* What the buttons in Prep do, and its keys. */
import { nextItem } from '../shared/typing.js';
import { agentOptions } from '../panels/chat/state.js';
import { talkKey } from '../panels/chat/talk-keys.js';
import { prepAsk } from './ask.js';
import { boxMenu, foldBox, markIdea, rowMenu } from './box-menu.js';
import { blankKey, typed } from './boxes.js';
import { planFrom, planOfRegion } from './make.js';
import { askMany, copyMany, pickNone, planFromMany } from './many.js';
import { newFiles } from './file-boxes.js';
import { goBox } from './find.js';
import { boxOf, pickedHere, toggleAllBoxes, toggleBox, toggleIdea } from './ideas.js';
import { newMemo } from './memos.js';
import { NOTEKIND } from './notes.js';
import { areaMenu } from './place.js';
import { findStep, stepCount } from './plan.js';
import { drawPrep } from './prep.js';
import { exportPrep } from './share.js';
import { dropBlank, regionNotes, seePlan, seeTurn } from './space.js';
import { R, keepPrep, nameOfTurn, newPrep, planNow, planTitle, prepDo, prepNow } from './state.js';
import { $, esc } from '../shared/dom.js';
import { openMenu, say } from '../shared/menu.js';
import { askFor, sure } from '../shared/parts.js';
import { SOLO } from '../shared/store.js';
import { ago, num, w } from '../shared/text.js';
import { comboOf } from '../shell/commands.js';
import { showFinder } from '../shell/finder.js';
import { HEAR } from '../shell/window-talk.js';
import { PREP, elsewhere, popPrep, post, prepWhat } from '../shell/windows.js';
export const prepEdit = (change) => {
  const p = prepNow();
  const x = planNow(p);
  const plan = structuredClone(x.plan);
  if (change(plan) === false) return;
  x.plan = plan;
  prepDo('edit', { prep: p.id, of: x.id, plan });
  drawPrep();
};

/* The menu behind a plan's name: every plan of this project, and what you can do with this one */
function plansMenu(t, p) {
  const b = t.getBoundingClientRect();
  const now = planNow(p);
  const pick = (x) => [
    '',
    () => {
      Object.assign(R, { plan: x.id, v: null, edit: null });
      keepPrep();
      drawPrep();
    },
    '',
    `${x === now ? '&gt;' : '&nbsp;'} ${esc(planTitle(p, x))} <small>${num(stepCount(x.plan), 'stepsN')}</small>`,
  ];
  openMenu(b.left, b.bottom + 4, [
    ...p.plans.map(pick),
    null,
    [
      'pl_rename',
      async () => {
        const v = await askFor(w('pl_rename'), [{ value: planTitle(p, now) }], w('r_save'));
        if (v) prepDo('renamePlan', { prep: p.id, of: now.id, name: v[0] });
      },
    ],
    ['pl_ask', () => prepAsk('', now.id)],
    [
      'pl_drop',
      async () => {
        if (await sure(`${planTitle(p, now)}: ${w('pl_dropSure')}`, w('g_drop')))
          prepDo('dropPlan', { prep: p.id, of: now.id });
      },
    ],
  ]);
}

const boxAt = (t) => t.closest('[data-box]').dataset.box;

/* What the buttons in Prep do, by the word in data-r. p: the project, pl: the open space, t: the button */
const BUTTONS = {
  newask: ({ pl }) => pl.ask(),
  newfile: () => newFiles(),
  newmemo: () => newMemo(pickedHere()),
  planhere: ({ pl }) => (pl.zone ? planOfRegion(pl.zone) : planFrom(pickedHere())),
  regionplan: ({ d }) => planOfRegion(d.id),
  plans: ({ t, p }) => plansMenu(t, p),
  seeplan: ({ d }) => seePlan(d.id),
  find: () => showFinder(),
  mark: ({ d }) => markIdea(d.id, d.as),
  idea: ({ d }) => toggleIdea(d.id),
  toidea: ({ d }) => goBox(d.id),
  askidea: ({ pl, d }) => pl.ask({ from: boxOf(prepNow(), d.id), part: d.id }),
  ideamenu: ({ t, d }) => {
    const b = t.getBoundingClientRect();
    rowMenu(d.id, b.left, b.bottom + 4);
  },
  shut: ({ t }) => toggleBox(boxAt(t)),
  shutall: () => toggleAllBoxes(),
  unfold: ({ t }) => foldBox(boxAt(t)),
  askmany: () => askMany(),
  planmany: () => planFromMany(),
  copymany: () => copyMany(),
  nomany: () => pickNone(),
  zin: ({ pl, what }) => pl.zoom(what === 'zin' ? 1.25 : 0.8),
  fit: ({ pl }) => pl.fit(),
  tidy: ({ pl }) => pl.tidy(),
  newregion: ({ pl }) => pl.sketch(),
  regionnotes: ({ d }) => regionNotes(d.id),
  regionmenu: ({ t, pl, d }) => {
    const b = t.getBoundingClientRect();
    pl.chooseArea(d.id);
    return areaMenu(d.id, b.left, b.bottom + 4);
  },
  toregion: ({ what, d }) => {
    const see = { do: 'prepbox', id: what === 'toline' ? 'q' + d.id : d.id };
    return elsewhere(PREP?.part === 'plan' ? 'main' : prepWhat('space'), see) ? undefined : HEAR.prepbox(see);
  },
  notekind: ({ t, p, d }) => {
    const b = t.getBoundingClientRect();
    return openMenu(
      b.left,
      b.bottom + 4,
      Object.entries(NOTEKIND).map(([k, v]) => [v, () => prepDo('note', { prep: p.id, id: d.id, kind: k })]),
    );
  },
  goturn: ({ d }) => seeTurn(d.id),
  showspace: () => elsewhere(prepWhat('space'), { do: 'prepask' }),
  boxmenu: ({ t, pl }) => {
    const b = t.getBoundingClientRect();
    const id = t.closest('[data-box]').dataset.box;
    pl.choose(id);
    return boxMenu(id, b.left, b.bottom + 4);
  },
  lines: ({ t, p, pl }) => {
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
  },
  popout: ({ d }) => popPrep(d.id),
  comeback: () => close(),
  showplan: () => elsewhere(prepWhat('plan'), { do: 'prepsee', tab: R.tab }),
  step: ({ d }) => {
    R.more.has(d.id) ? R.more.delete(d.id) : R.more.add(d.id);
    if (R.edit?.id === d.id) R.edit = null;
    drawPrep();
  },
  edit: ({ d }) => {
    R.edit = { id: d.id };
    drawPrep();
    $('prepPlan').querySelector('.gform input')?.focus();
  },
  noedit: () => {
    R.edit = null;
    document.activeElement.blur();
    drawPrep();
  },
  cut: ({ d }) =>
    prepEdit((x) => {
      const [a, i] = findStep(x, d.id);
      a.steps.splice(i, 1);
    }),
  up: ({ d, what }) =>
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
    }),
  addstep: async ({ d }) => {
    const v = await askFor(
      w('r_newstep'),
      [{ label: w('r_title') }, { label: w('r_detail'), tall: true, free: true }],
      w('r_add'),
    );
    if (v?.[0].trim())
      prepEdit((x) => {
        x.parts.find((y) => y.id === d.id).steps.push({ title: v[0], detail: v[1], check: '', files: [] });
      });
  },
  addpart: async () => {
    const v = await askFor(w('r_newpart'), [{ label: w('r_title') }], w('r_add'));
    if (v?.[0].trim())
      prepEdit((x) => {
        x.parts.push({ title: v[0], steps: [] });
      });
  },
  about: ({ p, d }) => {
    const x = planNow(p);
    const [a, i] = findStep(x.plan, d.id);
    prepAsk(`${w('r_aboutText')} "${a.steps[i].title}": `, x.id);
  },
  version: ({ d }) => {
    R.v = R.v === +d.v ? null : +d.v;
    drawPrep();
  },
  see: ({ what, d }) => {
    const m = { do: 'prepsee', tab: what === 'see' ? 'log' : 'notes', plan: d.id, v: +d.v || 0 };
    if (!elsewhere(prepWhat('plan'), m)) HEAR.prepsee(m);
  },
  back: async ({ d, p }) => {
    if (await sure(`${w('r_backSure')} ${d.v}?`, w('r_back'))) {
      R.tab = 'plan';
      prepDo('back', { prep: p.id, of: planNow(p).id, v: +d.v });
    }
  },
  dropnote: ({ p, d }) => prepDo('note', { prep: p.id, id: d.id, drop: true }),
  again: ({ p, d }) => {
    prepDo('again', { prep: p.id, turn: d.id, options: agentOptions() }).then((x) => {
      if (x.trouble) say(w('pf_' + x.trouble), 6000);
    });
  },
  new: () => newPrep(),
  menu: ({ t, p }) => {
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
      ['sh_export', () => exportPrep(p)],
      [
        'r_drop',
        async () => {
          if (await sure(w('r_dropSure'), w('g_drop'))) prepDo('drop', { prep: p.id });
        },
      ],
    ]);
  },
};
BUTTONS.zout = BUTTONS.zin;
BUTTONS.toline = BUTTONS.toregion;
BUTTONS.down = BUTTONS.up;
BUTTONS.seenotes = BUTTONS.see;

export async function prepClick(what, d, p, t) {
  const pl = R.plane;
  return BUTTONS[what]?.({ pl, what, d, t, p });
}

/* In a field of Prep: a note or a region's name, or a prompt */
function prepTyping(e, c, done) {
  const pane = R.plane?.pane;
  if (e.target.dataset.keep?.startsWith('memo:')) {
    if (c === 'Enter' && !e.isComposing && nextItem(e.target)) return done();
    if (c !== 'Escape') return;
    e.target.blur();
    pane?.focus({ preventScroll: true });
    return done();
  }
  if (e.target.dataset.note || e.target.dataset.region) {
    if (c !== 'Escape' && (c !== 'Enter' || e.isComposing)) return;
    e.target.blur();
    if (c === 'Escape') pane?.focus({ preventScroll: true });
    return done();
  }
  if (talkKey(e) || c !== 'Escape') return;
  const b = R.blanks.find((x) => blankKey(x) === e.target.dataset.keep);
  if (b && !typed(b)) dropBlank(b);
  else {
    e.target.blur();
    if (b) pane.focus({ preventScroll: true });
  }
  done();
}

/* Commands that do something of their own in Prep, by their id */
const PREP_KEYS = {
  popout() {
    if (SOLO) close();
    else popPrep($('prepPlan').contains(document.activeElement) ? 'plan' : 'space');
  },
  stop() {
    const l = prepNow().turns.filter((x) => x.running);
    const t = l.find((x) => x.id === R.at?.slice(1)) || l.at(-1);
    if (t) prepDo('stop', { id: t.id });
  },
  focusLeft() {
    const plan = $('prepPlan');
    (plan.querySelector('.bpbox:not([hidden]) .bpview') || plan.querySelector('.scroll')).focus({
      preventScroll: true,
    });
  },
  focusRight: () => R.plane?.pane.focus({ preventScroll: true }),
  prompt() {
    const pl = R.plane;
    if (pl?.zone) return pl.ask();
    const from = pl?.pick && pl.source(pl.pick);
    if (from) pl.ask({ from });
    else prepAsk('');
  },
};
const ALWAYS = new Set(['settings', 'projects', 'more', 'less']);

/* A key for the blueprint, or for the space */
function prepPanelKey(e, c, hot) {
  const combo = comboOf(e);
  const mine = !hot || /^Mod\+Key[AZ]$/.test(combo);
  const button = e.target.matches('button,a') && /Enter|Space/.test(c);
  if (!mine || button) return;
  const bp = R.tab === 'blue' && $('prepPlan').querySelector('.bpbox')?.bp;
  if (bp && bp.host.contains(document.activeElement) && bp.key1(e, combo)) return;
  if (prepNow() && !$('prepPlan').contains(document.activeElement)) R.plane?.press(e, combo);
}

export function prepKey(e, cmd, typing, hot) {
  const c = e.code;
  const id = cmd?.id;
  const done = () => e.preventDefault();
  if (id === 'find' || comboOf(e) === 'Mod+KeyF') {
    done();
    showFinder();
  } else if (id === 'popout' || (SOLO && id === 'close')) {
    done();
    PREP_KEYS.popout();
  } else if (SOLO && id === 'projects') {
    done();
    post({ to: 'main', do: 'run', id });
    opener?.focus();
  } else if (typing && !hot) prepTyping(e, c, done);
  else if (ALWAYS.has(id)) {
    done();
    cmd.run();
  } else if (prepNow() && Object.hasOwn(PREP_KEYS, id || '')) {
    done();
    PREP_KEYS[id]();
  } else if (!typing) prepPanelKey(e, c, hot);
}
