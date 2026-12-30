/* Draws the blocks, the wires and the line below them. */
import * as PLAN from '../../../shared/plan.js';
import { esc } from '../../shared/dom.js';
import { inlineText, md } from '../../shared/markdown.js';
import { put } from '../../shared/parts.js';
import { base, dirOf, num, w } from '../../shared/text.js';
import { files } from '../../shell/state.js';
import { flagText, flagsOf } from '../chat/plan.js';
import { level } from '../map/links.js';
import { bpLayout, bpWires } from './layout.js';

const bpKinds = Object.keys(PLAN.KINDS);

export const bpLine = (x) =>
  String(x ?? '')
    .trim()
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\s*\n\s*/g, '\\n');
export const bpAim = (x) =>
  String(x ?? '')
    .trim()
    .replace(/\s*\n\s*/g, ' ')
    .replace(/\|/g, '\\|');

export function bpBuild(bp) {
  const { doc, now } = bp.s;
  const flags = bp.s.flags || [];
  const marks = bp.s.marks || new Map();
  const warn = (ids) => flagsOf(flags, ids);
  const gets = (id) => (doc.passes || []).filter((x) => x[2] === id);
  let n = 0;
  bp.all.innerHTML = doc.parts
    .map(
      (p) =>
        (p.title ? `<h2 class="bpart" data-part="${p.id}">${esc(p.title)}</h2>` : '') +
        p.steps
          .map((s) => {
            n++;
            const bad = warn([s.id, ...s.blocks.map((b) => b.id)]).length;
            const shut = bp.isShut(s.id);
            return (
              `<section class="bframe${s.done ? ' done' : now === s.id ? ' now' : ''}${shut ? ' shut' : ''}" data-frame="${s.id}"><div class="bfh"><button class="tog" tabindex="-1" data-shut1="${s.id}" aria-expanded="${!shut}" aria-label="${w(shut ? 'unfold' : 'fold')}">${shut ? '[+]' : '[-]'}</button><button class="bname" tabindex="-1" data-step1="${s.id}"><span class="mark">${s.done ? '[x]' : now === s.id ? '[&gt;]' : ''}</span> ${n}. ${esc(s.title || w('bp_noname'))}</button><span class="dim">${bad && shut ? '<span class="warn">!</span> ' : ''}${s.blocks.length ? num(s.blocks.length, 'k_actions') : ''}</span></div>${s.blocks.length || shut ? '' : `<div class="bnone">${s.touch.map((f) => `<span class="dim">${esc(f)}</span>`).join(', ') || `<span class="dim">${w('bp_noacts')}</span>`}${bp.can ? `<button tabindex="-1" data-bp="layout" data-id="${s.id}">${w('bp_layout')}</button><button tabindex="-1" data-bp="addto" data-id="${s.id}">+ ${w('bp_action')}</button>` : ''}</div>`}</section>` +
              (shut
                ? ''
                : s.blocks
                    .map((b) => {
                      const code = PLAN.KINDS[b.kind];
                      const main = b.fn || (code ? base(b.target) : b.target);
                      const side = code ? (b.fn ? base(b.target) : dirOf(b.target)) : '';
                      const m = marks.get(b.id);
                      return `<div class="bn k-${b.kind}${m ? ' m-' + m : ''}" role="button" tabindex="-1" data-b="${b.id}" title="${esc(PLAN.aimText(b))}"><div class="bh"><span>${m ? `<b>${m === 'new' ? '+' : '*'}</b> ` : ''}${w('k_' + b.kind)}</span><i>${esc(side)}</i>${warn([b.id]).length ? '<b class="warn">!</b>' : ''}</div><div class="bt">${esc(main)}</div>${b.role ? `<div class="br">${esc(b.role)}</div>` : ''}${b.why && level() ? `<div class="bw">${esc(b.why)}</div>` : ''}${
                        gets(b.id).length || b.out
                          ? `<div class="bpins"><div>${gets(b.id)
                              .map(
                                (x, i) =>
                                  `<span data-get="${i}"><em>${w('bp_getsS')}</em> ${esc(x[3] || x[1])}</span>`,
                              )
                              .join(
                                '',
                              )}</div><div>${b.out ? `<span data-give><em>${w('bp_givesS')}</em> ${esc(b.out)}</span>` : ''}</div></div>`
                          : ''
                      }${bp.can ? `<u class="bpin o" data-pin="order" data-say="${w('bp_pinOrder')}"></u>${b.out ? `<u class="bpin d${(doc.passes || []).some((x) => x[0] === b.id) ? '' : ' idle'}" data-pin="pass" data-say="${w('bp_pinPass')}"></u>` : ''}` : ''}</div>`;
                    })
                    .join(''))
            );
          })
          .join(''),
    )
    .join('');
  bp.el = new Map([...bp.all.querySelectorAll('.bn')].map((e) => [e.dataset.b, e]));
  bp.tall = new Map([...bp.el].map(([id, e]) => [id, e.offsetHeight]));
  bp.pins = new Map();
  for (const [id, e] of bp.el) {
    const mid = (x) => x.offsetTop + x.offsetHeight / 2;
    const h = e.querySelector('.bh');
    const g = e.querySelector('[data-give]');
    bp.pins.set(id + ' in', mid(h));
    bp.pins.set(id + ' out', mid(h));
    if (g) bp.pins.set(id + ' give', mid(g));
    for (const x of e.querySelectorAll('[data-get]')) bp.pins.set(`${id} get:${x.dataset.get}`, mid(x));
  }
  bpPlace(bp);
}

export function bpPlace(bp) {
  const L = (bp.L = bpLayout(bp.doc, (id) => bp.tall.get(id) || 100, {
    cols: (bp.cols ||= bp.fitCols()),
    at: bp.at,
    shut: (id) => bp.isShut(id),
  }));
  const set = (e, o) =>
    Object.assign(e.style, Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v + 'px'])));
  for (const f of L.frames)
    set(bp.all.querySelector(`[data-frame="${f.id}"]`), { left: f.x, top: f.y, width: f.w, height: f.h });
  for (const p of L.parts) set(bp.all.querySelector(`[data-part="${p.id}"]`), { left: 0, top: p.y });
  for (const [id, e] of bp.el) {
    const b = L.box.get(id);
    set(e, { left: b.x, top: b.y });
    for (const [q, k] of [
      ['.o', 'out'],
      ['.d', 'give'],
    ]) {
      const x = e.querySelector('.bpin' + q);
      if (x) x.style.top = bp.pins.get(`${id} ${k}`) - 9 + 'px';
    }
  }
  bpDrawWires(bp);
}

function bpDrawWires(bp) {
  const L = bp.L;
  bp.wires = bpWires(bp.doc, L, (id, k) => bp.pins.get(`${id} ${k}`) ?? bp.pins.get(id + ' in') ?? 12);
  bp.svg.innerHTML =
    `<defs><marker id="${bp.arrow}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z"/></marker></defs>` +
    bp.wires
      .map(
        (x, i) =>
          `<g class="wire ${x.k}" data-wire="${i}"><path class="grab" d="${x.d}"/><path d="${x.d}"${x.k === 'order' ? ` marker-end="url(#${bp.arrow})"` : ''}/>${x.k === 'pass' ? `<circle cx="${x.from[0]}" cy="${x.from[1]}" r="4"/><circle cx="${x.to[0]}" cy="${x.to[1]}" r="4"/>` : ''}</g>`,
      )
      .join('') +
    '<path class="pull" hidden/>';
  bpMark(bp);
}

/* What is picked, and everything it's wired to, stands out */
export function bpMark(bp) {
  const s = bp.sel;
  const id = s?.id;
  const near = new Set();
  [...bp.svg.querySelectorAll('.wire')].forEach((g, i) => {
    const x = bp.wires[i];
    const on =
      s?.t === 'act'
        ? x.a === id || x.b === id
        : s?.t === 'wire' &&
          x.k === s.k &&
          x.a === s.a &&
          x.b === s.b &&
          (x.k === 'order' || (x.x === s.x && x.z === s.z));
    g.classList.toggle('on', !!on);
    if (on) {
      near.add(x.a);
      near.add(x.b);
    }
  });
  bp.svg.classList.toggle('dimmed', !!s && s.t !== 'step');
  for (const [k, e] of bp.el || []) {
    e.classList.toggle('pick', s?.t === 'act' && k === id);
    e.classList.toggle('near', near.has(k) && k !== id);
  }
  for (const f of bp.all.querySelectorAll('.bframe'))
    f.classList.toggle('pick', s?.t === 'step' && f.dataset.frame === id);
}

export function bpDrawTools(bp) {
  const odd = (bp.s.flags || []).length;
  put(
    bp.tools,
    `<button data-bp="out" aria-label="Zoom out">-</button><button data-bp="in" aria-label="Zoom in">+</button><button data-bp="fit">${w('fit')}</button>${Object.keys(bp.at).length ? `<button data-bp="tidy" title="${w('bp_tidyWhy')}">${w('tidy')}</button>` : ''}${bp.can ? `<button data-bp="step">+ ${w('step')}</button>` : ''}${bp.can && bp.undo.length ? `<button data-bp="undo">${w('bp_undo')}</button>` : ''}${odd ? `<button data-bp="bad" class="warn" aria-expanded="${bp.list === 'bad'}">! ${num(odd, 'bp_flags')}</button>` : ''}<button data-bp="key" aria-expanded="${bp.list === 'key'}">${w('bp_key')}</button>`,
  );
}

export function bpDrawFoot(bp) {
  const s = bp.sel;
  const b = bp.act;
  const st = bp.step;
  bp.foot.hidden = !s && !bp.list;
  if (bp.foot.hidden) return;
  if (!bp.edit && bp.list) return put(bp.foot, bp.list === 'key' ? bpKeyList(bp) : bpBadList(bp));
  if (bp.edit) {
    if (bp.edit.made !== bp.edit.for) {
      bp.edit.made = bp.edit.for;
      put(bp.foot, bpForm(bp));
      bp.foot.querySelector('input,select,textarea')?.focus();
    }
    return;
  }
  const can = bp.can;
  const x = `<button class="x2" data-bp="none" aria-label="${w('close')}" title="${w('close')}">x</button>`;
  const line = (k, v) => (v ? `<dt>${w(k)}</dt><dd>${v}</dd>` : '');
  const flags = (ids) =>
    flagsOf(bp.s.flags, ids)
      .map((f) => `<p class="warn">! ${esc(flagText(f))}</p>`)
      .join('');
  const go = (id) => `<button class="go" data-bpgo="${id}">${esc(bp.nameOf(id))}</button>`;
  if (b) {
    const pass = bp.doc.passes || [];
    const code = PLAN.KINDS[b.kind];
    const known = code && files.has(b.target);
    put(
      bp.foot,
      `<div class="chead"><span class="akind">${w('k_' + b.kind)}</span>${code ? `<button class="chip file"${known ? ` data-open="${esc(b.target)}"` : ' disabled'}>${esc(b.target)}</button>` : ''}<b class="hi">${esc(b.fn || (code ? '' : b.target))}</b><span class="gap"></span>${x}</div><dl>${line('bp_role', b.role && inlineText(b.role))}${line('bp_why', b.why && inlineText(b.why))}${line(
        'bp_gets',
        pass
          .filter((y) => y[2] === b.id)
          .map((y) => `${esc(y[3] || y[1])} <span class="dim">${w('bp_from')}</span> ${go(y[0])}`)
          .join('<br>'),
      )}${line(
        'bp_gives',
        b.out &&
          `${esc(b.out)}${
            pass
              .filter((y) => y[0] === b.id)
              .map((y) => ` <span class="dim">-&gt;</span> ${go(y[2])}`)
              .join('') || ` <span class="dim">${w('bp_unused')}</span>`
          }`,
      )}${line(
        'bp_next',
        PLAN.orderOf(bp.doc)
          .filter((y) => y[0] === b.id)
          .map((y) => go(y[1]))
          .join(', '),
      )}</dl>${flags([b.id])}${can ? `<div class="acts"><button data-bp="edit">${w('y_edit')}</button><button data-bp="after">+ ${w('bp_after')}</button><button data-bp="ask">${w('r_about')}</button><button data-bp="cut">${w('remove')}</button></div>` : ''}`,
    );
  } else if (st) {
    put(
      bp.foot,
      `<div class="chead"><span class="akind">${w('step')}</span><b class="hi">${esc(st.title || w('bp_noname'))}</b><span class="gap"></span>${x}</div>${st.detail ? `<div class="md">${md(st.detail)}</div>` : ''}<dl>${line('doneWhen', st.check && inlineText(st.check))}</dl>${flags([st.id, ...st.blocks.map((y) => y.id)])}${can ? `<div class="acts"><button data-bp="edit">${w('y_edit')}</button><button data-bp="addto" data-id="${st.id}">+ ${w('bp_action')}</button><button data-bp="step">+ ${w('bp_stepAfter')}</button><button data-bp="ask">${w('r_about')}</button><button data-bp="up">${w('r_up')}</button><button data-bp="down">${w('r_down')}</button><button data-bp="cut">${w('remove')}</button></div>` : ''}`,
    );
  } else {
    const y = bp.wires.find(
      (v) => v.k === s.k && v.a === s.a && v.b === s.b && (v.k === 'order' || (v.x === s.x && v.z === s.z)),
    );
    if (!y) {
      bp.sel = null;
      bp.foot.hidden = true;
      return;
    }
    put(
      bp.foot,
      `<div class="chead"><span class="akind">${w(y.k === 'pass' ? 'bp_hands' : 'bp_order')}</span><span>${go(y.a)} <span class="dim">${y.k === 'pass' ? `- ${esc(y.x)} -&gt;` : '-&gt;'}</span> ${go(y.b)}</span><span class="gap"></span>${x}</div>${can ? (y.mine ? `<div class="acts"><button data-bp="cut">${w('remove')}</button></div>` : `<p class="dim">${w('bp_auto')}</p>`) : ''}`,
    );
  }
}

/* Every problem, step by step. Picking one shows its block and keeps the list open. */
function bpBadList(bp) {
  const f = bp.s.flags || [];
  const n = f.filter((x) => x.id).length;
  const x = `<button class="x2" data-bp="nolist" aria-label="${w('close')}" title="${w('close')}">x</button>`;
  const row = (y, id) =>
    `<li class="${bp.sel?.id === id ? 'on' : ''}"><button class="bprow" data-bpbad="${esc(id)}"><b>${esc(bp.nameOf(id))}</b><span class="warn">${esc(flagText(y))}</span><span class="dim">${w('fx_' + y.code)}</span></button>${bp.can && !/^(loop|loose|nouser)$/.test(y.code) ? `<button data-bpmend="${esc(id)}" data-code="${y.code}">${w('y_edit')}</button>` : ''}</li>`;
  const steps = PLAN.stepsOf(bp.doc)
    .map((s, i) => {
      const l = f.filter((y) => y.id === s.id || s.blocks.some((b) => b.id === y.id));
      return l.length
        ? `<h3>${i + 1}. ${esc(s.title || w('bp_noname'))}</h3><ul class="bplist">${l.map((y) => row(y, y.id)).join('')}</ul>`
        : '';
    })
    .join('');
  return `<div class="chead"><b class="hi">${f.length ? num(f.length, 'bp_flags') : w('bp_noflags')}</b><span class="gap"></span>${n && bp.can ? `<button class="main" data-bp="mend">${w('bp_mend')}</button>` : ''}${x}</div>${f
    .filter((y) => !y.id)
    .map((y) => `<p class="warn">! ${num(+y.t, 'pf_odd')}</p>`)
    .join('')}${steps}`;
}

/* What the lines and signs mean, each beside a small drawing of it */
function bpKeyList(bp) {
  const art = (x) => `<svg width="56" height="18" viewBox="0 0 56 18" aria-hidden="true">${x}</svg>`;
  const l = [
    ['order', art('<path class="ko" d="M4 9H46"/><path class="kf" d="M44 5L52 9L44 13z"/>')],
    [
      'hands',
      art(
        '<path class="kp" d="M6 9H50"/><circle class="kd" cx="6" cy="9" r="4"/><circle class="kd" cx="50" cy="9" r="4"/>',
      ),
    ],
    ['square', art('<rect class="kf2" x="23" y="4" width="10" height="10"/>')],
    ['dot', art('<circle class="kd" cx="20" cy="9" r="5"/><circle class="kp" cx="38" cy="9" r="4.5"/>')],
    ['marks', '<span class="acc">[&gt;]</span> <span class="ok">[x]</span>'],
    ['bad', '<b class="warn">!</b>'],
  ];
  return `<div class="chead"><b class="hi">${w('bp_key')}</b><span class="gap"></span><button class="x2" data-bp="nolist" aria-label="${w('close')}" title="${w('close')}">x</button></div><dl class="bpkey">${l.map(([k, a]) => `<dt>${a}</dt><dd>${w('bk_' + k)}</dd>`).join('')}</dl>`;
}

function bpForm(bp) {
  const e = bp.edit;
  const f = (name, label, value, more = '') =>
    `<label><span class="dim">${w(label)}</span><input type="text" name="${name}" value="${esc(value || '')}" ${more} spellcheck="false" autocomplete="off"></label>`;
  const acts = `<div class="acts"><button class="main">${w(e.isNew ? 'r_add' : 'r_save')}</button><button type="button" data-bp="noedit">${w('cancel')}</button></div>`;
  if (e.t === 'step') {
    const s = e.isNew ? {} : bp.step;
    return `<form class="bpform" data-bpform>${f('title', 'r_title', s.title, 'required')}<label><span class="dim">${w('r_detail')}</span><textarea name="about" rows="3">${esc(s.detail || '')}</textarea></label>${f('check', 'doneWhen', s.check)}${acts}</form>`;
  }
  const b = e.isNew ? { kind: 'edit' } : bp.act;
  return `<form class="bpform" data-bpform><label><span class="dim">${w('bp_kind')}</span><select name="kind">${bpKinds.map((k) => `<option value="${k}"${k === b.kind ? ' selected' : ''}>${w('k_' + k)}</option>`).join('')}</select></label>${f('aim', 'bp_aim', b.target ? PLAN.aimText(b) : '', `required placeholder="lib/count.js#countItems(cart) > number"`)}${f('role', 'bp_role', b.role)}${f('why', 'bp_why', b.why)}${acts}</form>`;
}
