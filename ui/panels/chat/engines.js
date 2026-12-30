/* Who answers, Claude or Codex, and what an answer cost. */
import { drawPrep } from '../../prep/prep.js';
import { R } from '../../prep/state.js';
import { $, esc } from '../../shared/dom.js';
import { openMenu, say } from '../../shared/menu.js';
import { store } from '../../shared/store.js';
import { AI, ENGINE, HAS, findEngine, kilo, lang, w } from '../../shared/text.js';
import { drawAll } from '../../shell/bars.js';
import { drawSettings } from '../../shell/settings.js';
import { drawTalk } from './talk.js';

/* Who answers next. Only shown when there is a choice. Both see the same chat, plan and files: the one that joins is told what was said. */
export const engineBtn = () =>
  HAS.codex || ENGINE === 'codex'
    ? `<button type="button" class="pick1 eng" data-engine title="${w('en_why')}">${AI[ENGINE]} v</button>`
    : '';

export function setEngine(e) {
  if (e === ENGINE) return;
  store.set('agent', { ...store.get('agent'), engine: e });
  findEngine();
  drawAll();
  if (!$('settings').hidden) drawSettings();
  say(`${w('en_now')} ${AI[ENGINE]}`);
}

const modelName = (m) => {
  const x = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?:\[.*)?$/.exec(m);
  return x ? `${x[1][0].toUpperCase()}${x[1].slice(1)} ${x[2]}${x[3] ? '.' + x[3] : ''}` : m;
};

export function tokensHtml(u) {
  if (!u || !(u.fresh + u.again + u.out)) return '';
  const all = store.get('tokens');
  const n = (x) => `<b>${kilo(x)}</b>`;
  const n2 = (x) => `<b>${esc(x)}</b>`;
  return `<button class="tok" data-tokens aria-expanded="${all}" title="${w('tk_why')}">${all ? `${u.model ? n2(modelName(u.model)) + ', ' : ''}${w('tk_fresh')} ${n(u.fresh)}, ${w('tk_again')} ${n(u.again)}, ${w('tk_out')} ${n(u.out)}` : lang === 'ko' ? `${w('tk')} ${kilo(u.fresh + u.out)}` : `${kilo(u.fresh + u.out)} ${w('tk')}`}</button>`;
}

export function listenToEngines() {
  document.addEventListener(
    'click',
    (e) => {
      const t = e.target.closest('[data-engine]');
      if (!t) return;
      e.stopPropagation();
      e.preventDefault();
      const b = t.getBoundingClientRect();
      openMenu(
        b.left,
        b.bottom + 4,
        Object.keys(AI).map((k) => [
          '',
          HAS[k] ? () => setEngine(k) : null,
          '',
          `${k === ENGINE ? '&gt;' : '&nbsp;'} ${k === 'claude' ? 'Claude Code' : 'Codex'}${HAS[k] ? '' : ` <small>${w('notInstalled')}</small>`}`,
        ]),
      );
    },
    true,
  );
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-tokens]')) return;
    e.preventDefault();
    store.set('tokens', !store.get('tokens'));
    R.on ? drawPrep() : drawTalk();
  });
}
