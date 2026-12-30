/* The blueprint: a plan drawn as blocks and wires. One panel in Dev, one tab in Prep; both are this class (show.js).
   Every answer that made a plan keeps its own blueprint. The newest is the one you can change, and what gets built.
   A change is sent as the same lines Claude writes (shared/plan), so there is only one way to change a plan. Where blocks sit is yours alone and never leaves this computer. */
import * as PLAN from '../../../shared/plan.js';
import { put } from '../../shared/parts.js';
import { store } from '../../shared/store.js';
import { base, lang } from '../../shared/text.js';
import { lookPref } from '../../shell/themes.js';
import { stepInto, zoomView } from '../../space/zoom.js';
import { level } from '../map/links.js';
import { bpBuild, bpDrawFoot, bpDrawTools, bpMark, bpPlace } from './draw.js';
import { bpDo, bpPick } from './edit.js';
import { bpKey, bpListen, bpMoved } from './hand.js';
import { BPS } from './layout.js';

export class Blueprint {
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
    bpListen(this);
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
      const k = store.get('bp:' + s.key);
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
      bpBuild(this);
    }
    if (this.sel && !this.act && !this.step && this.sel.t !== 'wire') {
      this.sel = null;
      this.edit = null;
    }
    bpMark(this);
    bpDrawFoot(this);
    bpDrawTools(this);
    if (fresh || !this.shown) this.first();
  }

  isShut(id) {
    return this.shut[id] ?? this.quiet.has(id);
  }

  // ---------- what is picked, below ----------
  nameOf(id) {
    const b = PLAN.actsOf(this.doc).find((x) => x.id === id);
    return b ? b.fn || (PLAN.KINDS[b.kind] ? base(b.target) : b.target) : id;
  }

  pick(sel, show) {
    return bpPick(this, sel, show);
  }

  do(what, d) {
    return bpDo(this, what, d);
  }

  /* Opens the step an action sits in, when it's closed */
  goTo(id) {
    const s = PLAN.stepsOf(this.doc).find((x) => x.id === id || x.blocks.some((b) => b.id === id));
    if (!s) return;
    if (s.id !== id && this.isShut(s.id)) this.fold(s.id, false);
    bpPick(this, { t: s.id === id ? 'step' : 'act', id });
    if (s.id === id) this.revealFrame(id);
  }

  fold(id, want = !this.isShut(id)) {
    const f = this.L.frames.find((x) => x.id === id);
    const was = f.y;
    this.shut[id] = want;
    this.keep();
    bpBuild(this);
    const v = this.view;
    v.y += (was - this.L.frames.find((x) => x.id === id).y) * v.z;
    this.look();
    bpDrawFoot(this);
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
      bpPlace(this);
    }
    const wide = this.pane.clientWidth;
    if (this.auto && wide !== this.wide) this.first();
    else if (this.act) this.reveal(this.sel.id);
    this.wide = wide;
  } // the details below take room: what you picked stays in sight

  zoom(k, cx = this.pane.clientWidth / 2, cy = this.pane.clientHeight / 2) {
    zoomView(this.view, k, cx, cy, 0.15, 2.2);
    bpMoved(this);
  }

  into(b) {
    const [dx, dy] = stepInto(b, this.view, this.pane, 12, 34);
    if (!dx && !dy) return;
    this.view.x += dx;
    this.view.y += dy;
    bpMoved(this);
  }

  reveal(id) {
    const b = this.L?.box.get(id);
    if (b) this.into(b);
  }

  revealFrame(id) {
    const f = this.L?.frames.find((x) => x.id === id);
    if (f) this.into(f);
  }

  key1(e, combo) {
    return bpKey(this, e, combo);
  }
}
