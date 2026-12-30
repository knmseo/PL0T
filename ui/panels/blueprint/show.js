/* The two places with a blueprint: the panel in Dev, and the tab in Prep. */
import * as PLAN from '../../../shared/plan.js';
import { Blueprint } from './blueprint.js';
import { pickChat, sendChat, setMode } from '../chat/chat.js';
import { nextStep, planName, planWarn } from '../chat/plan.js';
import { focusPrompt } from '../chat/refs.js';
import { T, chatNow } from '../chat/state.js';
import { drawTalk } from '../chat/talk.js';
import { select } from '../map/hand.js';
import { sayInChat } from '../preview/frame.js';
import { prepAsk, prepSay } from '../../prep/ask.js';
import { R, planNow, prepNow } from '../../prep/state.js';
import { api } from '../../shared/api.js';
import { $, esc } from '../../shared/dom.js';
import { openMenu, say } from '../../shared/menu.js';
import { store } from '../../shared/store.js';
import { ago, w } from '../../shared/text.js';
import { here } from '../../shell/home.js';
import { drawTitles, placed, showPane } from '../../shell/pane-view.js';
import { P, S, bodyOf, files } from '../../shell/state.js';
import { Tiles } from '../../shell/tiles.js';
import { elsewhere, quiet } from '../../shell/windows.js';

// ---------- in Dev: the plan of the chat you're in ----------
export const BP = { one: null, turn: null, seen: '' };
const bpTurns = (c) => (c?.turns || []).filter((t) => t.plan && !t.running);

/* What an answer added or changed, compared with the blueprint before it */
function bpMarks(c, t) {
  const l = bpTurns(c);
  const i = l.indexOf(t);
  const out = new Map();
  if (i < 1) return out;
  const was = new Map(PLAN.actsOf(PLAN.parse(l[i - 1].plan).doc).map((b) => [b.id, JSON.stringify(b)]));
  for (const b of PLAN.actsOf(PLAN.parse(t.plan).doc))
    if (was.get(b.id) !== JSON.stringify(b)) out.set(b.id, was.has(b.id) ? 'changed' : 'new');
  return out;
}

function bpDev() {
  const c = chatNow();
  const t = c && BP.turn && bpTurns(c).find((x) => x.id === BP.turn);
  const p = c?.plan;
  const l = bpTurns(c);
  const last = l.at(-1);
  const empty = `<div class="blank"><p class="hi">${w(c?.trouble ? 'pf_' + c.trouble : 'bp_empty')}</p>${c?.trouble ? '' : `<ol class="how">${[1, 2, 3].map((n) => `<li>${w('bp_how' + n)}</li>`).join('')}</ol><div class="acts"><button class="main" data-bpplan>${w('bp_toPlan')}</button></div>`}</div>`;
  if (!t && !p) return { key: 'none', empty };
  const top = `<div class="fbar"><button class="pick1 big" data-bplist title="${w('bp_which')}"><span>${esc(t ? `${w('bp_answer')} ${l.indexOf(t) + 1}: ${t.text.replace(/\s+/g, ' ').slice(0, 90)}` : planName(c))}</span> v</button><span class="gap"></span>${t ? `<span class="dim">${w('bp_old')}</span><button data-bpnow>${w('bp_now')}</button>` : ''}</div>`;
  if (t)
    return {
      key: `${here()}:${c.id}:${t.id}`,
      doc: PLAN.parse(t.plan).doc,
      flags: [],
      old: true,
      marks: bpMarks(c, t),
      top,
    };
  const n = nextStep(p);
  return {
    key: `${here()}:${c.id}`,
    doc: PLAN.full(p),
    flags: c.flags,
    now: p.steps[n]?.id,
    marks: BP.fresh && last?.id === BP.fresh ? bpMarks(c, last) : null,
    top,
  };
}

export function drawBlueprint() {
  if (
    !P ||
    !bodyOf('blueprint') ||
    !Tiles.has(S.tree, 'blueprint') ||
    bodyOf('blueprint').closest('.pane').hidden
  )
    return;
  BP.one ||= new Blueprint(bodyOf('blueprint'), bpDev, {
    send: (text, was) => api('lines', { chat: T.chat, text, was }),
    ask: (text) => sayInChat({ text, mode: 'plan' }),
    mend: async (text) => {
      if (await sendChat(text, { refs: [], mode: 'plan' })) say(w('bp_asked'));
    },
    picked: (b) => {
      if (placed.panes.map && files.has(b.target) && PLAN.KINDS[b.kind]) quiet(() => select(b.target));
    },
  });
  BP.one.draw();
}

/* From an answer: its own blueprint. The newest one is the plan itself, with what it changed marked. */
export function seeBlueprint(turn) {
  const c = T.chats.find((x) => x.turns.some((t) => t.id === turn));
  const l = bpTurns(c);
  if (c && c.id !== T.chat) pickChat(c.id);
  BP.turn = l.at(-1)?.id === turn && c.plan ? null : turn || null;
  BP.fresh = turn || null;
  if (!elsewhere('blueprint', { do: 'blue', turn })) showPane('blueprint');
  drawBlueprint();
  drawTitles();
}

export const blueTitle = () => ''; // its name is on the button inside

/* Where you put the blocks is kept for each plan. Before 1.12 a project had only one. */
const prepKey = (x) => {
  const old = `prep:${R.id}`;
  return x === prepNow().plans[0] && Object.keys(store.get('bp:' + old)).length ? old : `${old}:${x.id}`;
};

/* In Prep: a tab beside the plan's own list */
export function drawPrepBlue(el, p) {
  if (!el.bp) {
    el.innerHTML = '';
    el.last = null;
    const box = document.createElement('div');
    el.append(box);
    el.bp = new Blueprint(
      box,
      () => {
        const x = planNow();
        return x?.plan.parts.length
          ? { key: prepKey(x), doc: x.plan, flags: x.flags, top: planWarn(x) }
          : { key: 'none', empty: `<div class="blank"><p class="dim">${w('r_noplan')}</p></div>` };
      },
      {
        send: (text, was) => api('prep', { do: 'lines', prep: R.id, of: planNow()?.id, text, was }),
        ask: (text) => prepAsk(text, planNow()?.id),
        mend: async (text) => {
          const x = prepNow();
          const at = R.plane?.pane.clientWidth && R.plane.view ? { pos: R.plane.freeSpot() } : {};
          if (await prepSay(x, text, { ...at, plan: planNow()?.id })) say(w('bp_asked'));
        },
      },
    );
  }
  el.bp.draw();
}

export function listenToBlueprint() {
  $('main').addEventListener('click', (e) => {
    const t = e.target.closest('[data-blue],[data-bplist],[data-bpnow],[data-bpplan]');
    if (!t) return;
    const d = t.dataset;
    const c = chatNow();
    if ('blue' in d) return seeBlueprint(d.blue);
    if ('bpplan' in d) {
      setMode('plan');
      return focusPrompt('chat');
    }
    if ('bpnow' in d) {
      BP.turn = null;
      BP.fresh = null;
      drawBlueprint();
      return drawTitles();
    }
    e.stopPropagation();
    const r = t.getBoundingClientRect();
    const l = bpTurns(c);
    const pick = (id) => () => {
      BP.turn = id;
      BP.fresh = null;
      drawBlueprint();
      drawTitles();
    };
    const sign = (on) => (on ? '&gt;' : '&nbsp;');
    openMenu(r.left, r.bottom + 4, [
      ...(c.plan ? [['', pick(null), '', `${sign(!BP.turn)} ${w('bp_nowPlan')}`]] : []),
      ...[...l]
        .reverse()
        .slice(0, 20)
        .map((x) => [
          '',
          pick(x.id),
          '',
          `${sign(BP.turn === x.id)} ${w('bp_answer')} ${l.indexOf(x) + 1} <small>${esc(x.text.replace(/\s+/g, ' ').slice(0, 50))}, ${ago(x.at)}</small>`,
        ]),
      ...(T.chats.some((x) => x !== c && x.plan)
        ? [
            null,
            ...T.chats
              .filter((x) => x !== c && x.plan)
              .slice(0, 10)
              .map((x) => [
                '',
                () => {
                  BP.turn = null;
                  pickChat(x.id);
                  drawTalk();
                },
                '',
                `&nbsp; ${esc(planName(x))}`,
              ]),
          ]
        : []),
    ]);
  });
}
