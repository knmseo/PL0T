'use strict';

/* The plan line: the plan of the chat you're in, down the left edge of Dev, whichever panels are open. Each step is a dot. Pressing one shows what is in that step.
   Where building stops is a mark on the line: drag it, or set it from a step. This is the only place where you choose a plan, a step or a stop. */
const LN = { open: null, wide: store.get('lineWide', false), drag: null, sig: '' }; // open: 'plan' or the id of a step
const lineStep = () => {
  const p = chatNow()?.plan;
  const i = p ? p.steps.findIndex((s) => s.id === LN.open) : -1;
  return i < 0 ? null : { p, i, s: p.steps[i] };
};
const progress = (p) => `${p.steps.filter((s) => s.done).length}/${p.steps.length}`;
/* Chats and plans, the ones you used last first */
const chatsNow = () => [...T.chats].sort((a, b) => (b.active || b.at) - (a.active || a.at));

function drawLine() {
  const el = $('line');
  const on =
    !!P && !R.on && !SOLO && (T.chats.some((c) => c.plan) || R.preps.some((x) => x.plan.parts.length));
  document.body.classList.toggle('lined', on);
  document.body.classList.toggle('lwide', on && LN.wide && !narrow());
  el.hidden = !on;
  if (!on) return closeStep();
  el.style.top = $('main').offsetTop + 'px';
  el.style.bottom = innerHeight - $('main').offsetTop - $('main').offsetHeight + 'px';
  const c = chatNow();
  const p = c?.plan;
  const n = p ? nextStep(p) : -1;
  const to = p ? untilStep(p) : -1;
  const busy = !!running() || T.chats.some((x) => x.building);
  const wide = LN.wide && !narrow();
  const bad = c && (c.trouble || c.unsaved || prepNewer(c));
  let part = null;
  if (LN.drag) return;
  const html = `<button class="lplan" data-ln="plan" aria-expanded="${LN.open === 'plan'}" data-tip="${esc(p ? planName(c) : w('ln_none'))}"><b>${w('plan1')}</b><span class="dim">${bad ? '<b class="warn">!</b> ' : ''}${p ? progress(p) : '-'}</span></button>
    <ol>${(p?.steps || [])
      .map((s, i) => {
        const head = s.part && s.part !== part ? `<li class="lpart">${wide ? esc(s.part) : ''}</li>` : '';
        part = s.part;
        const go = !s.done && i >= n && i <= to;
        const now = i === n;
        return `${head}<li class="${s.done ? 'done' : now ? 'now' : ''}${go ? ' go' : ''}${c.building && now ? ' busy' : ''}" data-files="${esc(s.files.map((f) => f.replace(/^\+\s*/, '')).join('|'))}"><button data-ln="${s.id}" data-i="${i}" aria-expanded="${LN.open === s.id}" aria-label="${w('step')} ${i + 1}: ${esc(s.title)}" data-tip="${esc(`${i + 1}. ${s.title || w('bp_noname')}`)}"><i></i><span>${i + 1}${wide ? `. ${esc(s.title || w('bp_noname'))}` : ''}</span>${!s.done && stepFlags(c.flags, s).length ? '<b class="warn">!</b>' : ''}</button></li>${i === to && n >= 0 ? `<li class="lstop" role="slider" tabindex="0" aria-orientation="vertical" aria-valuemin="${n + 1}" aria-valuemax="${p.steps.length}" aria-valuenow="${to + 1}" aria-label="${w('until1')}" data-tip="${w('ln_stop')}"><span>${w('ln_stopS')}</span></li>` : ''}`;
      })
      .join('')}</ol>
    <div class="lfoot">${p && n < 0 ? `<span class="ok" data-tip="${w('allDone')}">${w('pl_done')}</span>` : n >= 0 ? (busy ? `<button data-ln="halt">${w('stop')}</button>` : `<button class="main" data-ln="build" data-tip="${esc(buildText(p))}">${wide ? esc(buildText(p)) : `${w('build')}<br>${n === to ? n + 1 : `${n + 1}-${to + 1}`}`}</button>`) : ''}${narrow() || !p ? '' : `<button class="x2" data-ln="wide" aria-pressed="${wide}" data-tip="${w(wide ? 'ln_slim' : 'ln_wide')}" aria-label="${w(wide ? 'ln_slim' : 'ln_wide')}">${wide ? '&lt;' : '&gt;'}</button>`}</div>`;
  if (html !== el.last) {
    const f = el.contains(document.activeElement) && document.activeElement;
    const key = f && (f.dataset.ln || 'stop');
    const ol = el.querySelector('ol');
    const at = ol?.scrollTop;
    el.innerHTML = html;
    el.last = html;
    if (at) el.querySelector('ol').scrollTop = at;
    if (key)
      (key === 'stop'
        ? el.querySelector('.lstop')
        : el.querySelector(`[data-ln="${CSS.escape(key)}"]`)
      )?.focus({ preventScroll: true });
    $('lineTip').hidden = true;
  }
  drawStep();
}

const buildText = (p) => {
  const from = nextStep(p) + 1;
  const to = untilStep(p) + 1;
  return lang === 'ko'
    ? `${from}${from === to ? '' : `~${to}`}단계 ${w('build')}`
    : `${w('build')} ${from === to ? `${w('step').toLowerCase()} ${from}` : `${w('steps')} ${from} ${w('to')} ${to}`}`;
};

// ---------- what is in it ----------
function planBox(c) {
  const p = c?.plan;
  const others = chatsNow().filter((x) => x !== c && x.plan);
  const preps = R.preps.filter((x) => x.plan.parts.length).sort((x, y) => y.active - x.active);
  const row = (x) =>
    `<li><button data-lnplan="${x.id}"><span>${esc(planName(x))}</span> <span class="dim">${progress(x.plan)}, ${w('pl_' + planState(x))}</span></button></li>`;
  return `<div class="chead"><span class="akind">${w('plan1')}</span>${p ? stateTag(c) : ''}<span class="gap"></span><button class="x2" data-ln="close" aria-label="${w('close')}" title="${w('close')}">x</button></div>${planWarn({ trouble: c?.trouble, unsaved: c?.unsaved, flags: c?.flags })}
    ${p ? `<textarea class="bare hi" rows="1" data-lngoal aria-label="${w('goal')}">${esc(p.goal)}</textarea>${c.paused && !c.building ? `<p class="warn">! ${w('why_' + c.paused)}</p>` : ''}${prepNewer(c) ? `<p class="warn">! ${w('prepChanged')} <button data-ln="refresh">${w('takeNew')}</button></p>` : ''}<p class="dim">${[planSource(c), c.file ? `.pl0t/plans/${esc(c.file)}` : ''].filter(Boolean).join('<br>')}</p><div class="acts"><button data-ln="add">+ ${w('step')}</button><button data-ln="blue">${w('p_blueprint')}</button>${cpBtn('plan')}</div>` : `<p>${w('ln_none')}</p>`}
    ${others.length ? `<h3>${w('ln_others')}</h3><ul class="lnrows">${others.slice(0, 30).map(row).join('')}</ul>` : ''}${
      preps.length
        ? `<h3>${w('importPrep')}</h3><ul class="lnrows">${preps
            .slice(0, 12)
            .map(
              (x) =>
                `<li><button data-lnprep="${x.id}"><span>${esc(prepTitle(x))}</span> <span class="dim">${num(stepCount(x.plan), 'stepsN')}</span></button></li>`,
            )
            .join('')}</ul>`
        : ''
    }`;
}

function stepBox(c, { p, i, s }) {
  const n = nextStep(p);
  const to = untilStep(p);
  const busy = !!running() || T.chats.some((x) => x.building);
  const fl = s.done ? [] : c.flags;
  const list = s.blocks?.length ? s.touch || [] : s.files;
  const range = n === i ? `${w('step').toLowerCase()} ${i + 1}` : '';
  return `<div class="chead"><span class="akind">${w('step')} ${i + 1} / ${p.steps.length}</span>${s.part ? `<span class="dim">${esc(s.part)}</span>` : ''}${s.done ? `<span class="tag solved">${w('pl_done')}</span>` : i === n ? `<span class="tag answering">${w(c.building ? 'now1' : 'next')}</span>` : ''}<span class="gap"></span>${cpBtn('step:' + s.id, 'x2')}<button class="x2" data-ln="prev"${i ? '' : ' disabled'} aria-label="${w('ln_prev')}" title="${w('ln_prev')}">^</button><button class="x2" data-ln="next"${i < p.steps.length - 1 ? '' : ' disabled'} aria-label="${w('ln_next')}" title="${w('ln_next')}">v</button><button class="x2" data-ln="close" aria-label="${w('close')}" title="${w('close')}">x</button></div>
    <textarea class="bare hi" rows="1" data-lnstep="${s.id}" aria-label="${w('r_title')}" placeholder="${w('r_title')}">${esc(s.title)}</textarea>${s.design ? `<div class="chips">${designChip(s.design)}</div>` : ''}${s.detail ? `<div class="md">${md(s.detail)}</div>` : ''}${s.check ? `<p><span class="lab">${w('doneWhen')}</span> ${inlineText(s.check)}</p>` : ''}${actionList(p, s, fl)}${flagsOf(
      fl,
      [s.id],
    )
      .map((f) => `<div class="warn">! ${esc(flagText(f))}</div>`)
      .join('')}${list.length ? `<div class="chips">${list.map((f) => fileChip(f)).join('')}</div>` : ''}
    <div class="acts">${s.done ? '' : `<button class="main" data-ln="buildto"${busy ? ' disabled' : ''}>${esc(i === n ? buildText({ ...p, until: s.id }) : lang === 'ko' ? `${i + 1}단계까지 ${w('build')}` : `${w('build')} ${w('to')} ${w('step').toLowerCase()} ${i + 1}`)}</button>${i === to ? `<span class="acc">${w('stops1')}</span>` : `<button data-ln="stophere">${w('stopHere')}</button>`}`}<button data-ln="tick">${w(s.done ? 'markTodo' : 'markDone')}</button><button data-ln="ask">${w('r_about')}</button>${s.blocks?.length ? `<button data-ln="seeblue">${w('p_blueprint')}</button>` : ''}<button data-ln="cut"${busy ? ' disabled' : ''}>${w('remove')}</button></div>`;
}

function drawStep() {
  const el = $('stepbox');
  const c = chatNow();
  const at = LN.open === 'plan' ? true : lineStep();
  if (!LN.open || !at || $('line').hidden) {
    if (LN.open) LN.open = null;
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const f = el.contains(document.activeElement) && document.activeElement;
  if (!f || !f.matches('textarea')) {
    const k = f && f.dataset.ln;
    put(el, LN.open === 'plan' ? planBox(c) : stepBox(c, at));
    el.querySelectorAll('textarea').forEach(tall);
    if (f && !el.contains(document.activeElement)) {
      const b = k && el.querySelector(`[data-ln="${k}"]:not(:disabled)`);
      (b || el.querySelector('[data-ln=close]')).focus({ preventScroll: true });
    }
  }
  const l = $('line').getBoundingClientRect();
  const dot =
    $('line')
      .querySelector(`[data-ln="${CSS.escape(LN.open)}"]`)
      ?.getBoundingClientRect() || l;
  el.style.left = l.right + 6 + 'px';
  el.style.maxHeight = l.height - 8 + 'px';
  el.style.top = Math.max(l.top + 4, Math.min(dot.top - 10, l.bottom - el.offsetHeight - 4)) + 'px';
}

function closeStep(focus) {
  const was = LN.open;
  LN.open = null;
  $('stepbox').hidden = true;
  $('lineTip').hidden = true;
  for (const b of $('line').querySelectorAll('[aria-expanded=true]'))
    b.setAttribute('aria-expanded', 'false');
  if ($('line').last) $('line').last = '';
  if (focus && was)
    $('line')
      .querySelector(`[data-ln="${CSS.escape(was)}"]`)
      ?.focus();
}

function openStep(id) {
  LN.open = id;
  $('line').last = '';
  $('stepbox').last = null;
  drawLine();
}

function stopAt(i) {
  const c = chatNow();
  const p = c?.plan;
  const n = p ? nextStep(p) : -1;
  if (n < 0) return;
  i = Math.max(n, Math.min(p.steps.length - 1, i));
  if (untilStep(p) === i && p.until) return;
  p.until = p.steps[i].id;
  savePlan(c);
}

// ---------- clicks, dragging the mark, keys ----------
async function lineDo(what, d) {
  const c = chatNow();
  const at = lineStep();
  const p = c?.plan;
  if (what === 'close') return closeStep(true);
  if (what === 'wide') {
    LN.wide = !LN.wide;
    store.set('lineWide', LN.wide);
    return drawLine();
  }
  if (what === 'build') {
    closeStep();
    return buildPlan();
  }
  if (what === 'halt') {
    const r = running();
    if (r) api('stop', { id: r.turn.id }).catch(() => {});
    return;
  }
  if (what === 'refresh') {
    closeStep();
    return takePlan(c.from.prep, c.from.parts, c.id);
  }
  if (what === 'blue') {
    closeStep();
    return showPane('blueprint');
  }
  if (what === 'add') {
    const s = { id: 'n' + Date.now().toString(36), title: '', files: [], done: false };
    p.steps.push(s);
    openStep(s.id);
    $('stepbox').querySelector('textarea').focus();
    return;
  }
  if (!at) return openStep(what);
  const { i, s } = at;
  if (what === 'prev' || what === 'next') {
    const o = p.steps[i + (what === 'next' ? 1 : -1)];
    if (o) openStep(o.id);
  } else if (what === 'stophere') stopAt(i);
  else if (what === 'buildto') {
    p.until = s.id;
    closeStep();
    buildPlan();
  } else if (what === 'tick') {
    s.done = !s.done;
    $('stepbox').last = null;
    savePlan(c);
  } else if (what === 'ask') {
    closeStep();
    sayInChat({ text: `${w('r_aboutText')} ${i + 1}, "${s.title}": `, mode: 'plan' });
  } else if (what === 'seeblue') {
    closeStep();
    showPane('blueprint');
    drawBlueprint();
    BP.one?.goTo(s.id);
  } else if (what === 'cut') {
    if (!(await sure(`${w('ln_cutSure')} ${i + 1}. ${s.title}`, w('remove')))) return;
    p.steps.splice(p.steps.indexOf(s), 1);
    closeStep();
    savePlan(c);
  } else LN.open === what ? closeStep(true) : openStep(what);
}

for (const el of [$('line'), $('stepbox')])
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t || t.disabled) return;
    const d = t.dataset;
    if (d.ln) {
      if (t.closest('#line') && !/^(build|halt|wide)$/.test(d.ln))
        return LN.open === d.ln ? closeStep(true) : openStep(d.ln);
      lineDo(d.ln, d);
    } else if (d.lnplan) {
      pickChat(d.lnplan);
      T.stick = true;
      closeStep();
      drawTalk();
    } else if (d.lnprep) {
      closeStep();
      importPlan(d.lnprep);
    } else if (d.showdesign) {
      closeStep();
      showDesign(d.showdesign);
    } else if ('go' in d || 'jump' in d) closeStep();
  });
$('stepbox').addEventListener('input', (e) => {
  if (e.target.matches('textarea')) tall(e.target);
});
$('stepbox').addEventListener('change', (e) => {
  const c = chatNow();
  const t = e.target;
  const v = t.value.trim().replace(/\s*\n\s*/g, ' ');
  if ('lngoal' in t.dataset) {
    if (v) c.plan.goal = v;
  } else {
    const s = c.plan.steps.find((x) => x.id === t.dataset.lnstep);
    if (!s) return;
    if (v) s.title = v;
    else if (!s.title) c.plan.steps = c.plan.steps.filter((x) => x !== s);
  }
  savePlan(c);
});
document.addEventListener('pointerdown', (e) => {
  if (LN.open && !e.target.closest('#line,#stepbox,#menu,.sure')) {
    if ($('stepbox').contains(document.activeElement)) document.activeElement.blur();
    const s = lineStep();
    if (s && !s.s.title) {
      s.p.steps.splice(s.i, 1);
    }
    closeStep();
    drawLine();
  }
});
/* The name of what is under the mouse, and its files on the map */
const lineTip = (t) => {
  const tip = $('lineTip');
  const x = t?.closest?.('#line [data-tip]');
  if (!x || LN.drag || (LN.wide && x.dataset.i)) {
    tip.hidden = true;
    return;
  }
  const r = x.getBoundingClientRect();
  tip.textContent = x.dataset.tip;
  tip.hidden = !!LN.open;
  tip.style.left = $('line').getBoundingClientRect().right + 6 + 'px';
  tip.style.top = r.top + r.height / 2 - 14 + 'px';
};
for (const [ev, on] of [
  ['pointerover', 1],
  ['pointerout', 0],
  ['focusin', 1],
  ['focusout', 0],
])
  $('line').addEventListener(ev, (e) => {
    lineTip(on ? e.target : null);
    const l = e.target.closest('li[data-files]');
    if (l && P) hintFiles(on ? l.dataset.files.split('|') : [], +l.firstElementChild.dataset.i + 1);
  });
$('line').addEventListener('pointerdown', (e) => {
  const m = e.target.closest('.lstop');
  if (!m || e.button) return;
  e.preventDefault();
  m.focus();
  const dots = [...$('line').querySelectorAll('button[data-i]')];
  const n = nextStep(chatNow().plan);
  LN.drag = { i: +m.getAttribute('aria-valuenow') - 1 };
  document.body.classList.add('dragging');
  m.classList.add('held');
  const move = (x) => {
    let best = LN.drag.i;
    let near = Infinity;
    for (const b of dots) {
      const r = b.getBoundingClientRect();
      const d = Math.abs(r.top + r.height - x.clientY);
      if (+b.dataset.i >= n && d < near) {
        near = d;
        best = +b.dataset.i;
      }
    }
    if (best === LN.drag.i) return;
    LN.drag.i = best;
    dots[best].closest('li').after(m);
    for (const b of dots)
      b.closest('li').classList.toggle(
        'go',
        +b.dataset.i >= n && +b.dataset.i <= best && !b.closest('li').classList.contains('done'),
      );
    m.setAttribute('aria-valuenow', best + 1);
  };
  const end = (x) => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', end);
    removeEventListener('pointercancel', end);
    document.body.classList.remove('dragging');
    const i = LN.drag.i;
    LN.drag = null;
    $('line').last = '';
    if (x.type === 'pointerup') stopAt(i);
    drawLine();
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
});
/* Up and down walk the dots, Enter opens one, S stops there, Escape closes. On the mark, up and down move it. */
$('line').addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const c = e.code;
  const stop = e.target.matches('.lstop');
  const l = [...$('line').querySelectorAll('.lplan,li>button,.lstop,.lfoot button')];
  const i = l.indexOf(e.target.closest('button,.lstop'));
  const way = { ArrowDown: 1, ArrowUp: -1 }[c];
  const done = () => {
    e.preventDefault();
    e.stopPropagation();
  };
  if (way && stop) {
    done();
    stopAt(untilStep(chatNow().plan) + way);
  } else if (way) {
    done();
    const b = l[i + way];
    if (b) {
      b.focus();
      if (LN.open && b.dataset.ln && !/^(build|halt|wide)$/.test(b.dataset.ln)) openStep(b.dataset.ln);
    }
  } else if (c === 'KeyS' && e.target.dataset.i) {
    done();
    stopAt(+e.target.dataset.i);
  } else if (c === 'Escape') {
    done();
    if (LN.open) closeStep(true);
    else focusPane(S.focus);
  } else if (/Enter|Space/.test(c)) e.stopPropagation();
});
$('stepbox').addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  e.stopPropagation();
  if (e.key === 'Escape') {
    e.preventDefault();
    if (e.target.matches('textarea')) e.target.blur();
    closeStep(true);
  } else if (e.key === 'Enter' && e.target.matches('textarea') && !e.isComposing) {
    e.preventDefault();
    e.target.blur();
  }
});

/* From the keyboard: to the next step */
function toPlanLine() {
  drawLine();
  const b = $('line').querySelector('li.now button') || $('line').querySelector('.lplan');
  if ($('line').hidden || !b) return say(w('ln_none'));
  b.focus();
}

/* The chat's name opens this: every chat, and the few things you can do with them */
function chatMenu(x, y) {
  const c = chatNow();
  const l = chatsNow().slice(0, 40);
  const sign = (k) => (k === c ? '&gt;' : '&nbsp;');
  openMenu(x, y, [
    [
      'newChat',
      () => {
        pickChat(null);
        focusPrompt('chat');
      },
      '',
      `&nbsp; + ${w('newOne')}`,
    ],
    ...(R.preps.some((k) => k.plan.parts.length)
      ? [['importPrep', () => setTimeout(() => prepMenu(x, y)), '', `&nbsp; ${w('importPrep')}`]]
      : []),
    ...(c
      ? [
          [
            'deleteChat',
            async () => {
              if (await sure(w(c.file ? 'pf_dropSure' : 'deleteChatSure')))
                api('dropChat', { chat: c.id }).catch((e) => say(e.message, 5000));
            },
            '',
            `&nbsp; ${w('deleteChat')}`,
          ],
        ]
      : []),
    ...(l.length ? [null] : []),
    ...l.map((k) => [
      '',
      () => {
        pickChat(k.id);
        T.stick = true;
        drawTalk();
      },
      '',
      `${sign(k)} ${esc(planName(k).slice(0, 70))} <small>${k.plan ? `${w('plan1').toLowerCase()} ${progress(k.plan)}, ` : ''}${ago(k.active || k.at)}</small>`,
    ]),
  ]);
}

const prepMenu = (x, y) =>
  openMenu(
    x,
    y,
    R.preps
      .filter((k) => k.plan.parts.length)
      .sort((a, b) => b.active - a.active)
      .slice(0, 12)
      .map((k) => [
        '',
        () => importPlan(k.id),
        '',
        `${esc(prepTitle(k))} <small>${num(stepCount(k.plan), 'stepsN')}</small>`,
      ]),
  );
