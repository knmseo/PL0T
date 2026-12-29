'use strict';
/* Prep: thinking a project through before building it. These projects are apart from the code projects in Dev: each has one plan, any number of chats, and notes.
   Dev can import a plan from here; nothing goes the other way.
   The chats share everything: before a chat speaks, it's told what changed in the plan, the notes and the other chats since it last did.
   Every change to the plan is kept as a version, like a commit, so any of them can be looked at and brought back. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { split, Agent, engineOf } = require('./agent.js'), { home } = require('./desk.js');
const id = (n = 4) => crypto.randomBytes(n).toString('hex');
const list = (x) => (Array.isArray(x) ? x : []), str = (x, n = 600) => (typeof x === 'string' ? x.slice(0, n) : x == null || typeof x === 'object' ? '' : String(x).slice(0, n));
const EMPTY = () => ({ goal: '', parts: [] });
const stepsOf = (plan) => plan.parts.flatMap((p) => p.steps);
const sameStep = (a, b) => a.title === b.title && a.detail === b.detail && a.check === b.check && a.files.join('\n') === b.files.join('\n');

/* Claude's plan (or yours) in the shape kept here. An id is only trusted when the plan already has it. */
function tidyPlan(x, was = EMPTY()) {
  const known = new Set([...was.parts.map((p) => p.id), ...stepsOf(was).map((s) => s.id)]), used = new Set(), keep = (v) => { v = str(v, 20); if (known.has(v) && !used.has(v)) { used.add(v); return v; } let n; do n = id(2); while (known.has(n) || used.has(n)); used.add(n); return n; };
  return { goal: str(x?.goal, 400) || was.goal, parts: list(x?.parts).filter((p) => p && (p.title || list(p.steps).length)).slice(0, 30).map((p) => ({ id: keep(p.id), title: str(p.title, 160) || 'Part', steps: list(p.steps).filter((s) => s && s.title).slice(0, 40).map((s) => ({ id: keep(s.id), title: str(s.title, 200), detail: str(s.detail, 3000), check: str(s.check, 600), files: list(s.files).map((f) => str(f, 300).replace(/^\.\//, '')).filter(Boolean).slice(0, 30) })) })) };
}
/* What differs between two plans, as lines for the history */
function diff(a, b) {
  const out = [], A = new Map(stepsOf(a).map((s) => [s.id, s])), B = new Map(stepsOf(b).map((s) => [s.id, s])), PA = new Map(a.parts.map((p) => [p.id, p])), PB = new Map(b.parts.map((p) => [p.id, p]));
  if (a.goal !== b.goal) out.push({ k: '~', t: b.goal, was: a.goal, goal: true });
  for (const p of b.parts) { if (!PA.has(p.id)) out.push({ k: '+', t: p.title, part: true }); else if (PA.get(p.id).title !== p.title) out.push({ k: '~', t: p.title, was: PA.get(p.id).title, part: true }); for (const s of p.steps) { const o = A.get(s.id); if (!o) out.push({ k: '+', t: s.title }); else if (!sameStep(o, s)) out.push({ k: '~', t: s.title, was: o.title === s.title ? '' : o.title }); } }
  for (const p of a.parts) { if (!PB.has(p.id)) out.push({ k: '-', t: p.title, part: true }); for (const s of p.steps) if (!B.has(s.id)) out.push({ k: '-', t: s.title }); }
  if (!out.length && JSON.stringify(a) !== JSON.stringify(b)) out.push({ k: '~', order: true, t: '' }); return out;
}
/* Two chats can finish at the same time. What one of them changed (base -> theirs) is applied to the plan as it is now. */
function merge(base, now, theirs) {
  if (JSON.stringify(base) === JSON.stringify(now)) return theirs; const out = structuredClone(now), B = new Map(stepsOf(base).map((s) => [s.id, s])), T = new Map(stepsOf(theirs).map((s) => [s.id, s])), BP = new Map(base.parts.map((p) => [p.id, p])), TP = new Map(theirs.parts.map((p) => [p.id, p]));
  if (theirs.goal !== base.goal) out.goal = theirs.goal;
  for (const p of out.parts) { p.steps = p.steps.filter((s) => { const b = B.get(s.id); return !b || T.has(s.id) || !sameStep(b, s); }); for (const s of p.steps) { const b = B.get(s.id), t = T.get(s.id); if (b && t && !sameStep(b, t)) Object.assign(s, t); } const b = BP.get(p.id), t = TP.get(p.id); if (b && t && b.title !== t.title) p.title = t.title; }
  theirs.parts.forEach((p, i) => { let to = out.parts.find((x) => x.id === p.id); if (!to && !BP.has(p.id)) { to = { id: p.id, title: p.title, steps: [] }; const prev = theirs.parts.slice(0, i).reverse().find((x) => out.parts.some((y) => y.id === x.id)); out.parts.splice(prev ? out.parts.findIndex((x) => x.id === prev.id) + 1 : 0, 0, to); } if (!to) return; p.steps.forEach((s, j) => { if (B.has(s.id) || to.steps.some((x) => x.id === s.id)) return; const prev = p.steps.slice(0, j).reverse().find((x) => to.steps.some((y) => y.id === x.id)); to.steps.splice(prev ? to.steps.findIndex((x) => x.id === prev.id) + 1 : 0, 0, s); }); });
  out.parts = out.parts.filter((p) => p.steps.length || !BP.has(p.id) || TP.has(p.id)); return out;
}
const planText = (p) => !p.parts.length ? (p.goal ? `Goal: ${p.goal}\n(no steps yet)` : '(empty)') : `Goal: ${p.goal}\n` + p.parts.map((x) => `[${x.id}] PART ${x.title}\n` + x.steps.map((s) => `  [${s.id}] ${s.title}${s.detail ? `\n      ${s.detail.replace(/\n/g, '\n      ')}` : ''}${s.check ? `\n      Done when: ${s.check}` : ''}${s.files.length ? `\n      Files: ${s.files.join(', ')}` : ''}`).join('\n')).join('\n');
const noteText = (n) => `- [${n.id}] ${n.kind === 'decision' ? 'DECIDED: ' : ''}${n.text}`;

/* What Claude and what Codex remember of a chat, and what each was last told */
const mind = (c, me) => (me === 'codex' ? (c.codex ||= { session: null, seen: { v: 0, at: 0 } }) : c), seenV = (c) => Math.max(c.seen.v, c.codex?.seen.v || 0);

class Prep {
  constructor(agent, send) {
    this.agent = agent; this.send = send; this.file = path.join(agent.dir, 'prep.json'); this.data = { preps: [] };
    try { const d = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (Array.isArray(d.preps)) this.data = d; } catch { /* first time here */ }
    for (const t of this.data.preps.flatMap((p) => p.chats.flatMap((c) => c.turns))) if (t.running) { t.running = false; t.error = 'stopped'; }
  }
  save() { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 200); }
  flush() { clearTimeout(this.timer); fs.mkdirSync(this.agent.dir, { recursive: true, mode: 0o700 }); const tmp = this.file + '.new'; fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 }); fs.renameSync(tmp, this.file); }
  tell(p) { p.active = Date.now(); this.send({ type: 'prep', prep: this.view(p) }); this.save(); }
  /* The page gets each version's differences, not a copy of every plan */
  view(p) { return { ...p, log: p.log.map((v, i) => ({ v: v.v, at: v.at, by: v.by, chat: v.chat, message: v.message, diff: diff(i ? p.log[i - 1].plan : EMPTY(), v.plan) })), chats: p.chats.map(({ session, codex, ...c }) => c) }; }
  all() { return { preps: this.data.preps.map((p) => this.view(p)) }; }
  get(pid) { return this.data.preps.find((p) => p.id === pid) || null; }
  get busy() { return this.data.preps.some((p) => p.chats.some((c) => c.turns.some((t) => t.running))); }

  make({ title } = {}) { const p = { id: id(), title: str(title, 120).trim(), at: Date.now(), active: Date.now(), plan: EMPTY(), notes: [], log: [], chats: [] }; this.chat(p); this.data.preps.unshift(p); this.tell(p); return { prep: p.id, chat: p.chats[0].id }; }
  chat(p) { const c = { id: id(), title: '', at: Date.now(), active: Date.now(), session: null, seen: { v: 0, at: 0 }, turns: [] }; p.chats.push(c); return c; }
  newChat({ prep }) { const p = this.get(prep); if (!p) return {}; const blank = p.chats.find((c) => !c.turns.length), c = blank || this.chat(p); this.tell(p); return { chat: c.id }; }
  rename({ prep, chat, title }) { const p = this.get(prep), c = p?.chats.find((x) => x.id === chat), t = str(title, 120).trim(); if (!p || !t) return; if (chat) { if (!c) return; c.title = t; c.named = true; } else p.title = t; this.tell(p); }
  dropChat({ prep, chat }) { const p = this.get(prep), c = p?.chats.find((x) => x.id === chat); if (!c) return; for (const t of c.turns) if (t.running) this.agent.stop(t.id); p.chats = p.chats.filter((x) => x !== c); this.tell(p); }
  drop({ prep }) { const p = this.get(prep); if (!p) return; for (const c of p.chats) for (const t of c.turns) if (t.running) this.agent.stop(t.id); this.data.preps = this.data.preps.filter((x) => x !== p); this.send({ type: 'prepGone', gone: prep }); this.save(); }

  /* A new version of the plan. Your own small edits in a row count as one. */
  commit(p, plan, { by, message, chat = null, alone = false }) {
    const d = diff(p.plan, plan); if (!d.length) return null; const last = p.log[p.log.length - 1];
    if (by === 'you' && !alone && last?.by === 'you' && !last.back && Date.now() - last.at < 120000 && !p.chats.some((c) => seenV(c) >= last.v)) { Object.assign(last, { plan, at: Date.now() }); p.plan = plan; return last; }
    const one = d.length === 1 && d[0], auto = one ? `${{ '+': 'Add', '-': 'Remove', '~': 'Change' }[one.k]} ${one.t || 'the order'}` : ['+', '-', '~'].map((k) => [k, d.filter((x) => x.k === k).length]).filter((x) => x[1]).map(([k, n]) => `${{ '+': 'Add', '-': 'Remove', '~': 'Change' }[k]} ${n}`).join(', ');
    const v = { v: (last?.v || 0) + 1, at: Date.now(), by, chat, message: str(message, 160).trim() || auto, plan }; p.log.push(v); if (p.log.length > 300) p.log.shift(); p.plan = plan; if (!p.title && plan.goal) p.title = plan.goal.slice(0, 80); return v;
  }
  edit({ prep, plan }) { const p = this.get(prep); if (!p) return; this.commit(p, tidyPlan(plan, p.plan), { by: 'you' }); this.tell(p); }
  back({ prep, v }) { const p = this.get(prep), x = p?.log.find((y) => y.v === v); if (!x) return; const made = this.commit(p, structuredClone(x.plan), { by: 'you', message: `Go back to version ${v}`, alone: true }); if (made) made.back = true; this.tell(p); }
  note({ prep, id: nid, text, kind, drop }) { const p = this.get(prep); if (!p) return; const n = p.notes.find((x) => x.id === nid); text = str(text, 600).trim(); if (drop) { if (n) { p.notes = p.notes.filter((x) => x !== n); (p.gone ||= []).push({ text: n.text, at: Date.now() }); p.gone = p.gone.slice(-40); } } else if (n) { if (text) n.text = text; if (kind) n.kind = kind === 'decision' ? 'decision' : 'fact'; n.at = Date.now(); } else if (text) p.notes.push({ id: id(2), text, kind: kind === 'decision' ? 'decision' : 'fact', by: 'you', at: Date.now() }); this.tell(p); }

  /* Everything this chat hasn't heard yet: the plan if it changed, new notes, and what was said in the other chats */
  news(p, c, me = 'claude') {
    const m = mind(c, me), seen = m.seen, out = [], own = c.turns.slice(m.session ? c.turns.findLastIndex((t) => (t.engine || 'claude') === me && t.gist) + 1 : 0).filter((t) => t.gist).slice(-8), v = p.log[p.log.length - 1]?.v || 0, first = !seen.at, notes = p.notes.filter((n) => n.at > seen.at), said = p.chats.filter((x) => x !== c).flatMap((x) => x.turns.filter((t) => t.gist && (t.at + (t.took || 0)) > seen.at).map((t) => ({ x, t }))).slice(-12);
    if (first || v !== seen.v) out.push(`THE PLAN NOW (version ${v}${first ? '' : ', use these ids'}):\n${planText(p.plan)}`);
    if (notes.length) out.push(`${first ? 'NOTES KEPT SO FAR' : 'NEW NOTES'}:\n${notes.map(noteText).join('\n')}`);
    const gone = (p.gone || []).filter((n) => !first && n.at > seen.at); if (gone.length) out.push(`NOTES THE USER REMOVED, no longer count on them:\n${gone.map((n) => '- ' + n.text).join('\n')}`);
    if (said.length) out.push(`SAID IN THE OTHER CHATS OF THIS PREPARATION:\n${said.map(({ x, t }) => `- (${x.title || 'chat'}) The user asked: ${t.text.slice(0, 200).replace(/\s+/g, ' ')}\n  You answered: ${t.gist}`).join('\n')}`);
    if (own.length) out.push(`SAID EARLIER IN THIS CHAT:\n${own.map((t) => `- The user asked: ${t.text.slice(0, 200).replace(/\s+/g, ' ')}\n  You answered: ${t.gist}`).join('\n')}`);
    return out.length ? out.join('\n\n') + '\n\n---\n\n' : '';
  }
  async say({ prep, chat, text, options }) {
    const p = this.get(prep), c = p?.chats.find((x) => x.id === chat); text = str(text, 20000).trim(); if (!c || !text) return { empty: true }; if (c.turns.some((t) => t.running)) return { busy: true };
    const me = engineOf(options), m = mind(c, me), t = { id: id(), text, at: Date.now(), running: true, doing: null, engine: me }, base = structuredClone(p.plan), news = this.news(p, c, me); c.turns.push(t); c.active = Date.now(); m.seen = { v: p.log[p.log.length - 1]?.v || 0, at: Date.now() }; if (!c.title) c.title = text.slice(0, 40); this.tell(p);
    let last = 0; const go = (prompt) => this.agent.run(t.id, 'prep', prompt, { session: m.session, options }, (d) => { t.doing = d; if (Date.now() - last > 150) { last = Date.now(); this.send({ type: 'prepDoing', prep, chat, turn: t.id, doing: d }); } });
    let r = await go(news + text); if (r.error === 'lost' && m.session) { const seen = m.seen; Object.assign(m, { session: null, seen: { v: 0, at: 0 } }); const again = this.news(p, { ...c, turns: c.turns.filter((x) => x !== t) }, me); m.seen = seen; r = await go(again + text); } // it no longer has this conversation, so it's told again
    const s = split(r.text), rep = s.report || {}; Object.assign(t, { running: false, doing: null, took: Date.now() - t.at, full: s.text, error: r.error, detail: r.detail, cost: r.cost, gist: str(rep.gist, 500) || s.text.slice(0, 300), report: { asks: list(rep.asks).filter((a) => a && a.question).map((a) => ({ question: str(a.question), options: list(a.options).map((o) => ({ label: str(o?.label ?? o), changes: [] })).filter((o) => o.label) })) } });
    if (r.error) delete t.gist; if (r.session && r.error !== 'signin' && r.error !== 'missing') m.session = r.session; if (!this.data.preps.includes(p)) return { gone: true };
    if (str(rep.title, 60).trim() && !c.named) c.title = str(rep.title, 60).trim();
    const gone = new Set(list(rep.drop).map((x) => str(x, 20))); p.notes = p.notes.filter((n) => !gone.has(n.id) || n.by === 'you'); t.notes = list(rep.notes).map((n) => ({ text: str(n?.text ?? n, 600).trim(), kind: n?.kind === 'decision' ? 'decision' : 'fact' })).filter((n) => n.text && !p.notes.some((x) => x.text === n.text)).slice(0, 12).map((n) => ({ id: id(2), ...n, by: 'claude', chat: c.id, at: Date.now() })); p.notes.push(...t.notes); t.notes = t.notes.map((n) => n.id);
    if (rep.plan && typeof rep.plan === 'object' && list(rep.plan.parts).length) { const v = this.commit(p, merge(base, p.plan, tidyPlan(rep.plan, base)), { by: me, message: rep.change, chat: c.id }); if (v) t.v = v.v; } // the chat gets it back with its next message, because only then does it know the new ids
    c.active = Date.now(); this.tell(p); return { chat: c.id };
  }
}
/* Prep has one agent of its own, working in an empty folder. Plans made when Prep was still part of a code project are copied here once. */
function openPrep(send) {
  const root = path.join(home(), 'prep'); fs.mkdirSync(root, { recursive: true, mode: 0o700 }); const agent = new Agent(root, send), first = !fs.existsSync(path.join(agent.dir, 'prep.json')), prep = new Prep(agent, send); if (!first) return prep;
  for (const d of fs.readdirSync(home(), { withFileTypes: true })) { if (!d.isDirectory()) continue; let old; try { old = JSON.parse(fs.readFileSync(path.join(home(), d.name, 'prep.json'), 'utf8')).preps; } catch { continue; }
    for (const p of list(old)) if (p?.plan && Array.isArray(p.chats) && Array.isArray(p.log) && (p.log.length || p.chats.some((c) => c.turns.length))) prep.data.preps.push({ ...p, title: p.title || d.name.replace(/-[0-9a-f]{8}$/, ''), chats: p.chats.map((c) => ({ ...c, session: null, codex: undefined, seen: { v: 0, at: 0 }, turns: c.turns.map((t) => (t.running ? { ...t, running: false, error: 'stopped' } : t)) })) }); } // Claude's own memory of a chat stays with the old folder, so the chat is told again
  prep.data.preps.sort((a, b) => (b.active || 0) - (a.active || 0)); prep.flush(); return prep;
}
module.exports = { Prep, openPrep, tidyPlan, diff, merge, stepsOf, planText };
