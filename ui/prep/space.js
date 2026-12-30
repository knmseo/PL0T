/* The open space of Prep: what happens when you ask, move, link or draw a region on it. The space itself is in ui/space. */
import { T } from '../panels/chat/state.js';
import { copyOut, turnText } from '../shared/copy.js';
import { $, esc } from '../shared/dom.js';
import { hideMenu, openMenu, say } from '../shared/menu.js';
import { put, sure } from '../shared/parts.js';
import { SOLO, bus, store } from '../shared/store.js';
import { num, w } from '../shared/text.js';
import { smallLogo } from '../shell/home.js';
import { HEAR } from '../shell/window-talk.js';
import { OUT, PREP, elsewhere, prepWhat } from '../shell/windows.js';
import { Plane } from '../space/plane.js';
import { blankKey, newKey, prepAreas, prepBoxes, typed } from './boxes.js';
import { drawPrep } from './prep.js';
import { R, keepPrep, nameOfTurn, prepDo, prepNow } from './state.js';

function spaceTools(p) {
  const on = p.turns.filter((t) => !t.from);
  const out1 = !bus
    ? ''
    : SOLO
      ? `<button class="x2" data-r="comeback" aria-label="${w('w_back')}" title="${w('w_back')}">&lt;-</button>`
      : OUT.has(prepWhat('plan'))
        ? ''
        : `<button class="x2" data-r="popout" data-id="space" aria-label="${w('w_out')}" title="${w('w_out')}">-&gt;</button>`;
  return `${OUT.has(prepWhat('plan')) ? `<button data-r="showplan" title="${w('w_elsewhere')}">${w('plan1')} -&gt;</button>` : ''}<button data-r="newask" class="hi">+ ${w('r_newask')}</button><button data-r="newregion" aria-pressed="${!!R.plane?.sketching}" title="${w('rg_why')}">+ ${w('rg_one')}</button><button data-r="zout" aria-label="${w('c_zoomOut')}" title="${w('c_zoomOut')}">-</button><button data-r="zin" aria-label="${w('c_zoomIn')}" title="${w('c_zoomIn')}">+</button><button data-r="fit">${w('fit')}</button>${on.length > 1 ? `<button data-r="lines">${w('r_lines')} ${on.length} v</button>` : ''}${p.turns.some((t) => t.apos || (t.from && t.pos)) || p.regions.length > 1 ? `<button data-r="tidy" title="${w('r_tidyWhy')}">${w('tidy')}</button>` : ''}<span class="gap"></span>${out1}`;
}

/* What the space tells us */
const prepSpace = () => ({
  put,
  words: {
    get more() {
      return w('r_all');
    },
    get less() {
      return w('r_less');
    },
    get ask() {
      return w('r_about');
    },
  },
  wheel: () => store.get('wheel'),
  kept: (k) => store.get('prepat:' + k),
  keep: (x) => {
    if (R.plane?.key) store.set('prepat:' + R.plane.key, x);
  },
  pick: (id) => {
    R.at = id;
  },
  ask({ from, at, words, area, soft }) {
    const up = from ? from.slice(1) : null;
    const same = !words && up && R.blanks.find((b) => b.from === up && !b.words && !b.sent);
    if (same) return focusBlank(same); // you were already typing beside this answer
    const b = { id: newKey(), from: up, at, ...(words ? { words } : {}), ...(area ? { region: area } : {}) };
    R.blanks = [...R.blanks.filter(typed), b];
    drawPrep();
    focusBlank(b, soft);
  },
  leave(id) {
    if (!$('menu').hidden) {
      hideMenu();
      return true;
    }
    const l = R.blanks.filter((b) => typed(b) || 'q' + b.id === id);
    if (l.length === R.blanks.length) return false;
    R.blanks = l;
    drawPrep();
    return true;
  },
  moved({ spots = {}, into = {}, areas = {} }, quiet) {
    const p = prepNow();
    const mine = {};
    const to = {};
    const regions = {};
    const blank = (k) => R.blanks.find((x) => 'q' + x.id === k);
    const turn = (k) => p.turns.find((x) => x.id === k.slice(1));
    for (const [k, a] of Object.entries(areas)) {
      let x = p.regions.find((y) => y.id === k);
      if (!a) {
        p.regions = p.regions.filter((y) => y !== x);
        regions[k] = null;
        continue;
      }
      if (!x)
        p.regions.push(
          (x = { id: k, name: a.name || `${w('rg_one')} ${p.regions.length + 1}`, pos: null, size: [0, 0] }),
        );
      if ('at' in a) x.pos = a.at;
      if (a.size) x.size = a.size;
      regions[k] = { ...('at' in a ? { pos: a.at } : {}), ...(a.size ? { size: a.size } : {}), name: x.name };
    }
    for (const [k, v] of Object.entries(into)) {
      const b = blank(k);
      const t = !b && turn(k);
      if (b || t) {
        if (v) (b || t).region = v;
        else delete (b || t).region;
      }
      if (t) to[t.id] = v;
    }
    for (const [k, v] of Object.entries(spots)) {
      const b = blank(k);
      const t = !b && turn(k);
      if (b) {
        if (v) b.at = v;
      } else if (t) {
        mine[k] = v;
        const what = k[0] === 'a' ? 'apos' : 'pos';
        if (v) t[what] = v;
        else delete t[what];
      }
    }
    if ([mine, to, regions].some((x) => Object.keys(x).length))
      prepDo('place', { prep: p.id, spots: mine, into: to, regions });
    if (!quiet) {
      keepPrep();
      drawPrep();
    }
  },
  /* A line from an answer to a box of another line: from there on, that line knows this answer */
  link(from, to) {
    const p = prepNow();
    const b = R.blanks.find((x) => 'q' + x.id === to);
    if (b) {
      b.links = [...new Set([...(b.links || []), from])];
      keepPrep();
      drawPrep();
      focusBlank(b);
    } else prepDo('link', { prep: p.id, from: from.slice(1), to: to.slice(1) });
    say(w('rg_linked'), 3500);
  },
  area(id) {
    if (R.region === id) return;
    R.region = id;
    if (R.tab === 'notes') {
      drawPrep();
      if (id) $('prepPlan').querySelector(`[data-rgsec="${id}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  },
  sketch(on) {
    drawPrep();
    if (on) say(w('rg_draw'), 4000);
  },
  newArea(pick, rect) {
    const id = newKey();
    const pl = R.plane;
    if (rect) pl.addArea(id, rect);
    else if (pick && pl.zoneOf(pick)) return pl.chooseArea(pl.zoneOf(pick));
    else pl.areaAround(id, pick);
    pl.chooseArea(id);
    const f = $('prep').querySelector(`.pah [data-region="${id}"]`);
    f?.focus({ preventScroll: true });
    f?.select();
  },
  async dropArea(id) {
    const x = prepNow().regions.find((y) => y.id === id);
    if (x && (await sure(`${w('rg_dropSure')} ${x.name}`, w('remove')))) {
      R.region = null;
      R.plane.dropArea(id);
    }
  },
  areaMenu(id, x, y) {
    const pl = R.plane;
    openMenu(x, y, [
      ['rg_ask', () => pl.ask({ area: id }), 'N'],
      ['rg_know', () => regionNotes(id)],
      [
        'rg_rename',
        () => {
          const f = $('prep').querySelector(`.pah [data-region="${id}"]`);
          f?.focus({ preventScroll: true });
          f?.select();
        },
      ],
      null,
      ['rg_drop', () => pl.on.dropArea(id), 'Del'],
    ]);
  },
  async drop(id) {
    const b = R.blanks.find((x) => 'q' + x.id === id);
    const p = prepNow();
    if (b) {
      if (typed(b) && !(await sure(w('r_dropBlank'), w('remove')))) return;
      return dropBlank(b);
    }
    const t = p.turns.find((x) => x.id === id.slice(1));
    if (!t) return;
    const all = new Set([t.id]);
    for (let n = 0; n !== all.size;) {
      n = all.size;
      for (const x of p.turns) if (all.has(x.from)) all.add(x.id);
    }
    if (
      await sure(
        all.size > 1 ? `${w('r_cutMany')} ${num(all.size - 1, 'r_after')}` : w('r_cutOne'),
        w('remove'),
      )
    ) {
      prepDo('cut', { prep: p.id, turn: t.id });
      R.plane.pane.focus({ preventScroll: true });
    }
  },
  menu(id, x, y) {
    const p = prepNow();
    const t = p.turns.find((k) => k.id === id.slice(1));
    const pl = R.plane;
    const from = pl.source(id);
    const root = pl.rootOf(id);
    const zone = pl.zoneOf(id);
    const links = p.links.filter((l) => l.to === t?.id);
    const long = pl.el.get(id)?.matches('.cut,.open');
    if (!t) return openMenu(x, y, [['remove', () => pl.on.drop(id), 'Del']]);
    openMenu(x, y, [
      ['r_beside', from ? () => pl.ask({ from }) : null, 'Enter'],
      ...(long ? [[pl.open.has(id) ? 'r_less' : 'r_all', () => pl.more(id), 'Space']] : []),
      ['r_copy', () => copyOut(id[0] === 'a' ? turnText(t) : t.text)],
      ...((id[0] === 'a' ? t.apos : t.from && t.pos)
        ? [['r_usual', () => pl.remember({ spots: { [id]: null } })]]
        : []),
      zone
        ? ['rg_out', () => pl.shift(root, 0, 0, false, null)]
        : ['rg_around', () => pl.on.newArea(root), 'G'],
      ...links.map((l) => [
        '',
        () => prepDo('link', { prep: p.id, from: l.from, to: l.to, off: true }),
        '',
        `${w('rg_unlink')} ${esc(nameOfTurn(p.turns.find((k) => k.id === l.from)))}`,
      ]),
      null,
      ['remove', () => pl.on.drop(id), 'Del'],
    ]);
  },
});
export const regionNotes = (id) => {
  R.region = id;
  const m = { do: 'prepsee', tab: 'notes', region: id };
  if (!elsewhere(prepWhat('plan'), m)) HEAR.prepsee(m);
};
export const focusBlank = (b, soft) => {
  R.plane.lay();
  const f = $('prep').querySelector(`[data-keep="${blankKey(b)}"]`);
  f?.focus({ preventScroll: true });
  const go = () => {
    if (R.blanks.includes(b)) R.plane.show('q' + b.id, 60);
  };
  soft ? setTimeout(go, 320) : go();
};
export const dropBlank = (b) => {
  R.blanks = R.blanks.filter((x) => x !== b);
  delete T.draft[blankKey(b)];
  keepPrep();
  drawPrep();
  R.plane?.pane.focus({ preventScroll: true });
};

export const focusSpace = () => {
  const b = R.blanks.findLast((x) => !x.sent);
  if (b && $('prep').querySelector(`[data-keep="${blankKey(b)}"]`)) focusBlank(b);
  else R.plane?.pane.focus({ preventScroll: true });
};

export function drawSpace(el, p) {
  R.blanks = R.blanks.filter(
    (b) => !p.turns.some((t) => t.id === b.id) && (!b.from || p.turns.some((t) => t.id === b.from)),
  );
  const [box, none, tools] = el.children;
  if (!R.plane || R.plane.host !== box) R.plane = new Plane(box, prepSpace());
  put(
    none,
    p.turns.length
      ? ''
      : `<div class="blank">${smallLogo()}<p class="hi">${w('r_blank')}</p><ul class="how">${[1, 2, 3, 4].map((k) => `<li>${w('r_how' + k)}</li>`).join('')}</ul></div>`,
  );
  put(tools, spaceTools(p));
  const last = [...p.turns].sort((a, b) => b.at - a.at)[0];
  R.plane.draw(prepBoxes(p), { key: p.id, areas: prepAreas(p), start: last && 'q' + last.id });
  if (R.next && R.plane.box.has(R.next)) {
    const id = R.next;
    R.next = null;
    R.plane.choose(id);
    R.plane.show('q' + id.slice(1), 320);
  }
}

export const addTo = (p) => {
  const x = p.regions.find((y) => y.id === R.region);
  return x ? `${w('rg_addto')} ${x.name}` : w('r_addnote');
};

export function seeTurn(id) {
  if (PREP?.part === 'plan') return void elsewhere('main', { do: 'prepturn', id });
  if (!SOLO && elsewhere(prepWhat('space'), { do: 'prepturn', id })) return;
  R.plane?.choose('a' + id);
  R.plane?.show('a' + id);
}
