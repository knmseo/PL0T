'use strict';

/* Two panes. Chat: conversations and their plans; a switch by the prompt says whether the next message plans or codes.
   Inquiries: a forum of questions with branching replies. They run side by side. */
const T = {
  chats: [],
  posts: [],
  chat: null,
  post: null,
  refs: { chat: [], ask: [] },
  sort: 'active',
  find: '',
  writing: false,
  replyTo: null,
  folded: new Set(),
  full: new Set(),
  more: new Set(),
  draft: {},
  picks: {},
  stick: true,
};
const api = async (what, body = {}) => {
  const r = await fetch('api/do/' + what + location.search, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error(await r.text());
  return r.json();
};
const agentOptions = () => ({ ...store.get('agent', {}), engine: ENGINE });
/* Who answers next. Only shown when there is a choice. Both see the same chat, plan and files: the one that joins is told what was said. */
const engineBtn = () =>
  HAS.codex || ENGINE === 'codex'
    ? `<button type="button" class="pick1 eng" data-engine title="${w('en_why')}">${AI[ENGINE]} v</button>`
    : '';

function setEngine(e) {
  if (e === ENGINE) return;
  store.set('agent', { ...store.get('agent', {}), engine: e });
  findEngine();
  drawAll();
  if (!$('settings').hidden) drawSettings();
  say(`${w('en_now')} ${AI[ENGINE]}`);
}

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
const chatNow = () => T.chats.find((c) => c.id === T.chat) || null;
const running = () => {
  const c = T.chats.find((x) => x.turns.some((t) => t.running));
  return c ? { chat: c, turn: c.turns.find((t) => t.running) } : null;
};
const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return w('justNow');
  const [n, u] =
    m < 60 ? [m, 'minute'] : m < 1440 ? [Math.round(m / 60), 'hour'] : [Math.round(m / 1440), 'day'];
  return new Intl.RelativeTimeFormat(lang).format(-n, u);
};

// ---------- small pieces ----------
const fileChip = (p, extra = '') => {
  const real = p.replace(/^\+\s*/, '');
  const known = files.has(real);
  return `<button class="chip file${extra}"${known ? ` data-go="${esc(real)}"` : ' disabled'} title="${esc(real)}">${/^\+/.test(p) ? '+ ' : ''}${esc(base(real))}</button>`;
};
const refChip = (r, i) =>
  `<span class="chip${r.el ? ' el' : ''}"${r.el ? ` title="${esc(r.el.sel)}"` : ''}>${r.el ? `&lt;${esc(r.el.name)}&gt;${r.el.text ? ` <small>${esc(r.el.text.slice(0, 30))}</small>` : ''}` : esc(base(r.path))}${r.fn ? ` <small>${esc(r.fn)}</small>` : ''}${i == null ? '' : `<button data-unref="${i}" aria-label="${w('remove')}">x</button>`}</span>`;
/* The file a piece of text names, by its path, or by its name when only one file has it */
let nameOf = { of: null, map: new Map() };

function fileNamed(x) {
  x = x.replace(/^@?\.?\//, '');
  if (files.has(x)) return x;
  if (nameOf.of !== files) {
    nameOf = { of: files, map: new Map() };
    for (const p of files.keys()) nameOf.map.set(base(p), nameOf.map.has(base(p)) ? null : p);
  }
  return (!x.includes('/') && nameOf.map.get(x)) || null;
}

const goBtn = (p, text, line = '') =>
  `<button class="go" data-jump="${esc(p)}" data-jfn="" data-jline="${line}" title="${esc([p, files.get(p).note].filter(Boolean).join(': '))}">${text}</button>`;
const PATHISH = /[\p{L}\p{N}_@.\-/]*[\p{L}\p{N}_\-]\.[\p{L}\p{N}]{1,8}(?![\p{L}\p{N}])/gu;
/* Files written without backticks become links too. Leaves alone what is already a link or code. */
const linkFiles = (html) =>
  html.replace(/<(button|code|a)\b[\s\S]*?<\/\1>|<[^>]*>|[^<]+/g, (x) =>
    x[0] === '<'
      ? x
      : x.replace(PATHISH, (y) => {
          const p = fileNamed(y);
          return p ? goBtn(p, y) : y;
        }),
  );

/* A little Markdown. Everything is escaped first, so a reply can only ever become the few tags made here. */
function md(text) {
  const inline = (s) =>
    linkFiles(
      esc(s)
        .replace(/`([^`\n]+)`/g, (_, c) => {
          const raw = c
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'");
          const m = /^@?\.?\/?([^\s:#]+)(?:[:#]L?(\d+)(?:-\d+)?)?$/.exec(raw);
          const p = m && fileNamed(m[1]);
          return p ? goBtn(p, c, m[2] || '') : `<code>${c}</code>`;
        })
        .replace(
          /!?\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)<>"]+)\)|(^|[\s(])(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/g,
          (_, t, u, pre, bare) =>
            u || bare
              ? `${pre || ''}<a href="${u || bare}" title="${u || bare}" target="_blank" rel="noopener noreferrer">${t || bare}</a>`
              : _,
        )
        .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
        .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,)!?]|$)/g, '$1<em>$2</em>'),
    );
  return text
    .split(/(```[^\n]*\n[\s\S]*?(?:```|$))/)
    .map((part) => {
      if (part.startsWith('```'))
        return preBox(
          part
            .replace(/^```[^\n]*\n/, '')
            .replace(/```$/, '')
            .trimEnd(),
        );
      return part
        .split(/\n\s*\n/)
        .filter((x) => x.trim())
        .map((b) => {
          const rows = b.trim().split('\n');
          if (rows.every((x) => /^\s*([-*•]|\d+[.)])\s+/.test(x)))
            return (
              (/^\s*\d/.test(rows[0]) ? '<ol>' : '<ul>') +
              rows.map((x) => `<li>${inline(x.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>`).join('') +
              (/^\s*\d/.test(rows[0]) ? '</ol>' : '</ul>')
            );
          if (/^#{1,6}\s/.test(rows[0]))
            return (
              `<h3>${inline(rows[0].replace(/^#+\s*/, ''))}</h3>` +
              (rows.length > 1 ? md(rows.slice(1).join('\n')) : '')
            );
          const at = rows.findIndex((x) => /^\s*([-*•]|\d+[.)])\s+/.test(x));
          if (at > 0)
            return `<p>${rows.slice(0, at).map(inline).join('<br>')}</p>` + md(rows.slice(at).join('\n'));
          return `<p>${rows.map(inline).join('<br>')}</p>`;
        })
        .join('');
    })
    .join('');
}

const doing = (d, t, id) =>
  `<div class="doing"><span class="spin" aria-hidden="true"></span> ${esc(d ? w('do_' + d.k) : w('do_start'))} <span class="dim">${esc(d?.t || '')}</span> <span class="dim clock" data-since="${t}"></span><button data-stop="${id}">${w('stop')}</button></div>`;
const trouble = (x, retry) =>
  `<div class="say warn">${esc(w('err_' + x.error, x.engine || 'claude'))}${x.detail ? preBox(x.detail) : ''}<div class="acts">${x.error === 'signin' || x.error === 'missing' ? `<button data-accounts>${w('openAccounts')}</button>` : ''}${retry}</div></div>`;

/* Copies text. The button says so for a moment. */
async function copyOut(text, b) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return say(w('r_noCopy'), 5000);
  }
  if (!b) return say(w('copied'));
  const was = b.textContent;
  b.textContent = w('copied').toLowerCase();
  b.classList.add('ok');
  setTimeout(() => {
    if (b.isConnected) {
      b.textContent = was;
      b.classList.remove('ok');
    }
  }, 1300);
}

const cpBtn = (what, cls = '') =>
  `<button class="cp ${cls}" data-cp="${esc(what)}" title="${w('cp_why')}">${w('cp')}</button>`;
const preBox = (text) => `<div class="prebox"><pre>${esc(text)}</pre>${cpBtn('pre')}</div>`;

/* An answer as plain text, the way it reads on screen */
function turnText(t) {
  const r = t.report;
  const list = (k, l) => (l?.length ? `${w(k)}:\n${l.map((x) => '- ' + x).join('\n')}` : '');
  const asks = r?.asks?.length
    ? r.asks
        .map((a) => `${a.question}\n${a.options.map((o, i) => `${i + 1}. ${o.label}`).join('\n')}`.trim())
        .join('\n\n')
    : '';
  return [
    t.full,
    list('did', r?.did),
    list(
      'filesL',
      (t.files || []).map((f) => f.path),
    ),
    list('found', r?.found),
    list(
      'decided',
      r?.decided?.map((d) => [d.chose, d.why].filter(Boolean).join(': ')),
    ),
    r?.next ? `${w('next')}: ${r.next}` : '',
    asks,
    t.error ? w('err_' + t.error) : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

const saidBy = (e) => AI[e] || 'Claude';
const stepText = (s, i) =>
  [
    `${i + 1}. ${s.title}`,
    s.detail,
    s.check && `${w('doneWhen')}: ${s.check}`,
    (s.blocks || [])
      .map(
        (b) =>
          `- ${w('k_' + b.kind)} ${PLAN.aimText(b)}${b.role ? `: ${b.role}` : ''}${b.why ? ` (${b.why})` : ''}`,
      )
      .join('\n'),
  ]
    .filter(Boolean)
    .join('\n');

/* Everything a panel says */
function paneText(id) {
  if (/^(f\d|c\d|code)/.test(id)) {
    const d = id === 'code' ? codeDoc() : docOf(id);
    return files.get(d?.path)?.text || '';
  }
  if (id === 'chat')
    return (chatNow()?.turns || [])
      .map((t) => `${w('you')}: ${t.text}\n\n${saidBy(t.engine)}: ${turnText(t)}`)
      .join('\n\n---\n\n');
  if (id === 'ask') {
    const p = T.posts.find((x) => x.id === T.post);
    return p
      ? [
          `${p.title}\n${p.text}`.trim(),
          ...p.comments
            .filter((c) => c.text)
            .map((c) => `${c.by === 'claude' ? saidBy(c.engine) : w('you')}: ${c.text}`),
        ].join('\n\n')
      : T.posts.map((x) => x.title).join('\n');
  }
  if (id === 'blueprint') return BP.one?.doc ? PLAN.write(BP.one.doc) : '';
  const el = bodyOf(id);
  return (el?.querySelector('.scroll') || el)?.innerText.trim() || '';
}

function cpText(what, b) {
  const [k, x, y] = what.split(':');
  if (k === 'pre') return b.parentElement.querySelector('pre').textContent;
  if (k === 'pane') return paneText(x);
  if (k === 'turn') return turnText(turnOf2(x));
  if (k === 'asked') return turnOf2(x).text;
  if (k === 'reply') return T.posts.find((p) => p.id === x)?.comments.find((c) => c.id === y)?.text || '';
  if (k === 'step') {
    const l = chatNow().plan.steps;
    const i = l.findIndex((s) => s.id === x);
    return stepText(l[i], i);
  }
  const p = prepNow();
  if (k === 'prepplan')
    return R.tab === 'notes'
      ? notesText(p)
      : R.tab === 'log'
        ? [...p.log]
            .reverse()
            .map((v) => `v${v.v} ${v.message}`)
            .join('\n')
        : PLAN.write(p.plan);
  return k === 'plan' ? PLAN.write(PLAN.full(chatNow().plan)) : '';
}

document.addEventListener(
  'click',
  (e) => {
    const b = e.target.closest('[data-cp]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const x = cpText(b.dataset.cp, b);
    x ? copyOut(x, b) : say(w('cp_none'));
  },
  true,
);

/* Redraw part of a pane without losing what is being typed there */
function put(el, html) {
  if (el.last === html) return;
  const a = document.activeElement;
  const k = el.contains(a) && a.dataset.keep;
  const at = k && [a.selectionStart, a.selectionEnd];
  el.last = html;
  el.innerHTML = html;
  for (const f of el.querySelectorAll('[data-keep]'))
    if (T.draft[f.dataset.keep] != null) f.value = T.draft[f.dataset.keep];
  if (k) {
    const f = el.querySelector(`[data-keep="${CSS.escape(k)}"]`);
    if (f) {
      f.focus({ preventScroll: true });
      try {
        f.setSelectionRange(...at);
      } catch {
        /* not a text box */
      }
    }
  }
  el.querySelectorAll('textarea').forEach(tall);
}

const tall = (t) => {
  t.style.height = 'auto';
  t.style.height = Math.min(220, t.scrollHeight + 2) + 'px';
};
setInterval(() => {
  for (const c of document.querySelectorAll('.clock')) {
    const s = Math.max(0, Math.round((Date.now() - c.dataset.since) / 1000));
    c.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
}, 1000);

// ---------- Plan and Code ----------
const planName = (c) => c.plan?.goal || c.title;
const nextStep = (p) => p.steps.findIndex((s) => !s.done);
/* The step to stop after. Until you choose one, that's just the next step. */
const untilStep = (p) => {
  const n = nextStep(p);
  const i = p.steps.findIndex((s) => s.id === p.until);
  return i >= n && n >= 0 ? i : n;
};
const planState = (c) =>
  c.building || c.turns.some((t) => t.running)
    ? 'working'
    : !c.plan
      ? 'draft'
      : nextStep(c.plan) < 0
        ? 'done'
        : c.paused
          ? 'paused'
          : c.plan.steps.some((s) => s.done)
            ? 'part'
            : 'ready';
const stateTag = (c) => {
  const s = planState(c);
  return `<span class="tag ${{ working: 'answering', done: 'solved', paused: 'warn' }[s] || ''}">${w('pl_' + s)}</span>`;
};
const planSource = (c) => {
  const x = c.from && typeof R !== 'undefined' && R.preps.find((y) => y.id === c.from.prep);
  return !c.from ? '' : `${w('fromPrep')}: ${esc(x?.title || c.from.title)}`;
};
const prepNewer = (c) => {
  const x = c.from && R.preps.find((y) => y.id === c.from.prep);
  const v = x?.log.at(-1)?.v || 0;
  return x && v > c.from.v && x.plan.parts.length ? v : 0;
};
const howTo = () =>
  `<div class="blank">${smallLogo()}<p class="hi">${w(S.mode === 'code' ? 'blank_code' : 'blank_plan')}</p><ol class="how">${[1, 2, 3].map((n) => `<li>${w('how' + n)}</li>`).join('')}</ol></div>`;
const buildBtn = (c) =>
  `<button class="main" data-run${running() || T.chats.some((x) => x.building) ? ' disabled' : ''}>${esc(buildText(c.plan))}</button>`;

/* Above the prompt: one line at most, with what comes next. The plan itself, its steps and where to stop are on the plan line (planline.js). */
function todo(c) {
  const p = c?.plan;
  const n = p ? nextStep(p) : -1;
  const slim = (x) => `<div class="todo slim">${x}</div>`;
  if (S.mode === 'design') {
    const s = screenNow();
    const v = verNow(s);
    const any = screens().length;
    return s
      ? slim(
          `<span><span class="dim">${w('ds_changing')}</span> ${designChip({ screen: s.id, version: v?.id, name: screenName(s) }) || esc(screenName(s))}</span><button data-newscreen>+ ${w('ds_new')}</button>`,
        )
      : any
        ? slim(`<span class="dim">${w('ds_newWhy')}</span><button data-screens>${w('ds_choose')}</button>`)
        : '';
  }
  if (!p)
    return S.mode === 'code'
      ? slim(`<span class="dim">${w('noPlanHere')}</span>`)
      : R.preps.some((x) => x.plan.parts.length)
        ? slim(
            `<span class="dim">${w('importWhy')}</span><button data-importmenu>${w('importPrep')}</button>`,
          )
        : '';
  const warn =
    (c.paused && !c.building ? slim(`<span class="warn">! ${w('why_' + c.paused)}</span>`) : '') +
    (prepNewer(c)
      ? slim(
          `<span class="warn">! ${w('prepChanged')}</span><button data-refresh="${c.id}">${w('takeNew')}</button>`,
        )
      : '');
  if (S.mode !== 'code') return warn;
  return (
    warn +
    slim(
      n < 0
        ? `<span class="ok">${w('allDone')}</span>`
        : `<span><span class="dim">${w(c.building ? 'now1' : 'next')}</span> <span class="hi">${n + 1}. ${esc(p.steps[n].title)}</span></span>${buildBtn(c)}`,
    )
  );
}

/* What happens in a step, in order: each action with its job and the reason for it. What the rules found wrong is said right there. */
const flagsOf = (flags, ids) => (flags || []).filter((f) => ids.includes(f.id));
const stepFlags = (flags, s) => flagsOf(flags, [s.id, ...(s.blocks || []).map((b) => b.id)]);
const flagText = (f) => `${w('fl_' + f.code)}${f.t && f.code !== 'odd' ? `: ${f.t}` : ''}`;

function actionList(plan, s, flags) {
  if (!s.blocks?.length) return '';
  const name = (id) => {
    const b = (plan.steps || plan.parts.flatMap((p) => p.steps))
      .flatMap((x) => x.blocks || [])
      .find((x) => x.id === id);
    return b ? b.fn || base(b.target) : id;
  };
  return `<ol class="acts1">${s.blocks
    .map((b) => {
      const known = files.has(b.target);
      const code = !['test', 'pick', 'ask', 'get'].includes(b.kind);
      const gives = (plan.passes || []).filter((x) => x[0] === b.id);
      return `<li class="k-${b.kind}"><div class="ahead"><span class="akind">${w('k_' + b.kind)}</span> ${code ? `<button class="chip file"${known ? ` data-go="${esc(b.target)}"` : ' disabled'} title="${esc(b.target)}">${esc(base(b.target))}</button>${b.fn ? ` <b>${esc(b.fn)}</b>` : ''}` : `<b>${esc(b.target)}</b>`}</div>${b.role ? `<div>${inlineText(b.role)}</div>` : ''}${b.why ? `<div class="dim"><span class="lab">${w('k_why')}</span> ${inlineText(b.why)}</div>` : ''}${gives.map((x) => `<div class="dim"><span class="lab">${w('k_gives')}</span> ${esc(x[1] || b.out || '')} -&gt; ${esc(name(x[2]))}</div>`).join('')}${flagsOf(
        flags,
        [b.id],
      )
        .map((f) => `<div class="warn">! ${esc(flagText(f))}</div>`)
        .join('')}</li>`;
    })
    .join('')}</ol>`;
}

/* A plan that can't be read or saved right now, and lines nobody understands */
const planWarn = (x) =>
  (x?.trouble
    ? `<div class="warn">! ${w('pf_' + x.trouble)}</div>`
    : x?.unsaved
      ? `<div class="warn">! ${w('pf_unsaved')} (${esc(x.unsaved)})</div>`
      : '') +
  (x?.flags || [])
    .filter((f) => f.code === 'odd')
    .map((f) => `<div class="warn">! ${num(+f.t, 'pf_odd')}</div>`)
    .join('');
/* One question: picking an answer sends it, together with what you typed under it; or just type your own. Several: pick or type an answer to each, then send them together. */
const answerTo = (t, i) =>
  [t.report.asks[i].options[T.picks[t.id]?.[i]]?.label, (T.draft[`answer:${t.id}:${i}`] || '').trim()]
    .filter(Boolean)
    .join('\n');
const answered = (t) => t.report.asks.filter((a, i) => answerTo(t, i)).length;

function answersText(t) {
  return !answered(t)
    ? ''
    : t.report.asks.length === 1
      ? `${t.report.asks[0].question}\n${answerTo(t, 0)}`
      : t.report.asks
          .map(
            (a, i) =>
              `${i + 1}. ${a.question}\n${answerTo(t, i) || 'No answer. Pick what fits best and tell me what you chose.'}`,
          )
          .join('\n\n');
}

function dropAnswers(t) {
  delete T.picks[t.id];
  for (const k of Object.keys(T.draft)) if (k.startsWith(`answer:${t.id}:`)) delete T.draft[k];
}

/* What picking it leads to, on a line of its own. In older answers that was mixed in with the files. */
const optMore = (o) => {
  const at = o.changes.filter((x) => fileNamed(x) || /^\S+\.\w{1,8}$|\/$/.test(x));
  const then = o.then || o.changes.filter((x) => !at.includes(x)).join('. ');
  return (
    (then ? `<span class="dim">${inlineText(then).replace(/<\/?(button|a)\b[^>]*>/g, '')}</span>` : '') +
    (at.length ? `<span class="dim">${w('changes')} ${esc(at.join(', '))}</span>` : '')
  );
};
const asksHtml = (t, last) => {
  const l = t.report.asks;
  const many = l.length > 1;
  const n = answered(t);
  return (
    l
      .map(
        (a, i) =>
          `<div class="ask1"><div class="hi">${many ? `${i + 1}. ` : ''}${inlineText(a.question)}</div>${a.options.map((o, j) => `<button class="opt" data-pick="${t.id}:${i}:${j}"${many ? ` aria-pressed="${T.picks[t.id]?.[i] === j}"` : ''}${last ? '' : ' disabled'}><b>${j + 1}</b> ${esc(o.label)}${optMore(o)}</button>`).join('')}${last ? `<input type="text" class="own" data-keep="answer:${t.id}:${i}" placeholder="${w(a.options.length ? 'a_own' : 'a_type')}" aria-label="${esc(a.question)}">` : ''}</div>`,
      )
      .join('') +
    (last
      ? `<div class="acts"><button data-answers="${t.id}" class="${n === l.length ? 'main' : ''}"${n ? '' : ' disabled'}>${w(many ? 'a_send' : 'a_send1')}</button>${many ? `<span class="dim" data-count>${n} / ${l.length}</span>` : ''}</div>`
      : '')
  );
};
/* One question, one pick: what you typed goes along */
const pickText = (t, i, j) => {
  T.picks[t.id] = { [i]: +j };
  const x = `${t.report.asks[i].question}\n${answerTo(t, i)}`;
  delete T.picks[t.id];
  return x;
};

/* While typing only the count changes, so the text box is never redrawn under you */
function countAnswers(t) {
  if (!t) return;
  const b = document.querySelector(`[data-answers="${t.id}"]`);
  const n = answered(t);
  if (!b) return;
  b.disabled = !n;
  b.classList.toggle('main', n === t.report.asks.length);
  if (b.nextElementSibling) b.nextElementSibling.textContent = `${n} / ${t.report.asks.length}`;
}

/* The questions can be in a chat here or in one of Prep's */
const turnOf2 = (id) =>
  T.chats.flatMap((c) => c.turns).find((t) => t.id === id) ||
  R.preps.flatMap((p) => p.turns).find((t) => t.id === id);

async function sendAnswers(t) {
  const x = answersText(t);
  if (!x) return;
  if (
    t.mode
      ? await sendChat(x, {
          refs: [],
          mode: t.mode,
          ...(t.design
            ? { design: { screen: t.design.screen, version: t.design.version || t.design.from } }
            : {}),
        })
      : await prepReply(t.id, x)
  ) {
    dropAnswers(t);
    t.mode ? drawTalk() : drawPrep();
  }
}

/* What you said, then what came back: a block each, with the answer in short sections that each have a heading */
const youSaid = (t, tag = '') =>
  `<div class="who1"><b>${w('you')}</b>${tag}<span class="dim">${ago(t.at)}</span></div><div class="said">${esc(t.text).replace(/\n/g, '<br>')}${t.refs?.length ? `<div class="chips">${t.refs.map((x) => refChip(x)).join('')}</div>` : ''}</div>`;
const claudeSaid = (t) =>
  `<div class="who1 cl"><b>${AI[t.engine] || 'Claude'}</b>${t.took ? `<span class="dim">${Math.max(1, Math.round(t.took / 1000))}s</span>` : ''}${tokensHtml(t.tokens)}</div>`;
/* What an answer used. The number is what was new; a click shows all of it, on every answer at once, so two can be compared. */
const kilo = (n) =>
  n < 1000
    ? String(n)
    : n < 99950
      ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k'
      : n < 999500
        ? Math.round(n / 1000) + 'k'
        : (n / 1e6).toFixed(1) + 'M';
const modelName = (m) => {
  const x = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?:\[.*)?$/.exec(m);
  return x ? `${x[1][0].toUpperCase()}${x[1].slice(1)} ${x[2]}${x[3] ? '.' + x[3] : ''}` : m;
};

function tokensHtml(u) {
  if (!u || !(u.fresh + u.again + u.out)) return '';
  const all = store.get('tokens', false);
  const n = (x) => `<b>${kilo(x)}</b>`;
  const n2 = (x) => `<b>${esc(x)}</b>`;
  return `<button class="tok" data-tokens aria-expanded="${all}" title="${w('tk_why')}">${all ? `${u.model ? n2(modelName(u.model)) + ', ' : ''}${w('tk_fresh')} ${n(u.fresh)}, ${w('tk_again')} ${n(u.again)}, ${w('tk_out')} ${n(u.out)}` : lang === 'ko' ? `${w('tk')} ${kilo(u.fresh + u.out)}` : `${kilo(u.fresh + u.out)} ${w('tk')}`}</button>`;
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('[data-tokens]')) return;
  e.preventDefault();
  store.set('tokens', !store.get('tokens', false));
  R.on ? drawPrep() : drawTalk();
});
const diffText = (d) =>
  (d.order
    ? w('r_order')
    : (d.part
        ? `${w('r_part')}: `
        : d.goal
          ? `${w('goal')}: `
          : d.act
            ? `<span class="dim">${w('k_' + d.act)}</span> `
            : '') + esc(d.t)) + (d.was ? `<br><span class="dim">${w('r_was')} ${esc(d.was)}</span>` : '');

/* The files an answer talks about without having changed them, with what PL0T knows about each: the note at the top of the file, or else its kind and size */
function namedFiles(c, t, told) {
  const r = t.report;
  const text = [
    told ? t.full : '',
    ...r.did,
    ...r.found,
    r.next,
    ...r.asks.flatMap((a) => [
      a.question,
      ...a.options.flatMap((o) => [o.label, o.then || '', ...o.changes]),
    ]),
  ].join('\n');
  const own = new Set((t.files || []).map((f) => f.path));
  const l = [...new Set((text.match(PATHISH) || []).map(fileNamed))].filter((p) => p && !own.has(p));
  if (!l.length) return '';
  const made = (p) => c.turns.findIndex((x) => x.files?.some((f) => f.path === p && f.how === 'new'));
  const about = (p) => {
    const f = files.get(p);
    const m = made(p);
    return [
      f.note
        ? esc(f.note.length > 140 ? f.note.slice(0, 139) + '\u2026' : f.note)
        : `${esc(f.lang || '')}, ${num(f.lines, 'lines')}`,
      m >= 0 && c.turns[m] !== t ? w('madeHere') : '',
    ]
      .filter(Boolean)
      .join('. ');
  };
  return `<section class="sec"><h3>${w('named')}</h3><ul class="named">${l
    .slice(0, 6)
    .map((p) => `<li>${goBtn(p, esc(p))} <span class="dim">${about(p)}</span></li>`)
    .join('')}</ul></section>`;
}

function turnHtml(c, t, last) {
  const r = t.report;
  const sec = (k, v, cls = '') => `<section class="sec ${cls}"><h3>${w(k)}</h3>${v}</section>`;
  const many = (l) =>
    l.length === 1
      ? `<p>${inlineText(l[0])}</p>`
      : `<ul>${l.map((x) => `<li>${inlineText(x)}</li>`).join('')}</ul>`;
  const lv = level();
  const more = lv === 2 || T.more.has(t.id);
  const told = !!t.full && !(r && (r.did.length || r.steps.length || t.diff?.length || t.design?.version));
  let folded = 0; // told: nothing was changed or planned, so its own words are the answer and come first. Relaxed folds away what it chose, minimal the findings too
  let h = `<article class="turn">${youSaid(t, `<span class="tag">${t.step ? `${w('step')} ${t.step.n} / ${t.step.of}` : w('mode_' + t.mode)}</span>`)}${claudeSaid(t)}<div class="ans">`;
  if (t.running) return h + doing(t.doing, t.at, t.id) + '</div></article>';
  if (r) {
    if (t.mode === 'plan' && r.steps.length && !t.diff)
      h += sec(
        'planned',
        last && c.plan
          ? `<ol class="plsteps">${c.plan.steps
              .slice(0, 12)
              .map(
                (s, i) =>
                  `<li class="${s.done ? 'done' : ''}">${i + 1}. ${esc(s.title)}${s.blocks?.length ? ` <span class="dim">${num(s.blocks.length, 'k_actions')}</span>` : ''}</li>`,
              )
              .join(
                '',
              )}</ol>${c.plan.steps.length > 12 ? `<p class="dim">+${c.plan.steps.length - 12}</p>` : ''}`
          : `<p>${num(r.steps.length, 'stepsN')}</p>`,
      );
    if (t.diff?.length)
      h += sec(
        'pf_changed',
        t.diff
          .slice(0, 24)
          .map(
            (d) =>
              `<div class="gd ${{ '+': 'add', '-': 'del', '~': 'mod' }[d.k]}"><b>${d.k}</b><span>${diffText(d)}</span></div>`,
          )
          .join('') + (t.diff.length > 24 ? `<p class="dim">+${t.diff.length - 24}</p>` : ''),
      );
    if (t.odd) h += `<p class="warn">! ${num(t.odd, 'pf_odd')}</p>`;
    if (t.plan) h += `<div class="acts"><button data-blue="${t.id}">${w('bp_see')}</button></div>`;
    if (r.did.length) h += sec('did', many(r.did), 'lead');
    if (t.design?.version) h += `<div class="chips dsmade">${designChip(t.design)}</div>`;
    if (told) h += `<div class="md">${md(t.full)}</div>`;
  } else {
    if (t.design?.version) h += `<div class="chips dsmade">${designChip(t.design)}</div>`;
    if (t.full) h += `<div class="md">${md(t.full)}</div>`;
  }
  if (t.files?.length)
    h += sec(
      'filesL',
      `<div class="chips">${t.files.map((f) => fileChip((f.how === 'new' ? '+ ' : '') + f.path, f.off ? ' off' : '')).join('')}</div>${t.files.some((f) => f.off) ? `<p class="warn">! ${w('offPlan')}</p>` : ''}`,
    );
  if (r) {
    if (r.found.length) {
      if (more || (lv && !told)) h += sec('found', many(r.found));
      else folded += r.found.length;
    }
    if (r.decided.length && !more) folded += r.decided.length;
    else if (r.decided.length)
      h += sec(
        'decided',
        r.decided
          .map(
            (d) =>
              `<p>${inlineText(d.chose)}${d.instead ? ` <span class="dim">${w('insteadOf')} ${inlineText(d.instead)}</span>` : ''}${d.why ? `<br><span class="dim">${inlineText(d.why)}</span>` : ''}</p>`,
          )
          .join(''),
      );
    if (r.next) h += sec('next', `<p>${inlineText(r.next)}</p>`);
    h += namedFiles(c, t, told);
  }
  if (t.error) h += trouble(t, `<button data-again="${t.id}">${w('again')}</button>`);
  if (t.denied?.length)
    h += `<div class="say warn">${w(t.denied[0].net ? 'blockedNet' : 'blocked', t.engine || 'claude')}${t.denied.map((d) => preBox(d.command)).join('')}${last ? `<div class="acts"><button data-allow="${t.id}">${w(t.denied[0].net ? 'allowNet' : 'allowOnce')}</button></div>` : ''}</div>`;
  if (t.undone)
    h += `<div class="dim">${w('undone')}: ${t.undone.done.map(base).map(esc).join(', ') || '0'}${t.undone.kept.length ? `<div class="warn">${w('undoKept')}: ${t.undone.kept.map(base).map(esc).join(', ')}</div>` : ''}</div>`;
  const open = T.full.has(t.id);
  const n = (t.full || '').split('\n').length;
  const foot = `${cpBtn('turn:' + t.id)}${lv < 2 && (folded || T.more.has(t.id)) ? `<button data-more="${t.id}">${T.more.has(t.id) ? '[-]' : '[+]'} ${w('y_details')}</button>` : ''}${r && t.full && !told && (more || lv === 2) ? `<button data-full2="${t.id}">${open ? '[-]' : '[+]'} ${w('fullAnswer')}, ${num(n, 'lines')}</button>` : ''}${t.undo && !t.undone?.done.length ? `<button data-undo="${t.id}">&lt;- ${w('undoTurn')}</button>` : ''}${G.s?.groups?.some((g) => g.id === t.id) ? `<button data-gcommit="${t.id}">${w('g_commitThis')}</button>` : ''}`;
  if (foot) h += `<div class="foot2">${foot}</div>`;
  if (r && open && !told) h += `<div class="md">${md(t.full)}</div>`;
  if (r?.asks.length) h += asksBox(t, last);
  return h + '</div></article>';
}

const asksBox = (t, last) =>
  `<section class="askbox${last ? '' : ' past'}"><h3>${w('asks', t.engine || 'claude')}</h3>${asksHtml(t, last)}</section>`;
const inlineText = (s) => md(String(s)).replace(/^<p>|<\/p>$/g, '');
const refsBox = (at) =>
  T.refs[at].length ? `<div class="chips">${T.refs[at].map(refChip).join('')}</div>` : '';
const composer = (key, hint, button, extra, refs) =>
  `<form class="write" data-form="${key}">${refs}<div class="line"><textarea rows="${key === 'chat' || key.startsWith('prep:') ? 2 : 1}" data-keep="${key}" placeholder="${esc(hint)}" aria-label="${esc(hint)}"></textarea></div><div class="r">${extra || `<span class="modes">${engineBtn()}<span class="dim">${w('writeHint')}</span></span>`}<button class="main">${button}</button></div></form>`;
/* What the next message does, in words */
const modeSwitch = () =>
  `<div class="modes"><div class="seg" role="group" aria-label="${w('modeWhat')}">${['plan', 'design', 'code'].map((m) => `<button type="button" data-mode="${m}" aria-pressed="${S.mode === m}" title="${keyText('mode_' + m)}">${w('mode_' + m)}</button>`).join('')}</div>${engineBtn()}<span class="dim">${w('mode_' + S.mode + '_why')}</span></div>`;

/* The chat stays at its newest line, also when the panel or the text box changes size. Scrolling up lets go; scrolling back down holds on again. */
function keepDown(sc) {
  let was = { h: 0, c: 0, t: 0 };
  const see = () => {
    was = { h: sc.scrollHeight, c: sc.clientHeight, t: sc.scrollTop };
  };
  sc.addEventListener(
    'scroll',
    () => {
      const same = sc.scrollHeight === was.h && sc.clientHeight === was.c;
      if (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 30) T.stick = true;
      else if (same && sc.scrollTop < was.t) T.stick = false;
      see();
    },
    { passive: true },
  );
  const o = new ResizeObserver(() => {
    if (T.stick && chatNow()) sc.scrollTop = sc.scrollHeight;
    see();
  });
  for (const x of [sc, ...sc.children]) o.observe(x);
}

function drawChat() {
  const el = bodyOf('chat');
  if (!el || el.closest('.pane').hidden) return;
  if (!el.firstChild) {
    el.innerHTML =
      '<div class="t1"></div><div class="scroll" tabindex="-1"><div class="t3"></div></div><div class="t4"></div>';
    keepDown(el.children[1]);
  }
  const [a, sc, d] = el.children;
  const [c3] = sc.children;
  const c = chatNow();
  const p = c?.plan;
  put(
    a,
    T.chats.length || R.preps.some((x) => x.plan.parts.length)
      ? `<div class="chead"><button class="pick1 big" data-allchats title="${w('ln_chats')}"><span>${esc(c ? planName(c) : w('newOne'))}</span> v</button><span class="gap"></span>${c ? `<button data-newchat>+ ${w('newChat')}</button>` : ''}</div>`
      : '',
  );
  a.hidden = !a.last;
  put(
    c3,
    c && !c.turns.length && p
      ? `<div class="blank"><p class="hi">${esc(p.goal)}</p><p class="dim">${w('ln_empty')}</p></div>`
      : c
        ? c.turns.map((t, i) => turnHtml(c, t, i === c.turns.length - 1)).join('')
        : howTo(),
  );
  const work = running() || T.chats.some((x) => x.building);
  const plan = S.mode === 'plan';
  const ds = S.mode === 'design';
  const scr = ds && screenNow();
  if (ds && !D.d) loadDesign();
  put(
    d,
    (c?.trouble || c?.unsaved
      ? `<div class="todo slim">${planWarn({ trouble: c.trouble, unsaved: c.unsaved })}</div>`
      : '') +
      todo(c) +
      composer(
        'chat',
        ds
          ? scr
            ? `${w('ds_hintChange')} ${screenName(scr)}`
            : w('ds_hint')
          : w(plan ? (p ? 'hint_change' : 'hint_plan') : p ? 'hint_code2' : 'hint_code'),
        work
          ? w('waiting')
          : ds
            ? w(scr ? 'ds_change' : 'ds_draw')
            : w(plan ? (p ? 'sendChange' : 'sendPlan') : p && nextStep(p) >= 0 ? 'r_send' : 'sendCode'),
        modeSwitch(),
        refsBox('chat'),
      ),
  );
  {
    const b = d.querySelector('form .r>button');
    b.disabled = !!work;
    b.classList.toggle('main', plan || ds || !p || nextStep(p) < 0);
  }
  const now = c?.id || '';
  if (c && T.stick) sc.scrollTop = sc.scrollHeight;
  else if (now !== sc.dataset.of) sc.scrollTop = 0;
  sc.dataset.of = now;
}

async function sendChat(text, more = {}) {
  text = text.trim();
  if (!text) return false;
  if (running()) {
    say(w('busy'));
    return false;
  }
  const refs = more.refs || T.refs.chat;
  if ((more.mode || S.mode) === 'design') {
    const at = more.design || { screen: screenNow()?.id || null, version: verNow(screenNow())?.id || null };
    T.follow = true;
    const x = await api('draw', { chat: T.chat, text, refs, options: agentOptions(), ...at }).catch((e) => {
      say(e.message, 5000);
      return { failed: true };
    });
    if (x.failed || x.empty) return false;
    if (x.busy) {
      say(w('busy'));
      return false;
    }
    if (!more.refs) T.refs.chat = [];
    T.stick = true;
    S.mode = 'design';
    if (!Tiles.has(S.tree, 'design') && !elsewhere('design', { do: 'see' }) && !narrow()) {
      showPane('design');
      focusPane('chat');
    }
    drawTalk();
    return true;
  }
  const r = await api('say', {
    ...(T.issue && text.startsWith(`#${T.issue.n} `) ? { issue: T.issue } : {}),
    chat: T.chat,
    mode: S.mode,
    text,
    refs,
    options: agentOptions(),
    ...more,
  }).catch((e) => {
    say(e.message, 5000);
    return { failed: true };
  });
  if (r.trouble) {
    say(w('pf_' + r.trouble), 6000);
    return false;
  }
  if (r.failed || r.busy || r.empty) return false;
  if (!more.refs) {
    T.refs.chat = [];
    T.issue = null;
  }
  if (r.chat) pickChat(r.chat);
  T.stick = true;
  drawTalk();
  return true;
}

let talkOf = '';
const pickChat = (id) => {
  if (id !== T.chat) toAll({ do: 'chat', id });
  T.chat = id;
  store.set('chat:' + talkOf, id);
};

function setMode(m, focus = true) {
  if (elsewhere('chat', { do: 'mode', m })) return;
  S.mode = m;
  keepPanes();
  if (!Tiles.has(S.tree, 'chat')) showPane('chat');
  drawTalk();
  if (focus) focusPrompt('chat');
}

const savePlan = (c) => {
  api('plan', { chat: c.id, plan: c.plan }).catch(() => {});
  drawTalk();
};

async function buildPlan() {
  const c = chatNow();
  const to = untilStep(c.plan);
  if (to < 0) return;
  S.mode = 'code';
  keepPanes();
  T.stick = true;
  drawTalk();
  const r = await api('build', { chat: c.id, until: c.plan.steps[to].id, options: agentOptions() }).catch(
    (e) => {
      say(e.message, 5000);
      return {};
    },
  );
  if (r.busy) say(w('busy'));
  if (r.trouble) say(w('pf_' + r.trouble), 6000);
}

// ---------- Ask: inquiries as posts and threads ----------
const stateOf = (p) => (p.comments.some((c) => c.running) ? 'answering' : p.solved ? 'solved' : 'open');
const pState = (p) => {
  const s = stateOf(p);
  return `<span class="tag ${s}">${w('st_' + s)}</span>`;
};
const upBtn = (x, attr) =>
  `<button class="up${x.up ? ' on' : ''}" data-up="${attr}" aria-pressed="${!!x.up}" title="${w('useful')}">^</button>`;

function postList() {
  const q = T.find.toLowerCase();
  const hit = (p) =>
    !q ||
    [p.title, p.text, ...p.refs.map((r) => r.path), ...p.comments.map((c) => c.text)].some((x) =>
      x.toLowerCase().includes(q),
    );
  const useful = (p) => (p.up ? 1 : 0) + p.comments.filter((c) => c.up).length;
  const sorts = {
    active: (a, b) => b.active - a.active,
    new: (a, b) => b.at - a.at,
    useful: (a, b) => useful(b) - useful(a) || b.active - a.active,
    open: (a, b) => b.active - a.active,
  };
  const list = T.posts
    .filter(hit)
    .filter((p) => T.sort !== 'open' || !p.solved)
    .sort(sorts[T.sort]);
  return (
    list
      .map((p) => {
        const a = p.comments.find((c) => c.by === 'claude' && c.text);
        return `<article class="post">${upBtn(p, p.id)}<div><button class="ptitle" data-post="${p.id}">${esc(p.title)}</button>${a ? `<p class="dim two">${esc(a.text.replace(/[`*#]/g, '').slice(0, 180))}</p>` : ''}<div class="meta">${pState(p)}<span>${num(p.comments.length, 'replies')}</span><span>${ago(p.active)}</span>${p.refs.map((r) => (r.el ? refChip(r) : fileChip(r.path))).join('')}</div></div></article>`;
      })
      .join('') ||
    `<div class="blank"><p class="hi">${w(T.posts.length ? 'noHits' : 'blank_ask')}</p><p class="dim">${T.posts.length ? '' : w('mode_ask_why')}</p></div>`
  );
}

function commentHtml(p, c, depth) {
  const kids = p.comments.filter((x) => x.parent === c.id);
  const shut = T.folded.has(c.id);
  const below = (x) => p.comments.filter((y) => y.parent === x.id).reduce((n, y) => n + 1 + below(y), 0);
  let h = `<div class="cm ${c.by}"><button class="rail" data-fold2="${c.id}" aria-label="${w(shut ? 'unfold' : 'fold')}"></button><div><div class="who"><button data-fold2="${c.id}">${shut ? '[+]' : '[-]'}</button> <b>${c.by === 'claude' ? AI[c.engine] || 'Claude' : w('you')}</b> <span class="dim">${c.running ? '' : ago(c.at)}${shut && kids.length ? ', ' + num(below(c), 'replies') : ''}</span>${c.running || shut ? '' : tokensHtml(c.tokens)}</div>`;
  if (shut) return h + '</div></div>';
  if (c.running) h += doing(c.doing, c.at, c.id);
  else if (c.error) h += trouble(c, `<button data-retry="${c.id}">${w('again')}</button>`);
  if (c.text && !c.running) h += `<div class="md">${md(c.text)}</div>`;
  if (!c.running)
    h += `<div class="cacts">${upBtn(c, p.id + ':' + c.id)}<button data-reply="${c.id}">${w('reply')}</button>${c.text ? `${cpBtn(`reply:${p.id}:${c.id}`)}<button data-toprompt="${c.id}">${w('toPrompt')}</button>` : ''}</div>`;
  if (T.replyTo === c.id) h += replyBox(p, c.id);
  return (
    h +
    (kids.length ? `<div class="kids">${kids.map((k) => commentHtml(p, k, depth + 1)).join('')}</div>` : '') +
    '</div></div>'
  );
}

const replyBox = (p, id) =>
  composer(
    'reply:' + (id || p.id),
    w('hint_reply'),
    w('reply'),
    id ? `<button type="button" data-cancel>${w('cancel')}</button>` : '',
    (T.replyTo || null) === id ? refsBox('ask') : '',
  );

function drawAsk() {
  const el = bodyOf('ask');
  if (!el || el.closest('.pane').hidden) return;
  if (!el.firstChild) el.innerHTML = '<div class="t1"></div><div class="scroll" tabindex="-1"></div>';
  const [a, sc] = el.children;
  const p = T.posts.find((x) => x.id === T.post);
  const key = p ? p.id : 'list';
  const at = sc.dataset.of === key ? sc.scrollTop : p ? 0 : T.listTop || 0;
  if (sc.dataset.of === 'list' && p) T.listTop = sc.scrollTop;
  if (p) {
    put(
      a,
      `<div class="r bar2"><button data-posts>&lt; ${w('allPosts')}</button><span class="gap"></span><button data-solved>${w(p.solved ? 'reopenPost' : 'markSolved')}</button><button data-droppost title="${w('deletePost')}" aria-label="${w('deletePost')}">x</button></div>`,
    );
    put(
      sc,
      `<article class="post big">${upBtn(p, p.id)}<div><h1>${esc(p.title)}</h1><div class="meta">${pState(p)}<span>${num(p.comments.length, 'replies')}</span><span>${ago(p.at)}</span>${p.refs.map((r) => (r.el ? refChip(r) : fileChip(r.path))).join('')}</div>${p.text ? `<div class="md">${md(p.text)}</div>` : ''}</div></article>${replyBox(p, null)}<div class="thread">${p.comments
        .filter((c) => !c.parent)
        .map((c) => commentHtml(p, c, 0))
        .join('')}</div>`,
    );
  } else {
    put(
      a,
      `<div class="r bar2"><button class="main" data-write>+ ${w('newPost')}</button><input type="search" data-keep="findpost" placeholder="${w('findPost')}" aria-label="${w('findPost')}"><select data-sort aria-label="${w('sort')}">${['active', 'new', 'useful', 'open'].map((k) => `<option value="${k}"${T.sort === k ? ' selected' : ''}>${w('sort_' + k)}</option>`).join('')}</select></div>`,
    );
    put(
      sc,
      (T.writing
        ? `<form class="write newpost" data-form="post">${refsBox('ask')}<input data-keep="title" placeholder="${w('hint_title')}" aria-label="${w('hint_title')}" maxlength="300"><textarea rows="2" data-keep="body" placeholder="${w('hint_body')}" aria-label="${w('hint_body')}"></textarea><div class="r"><button type="button" data-cancel>${w('cancel')}</button><button class="main">${w('postIt')}</button></div></form>`
        : '') + postList(),
    );
  }
  sc.dataset.of = key;
  sc.scrollTop = at;
}

const talkTitle = (id) =>
  id === 'chat'
    ? chatNow()
      ? planName(chatNow())
      : ''
    : id === 'ask'
      ? T.posts.find((p) => p.id === T.post)?.title || ''
      : '';
let titled = '';

function drawTalk() {
  if (!P) return;
  drawAsk();
  drawChat();
  const now = talkTitle('chat') + '\n' + talkTitle('ask');
  if (now !== titled) {
    titled = now;
    drawTitles();
  }
  drawState();
  drawBlueprint();
  drawLine();
  if (!document.querySelector('#line li:hover')) hintFiles([]);
}

/* The first block of the bottom line: what Claude is doing. Click it to go there. */
function drawState() {
  const el = $('state');
  if (!el) return;
  const r = running();
  const b = T.chats.find((c) => c.building);
  const asks = T.posts.filter((p) => stateOf(p) === 'answering').length;
  const held = T.chats.find((c) => c.paused);
  const st = r?.turn.step;
  const text = st
    ? `${w('building')} ${st.n} / ${st.of}`
    : r
      ? w(
          r.turn.mode === 'plan' ? 'st_planning' : r.turn.mode === 'design' ? 'st_drawing' : 'st_coding',
          r.turn.engine || 'claude',
        )
      : b
        ? w('do_work')
        : asks
          ? `${w('st_answers')} ${asks}`
          : held
            ? w('st_held')
            : w('st_idle');
  const busy = !!(r || b || asks);
  el.className = busy ? 'busy' : held ? 'held' : '';
  el.textContent = text;
  el.title = '';
  el.onclick = () => {
    if (r || b || held) {
      pickChat((r?.chat || b || held).id);
      showPane('chat');
    } else showPane(asks ? 'ask' : 'chat');
    drawTalk();
  };
  document.title = (busy ? '* ' : '') + P.name + ' - PL0T';
}

function resetTalk() {
  for (const e of document.querySelectorAll('.body.talk')) e.innerHTML = '';
  $('prep').innerHTML = '';
  drawPrep();
}

// ---------- pointing at things ----------
const refFor = (path, fn) => {
  const x = fn != null && files.get(path)?.funcs.find((k) => k.id === fn);
  return x ? { path, fn: plainTitle(x).trim().replace(/\(.*/, '') || w('runsNow'), line: x.line } : { path };
};
const tidyRef = (r) => ({ ...r, path: r.path.replace(/\/$/, '') || '.' });

/* Goes to whichever of Chat and Inquiries you used last */
function addRef(r) {
  r = tidyRef(r);
  const at = Tiles.has(S.tree, S.into) ? S.into : Tiles.has(S.tree, 'chat') ? 'chat' : S.into;
  const l = T.refs[at];
  if (elsewhere(at, { do: 'ref', pane: at, r })) return;
  if (!l.some((x) => x.path === r.path && x.fn === r.fn)) l.push(r);
  if (at === 'ask' && !T.post) T.writing = true;
  if (!Tiles.has(S.tree, at)) showPane(at);
  drawTalk();
  say(`${w('attachedTo')} ${w('p_' + at)}: ${r.fn ? r.fn + ', ' : ''}${base(r.path)}`);
}

function askAbout(r) {
  if (elsewhere('ask', { do: 'askabout', r })) return;
  T.post = null;
  T.writing = true;
  if (r) T.refs.ask = [tidyRef(r)];
  focusPrompt('ask');
}

function focusPrompt(id = Tiles.has(S.tree, S.into) ? S.into : 'chat') {
  if (elsewhere(id, { do: 'prompt', pane: id })) return;
  if (!placed.panes[id]) showPane(id);
  if (id === 'ask' && !T.post) T.writing = true;
  drawTalk();
  focusPane(id);
  bodyOf(id)
    .querySelector(
      id === 'ask' && !T.post ? '[data-keep="title"]' : id === 'ask' ? 'textarea' : '.t4 textarea',
    )
    ?.focus({ preventScroll: true });
}

function stopRun() {
  const r = running();
  if (r) api('stop', { id: r.turn.id }).catch(() => {});
}

// ---------- what clicks, typing and forms do ----------
$('main').addEventListener('input', (e) => {
  const k = e.target.dataset.keep;
  if (!k) return;
  T.draft[k] = e.target.value;
  if (k.startsWith('answer:')) countAnswers(turnOf2(k.split(':')[1]));
  if (e.target.matches('textarea')) tall(e.target);
  if (k === 'findpost' && !e.isComposing) {
    T.find = e.target.value;
    drawTalk();
  }
});
$('main').addEventListener('change', (e) => {
  const t = e.target;
  if (t.matches('[data-sort]')) {
    T.sort = t.value;
    drawTalk();
  }
});
$('main').addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form]');
  if (f) {
    e.preventDefault();
    submitTalk(f.dataset.form);
  }
});

/* The box is empty the moment you send. Waiting for the answer first isn't safe: the page can be drawn again meanwhile, with a new box in it.
   When it couldn't be sent, your words come back, in front of what you typed since. */
async function sendBox(key, send) {
  const was = T.draft[key] || '';
  const fill = (x) => {
    if (x) T.draft[key] = x;
    else delete T.draft[key];
    for (const f of document.querySelectorAll(`[data-keep="${CSS.escape(key)}"]`)) {
      f.value = x;
      if (f.matches('textarea')) tall(f);
    }
  };
  fill('');
  let ok = false;
  try {
    ok = await send(was.trim());
  } finally {
    if (!ok && was) fill([was, T.draft[key]].filter(Boolean).join('\n'));
  }
  return ok;
}

async function submitTalk(form) {
  const v = (k) => (T.draft[k] || '').trim();
  const clear = (...ks) => {
    for (const k of ks) {
      delete T.draft[k];
      for (const x of document.querySelectorAll(`[data-keep="${CSS.escape(k)}"]`)) x.value = '';
    }
  };
  if (form === 'chat') {
    const t = chatNow()?.turns.at(-1);
    const set = t?.report?.asks.length ? answersText(t) : '';
    const ok = await sendBox('chat', (x) => sendChat([set, x].filter(Boolean).join('\n\n')));
    if (ok) {
      if (set) dropAnswers(t);
      drawTalk();
    }
    return;
  }
  if (form === 'post') {
    if (!v('title')) return;
    const r = await api('post', {
      title: v('title'),
      text: v('body'),
      refs: T.refs.ask,
      options: agentOptions(),
      chat: T.chat,
    }).catch((x) => say(x.message, 5000));
    if (r?.post) {
      clear('title', 'body');
      T.refs.ask = [];
      T.writing = false;
      T.post = r.post;
      drawTalk();
      focusPane('ask');
    }
    return;
  }
  const id = form.slice(6);
  if (!v(form)) return;
  const ok = await sendBox(
    form,
    async (x1) =>
      !!(
        await api('reply', {
          post: T.post,
          parent: id === T.post ? null : id,
          text:
            x1 +
            (T.refs.ask.length
              ? '\n\n' +
                T.refs.ask
                  .map((x) =>
                    x.el
                      ? `"${x.el.text || x.el.name}" (${x.el.sel})`
                      : '`' + x.path + '`' + (x.fn ? ` (${x.fn})` : ''),
                  )
                  .join(' ')
              : ''),
          options: agentOptions(),
          chat: T.chat,
        }).catch((x) => say(x.message, 5000))
      )?.comment,
  );
  if (ok) {
    T.refs.ask = [];
    T.replyTo = null;
    drawTalk();
  }
}

function talkKey(e) {
  // true when handled. Enter sends, Shift+Enter makes a new line
  const f = e.target.closest('[data-form]');
  if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return false;
  if (e.target.matches('.own')) {
    e.preventDefault();
    if (e.isComposing) return true;
    const t = turnOf2(e.target.dataset.keep.split(':')[1]);
    const i = t.report.asks.findIndex((a, k) => !answerTo(t, k));
    if (i < 0) sendAnswers(t);
    else document.querySelector(`[data-keep="answer:${t.id}:${i}"]`).focus();
    return true;
  }
  if (e.target.matches('.bare')) {
    e.preventDefault();
    e.target.blur();
    return true;
  }
  if (!f || e.shiftKey) return false;
  if (e.target.matches('[data-keep="title"]')) {
    e.preventDefault();
    f.querySelector('textarea').focus();
    return true;
  }
  if (e.target.matches('textarea')) {
    e.preventDefault();
    f.closest('#prep') ? f.requestSubmit() : submitTalk(f.dataset.form);
    return true;
  }
  return false;
}

$('main').addEventListener('click', async (e) => {
  const t = e.target.closest('.talk button');
  if (!t) return;
  const d = t.dataset;
  const c = chatNow();
  const p = T.posts.find((x) => x.id === T.post);
  const has = (k) => k in d;
  const go = (a, b) => {
    api(a, b).catch((x) => say(x.message, 5000));
  };
  if (has('unref')) {
    T.refs[t.closest('.pane').dataset.pane].splice(+d.unref, 1);
    drawTalk();
  } else if (has('mode')) setMode(d.mode);
  else if (has('stop')) go('stop', { id: d.stop });
  else if (has('accounts')) openSettings('accounts');
  else if (has('gcommit')) commitTurn(d.gcommit);
  else if (has('newscreen')) {
    pickScreen(null);
    focusPrompt('chat');
  } else if (has('screens')) {
    e.stopPropagation();
    const b = t.getBoundingClientRect();
    openMenu(
      b.left,
      b.bottom + 4,
      screens().map((x) => [
        '',
        () => pickScreen(x.id),
        '',
        `${esc(screenName(x))} <small>${num(x.versions.length, 'ds_versionsN')}</small>`,
      ]),
    );
  } else if (has('newchat')) {
    pickChat(null);
    focusPrompt('chat');
  } else if (has('allchats')) {
    e.stopPropagation();
    const b = t.getBoundingClientRect();
    chatMenu(b.left, b.bottom + 4);
  } else if (has('importmenu')) {
    e.stopPropagation();
    const b = t.getBoundingClientRect();
    prepMenu(b.left, b.bottom + 4);
  } else if (has('refresh')) takePlan(c.from.prep, c.from.parts, c.id);
  else if (has('run')) buildPlan();
  else if (has('pick')) {
    const [id, i, j] = d.pick.split(':');
    const x = c.turns.find((y) => y.id === id);
    const a = x.report.asks[i];
    const ds = x.design && { screen: x.design.screen, version: x.design.version || x.design.from };
    if (x.report.asks.length > 1) {
      const k = (T.picks[id] ||= {});
      if (k[i] === +j) delete k[i];
      else k[i] = +j;
      drawTalk();
    } else if (await sendChat(pickText(x, i, j), { refs: [], mode: x.mode, ...(ds ? { design: ds } : {}) }))
      dropAnswers(x);
  } else if (has('answers')) sendAnswers(c.turns.find((y) => y.id === d.answers));
  else if (has('again')) {
    const x = c.turns.find((y) => y.id === d.again);
    sendChat(x.text, {
      refs: x.refs,
      mode: x.mode,
      ...(x.design
        ? { design: { screen: x.design.screen, version: x.design.from, fresh: x.design.fresh } }
        : {}),
    });
  } else if (has('allow')) {
    const x = c.turns.find((y) => y.id === d.allow);
    sendChat(`${w('sayAllowed')}\n${x.denied.map((y) => y.command).join('\n')}`, {
      mode: 'code',
      refs: [],
      allow: x.id,
    });
  } else if (has('undo')) {
    if (await sure(w('undoSure'))) go('undo', { chat: c.id, turn: d.undo });
  } else if (has('more')) {
    T.stick = false;
    T.more.has(d.more) ? T.more.delete(d.more) : T.more.add(d.more);
    drawTalk();
  } else if (has('full2')) {
    T.stick = false;
    T.full.has(d.full2) ? T.full.delete(d.full2) : T.full.add(d.full2);
    drawTalk();
  } else if (has('write')) {
    T.writing = !T.writing;
    drawTalk();
    if (T.writing) focusPrompt('ask');
  } else if (has('post')) {
    T.post = d.post;
    T.writing = false;
    T.replyTo = null;
    drawTalk();
  } else if (has('posts')) {
    T.post = null;
    T.replyTo = null;
    drawTalk();
  } else if (has('cancel')) {
    T.writing = false;
    T.replyTo = null;
    T.refs.ask = [];
    drawTalk();
  } else if (has('reply')) {
    T.replyTo = T.replyTo === d.reply ? null : d.reply;
    drawTalk();
    if (T.replyTo) bodyOf('ask').querySelector(`[data-keep="reply:${T.replyTo}"]`)?.focus();
  } else if (has('fold2')) {
    T.folded.has(d.fold2) ? T.folded.delete(d.fold2) : T.folded.add(d.fold2);
    drawTalk();
  } else if (has('retry'))
    go('retry', { post: p.id, comment: d.retry, options: agentOptions(), chat: T.chat });
  else if (has('up')) {
    const [pid, cid] = d.up.split(':');
    const q = T.posts.find((x) => x.id === pid);
    const x = cid ? q.comments.find((y) => y.id === cid) : q;
    x.up = !x.up;
    go('mark', { post: pid, comment: cid, what: 'up', on: x.up });
    drawTalk();
  } else if (has('solved')) {
    p.solved = !p.solved;
    go('mark', { post: p.id, what: 'solved', on: p.solved });
    drawTalk();
  } else if (has('droppost')) {
    if (await sure(w('deletePostSure'))) go('dropPost', { post: p.id });
  } else if (has('toprompt')) {
    const x = p.comments.find((y) => y.id === d.toprompt);
    T.draft.chat = `${w('fromAsk')} "${p.title}":\n${x.text}\n\n`;
    T.refs.chat = [...p.refs];
    setMode('code');
    const f = bodyOf('chat').querySelector('[data-keep="chat"]');
    f.value = T.draft.chat;
    tall(f);
  }
});

/* Yes-or-no question, in the app rather than the browser's own box */
function sure(text, yes = w('yes')) {
  return new Promise((ok) => {
    const b = document.createElement('div');
    b.className = 'sure';
    b.innerHTML = `<div role="alertdialog" aria-modal="true"><p>${esc(text)}</p><div class="acts"><button data-n>${w('cancel')}</button><button class="main" data-y>${esc(yes)}</button></div></div>`;
    const end = (v) => {
      b.remove();
      removeEventListener('keydown', k, true);
      ok(v);
    };
    const k = (e) => {
      if (e.code === 'Escape') {
        e.stopPropagation();
        end(false);
      }
    };
    b.onclick = (e) => {
      if (e.target.closest('[data-y]')) end(true);
      else if (e.target === b || e.target.closest('[data-n]')) end(false);
    };
    addEventListener('keydown', k, true);
    document.body.append(b);
    b.querySelector('[data-y]').focus();
  });
}

/* Pointing at a step shows its files on the map */
const hintFiles = (list, n) => {
  const want = new Set(list.filter((f) => files.has(f)).map(visible));
  for (const b of document.querySelectorAll('.blk')) b.classList.toggle('hint', want.has(b.dataset.id));
  const on = want.size ? n : 0;
  if (on !== hinted) {
    hinted = on;
    drawLegend(on);
  }
};
let hinted = 0;

function takeTalk(d, root) {
  talkOf = root;
  T.chats = d.chats || [];
  T.posts = d.posts || [];
  T.chat = store.get('chat:' + root, null);
  if (!chatNow())
    T.chat = [...T.chats].sort((a, b) => (b.active || b.at) - (a.active || a.at))[0]?.id || null;
}

function hear(m) {
  // news from the app's engine
  const swap = (list, x) => {
    const i = list.findIndex((y) => y.id === x.id);
    if (i < 0) list.unshift(x);
    else list[i] = x;
  };
  if (m.type === 'chat') {
    const isNew = !T.chats.some((c) => c.id === m.chat.id);
    swap(T.chats, m.chat);
    if (isNew && !m.quiet) {
      T.chat = m.chat.id;
      T.stick = true;
      if (!SOLO) store.set('chat:' + talkOf, T.chat);
    }
    const t = m.chat.turns.at(-1);
    if (
      t?.design &&
      T.chat === m.chat.id &&
      (t.running || t.design.version) &&
      D.screen !== t.design.screen &&
      T.follow
    )
      pickScreen(t.design.screen);
    if (t && !t.running) T.follow = false;
    drawTalk();
    if (t?.design) drawDesign();
  }
  if (m.type === 'post') {
    swap(T.posts, m.post);
    drawTalk();
  }
  if (m.type === 'gone') {
    T.chats = T.chats.filter((c) => c.id !== m.gone);
    T.posts = T.posts.filter((p) => p.id !== m.gone);
    if (T.chat === m.gone) T.chat = null;
    if (T.post === m.gone) T.post = null;
    drawTalk();
  }
  if (m.type === 'signin') signinNews(m.signin);
}
