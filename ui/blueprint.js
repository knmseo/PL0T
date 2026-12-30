'use strict';

/* The blueprint: a plan drawn as blocks and wires. One panel in Dev, one tab in Prep; both are this class.
   Every answer that made a plan keeps its own blueprint. The newest is the one you can change, and what gets built.
   A change is sent as the same lines Claude writes (core/plan.js), so there is only one way to change a plan. Where blocks sit is yours alone and never leaves this computer. */
const bpKinds = Object.keys(PLAN.KINDS);
const bpNew = (doc) => PLAN.nextId(PLAN.idsOf(doc), 'a');
const bpLine = (x) =>
  String(x ?? '')
    .trim()
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\s*\n\s*/g, '\\n');
const bpAim = (x) =>
  String(x ?? '')
    .trim()
    .replace(/\s*\n\s*/g, ' ')
    .replace(/\|/g, '\\|');

class Blueprint {
  /* what(): what to show -> { key, doc, flags, old, marks, now, top, empty }. todo: { send(text, was), ask(text) } */
  constructor(host, what, todo) {
    Object.assign(this, {
      host,
      what,
      todo,
      key: null,
      sel: null,
      edit: null,
      list: null,
      view: { x: 0, y: 0, z: 1 },
      at: {},
      shut: {},
      undo: [],
      cols: 0,
      wires: [],
      arrow: 'bpa' + ++Blueprint.count,
    });
    host.classList.add('bp');
    host.innerHTML =
      '<div class="bptop"></div><div class="bpview" tabindex="0"><div class="bpworld"><svg class="bplines"></svg><div class="bpall"></div></div><div class="bpnone"></div><div class="bptools"></div></div><div class="bpfoot"></div>';
    [this.top, this.pane, this.foot] = host.children;
    [this.world, this.none, this.tools] = this.pane.children;
    [this.svg, this.all] = this.world.children;
    this.listen();
    new ResizeObserver(() => this.resized()).observe(this.pane);
  }

  static count = 0; // each drawing has an arrowhead of its own: one that sits in a hidden panel can't be used

  get act() {
    return this.sel?.t === 'act' ? PLAN.actsOf(this.doc).find((b) => b.id === this.sel.id) : null;
  }

  get step() {
    return this.sel?.t === 'step' ? PLAN.stepsOf(this.doc).find((s) => s.id === this.sel.id) : null;
  }

  get can() {
    return !this.s.old;
  }

  keep() {
    if (this.key) store.set('bp:' + this.key, { at: this.at, shut: this.shut });
  }

  // ---------- drawing ----------
  draw() {
    const s = (this.s = this.what());
    if (!this.host.isConnected) return;
    const fresh = s.key !== this.key;
    if (fresh) {
      const k = store.get('bp:' + s.key, {});
      Object.assign(this, {
        key: s.key,
        at: k.at || {},
        shut: k.shut || {},
        sel: null,
        edit: null,
        list: null,
        undo: [],
        drawn: '',
        auto: true,
        quiet: null,
      });
    }
    this.doc = s.doc;
    put(this.top, s.top || '');
    this.top.hidden = !s.top;
    this.none.hidden = !!s.doc;
    this.tools.hidden = this.world.hidden = !s.doc;
    if (!s.doc) {
      this.foot.hidden = true;
      this.drawn = '';
      return put(this.none, s.empty);
    }
    /* Finished steps start closed, and so do far ones in a long plan. After that nothing closes by itself. */
    if (!this.quiet) {
      const l = PLAN.stepsOf(s.doc);
      const many = PLAN.actsOf(s.doc).length > 24;
      const n = l.findIndex((x) => !x.done);
      this.quiet = new Set(
        l.filter((x, i) => !s.old && ((x.done && n >= 0) || (many && i > n + 2))).map((x) => x.id),
      );
    }
    const sig = JSON.stringify([
      s.doc,
      s.flags,
      s.now,
      s.old,
      [...(s.marks || [])],
      lang,
      level(),
      lookPref(),
    ]);
    if (sig !== this.drawn) {
      this.drawn = sig;
      this.build();
    }
    if (this.sel && !this.act && !this.step && this.sel.t !== 'wire') {
      this.sel = null;
      this.edit = null;
    }
    this.mark();
    this.drawFoot();
    this.drawTools();
    if (fresh || !this.shown) this.first();
  }

  isShut(id) {
    return this.shut[id] ?? this.quiet.has(id);
  }

  build() {
    const { doc, now } = this.s;
    const flags = this.s.flags || [];
    const marks = this.s.marks || new Map();
    const warn = (ids) => flagsOf(flags, ids);
    const gets = (id) => (doc.passes || []).filter((x) => x[2] === id);
    let n = 0;
    this.all.innerHTML = doc.parts
      .map(
        (p) =>
          (p.title ? `<h2 class="bpart" data-part="${p.id}">${esc(p.title)}</h2>` : '') +
          p.steps
            .map((s) => {
              n++;
              const bad = warn([s.id, ...s.blocks.map((b) => b.id)]).length;
              const shut = this.isShut(s.id);
              return (
                `<section class="bframe${s.done ? ' done' : now === s.id ? ' now' : ''}${shut ? ' shut' : ''}" data-frame="${s.id}"><div class="bfh"><button class="tog" tabindex="-1" data-shut1="${s.id}" aria-expanded="${!shut}" aria-label="${w(shut ? 'unfold' : 'fold')}">${shut ? '[+]' : '[-]'}</button><button class="bname" tabindex="-1" data-step1="${s.id}"><span class="mark">${s.done ? '[x]' : now === s.id ? '[&gt;]' : ''}</span> ${n}. ${esc(s.title || w('bp_noname'))}</button><span class="dim">${bad && shut ? '<span class="warn">!</span> ' : ''}${s.blocks.length ? num(s.blocks.length, 'k_actions') : ''}</span></div>${s.blocks.length || shut ? '' : `<div class="bnone">${s.touch.map((f) => `<span class="dim">${esc(f)}</span>`).join(', ') || `<span class="dim">${w('bp_noacts')}</span>`}${this.can ? `<button tabindex="-1" data-bp="layout" data-id="${s.id}">${w('bp_layout')}</button><button tabindex="-1" data-bp="addto" data-id="${s.id}">+ ${w('bp_action')}</button>` : ''}</div>`}</section>` +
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
                        }${this.can ? `<u class="bpin o" data-pin="order" data-say="${w('bp_pinOrder')}"></u>${b.out ? `<u class="bpin d${(doc.passes || []).some((x) => x[0] === b.id) ? '' : ' idle'}" data-pin="pass" data-say="${w('bp_pinPass')}"></u>` : ''}` : ''}</div>`;
                      })
                      .join(''))
              );
            })
            .join(''),
      )
      .join('');
    this.el = new Map([...this.all.querySelectorAll('.bn')].map((e) => [e.dataset.b, e]));
    this.tall = new Map([...this.el].map(([id, e]) => [id, e.offsetHeight]));
    this.pins = new Map();
    for (const [id, e] of this.el) {
      const mid = (x) => x.offsetTop + x.offsetHeight / 2;
      const h = e.querySelector('.bh');
      const g = e.querySelector('[data-give]');
      this.pins.set(id + ' in', mid(h));
      this.pins.set(id + ' out', mid(h));
      if (g) this.pins.set(id + ' give', mid(g));
      for (const x of e.querySelectorAll('[data-get]')) this.pins.set(`${id} get:${x.dataset.get}`, mid(x));
    }
    this.place();
  }

  place() {
    const L = (this.L = bpLayout(this.doc, (id) => this.tall.get(id) || 100, {
      cols: (this.cols ||= this.fitCols()),
      at: this.at,
      shut: (id) => this.isShut(id),
    }));
    const set = (e, o) =>
      Object.assign(e.style, Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v + 'px'])));
    for (const f of L.frames)
      set(this.all.querySelector(`[data-frame="${f.id}"]`), { left: f.x, top: f.y, width: f.w, height: f.h });
    for (const p of L.parts) set(this.all.querySelector(`[data-part="${p.id}"]`), { left: 0, top: p.y });
    for (const [id, e] of this.el) {
      const b = L.box.get(id);
      set(e, { left: b.x, top: b.y });
      for (const [q, k] of [
        ['.o', 'out'],
        ['.d', 'give'],
      ]) {
        const x = e.querySelector('.bpin' + q);
        if (x) x.style.top = this.pins.get(`${id} ${k}`) - 9 + 'px';
      }
    }
    this.drawWires();
  }

  drawWires() {
    const L = this.L;
    this.wires = bpWires(
      this.doc,
      L,
      (id, k) => this.pins.get(`${id} ${k}`) ?? this.pins.get(id + ' in') ?? 12,
    );
    this.svg.innerHTML =
      `<defs><marker id="${this.arrow}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4L0 8z"/></marker></defs>` +
      this.wires
        .map(
          (x, i) =>
            `<g class="wire ${x.k}" data-wire="${i}"><path class="grab" d="${x.d}"/><path d="${x.d}"${x.k === 'order' ? ` marker-end="url(#${this.arrow})"` : ''}/>${x.k === 'pass' ? `<circle cx="${x.from[0]}" cy="${x.from[1]}" r="4"/><circle cx="${x.to[0]}" cy="${x.to[1]}" r="4"/>` : ''}</g>`,
        )
        .join('') +
      '<path class="pull" hidden/>';
    this.mark();
  }

  /* What is picked, and everything it's wired to, stands out */
  mark() {
    const s = this.sel;
    const id = s?.id;
    const near = new Set();
    [...this.svg.querySelectorAll('.wire')].forEach((g, i) => {
      const x = this.wires[i];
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
    this.svg.classList.toggle('dimmed', !!s && s.t !== 'step');
    for (const [k, e] of this.el || []) {
      e.classList.toggle('pick', s?.t === 'act' && k === id);
      e.classList.toggle('near', near.has(k) && k !== id);
    }
    for (const f of this.all.querySelectorAll('.bframe'))
      f.classList.toggle('pick', s?.t === 'step' && f.dataset.frame === id);
  }

  drawTools() {
    const odd = (this.s.flags || []).length;
    put(
      this.tools,
      `<button data-bp="out" aria-label="Zoom out">-</button><button data-bp="in" aria-label="Zoom in">+</button><button data-bp="fit">${w('fit')}</button>${Object.keys(this.at).length ? `<button data-bp="tidy" title="${w('bp_tidyWhy')}">${w('tidy')}</button>` : ''}${this.can ? `<button data-bp="step">+ ${w('step')}</button>` : ''}${this.can && this.undo.length ? `<button data-bp="undo">${w('bp_undo')}</button>` : ''}${odd ? `<button data-bp="bad" class="warn" aria-expanded="${this.list === 'bad'}">! ${num(odd, 'bp_flags')}</button>` : ''}<button data-bp="key" aria-expanded="${this.list === 'key'}">${w('bp_key')}</button>`,
    );
  }

  // ---------- what is picked, below ----------
  nameOf(id) {
    const b = PLAN.actsOf(this.doc).find((x) => x.id === id);
    return b ? b.fn || (PLAN.KINDS[b.kind] ? base(b.target) : b.target) : id;
  }

  drawFoot() {
    const s = this.sel;
    const b = this.act;
    const st = this.step;
    this.foot.hidden = !s && !this.list;
    if (this.foot.hidden) return;
    if (!this.edit && this.list) return put(this.foot, this.list === 'key' ? this.keyList() : this.badList());
    if (this.edit) {
      if (this.edit.made !== this.edit.for) {
        this.edit.made = this.edit.for;
        put(this.foot, this.form());
        this.foot.querySelector('input,select,textarea')?.focus();
      }
      return;
    }
    const can = this.can;
    const x = `<button class="x2" data-bp="none" aria-label="${w('close')}" title="${w('close')}">x</button>`;
    const line = (k, v) => (v ? `<dt>${w(k)}</dt><dd>${v}</dd>` : '');
    const flags = (ids) =>
      flagsOf(this.s.flags, ids)
        .map((f) => `<p class="warn">! ${esc(flagText(f))}</p>`)
        .join('');
    const go = (id) => `<button class="go" data-bpgo="${id}">${esc(this.nameOf(id))}</button>`;
    if (b) {
      const pass = this.doc.passes || [];
      const code = PLAN.KINDS[b.kind];
      const known = code && files.has(b.target);
      put(
        this.foot,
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
          PLAN.orderOf(this.doc)
            .filter((y) => y[0] === b.id)
            .map((y) => go(y[1]))
            .join(', '),
        )}</dl>${flags([b.id])}${can ? `<div class="acts"><button data-bp="edit">${w('y_edit')}</button><button data-bp="after">+ ${w('bp_after')}</button><button data-bp="ask">${w('r_about')}</button><button data-bp="cut">${w('remove')}</button></div>` : ''}`,
      );
    } else if (st) {
      put(
        this.foot,
        `<div class="chead"><span class="akind">${w('step')}</span><b class="hi">${esc(st.title || w('bp_noname'))}</b><span class="gap"></span>${x}</div>${st.detail ? `<div class="md">${md(st.detail)}</div>` : ''}<dl>${line('doneWhen', st.check && inlineText(st.check))}</dl>${flags([st.id, ...st.blocks.map((y) => y.id)])}${can ? `<div class="acts"><button data-bp="edit">${w('y_edit')}</button><button data-bp="addto" data-id="${st.id}">+ ${w('bp_action')}</button><button data-bp="step">+ ${w('bp_stepAfter')}</button><button data-bp="ask">${w('r_about')}</button><button data-bp="up">${w('r_up')}</button><button data-bp="down">${w('r_down')}</button><button data-bp="cut">${w('remove')}</button></div>` : ''}`,
      );
    } else {
      const y = this.wires.find(
        (v) => v.k === s.k && v.a === s.a && v.b === s.b && (v.k === 'order' || (v.x === s.x && v.z === s.z)),
      );
      if (!y) {
        this.sel = null;
        this.foot.hidden = true;
        return;
      }
      put(
        this.foot,
        `<div class="chead"><span class="akind">${w(y.k === 'pass' ? 'bp_hands' : 'bp_order')}</span><span>${go(y.a)} <span class="dim">${y.k === 'pass' ? `- ${esc(y.x)} -&gt;` : '-&gt;'}</span> ${go(y.b)}</span><span class="gap"></span>${x}</div>${can ? (y.mine ? `<div class="acts"><button data-bp="cut">${w('remove')}</button></div>` : `<p class="dim">${w('bp_auto')}</p>`) : ''}`,
      );
    }
  }

  /* Every problem, step by step. Picking one shows its block and keeps the list open. */
  badList() {
    const f = this.s.flags || [];
    const n = f.filter((x) => x.id).length;
    const x = `<button class="x2" data-bp="nolist" aria-label="${w('close')}" title="${w('close')}">x</button>`;
    const row = (y, id) =>
      `<li class="${this.sel?.id === id ? 'on' : ''}"><button class="bprow" data-bpbad="${esc(id)}"><b>${esc(this.nameOf(id))}</b><span class="warn">${esc(flagText(y))}</span><span class="dim">${w('fx_' + y.code)}</span></button>${this.can && !/^(loop|loose|nouser)$/.test(y.code) ? `<button data-bpmend="${esc(id)}" data-code="${y.code}">${w('y_edit')}</button>` : ''}</li>`;
    const steps = PLAN.stepsOf(this.doc)
      .map((s, i) => {
        const l = f.filter((y) => y.id === s.id || s.blocks.some((b) => b.id === y.id));
        return l.length
          ? `<h3>${i + 1}. ${esc(s.title || w('bp_noname'))}</h3><ul class="bplist">${l.map((y) => row(y, y.id)).join('')}</ul>`
          : '';
      })
      .join('');
    return `<div class="chead"><b class="hi">${f.length ? num(f.length, 'bp_flags') : w('bp_noflags')}</b><span class="gap"></span>${n && this.can ? `<button class="main" data-bp="mend">${w('bp_mend')}</button>` : ''}${x}</div>${f
      .filter((y) => !y.id)
      .map((y) => `<p class="warn">! ${num(+y.t, 'pf_odd')}</p>`)
      .join('')}${steps}`;
  }

  /* What the lines and signs mean, each beside a small drawing of it */
  keyList() {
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

  form() {
    const e = this.edit;
    const f = (name, label, value, more = '') =>
      `<label><span class="dim">${w(label)}</span><input type="text" name="${name}" value="${esc(value || '')}" ${more} spellcheck="false" autocomplete="off"></label>`;
    const acts = `<div class="acts"><button class="main">${w(e.isNew ? 'r_add' : 'r_save')}</button><button type="button" data-bp="noedit">${w('cancel')}</button></div>`;
    if (e.t === 'step') {
      const s = e.isNew ? {} : this.step;
      return `<form class="bpform" data-bpform>${f('title', 'r_title', s.title, 'required')}<label><span class="dim">${w('r_detail')}</span><textarea name="about" rows="3">${esc(s.detail || '')}</textarea></label>${f('check', 'doneWhen', s.check)}${acts}</form>`;
    }
    const b = e.isNew ? { kind: 'edit' } : this.act;
    return `<form class="bpform" data-bpform><label><span class="dim">${w('bp_kind')}</span><select name="kind">${bpKinds.map((k) => `<option value="${k}"${k === b.kind ? ' selected' : ''}>${w('k_' + k)}</option>`).join('')}</select></label>${f('aim', 'bp_aim', b.target ? PLAN.aimText(b) : '', `required placeholder="lib/count.js#countItems(cart) > number"`)}${f('role', 'bp_role', b.role)}${f('why', 'bp_why', b.why)}${acts}</form>`;
  }

  pick(sel, show = true) {
    this.sel = sel;
    this.edit = null;
    if (!this.stay) this.list = null;
    this.mark();
    this.drawTools();
    this.drawFoot();
    if (sel?.t === 'act') {
      const b = this.act;
      if (show) this.reveal(sel.id);
      if (b && this.todo.picked) this.todo.picked(b);
    }
  }

  // ---------- changes ----------
  async send(text, then) {
    if (!this.can) return;
    const key = this.key;
    const r = await this.todo.send(text).catch((e) => ({ failed: e.message }));
    if (r.ok) {
      if (key === this.key) {
        this.undo.push([r.before, r.now]);
        if (this.undo.length > 40) this.undo.shift();
        if (then) this.sel = then;
        this.draw();
        if (document.activeElement === document.body) this.pane.focus({ preventScroll: true });
      }
      return true;
    }
    say(r.failed || w(r.trouble ? 'pf_' + r.trouble : r.busy ? 'busy' : 'bp_cant'), 5000);
    return false;
  }

  async takeBack() {
    const u = this.undo.at(-1);
    if (!u) return;
    const r = await this.todo.send(u[0], u[1]).catch((e) => ({ failed: e.message }));
    this.undo.pop();
    if (!r.ok) {
      this.undo = [];
      say(r.failed || w(r.moved ? 'bp_moved' : 'busy'), 5000);
    }
    this.draw();
  }

  cutPicked() {
    const s = this.sel;
    if (!s || !this.can) return;
    if (s.t === 'act' || s.t === 'step') {
      const l = PLAN.actsOf(this.doc);
      const i = l.findIndex((b) => b.id === s.id);
      const to = s.t === 'act' ? l[i + 1] || l[i - 1] : null;
      return this.send('drop ' + s.id, to ? { t: 'act', id: to.id } : null);
    }
    const y = this.wires.find((v) => v.k === s.k && v.a === s.a && v.b === s.b);
    if (!y?.mine) return say(w('bp_auto'), 4000);
    return this.send(
      s.k === 'order' ? `unwire ${s.a} > ${s.b}` : `unpass ${s.a}.${s.x} > ${s.b}.${s.z}`,
      null,
    ).then((ok) => {
      if (ok) this.pick(null);
    });
  }

  /* A wire you drew. One that would send the order round in a circle isn't made. */
  wire(kind, a, b) {
    if (a === b) return;
    const x = PLAN.actsOf(this.doc).find((y) => y.id === a);
    const v = (x.out || 'value').split(/[\s,:<(]/)[0].replace(/[^\p{L}\p{N}_-]/gu, '') || 'value';
    const text = kind === 'order' ? `wire ${a} > ${b}` : `pass ${a}.${v} > ${b}.${v}`;
    if (
      kind === 'order' &&
      PLAN.check(PLAN.apply(this.doc, PLAN.read('change\n' + text)).doc).some((f) => f.code === 'loop')
    )
      return say(w('bp_circle'), 5000);
    this.send(text, { t: 'act', id: b });
  }

  addAction(step, after) {
    this.pick(after ? { t: 'act', id: after } : { t: 'step', id: step });
    this.edit = { t: 'act', isNew: true, step, after, for: 'new' + Date.now() };
    this.drawFoot();
  }

  save(f) {
    const v = Object.fromEntries(new FormData(f));
    const e = this.edit;
    if (e.back) this.list = 'bad';
    if (e.t === 'step') {
      const lines = `about | ${bpLine(v.about)}\ncheck | ${bpLine(v.check)}`;
      if (!v.title.trim()) return;
      if (!e.isNew) {
        const id = this.sel.id;
        this.edit = null;
        return this.send(`step ${id} | ${bpLine(v.title)}\n${lines}`, { t: 'step', id });
      }
      const id = PLAN.nextId(PLAN.idsOf(this.doc), 's');
      const last = e.after || PLAN.stepsOf(this.doc).at(-1)?.id;
      this.edit = null;
      return this.send(`${last ? `step ${last}\n` : ''}step ${id} | ${bpLine(v.title)}\n${lines}`, {
        t: 'step',
        id,
      }).then((ok) => {
        if (ok) this.revealFrame(id);
      });
    }
    if (!v.aim.trim()) return;
    const id = e.isNew ? bpNew(this.doc) : this.sel.id;
    const line = `${v.kind} ${id} ${bpAim(v.aim)} | ${bpLine(v.role)} | ${bpLine(v.why)}`;
    const a = e.after && PLAN.actsOf(this.doc).find((b) => b.id === e.after);
    this.edit = null;
    if (e.isNew && !e.after) (delete this.shut[e.step], this.quiet.delete(e.step));
    return this.send(e.isNew ? `${a ? `${a.kind} ${a.id}` : `step ${e.step}`}\n${line}` : line, {
      t: 'act',
      id,
    }).then((ok) => {
      if (ok) this.reveal(id);
    });
  }

  do(what, d = {}) {
    if (what === 'none') this.pick(null);
    else if (what === 'fit') this.fit();
    else if (what === 'in') this.zoom(1.25);
    else if (what === 'out') this.zoom(1 / 1.25);
    else if (what === 'tidy') {
      this.at = {};
      this.keep();
      this.cols = this.fitCols();
      this.place();
      this.drawTools();
    } else if (what === 'undo') this.takeBack();
    else if (what === 'cut') this.cutPicked();
    else if (what === 'edit') {
      const s = this.sel;
      if (!this.can || !s || s.t === 'wire') return;
      this.edit = { t: s.t, for: s.id + Date.now() };
      this.drawFoot();
    } else if (what === 'noedit') {
      if (this.edit?.back) this.list = 'bad';
      this.edit = null;
      this.drawFoot();
      this.drawTools();
      this.pane.focus({ preventScroll: true });
    } else if (what === 'after') {
      if (this.act) this.addAction(null, this.act.id);
      else if (this.step) this.addAction(this.step.id);
    } else if (what === 'addto') this.addAction(d.id);
    else if (what === 'step') {
      const at =
        this.step?.id ||
        (this.act && PLAN.stepsOf(this.doc).find((s) => s.blocks.some((b) => b.id === this.act.id))?.id);
      this.sel ||= { t: 'step', id: PLAN.stepsOf(this.doc).at(-1)?.id };
      this.edit = { t: 'step', isNew: true, after: at, for: 'new' + Date.now() };
      this.drawFoot();
    } else if (what === 'ask') {
      const b = this.act;
      const s = this.step;
      if (b) this.todo.ask(`${b.id} (${w('k_' + b.kind)} ${PLAN.aimText(b)}): `);
      else if (s) this.todo.ask(`${s.id} (${s.title}): `);
    } else if (what === 'layout') {
      const s = PLAN.stepsOf(this.doc).find((x) => x.id === d.id);
      this.todo.ask(`Lay out the actions of step ${s.id} (${s.title}).`);
    } else if (what === 'up' || what === 'down') {
      const l = PLAN.stepsOf(this.doc);
      const i = l.findIndex((s) => s.id === this.sel.id);
      const o = l[i + (what === 'up' ? -1 : 1)];
      if (o)
        this.send(what === 'up' ? `move ${o.id} > ${l[i].id}` : `move ${l[i].id} > ${o.id}`, {
          t: 'step',
          id: l[i].id,
        }).then(() => this.revealFrame(this.sel?.id));
    } else if (what === 'bad' || what === 'key') {
      this.edit = null;
      this.list = this.list === what ? null : what;
      this.drawFoot();
      this.drawTools();
    } else if (what === 'nolist') {
      this.list = null;
      this.sel = null;
      this.mark();
      this.drawFoot();
      this.drawTools();
      this.pane.focus({ preventScroll: true });
    } else if (what === 'mend')
      this.todo.mend(`${w('bp_mendSay')}\n${PLAN.problems(this.doc, this.s.flags).join('\n')}`);
  }

  /* From the list: show the block, or go straight to the field that needs it */
  fromList(id, code) {
    if (code === 'nomaker') {
      const acts = PLAN.actsOf(this.doc);
      const p = this.doc.passes.find((x) => x[2] === id && acts.some((b) => b.id === x[0] && !b.out));
      if (p) id = p[0];
    }
    this.stay = true;
    this.goTo(id);
    this.stay = false;
    this.drawFoot();
    if (code === undefined) return;
    this.do('edit');
    if (!this.edit) return;
    this.edit.back = true;
    this.foot.querySelector(`[name="${{ role: 'role', why: 'why' }[code] || 'aim'}"]`)?.focus();
  }

  /* Opens the step an action sits in, when it's closed */
  goTo(id) {
    const s = PLAN.stepsOf(this.doc).find((x) => x.id === id || x.blocks.some((b) => b.id === id));
    if (!s) return;
    if (s.id !== id && this.isShut(s.id)) this.fold(s.id, false);
    this.pick({ t: s.id === id ? 'step' : 'act', id });
    if (s.id === id) this.revealFrame(id);
  }

  fold(id, want = !this.isShut(id)) {
    const f = this.L.frames.find((x) => x.id === id);
    const was = f.y;
    this.shut[id] = want;
    this.keep();
    this.build();
    const v = this.view;
    v.y += (was - this.L.frames.find((x) => x.id === id).y) * v.z;
    this.look();
    this.drawFoot();
  } // the title you clicked stays under the mouse

  // ---------- moving around ----------
  fitCols() {
    const r = this.pane.clientWidth;
    return Math.max(2, Math.min(6, Math.floor((r / 0.82 - BPS.pad * 2) / (BPS.w + BPS.gx))));
  }

  look() {
    const { x, y, z } = this.view;
    this.world.style.transform = `translate(${x}px,${y}px) scale(${z})`;
    this.pane.classList.toggle('far', z < 0.6);
  }

  first() {
    const r = this.pane;
    if (!r.clientWidth || !this.L) {
      this.shown = false;
      return;
    }
    this.shown = true;
    this.wide = r.clientWidth;
    const z = Math.min(1, Math.max(0.4, (r.clientWidth - 40) / (this.L.w || 1)));
    const f = this.L.frames.find((x) => x.id === this.s.now);
    this.view = { z, x: Math.max(20, (r.clientWidth - this.L.w * z) / 2), y: 20 };
    if (f && (f.y + f.h) * z > r.clientHeight) this.view.y = Math.min(20, 14 - f.y * z);
    this.auto = true;
    this.look();
  }

  fit() {
    const r = this.pane;
    const L = this.L;
    if (!L) return;
    const z = Math.max(0.15, Math.min(1.1, (r.clientWidth - 40) / L.w, (r.clientHeight - 70) / L.h));
    this.view = { z, x: (r.clientWidth - L.w * z) / 2, y: 20 };
    this.auto = false;
    this.look();
  }

  /* A new width can hold more or fewer columns. Only the steps you didn't arrange yourself follow it. */
  resized() {
    if (!this.pane.clientWidth || !this.s?.doc) return;
    if (!this.shown) return this.draw();
    const c = this.fitCols();
    if (c !== this.cols) {
      this.cols = c;
      this.place();
    }
    const wide = this.pane.clientWidth;
    if (this.auto && wide !== this.wide) this.first();
    else if (this.act) this.reveal(this.sel.id);
    this.wide = wide;
  } // the details below take room: what you picked stays in sight

  zoom(k, cx = this.pane.clientWidth / 2, cy = this.pane.clientHeight / 2) {
    const v = this.view;
    const z = Math.max(0.15, Math.min(2.2, v.z * k));
    v.x = cx - ((cx - v.x) * z) / v.z;
    v.y = cy - ((cy - v.y) * z) / v.z;
    v.z = z;
    this.auto = false;
    this.look();
  }

  into(b) {
    const r = this.pane;
    const v = this.view;
    const x = b.x * v.z + v.x;
    const y = b.y * v.z + v.y;
    const wide = b.w * v.z;
    const tall = Math.min(b.h * v.z, r.clientHeight - 50);
    let dx = 0;
    let dy = 0;
    if (x < 12) dx = 12 - x;
    else if (x + wide > r.clientWidth - 12) dx = Math.max(12 - x, r.clientWidth - 12 - x - wide);
    if (y < 12) dy = 12 - y;
    else if (y + tall > r.clientHeight - 34) dy = r.clientHeight - 34 - y - tall;
    if (dx || dy) {
      v.x += dx;
      v.y += dy;
      this.auto = false;
      this.look();
    }
  }

  reveal(id) {
    const b = this.L?.box.get(id);
    if (b) this.into(b);
  }

  revealFrame(id) {
    const f = this.L?.frames.find((x) => x.id === id);
    if (f) this.into(f);
  }

  go(dx, dy) {
    // to the nearest block that way
    const l = [...this.L.box].filter(([, b]) => !b.shut);
    if (!l.length) return;
    const me = this.sel?.t === 'act' && this.L.box.get(this.sel.id);
    if (!me) {
      const now = PLAN.stepsOf(this.doc).find((s) => s.id === this.s.now)?.blocks[0]?.id;
      return this.pick({ t: 'act', id: l.some(([id]) => id === now) ? now : l[0][0] });
    }
    let best = null;
    let score = Infinity;
    for (const [id, b] of l) {
      if (b === me) continue;
      const ax = b.x + b.w / 2 - me.x - me.w / 2;
      const ay = b.y - me.y;
      const along = ax * dx + ay * dy;
      const off = Math.abs(ax * dy) + Math.abs(ay * dx);
      if (along <= 4 || (dx && off > 400)) continue;
      const s = along + off * 2.5;
      if (s < score) {
        score = s;
        best = id;
      }
    }
    if (!best && dx) {
      const i = l.findIndex(([id]) => id === this.sel.id);
      best = l[i + dx]?.[0];
    }
    if (best) this.pick({ t: 'act', id: best }); // at the end of a row, on to the next
  }

  /* true when handled. For keys that aren't typed into something. */
  key1(e, combo) {
    if (!this.s?.doc) return false;
    const go = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[combo];
    if (go) this.go(...go);
    else if (combo === 'Mod+KeyZ') this.takeBack();
    else if (combo === 'Enter') {
      if (e.target.closest?.('.bpfoot')) return false;
      if (this.sel) this.do('edit');
      else this.go(1, 0);
    } else if (combo === 'Delete' || combo === 'Backspace') {
      if (!this.sel) return combo === 'Backspace';
      this.cutPicked();
    } else if (combo === 'KeyN') this.do(this.sel && this.sel.t !== 'wire' ? 'after' : 'step');
    else if (combo === 'Shift+Slash') this.do('ask');
    else if (/^(Shift\+)?Equal$/.test(combo)) this.zoom(1.25);
    else if (combo === 'Minus') this.zoom(1 / 1.25);
    else if (combo === 'Digit0') this.fit();
    else if (combo === 'Escape') {
      if (this.edit) this.do('noedit');
      else if (this.list) this.do('nolist');
      else if (this.sel) this.pick(null);
      else return false;
    } else return false;
    e.preventDefault();
    return true;
  }

  // ---------- mouse and touch ----------
  listen() {
    const p = this.pane;
    const at = (e) => {
      const r = p.getBoundingClientRect();
      const v = this.view;
      return [(e.clientX - r.left - v.x) / v.z, (e.clientY - r.top - v.y) / v.z];
    };
    const fingers = new Map();
    let d = null;
    this.host.addEventListener('submit', (e) => {
      if (e.target.matches('[data-bpform]')) {
        e.preventDefault();
        this.save(e.target);
      }
    });
    this.host.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.edit && e.target.closest('.bpform')) {
        e.preventDefault();
        e.stopPropagation();
        this.do('noedit');
      }
    });
    this.host.addEventListener('click', (e) => {
      const b = e.target.closest(
        '[data-bp],[data-bpgo],[data-bpbad],[data-bpmend],[data-shut1],[data-step1]',
      );
      if (!b) return;
      const x = b.dataset;
      if (x.bpgo) this.goTo(x.bpgo);
      else if (x.bpbad) this.fromList(x.bpbad);
      else if (x.bpmend) this.fromList(x.bpmend, x.code);
      else if (x.shut1) {
        if (!this.dragged) this.fold(x.shut1);
      } else if (x.step1) {
        if (!this.dragged) this.pick({ t: 'step', id: x.step1 });
      } else this.do(x.bp, x);
    });
    p.addEventListener('pointerdown', (e) => {
      hideMenu();
      this.dragged = false;
      if (e.button > 1 || e.target.closest('.bptools,.bpnone')) return;
      fingers.set(e.pointerId, e);
      const pin = e.target.closest('.bpin');
      const n = e.target.closest('.bn');
      const id = n?.dataset.b;
      d = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        vx: this.view.x,
        vy: this.view.y,
        what: pin && e.button === 0 ? 'wire' : n && e.button === 0 ? 'block' : 'view',
        a: id,
        kind: pin?.dataset.pin,
        n,
        on: false,
      };
      if (d.what === 'wire') e.preventDefault();
    });
    addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      if (fingers.size === 2) {
        const span = () => {
          const [a, b] = [...fingers.values()];
          return [
            Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
            (a.clientX + b.clientX) / 2,
            (a.clientY + b.clientY) / 2,
          ];
        };
        const was = span();
        fingers.set(e.pointerId, e);
        const now = span();
        const r = p.getBoundingClientRect();
        this.zoom(now[0] / (was[0] || 1), now[1] - r.left, now[2] - r.top);
        d = null;
        this.dragged = true;
        return;
      }
      fingers.set(e.pointerId, e);
      if (!d) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.on && Math.hypot(dx, dy) < 5) return;
      if (!d.on) {
        d.on = this.dragged = true;
        p.classList.add(d.what === 'view' ? 'drag' : 'moving');
        if (d.what === 'block') {
          const b = this.L.box.get(d.a);
          const f = b.f;
          d.f = f;
          d.bx = b.x;
          d.by = b.y;
          d.n.classList.add('lifted');
        }
      }
      if (d.what === 'view') {
        this.auto = false;
        this.view.x = d.vx + dx;
        this.view.y = d.vy + dy;
        this.look();
      } else if (d.what === 'block') {
        const z = this.view.z;
        d.nx = d.bx + dx / z;
        d.ny = d.by + dy / z;
        d.n.style.left = d.nx + 'px';
        d.n.style.top = d.ny + 'px';
        const [mx, my] = at(e);
        const over = this.L.frames.find((f) => mx >= f.x && mx <= f.x + f.w && my >= f.y && my <= f.y + f.h);
        d.over = over;
        for (const f of this.all.querySelectorAll('.bframe'))
          f.classList.toggle('over', !!over && this.can && over !== d.f && f.dataset.frame === over.id);
      } else {
        const b = this.L.box.get(d.a);
        const x1 = b.x + b.w;
        const y1 = b.y + this.pins.get(d.a + (d.kind === 'order' ? ' out' : ' give'));
        const [x2, y2] = at(e);
        const k = Math.max(30, Math.abs(x2 - x1) / 2);
        const l = this.svg.querySelector('.pull');
        l.removeAttribute('hidden');
        l.classList.toggle('pass', d.kind === 'pass');
        l.setAttribute('d', `M${x1} ${y1}C${x1 + k} ${y1} ${x2 - k} ${y2} ${x2} ${y2}`);
        const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.bn');
        const to = t && this.el.get(t.dataset.b) === t && t.dataset.b !== d.a ? t : null;
        if (to !== d.to) {
          d.to?.classList.remove('aim');
          to?.classList.add('aim');
          d.to = to;
        }
      }
    });
    const up = (e, stop) => {
      if (!fingers.delete(e.pointerId) || fingers.size) return;
      const g = d;
      d = null;
      p.classList.remove('drag', 'moving');
      if (!g) return;
      if (!g.on) {
        if (!stop && e.type === 'pointerup') this.click(e);
        return;
      }
      if (g.what === 'view') return;
      if (g.what === 'wire') {
        g.to?.classList.remove('aim');
        this.svg.querySelector('.pull')?.setAttribute('hidden', '');
        if (g.to && !stop) this.wire(g.kind, g.a, g.to.dataset.b);
        return;
      }
      g.n.classList.remove('lifted');
      for (const f of this.all.querySelectorAll('.over')) f.classList.remove('over');
      if (stop) return this.place();
      const to = g.over;
      if (to && to !== g.f && this.can) {
        delete this.at[g.a];
        this.keep();
        this.send(`move ${g.a} > ${to.id}`, { t: 'act', id: g.a }).then((ok) => {
          if (!ok) this.place();
        });
        return;
      }
      this.settle(g);
    };
    addEventListener('pointerup', (e) => up(e));
    addEventListener('pointercancel', (e) => up(e, true));
    addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && d?.on && d.what !== 'view') {
          e.stopPropagation();
          e.preventDefault();
          const f = [...fingers.values()].at(-1);
          up(f, true);
        }
      },
      true,
    );
    p.addEventListener('dblclick', (e) => {
      if (e.target.closest('.bn')) this.do('edit');
    });
    p.addEventListener('contextmenu', (e) => {
      const n = e.target.closest('.bn');
      const f = e.target.closest('[data-step1]');
      if ((!n && !f) || !this.can) return;
      e.preventDefault();
      this.pick(n ? { t: 'act', id: n.dataset.b } : { t: 'step', id: f.dataset.step1 }, false);
      const b = this.act;
      const known = b && PLAN.KINDS[b.kind] && files.has(b.target);
      openMenu(e.clientX, e.clientY, [
        ['y_edit', () => this.do('edit'), 'Enter'],
        ['bp_after', () => this.do('after'), 'N'],
        ['r_about', () => this.do('ask'), '?'],
        ...(b
          ? [['open', known ? () => openFile(b.target) : null]]
          : [
              ['r_up', () => this.do('up')],
              ['r_down', () => this.do('down')],
            ]),
        null,
        ['remove', () => this.do('cut'), 'Del'],
      ]);
    });
    p.addEventListener(
      'wheel',
      (e) => {
        if (e.target.closest('.bpnone')) return;
        e.preventDefault();
        const r = p.getBoundingClientRect();
        const how = store.get('wheel', 'auto');
        const pad =
          !e.ctrlKey &&
          (how === 'scroll' ||
            (how === 'auto' && e.deltaMode === 0 && (e.deltaX !== 0 || Math.abs(e.deltaY) < 40)));
        if (pad) {
          this.auto = false;
          this.view.x -= e.deltaX;
          this.view.y -= e.deltaY;
          this.look();
        } else
          this.zoom(
            Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : e.deltaMode ? 0.05 : 0.0016)),
            e.clientX - r.left,
            e.clientY - r.top,
          );
      },
      { passive: false },
    );
  }

  click(e) {
    const n = e.target.closest('.bn');
    const g = e.target.closest('.wire');
    if (e.target.closest('button,.bptools,.bpnone')) return;
    this.pane.focus({ preventScroll: true });
    if (n) return this.pick({ t: 'act', id: n.dataset.b });
    const x = g && this.wires[g.dataset.wire];
    this.pick(x ? { t: 'wire', k: x.k, a: x.a, b: x.b, x: x.x, z: x.z } : null);
  }

  /* Where you let go. The rest of that step stays exactly where it is, and nothing ends up covered. */
  settle(g) {
    const f = g.f;
    const mine = PLAN.stepsOf(this.doc)
      .find((s) => s.id === f.id)
      .blocks.map((b) => b.id);
    const near = (v) => Math.round(v / 8) * 8;
    const rest = mine
      .filter((id) => id !== g.a)
      .map((id) => {
        const b = this.L.box.get(id);
        return { id, x: b.x - f.x, y: b.y - f.y, w: b.w, h: b.h };
      });
    for (const b of rest) this.at[b.id] = [b.x, b.y];
    this.at[g.a] = bpFree(
      Math.max(BPS.pad, near(g.nx - f.x)),
      Math.max(BPS.head, near(g.ny - f.y)),
      BPS.w,
      this.tall.get(g.a),
      rest,
    );
    this.keep();
    this.place();
    this.drawTools();
    this.pick({ t: 'act', id: g.a }, false);
  }
}

// ---------- in Dev: the plan of the chat you're in ----------
const BP = { one: null, turn: null, seen: '' };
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

function drawBlueprint() {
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
function seeBlueprint(turn) {
  const c = T.chats.find((x) => x.turns.some((t) => t.id === turn));
  const l = bpTurns(c);
  if (c && c.id !== T.chat) pickChat(c.id);
  BP.turn = l.at(-1)?.id === turn && c.plan ? null : turn || null;
  BP.fresh = turn || null;
  if (!elsewhere('blueprint', { do: 'blue', turn })) showPane('blueprint');
  drawBlueprint();
  drawTitles();
}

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
const blueTitle = () => ''; // its name is on the button inside

/* In Prep: a tab beside the plan's own list */
function drawPrepBlue(el, p) {
  if (!el.bp) {
    el.innerHTML = '';
    el.last = null;
    const box = document.createElement('div');
    el.append(box);
    el.bp = new Blueprint(
      box,
      () => {
        const x = prepNow();
        return x.plan.parts.length
          ? { key: 'prep:' + x.id, doc: x.plan, flags: x.flags, top: planWarn(x) }
          : { key: 'none', empty: `<div class="blank"><p class="dim">${w('r_noplan')}</p></div>` };
      },
      {
        send: (text, was) => api('prep', { do: 'lines', prep: R.id, text, was }),
        ask: (text) => prepAsk(text),
        mend: async (text) => {
          const x = prepNow();
          const at = R.plane?.pane.clientWidth && R.plane.view ? { pos: R.plane.freeSpot() } : {};
          if (await prepSay(x, text, at)) say(w('bp_asked'));
        },
      },
    );
  }
  el.bp.draw();
}
