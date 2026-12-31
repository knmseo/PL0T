/* The sections of the settings window, one function for each. */
import { CLAUDE_MODELS, MODEL_EXAMPLE, MODEL_IDS } from '../config.js';
import { agentOptions } from '../panels/chat/state.js';
import { api } from '../shared/api.js';
import { esc } from '../shared/dom.js';
import { store } from '../shared/store.js';
import { AI, ENGINE, HAS, lang, w } from '../shared/text.js';
import { COMMANDS, cmdName, keysOf, ownKeys, pretty } from './commands.js';
import { drawSettings, keyFind, recording, signing, who } from './settings.js';
import { P, S } from './state.js';
import { THEMES } from './palettes.js';
import { isLight, lookPref, themeVars } from './themes.js';

const row2 = (name, why, control) =>
  `<div class="set"><div><div class="hi">${name}</div>${why ? `<div class="dim">${why}</div>` : ''}</div><div class="ctl">${control}</div></div>`;
const VERSIONS = CLAUDE_MODELS.map(([name, versions]) => [
  name,
  versions.map((v) => {
    const full = `${name} ${v}`;
    return [MODEL_IDS[full] || `claude-${name}-${v.replace('.', '-')}`.toLowerCase(), full];
  }),
]);
export let typingModel = false;

function pickModel(attr, groups, now) {
  const known = groups.some(([, l]) => l.some(([v]) => v === now));
  const own = typingModel || (!!now && !known);
  const opt = ([v, t]) =>
    `<option value="${esc(v)}"${!own && v === (now || '') ? ' selected' : ''}>${esc(t)}</option>`;
  return (
    `<select data-model="${attr}" aria-label="${w('model')}">${opt(['', w('default')])}${groups
      .filter(([, l]) => l.length)
      .map(([n, l]) => `<optgroup label="${esc(n)}">${l.map(opt).join('')}</optgroup>`)
      .join('')}<option value="?"${own ? ' selected' : ''}>${w('md_other')}</option></select>` +
    (own
      ? `<input type="text" class="mdl" data-agent="${attr}" value="${esc(known ? '' : now || '')}" placeholder="${attr === 'model' ? MODEL_EXAMPLE.claude : MODEL_EXAMPLE.codex}" aria-label="${w('md_name')}" spellcheck="false" autocomplete="off">`
      : '')
  );
}

const pickOne = (attr, list, now) =>
  `<select ${attr}>${list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(now ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const toggle = (key, on) =>
  `<button class="tog${on ? ' on' : ''}" role="switch" aria-checked="${on}" data-toggle2="${key}">${on ? '[x]' : '[ ]'}</button>`;
/* This app's own version, and updating it */
export const V = { now: null, state: '' };

function versionRow() {
  if (!V.now) {
    V.now = {};
    api('version')
      .then((v) => {
        V.now = v;
        drawSettings();
      })
      .catch(() => {});
  }
  const v = V.now;
  const n = v.news?.length;
  const why = `${v.id ? `v${esc(window.VERSION)}, ${new Date(v.at).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' })} (${esc(v.id)})` : ''}${
    v.why
      ? `<div class="warn">${w('v_' + v.why)}</div>${v.said ? `<pre>${esc(v.said)}</pre>` : ''}`
      : V.state === 'done'
        ? `<div class="ok">${w('v_done')}</div>`
        : v.latest && !V.state
          ? `<div class="hi">${esc(v.latest)} ${w('n_out')}</div>`
          : v.news && !V.state
            ? n
              ? `<ul class="news">${v.news
                  .slice(0, 8)
                  .map((x) => `<li>${esc(x)}</li>`)
                  .join('')}</ul>${n > 8 ? `+${n - 8}` : ''}`
              : `<div class="ok">${w('v_latest')}</div>`
            : ''
  }`;
  return (
    row2(
      'PL0T',
      why,
      V.state && V.state !== 'done'
        ? `<span class="spin"></span> ${w('v_' + V.state)}`
        : v.why === 'noclone' || v.why === 'nogit' || V.state === 'done'
          ? ''
          : n
            ? `<button class="main" data-update>${w(window.WINDOW ? 'v_get' : 'v_getOnly')}</button>`
            : `<button data-newer>${w('v_check')}</button>`,
    ) +
    row2(w('n_new'), '', `<button data-notes>${w('n_show')}</button>`) +
    row2(w('nt_tell'), w('nt_tellWhy'), toggle('notice', store.get('notice'))) +
    (window.WINDOW ? row2(w('n_tell'), w('n_tellWhy'), toggle('updates', store.get('updates'))) : '')
  );
}

export const PAGES = {
  general: () =>
    row2(
      w('language'),
      w('languageWhy'),
      pickOne(
        'data-lang2',
        [
          ['en', 'English'],
          ['ko', '한국어'],
        ],
        lang,
      ),
    ) +
    row2(
      w('y_open'),
      w('y_openWhy'),
      pickOne(
        'data-openwith',
        [
          ['choose', w('y_choose')],
          ['last', w('y_last')],
        ],
        store.get('openWith'),
      ),
    ) +
    row2(w('keptHere'), w('keptWhy'), '') +
    versionRow() +
    (!P
      ? ''
      : row2(
          w('project'),
          esc(P.root || P.name),
          P.git ? `<span class="dim">(${esc(P.git.branch)})</span>` : '',
        )),
  look: () => {
    const l = lookPref();
    const light = isLight(l);
    return (
      row2(
        w('y_dense'),
        w('y_denseWhy'),
        `<div class="seg">${[0, 1, 2].map((n) => `<button data-dense="${n}" class="${l.dense === n ? 'on' : ''}">${w('y_d' + n)}</button>`).join('')}</div>`,
      ) +
      row2(
        w('baseLook'),
        '',
        `<div class="seg">${['dark', 'light', 'system'].map((b) => `<button data-base="${b}" class="${l.base === b ? 'on' : ''}">${w('base_' + b)}</button>`).join('')}</div>`,
      ) +
      `<div class="set tall"><div class="hi">${w('theme')}</div><div class="themes">${Object.entries(THEMES)
        .map(([id, t]) => {
          const v = themeVars(id, light);
          return `<button data-theme2="${id}" class="${l.theme === id ? 'on' : ''}" aria-pressed="${l.theme === id}"><span class="mini" style="background:${v.bg};border-color:${v.line2};border-radius:${t.round || 0}px"><i style="background:${v.fill}"></i><i style="background:${v.in}"></i><i style="background:${v.warn}"></i><i style="background:${v.ok}"></i><u style="color:${v.hi}">Aa</u><u style="color:${v.dim}">Aa</u></span><b>${esc(t.name)}</b><small>${esc(id === 'terminal' ? w('original') : t.by)}</small></button>`;
        })
        .join('')}</div></div>` +
      row2(
        w('accent'),
        w('accentWhy'),
        `<input type="color" data-accent aria-label="${w('accent')}" value="${/^#[0-9a-f]{6}$/i.test(l.accent) ? l.accent : themeVars(THEMES[l.theme] ? l.theme : 'terminal', light).acc}">${l.accent ? `<button data-noaccent>${w('reset')}</button>` : ''}`,
      ) +
      row2(
        w('textSize'),
        '',
        `<input type="range" min="11" max="20" data-size aria-label="${w('textSize')}" value="${l.size}"> <span class="dim">${l.size}</span>`,
      ) +
      row2(
        w('font'),
        w('fontWhy'),
        `<input type="text" data-font value="${esc(l.font)}" placeholder="D2Coding" aria-label="${w('font')}">`,
      )
    );
  },
  keys: () => {
    const q = keyFind.toLowerCase();
    const used = {};
    for (const c of COMMANDS) for (const k of keysOf(c.id)) (used[k] ||= []).push(c);
    return (
      `<div class="set"><input type="search" data-keyfind placeholder="${w('findKeys')}" aria-label="${w('findKeys')}" value="${esc(keyFind)}"><div class="ctl">${Object.keys(ownKeys).length ? `<button data-allkeys>${w('resetAll')}</button>` : ''}</div></div>` +
      ['general', 'modes', 'map', 'git', 'panes']
        .map((g) => {
          const list = COMMANDS.filter(
            (c) =>
              c.group === g &&
              (!q ||
                cmdName(c).toLowerCase().includes(q) ||
                keysOf(c.id).some((k) => pretty(k).toLowerCase().includes(q))),
          );
          return list.length
            ? `<h2>${w('g_' + g)}</h2>` +
                list
                  .map((c) => {
                    const clash = keysOf(c.id).flatMap((k) => used[k].filter((x) => x !== c));
                    return row2(
                      esc(cmdName(c)),
                      clash.length
                        ? `<span class="warn">${w('clash')} ${clash.map((x) => esc(cmdName(x))).join(', ')}</span>`
                        : '',
                      (recording === c.id
                        ? `<span class="chip on">${w('pressKeys')}</span>`
                        : keysOf(c.id)
                            .map(
                              (k, i) =>
                                `<span class="chip">${esc(pretty(k))}<button data-unkey="${c.id}:${i}" aria-label="${w('remove')}">x</button></span>`,
                            )
                            .join('') || `<span class="dim">${w('noKey')}</span>`) +
                        `<button data-rec="${c.id}" aria-label="${w('addKey')}" title="${w('addKey')}">+</button>` +
                        (ownKeys[c.id]
                          ? `<button data-rekey="${c.id}" aria-label="${w('reset')}" title="${w('reset')}">&lt;-</button>`
                          : ''),
                    );
                  })
                  .join('')
            : '';
        })
        .join('')
    );
  },
  accounts: () => {
    if (!who) return `<p class="dim">${w('checking')}</p>`;
    const one = (k, name, x) => {
      const s = signing[k];
      let state = !x.installed
        ? `<span class="warn">${w('notInstalled')}</span>`
        : x.signedIn
          ? `<span class="ok">* ${w('signedIn')}</span> ${esc([x.who, x.plan].filter(Boolean).join(', '))}`
          : `- ${w('signedOut')}`;
      if (s && !s.done)
        state += `<div class="say">${w('signingIn')}${s.code ? `<div class="hi code2">${esc(s.code)}</div>${w('codeWhy')}` : ''}${s.url ? `<div><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${w('openPage')}</a></div>` : ''}</div>`;
      if (s?.done && !s.ok && !x.signedIn) state += `<div class="warn">${w('signFailed')}</div>`;
      return row2(
        name + (x.version ? ` <span class="dim">${esc(x.version)}</span>` : ''),
        state,
        x.installed
          ? `<button class="${x.signedIn ? '' : 'main'}" data-signin="${k}">${w(s && !s.done ? 'again' : x.signedIn ? 'switchAccount' : 'signIn')}</button>`
          : `<a class="btn" href="${{ claude: 'https://code.claude.com/docs/en/setup', codex: 'https://github.com/openai/codex#readme' }[k] || 'https://cli.github.com'}" target="_blank" rel="noopener noreferrer">${w('getIt')}</a>`,
      );
    };
    return (
      `<p class="dim">${w('accountsWhy')}</p>` +
      one('claude', 'Claude Code', who.claude) +
      one('codex', 'Codex', who.codex || {}) +
      one('github', 'GitHub (gh)', who.github) +
      row2(
        'Git' + (who.git.version ? ` <span class="dim">${esc(who.git.version)}</span>` : ''),
        who.git.installed
          ? who.git.name
            ? `${w('commitsAs')} ${esc(who.git.name)} &lt;${esc(who.git.email)}&gt;`
            : `<span class="warn">${w('noGitName')}</span>`
          : `<span class="warn">${w('notInstalled')}</span>`,
        who.git.installed
          ? ''
          : `<a class="btn" href="https://git-scm.com/downloads" target="_blank" rel="noopener noreferrer">${w('getIt')}</a>`,
      ) +
      `<div class="acts"><button data-recheck>${w('recheck')}</button></div>`
    );
  },
  agent: () => {
    const a = agentOptions();
    const cx = ENGINE === 'codex';
    const m = cx ? 'cxModel' : 'model';
    const ef = cx ? 'cxEffort' : 'effort';
    return (
      row2(
        w('en_who'),
        w('en_whoWhy'),
        pickOne(
          'data-agent="engine"',
          Object.keys(AI).map((k) => [
            k,
            (k === 'claude' ? 'Claude Code' : 'Codex') + (HAS[k] ? '' : ` (${w('notInstalled')})`),
          ]),
          ENGINE,
        ),
      ) +
      row2(
        w('model'),
        w(cx ? 'md_whyCx' : 'modelWhy'),
        pickModel(
          m,
          cx
            ? [['Codex', who?.codex?.models || []]]
            : [
                [w('md_new'), VERSIONS.map(([n]) => [n.toLowerCase(), `${n} (${w('md_newest')})`])],
                ...VERSIONS,
              ],
          a[m],
        ),
      ) +
      row2(
        w('effort'),
        w('effortWhy'),
        pickOne(
          `data-agent="${ef}"`,
          [
            ['', w('default')],
            ...['low', 'medium', 'high', 'xhigh', ...(cx ? [] : ['max'])].map((x) => [x, w('ef_' + x)]),
          ],
          a[ef],
        ),
      ) +
      (cx
        ? ''
        : row2(
            w('budget'),
            w('budgetWhy'),
            `$ <input type="number" min="0" step="0.5" data-agent="budget" value="${a.budget || ''}" placeholder="${w('noLimit')}" aria-label="${w('budget')}">`,
          )) +
      `<h2>${w('whatModes')}</h2>` +
      ['plan', 'design', 'code', 'ask']
        .map((x) => row2(w('mode_' + x), w('may_' + x + (cx && x === 'code' ? 'Cx' : '')), ''))
        .join('') +
      row2(w('never'), w('neverWhy'), '')
    );
  },
  mapset: () =>
    row2(w('showLines'), w('showLinesWhy'), toggle('lines', S.lines)) +
    row2(
      w('wheel'),
      w('wheelWhy'),
      pickOne(
        'data-wheel',
        [
          ['auto', w('wheel_auto')],
          ['zoom', w('wheel_zoom')],
          ['scroll', w('wheel_scroll')],
        ],
        store.get('wheel'),
      ),
    ) +
    row2(w('tidy'), w('tidyWhy'), `<button data-tidy>${w('tidy')}</button>`),
};

export function setTypingModel(value) {
  typingModel = value;
}
