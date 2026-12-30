'use strict';

/* The settings window: sections on the left, one setting per row, changes apply right away. */
const SECTIONS = [
  ['general', 'look', 'keys'],
  ['accounts', 'agent', 'mapset'],
];
let section = 'general';
let recording = null;
let keyFind = '';
let who = null;
let signing = {};
const row2 = (name, why, control) =>
  `<div class="set"><div><div class="hi">${name}</div>${why ? `<div class="dim">${why}</div>` : ''}</div><div class="ctl">${control}</div></div>`;
/* Exact versions still in service. "Newest" follows Claude Code, so it moves on by itself. A model that isn't here yet can be typed. */
const VERSIONS = [
  ['Fable', '5.2 5.1 5'],
  ['Opus', '5.6 5.5 5 4.8 4.7 4.6'],
  ['Sonnet', '5.6 5.5 5 4.6'],
  ['Haiku', '5.5 4.5'],
].map(([n, l]) => [
  n,
  l
    .split(' ')
    .map((v) => [
      `claude-${n.toLowerCase()}-${v.replace('.', '-')}${n === 'Haiku' && v === '4.5' ? '-20251001' : ''}`,
      `${n} ${v}`,
    ]),
]);
let typingModel = false;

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
      ? `<input type="text" class="mdl" data-agent="${attr}" value="${esc(known ? '' : now || '')}" placeholder="${attr === 'model' ? 'claude-opus-5-6' : 'gpt-…'}" aria-label="${w('md_name')}" spellcheck="false" autocomplete="off">`
      : '')
  );
}

const pickOne = (attr, list, now) =>
  `<select ${attr}>${list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(now ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const toggle = (key, on) =>
  `<button class="tog${on ? ' on' : ''}" role="switch" aria-checked="${on}" data-toggle2="${key}">${on ? '[x]' : '[ ]'}</button>`;
/* This app's own version, and updating it */
const V = { now: null, state: '' };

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
    (window.WINDOW ? row2(w('n_tell'), w('n_tellWhy'), toggle('updates', store.get('updates', true))) : '')
  );
}

async function versionDo(what) {
  V.state = what === 'check' ? 'checking' : 'updating';
  drawSettings();
  if (what === 'update' && window.WINDOW) {
    restarting = true;
    leaveDraft();
  }
  const r = await api(what).catch((e) => ({ why: 'nofetch', said: e.message }));
  V.state = '';
  if (what === 'check') {
    V.now = r;
    drawNew();
  } else if (!r.ok) {
    restarting = false;
    V.now = { ...V.now, news: null, why: r.why, said: r.said };
  } else V.state = r.restarts ? 'restarting' : 'done';
  drawSettings();
}

const PAGES = {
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
        store.get('openWith', 'choose'),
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
          return `<button data-theme2="${id}" class="${l.theme === id ? 'on' : ''}" aria-pressed="${l.theme === id}"><span class="mini" style="background:${v.bg};border-color:${v.line2};border-radius:${t.round || 0}px"><i style="background:${v.acc}"></i><i style="background:${v.in}"></i><i style="background:${v.warn}"></i><i style="background:${v.ok}"></i><u style="color:${v.hi}">Aa</u><u style="color:${v.dim}">Aa</u></span><b>${esc(t.name)}</b><small>${esc(id === 'terminal' ? w('original') : t.by)}</small></button>`;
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
        store.get('wheel', 'auto'),
      ),
    ) +
    row2(w('tidy'), w('tidyWhy'), `<button data-tidy>${w('tidy')}</button>`),
};

function drawSettings() {
  const el = $('settings');
  if (el.hidden) return;
  const old = el.querySelector('.page');
  const at = old?.scrollTop || 0;
  const a = document.activeElement;
  const k = el.contains(a) ? [...a.attributes].find((x) => x.name.startsWith('data-')) : null;
  const sel = a?.selectionStart;
  el.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="${w('settings')}"><nav>${smallLogo()}${SECTIONS.map((g, i) => `<div class="dim">${w(i ? 'setApp' : 'setYou')}</div>` + g.map((s) => `<button data-sec="${s}" class="${s === section ? 'on' : ''}"${s === section ? ' aria-current="page"' : ''}>${w('s_' + s)}</button>`).join('')).join('')}</nav><div class="page"><h1>${w('s_' + section)}</h1>${PAGES[section]()}</div><button class="x" data-closeset aria-label="${w('close')}">x</button></div>`;
  const page = el.querySelector('.page');
  if (old) page.scrollTop = at;
  if (k) {
    const f = el.querySelector(`[${k.name}="${CSS.escape(k.value)}"]`);
    f?.focus({ preventScroll: true });
    if (f?.matches('[type=search],[type=text]')) f.setSelectionRange(sel, sel);
  }
}

function openSettings(s) {
  if (s) section = s;
  hideMenu();
  if (!$('finder').hidden) hideFinder();
  $('settings').hidden = false;
  drawSettings();
  $('settings').querySelector('nav .on').focus({ preventScroll: true });
  if (section === 'accounts' || (section === 'agent' && !who)) recheck();
}

function closeSettings() {
  if ($('settings').hidden) return;
  recording = null;
  typingModel = false;
  $('settings').hidden = true;
  $('settings').innerHTML = '';
  if (P && S.tree) focusPane(S.focus);
  else if (P) drawStart();
  else if (R.on) focusSpace();
  else drawHome();
}

const trapTab = (e) => {
  if (e.code !== 'Tab') return;
  const f = [...$('settings').querySelectorAll('button,input,select,a[href]')].filter((x) => !x.disabled);
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey ? i <= 0 : i === f.length - 1) {
    e.preventDefault();
    f[e.shiftKey ? f.length - 1 : 0].focus();
  }
};

async function recheck() {
  try {
    const r = await fetch('api/accounts' + location.search);
    who = await r.json();
    HAS = { claude: who.claude.installed, codex: !!who.codex?.installed };
    findEngine();
    drawTalk();
    if (R.on) drawPrep();
  } catch {
    who = null;
  }
  if (section === 'accounts' || (section === 'agent' && !document.activeElement?.matches('.mdl')))
    drawSettings();
}

function signinNews(n) {
  if (n.done && n.who === 'github') {
    Q.s = null;
    if (P && G.tab === 'github') loadHub(true);
  }
  if (n.done) {
    signing[n.who] = { ...signing[n.who], ...n };
    recheck();
  } else signing[n.who] = n;
  drawSettings();
}

function recordKey(e, combo) {
  e.preventDefault();
  e.stopPropagation();
  const k = combo.split('+').pop();
  if (/^(Control|Alt|Shift|Meta|OS)/.test(k)) return;
  const id = recording;
  recording = null;
  if (combo !== 'Escape' && k && !/^(Lang\d|KanaMode|Convert|NonConvert|CapsLock)$/.test(k))
    setKeys(id, [...new Set([...keysOf(id), combo])]);
  drawSettings();
}

const setLook = (x) => {
  store.set('look', { ...lookPref(), ...x });
  applyLook();
};
$('settings').addEventListener('click', (e) => {
  if (e.target === $('settings')) return closeSettings();
  const t = e.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  const has = (k) => k in d;
  e.stopPropagation();
  if (has('dense')) {
    setLevel(+d.dense);
    return drawSettings();
  }
  if (has('closeset')) return closeSettings();
  if (has('sec')) {
    section = d.sec;
    recording = null;
    $('settings').querySelector('.page').scrollTop = 0;
    if (section === 'accounts' || (section === 'agent' && !who)) recheck();
  } else if (has('base')) setLook({ base: d.base });
  else if (has('theme2')) setLook({ theme: d.theme2, accent: '' });
  else if (has('noaccent')) setLook({ accent: '' });
  else if (has('notes')) showNews(false);
  else if (has('toggle2')) {
    if (d.toggle2 === 'lines') act('lines');
    else store.set(d.toggle2, !store.get(d.toggle2, true));
  } else if (has('rec')) recording = recording === d.rec ? null : d.rec;
  else if (has('unkey')) {
    const [id, i] = d.unkey.split(':');
    setKeys(
      id,
      keysOf(id).filter((_, j) => j !== +i),
    );
  } else if (has('rekey')) {
    setKeys(d.rekey, byId[d.rekey].keys);
  } else if (has('allkeys')) {
    ownKeys = {};
    store.set('keys', ownKeys);
    drawBars();
    drawTitles();
  } else if (has('signin')) {
    signing[d.signin] = { who: d.signin };
    api('signin', { who: d.signin })
      .then((r) => {
        if (!r.started) signinNews({ who: d.signin, done: true, ok: false });
      })
      .catch(() => signinNews({ who: d.signin, done: true, ok: false }));
  } else if (has('recheck')) recheck();
  else if (has('newer')) return versionDo('check');
  else if (has('update')) return versionDo('update');
  else if (has('tidy')) {
    if (P) $('bTidy').click();
  }
  drawSettings();
});
$('settings').addEventListener('change', (e) => {
  const t = e.target;
  const d = t.dataset;
  if ('lang2' in d) setLang(t.value);
  else if ('wheel' in d) store.set('wheel', t.value);
  else if ('openwith' in d) store.set('openWith', t.value);
  else if ('agent' in d && d.agent === 'engine') {
    typingModel = false;
    setEngine(t.value);
  } else if ('model' in d) {
    typingModel = t.value === '?';
    if (!typingModel) store.set('agent', { ...store.get('agent', {}), [d.model]: t.value });
    drawSettings();
    $('settings')
      .querySelector(typingModel ? '.mdl' : '[data-model]')
      ?.focus();
    return;
  } else if ('agent' in d)
    store.set('agent', {
      ...store.get('agent', {}),
      [d.agent]: d.agent === 'budget' ? Math.max(0, +t.value) || '' : t.value.trim(),
    });
  else if ('font' in d) setLook({ font: t.value });
  else return;
  drawSettings();
});
$('settings').addEventListener('input', (e) => {
  const t = e.target;
  const d = t.dataset;
  if ('accent' in d) setLook({ accent: t.value });
  else if ('size' in d) {
    setLook({ size: +t.value });
    t.nextElementSibling.textContent = t.value;
    placePanes();
  } else if ('keyfind' in d && !e.isComposing) {
    keyFind = t.value;
    drawSettings();
  }
});
