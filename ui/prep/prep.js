/* Prep: think a project through before building it. These projects are apart from the ones in Dev, which can import a finished plan. The plan stays on the left, drawn like a git history: its parts and steps,
   every version it went through, and the notes. On the right is an open space (ui/space) where you ask: a question is a box, its answer a box under it, and from any answer you can go on in as many directions as you like.
   Lines in one region know each other's notes (core/prep/regions.js). */
import { drawPrepBlue } from '../panels/blueprint/show.js';
import { dropAnswers, pickText, sendAnswers, turnOf2 } from '../panels/chat/questions.js';
import { T } from '../panels/chat/state.js';
import { drawTalk } from '../panels/chat/talk.js';
import { cpBtn } from '../shared/copy.js';
import { $, esc } from '../shared/dom.js';
import { keepTyped, markAnswer, put, sendBox } from '../shared/parts.js';
import { SOLO, bus, store } from '../shared/store.js';
import { num, w } from '../shared/text.js';
import { openSettings } from '../shell/settings.js';
import { P } from '../shell/state.js';
import { OUT, PREP, prepWhat } from '../shell/windows.js';
import { blankKey, typed } from './boxes.js';
import { prepClick, prepEdit, prepReply, prepSay } from './clicks.js';
import { findStep, noteList, planLog, planTree, stepCount } from './plan.js';
import { addTo, drawSpace } from './space.js';
import { R, keepPrep, pageSession, prepBar, prepDo, prepNow, prepTitle } from './state.js';

export function drawPrep() {
  if (!R.on) return;
  prepBar();
  const p = prepNow();
  const el = $('prep');
  el.style.setProperty('--side', (R.tab === 'blue' ? R.wideB : R.wide) + 'px');
  el.classList.toggle('blue', R.tab === 'blue');
  if (!el.firstChild) {
    el.innerHTML =
      '<aside id="prepPlan" aria-label="Plan"><div class="r1"></div><div class="scroll" tabindex="-1"></div><div class="r3"></div><div class="bpbox" hidden></div></aside><div id="prepBar"></div><section id="prepSpace"><div class="pbox"></div><div class="pnone"></div><div class="ptools"></div></section>';
  }
  const [a, sc, d, bb] = $('prepPlan').children;
  if (!p) return;
  const v = p.log.at(-1)?.v || 0;
  const planOut = OUT.has(prepWhat('plan'));
  const spaceOut = OUT.has(prepWhat('space'));
  const out = (part, cls = '') =>
    !bus
      ? ''
      : SOLO
        ? `<button class="x2${cls}" data-r="comeback" aria-label="${w('w_back')}" title="${w('w_back')}">&lt;-</button>`
        : `<button class="x2${cls}" data-r="popout" data-id="${part}" aria-label="${w('w_out')}" title="${w('w_out')}">-&gt;</button>`;
  el.classList.toggle('noplan', planOut || (!!PREP && PREP.part !== 'plan'));
  el.classList.toggle('nospace', spaceOut || PREP?.part === 'plan');
  put(
    a,
    `<div class="chead"><h1>${esc(prepTitle(p))}</h1><span class="gap"></span>${p.plan.parts.length || p.notes.length ? cpBtn('prepplan') : ''}<button data-r="menu" aria-label="${w('r_more')}" title="${w('r_more')}">...</button>${spaceOut ? `<button data-r="showspace" title="${w('w_elsewhere')}">${w('r_space')} -&gt;</button>` : out('plan')}</div><div class="seg" role="group">${[
      ['plan', w('plan1')],
      ['blue', w('p_blueprint')],
      ['log', `${w('r_history')} ${p.log.length || ''}`],
      ['notes', `${w('r_notes')} ${p.notes.length || ''}`],
    ]
      .map(([k, t]) => `<button data-rtab="${k}" aria-pressed="${R.tab === k}">${t.trim()}</button>`)
      .join('')}</div>`,
  );
  const blue = R.tab === 'blue';
  bb.hidden = !blue;
  sc.hidden = d.hidden = blue;
  if (blue) drawPrepBlue(bb, p);
  if (!blue && !(sc.contains(document.activeElement) && document.activeElement.matches('input,textarea'))) {
    const at = sc.dataset.of === p.id + R.tab ? sc.scrollTop : 0;
    put(sc, R.tab === 'log' ? planLog(p) : R.tab === 'notes' ? noteList(p) : planTree(p));
    sc.scrollTop = at;
    sc.dataset.of = p.id + R.tab;
  }
  if (!blue)
    put(
      d,
      R.tab === 'notes'
        ? `<form data-rform="note" class="r"><input type="text" name="text" data-keep="note:${p.id}" placeholder="${esc(addTo(p))}" aria-label="${esc(addTo(p))}"><button>${w('r_add')}</button></form>`
        : p.plan.parts.length
          ? `<div class="r"><span class="dim">v${v}, ${num(stepCount(p.plan), 'stepsN')}</span><span class="dim">${w('r_import')}</span></div>`
          : '',
    );
  if (!el.classList.contains('nospace')) drawSpace($('prepSpace'), p);
}

export function hearPrep(m) {
  if (m.type === 'prep') {
    const i = R.preps.findIndex((p) => p.id === m.prep.id);
    if (i < 0) R.preps.unshift(m.prep);
    else R.preps[i] = m.prep;
  } else if (m.type === 'prepGone') {
    R.preps = R.preps.filter((p) => p.id !== m.gone);
    if (R.on && R.id === m.gone) {
      pageSession.set('');
      location.reload();
      return;
    }
  } else {
    const t = turnOf2(m.turn);
    if (t) t.doing = m.doing;
  }
  drawPrep();
  if (P && m.type !== 'prepDoing') drawTalk();
}

export function listenToPrep() {
  // ---------- clicks, typing and keys ----------
  $('prep').addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const d = t.dataset;
    const p = prepNow();
    if (d.rtab) {
      R.tab = d.rtab;
      R.edit = null;
      keepPrep();
      drawPrep();
    } else if (d.pick) {
      const [id, i, j] = d.pick.split(':');
      const x = turnOf2(id);
      if (markAnswer(x, i, j)) drawPrep();
      else if (await prepReply(id, pickText(x, i, j))) dropAnswers(x);
    } else if (d.answers) sendAnswers(turnOf2(d.answers));
    else if (d.stop) prepDo('stop', { id: d.stop });
    else if ('accounts' in d) openSettings('accounts');
    else if (d.r) {
      if (/^(menu|lines|boxmenu|regionmenu|notekind)$/.test(d.r)) e.stopPropagation();
      prepClick(d.r, d, p, t);
    } // a click that gets further closes the menu it opened
  });
  $('prep').addEventListener('input', (e) => {
    if (keepTyped(e)?.startsWith('prep:')) {
      clearTimeout(R.later);
      R.later = setTimeout(keepPrep, 500);
    }
  });
  $('prep').addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.note) {
      const n = prepNow().notes.find((x) => x.id === t.dataset.note);
      const v = t.value.trim().replace(/\s*\n\s*/g, ' ');
      if (n && v && v !== n.text) {
        n.text = v;
        prepDo('note', { prep: R.id, id: n.id, text: v });
      }
      return;
    }
    if (t.dataset.region) {
      const x = prepNow().regions.find((y) => y.id === t.dataset.region);
      const v = t.value.trim();
      if (x && v && v !== x.name) {
        x.name = v;
        prepDo('place', { prep: R.id, regions: { [x.id]: { name: v } } });
      }
      drawPrep();
      return;
    }
    if (t.dataset.part)
      prepEdit((x) => {
        const a = x.parts.find((y) => y.id === t.dataset.part);
        if (t.value.trim()) a.title = t.value.trim();
      });
  });
  $('prep').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const p = prepNow();
    const what = f.dataset.rform;
    const key = f.dataset.form;
    if (what === 'step') {
      const v = Object.fromEntries(new FormData(f));
      const id = R.edit.id;
      R.edit = null;
      document.activeElement.blur();
      prepEdit((x) => {
        const [a, i] = findStep(x, id);
        if (a)
          Object.assign(a.steps[i], {
            title: v.title.trim() || a.steps[i].title,
            detail: v.detail.trim(),
            check: v.check.trim(),
            ...(v.files == null
              ? {}
              : {
                  touch: v.files
                    .split(',')
                    .map((y) => y.trim())
                    .filter(Boolean),
                  files: v.files
                    .split(',')
                    .map((y) => y.trim())
                    .filter(Boolean),
                }),
          });
      });
    } else if (what === 'note') {
      const k = 'note:' + p.id;
      const x = f.elements.text.value;
      f.elements.text.value = '';
      delete T.draft[k];
      if (x.trim())
        prepDo('note', {
          prep: p.id,
          text: x,
          kind: 'decision',
          ...(p.regions.some((y) => y.id === R.region) ? { region: R.region } : {}),
        });
    } else if (key) {
      const b = R.blanks.find((x) => blankKey(x) === key);
      if (!b || !typed(b)) return;
      const ok = await sendBox(key, (x) => {
        b.sent = x;
        drawPrep();
        R.plane.pane.focus({ preventScroll: true });
        return prepSay(p, x, {
          from: b.from,
          words: b.words,
          pos: b.at,
          key: b.id,
          region: b.region,
          links: b.links?.map((x) => x.slice(1)),
        });
      });
      delete b.sent;
      if (!ok) return drawPrep();
      if (R.id === p.id) {
        if (prepNow().turns.some((t) => t.id === b.id)) R.blanks = R.blanks.filter((x) => x !== b);
        keepPrep();
        drawPrep();
      }
    }
  });
  /* The border between the plan and the chats */
  $('prep').addEventListener('pointerdown', (e) => {
    if (e.target.id !== 'prepBar') return;
    e.preventDefault();
    const move = (x) => {
      R[R.tab === 'blue' ? 'wideB' : 'wide'] = Math.round(
        Math.max(260, Math.min(innerWidth - 420, x.clientX)),
      );
      drawPrep();
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      store.set('prepWide', R.wide);
      store.set('prepWideB', R.wideB);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  });
}
