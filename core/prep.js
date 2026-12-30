'use strict';
/* Prep: thinking a project through before building it. These projects are apart from the code projects in Dev: each has one plan, notes, and an open space of questions and answers.
   Dev can import a plan from here; nothing goes the other way.
   A question belongs to the answer it was asked from (from), or starts a line of its own. Every answer keeps the conversation as it was right then, so it can be continued in any number of directions:
   a question knows what is above it on its own line, the plan and the notes, and nothing of the other lines.
   Every change to the plan is kept as a version, like a commit, so any of them can be looked at and brought back. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { split, Agent, engineOf } = require('./agent.js'), { home } = require('./desk.js'), { PlanFiles } = require('./plan-files.js'), { whole, EMPTY, stepsOf, diff, merge, sum, read, parse, apply, rename, write, check, found, idsOf, nextId, KINDS, list, str } = require('./plan.js');
const id = (n = 4) => crypto.randomBytes(n).toString('hex');
/* Your plan from the page, or one in the older shape, in the shape kept here. An id is only trusted when the plan already has it. */
function tidyPlan(x, was = EMPTY()) {
  const known = idsOf(was), used = new Set(), keep = (v, letter) => { v = str(v, 20); if (!known.has(v) || used.has(v)) v = nextId([...known, ...used], letter); used.add(v); return v; }, act = (b) => ({ id: keep(b.id, 'a'), kind: Object.hasOwn(KINDS, b.kind) ? b.kind : 'edit', target: str(b.target, 300), ...(b.fn ? { fn: str(b.fn, 200) } : {}), ...(b.out ? { out: str(b.out, 200) } : {}), role: str(b.role, 400), why: str(b.why, 600) });
  const plan = { goal: str(x?.goal, 400) || was.goal, parts: list(x?.parts).filter((p) => p && (p.title || list(p.steps).length)).slice(0, 30).map((p) => ({ id: keep(p.id, 'p'), title: str(p.title, 160) || 'Part', steps: list(p.steps).filter((s) => s && s.title).slice(0, 40).map((s) => sum({ id: keep(s.id, 's'), title: str(s.title, 200), detail: str(s.detail, 3000), check: str(s.check, 600), files: list(s.files), ...(s.touch ? { touch: s.touch } : {}), blocks: list(s.blocks).filter((b) => b && b.target).slice(0, 60).map(act) })) })) };
  const now = idsOf(plan), stays = (k, a, b) => list(x?.[k] || was[k]).filter((w) => Array.isArray(w) && now.has(w[a]) && now.has(w[b])).map((w) => w.map((y) => str(y, 80))); return { ...plan, wires: stays('wires', 0, 1), passes: stays('passes', 0, 2) };
}
/* In Prep every step sits in a part */
const housed = (doc) => { for (const p of doc.parts) if (!p.id) { p.id = nextId(idsOf(doc), 'p'); p.title ||= doc.parts.length > 1 ? 'Start' : 'Plan'; } return doc; };
/* Lines from an answer -> the new plan. base: the plan when it started. sure: the agent knows exactly what the plan is now, ids too */
function rewrite(base, now, text) {
  const r = read(text), seen = write(base) === write(now); if (r.version == null && stepsOf(base).length) r.change = true; if (!r.lines.length) return null;
  if (r.change) { const a = apply(now, r, idsOf(base)), loose = a.doc.parts.some((p) => !p.id); return { plan: housed(a.doc), bad: a.odd.length, sure: seen && !a.renamed && !loose }; }
  const a = apply(EMPTY(), r); if (!stepsOf(a.doc).length) return null; const loose = a.doc.parts.some((p) => !p.id), mine = idsOf(base), taken = new Set([...idsOf(now)].filter((x) => !mine.has(x))), n = rename(housed(a.doc), taken); return { plan: merge(base, now, n.doc), bad: a.odd.length, sure: seen && !a.renamed && !n.renamed && !loose };
}
const planText = (p) => (!p.parts.length && !p.goal ? '(empty)' : '```plan\n' + write(p) + '```');
const noteText = (n) => `- [${n.id}] ${n.kind === 'decision' ? 'DECIDED: ' : ''}${n.text}`;

/* From the first question of a line down to this one */
const lineTo = (p, t) => { const out = [], met = new Set(); for (let x = t; x && !met.has(x.id); x = x.from && p.turns.find((y) => y.id === x.from)) { met.add(x.id); out.unshift(x); } return out; };
const below = (p, id) => { const out = new Set([id]); for (let n = 0; n !== out.size;) { n = out.size; for (const t of p.turns) if (out.has(t.from)) out.add(t.id); } return out; };
const spot = (x) => (Array.isArray(x) && x.length === 2 && x.every((n) => Number.isFinite(n) && Math.abs(n) < 1e6) ? x.map(Math.round) : null);
/* Before 1.9 a project had chats side by side. Each becomes a line: its last answer still has the conversation, the ones before it are told again when continued. */
function fromChats(p) {
  if (!Array.isArray(p.chats)) { p.turns ||= []; return false; } const turns = [];
  for (const c of p.chats) {
    let from = null; const l = (c.turns || []).map((t) => { const x = { ...t, from }; from = t.id; return x; }); if (l[0] && c.title) l[0].name = c.title; turns.push(...l);
    for (const [me, m] of [['claude', c], ['codex', c.codex]]) { const t = m?.session && l.findLast((y) => (y.engine || 'claude') === me && y.gist); if (t) Object.assign(t, { session: m.session, seen: m.seen }); }
  }
  for (const v of p.log) if (v.chat) { v.turn = turns.find((t) => t.v === v.v)?.id || null; delete v.chat; } p.turns = turns; delete p.chats; return true;
}

class Prep {
  constructor(agent, send) {
    this.agent = agent; this.send = send; this.file = path.join(agent.dir, 'prep.json'); this.data = { preps: [] };
    try { const d = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (Array.isArray(d.preps)) this.data = d; let old = false; for (const p of this.data.preps) { whole(p.plan); for (const v of p.log) whole(v.plan); old = fromChats(p) || old; } if (old) { fs.copyFileSync(this.file, path.join(agent.dir, 'prep-before-1.9.json')); this.save(); } } catch { /* first time here */ }
    for (const t of this.data.preps.flatMap((p) => p.turns)) if (t.running) { t.running = false; t.error = 'stopped'; }
  }
  save() { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), 200); }
  flush() { clearTimeout(this.timer); fs.mkdirSync(this.agent.dir, { recursive: true, mode: 0o700 }); const tmp = this.file + '.new'; fs.writeFileSync(tmp, JSON.stringify(this.data), { mode: 0o600 }); fs.renameSync(tmp, this.file); }
  /* Each plan is also a file, with its notes. A change made there counts as yours. A file you put there becomes a project. */
  keepFiles(dir) {
    this.files = new PlanFiles(dir); this.readFiles(true); for (const p of this.data.preps) this.keep(p); this.save(); clearTimeout(this.again);
    try { this.seeing = fs.watch(dir, () => { clearTimeout(this.again); this.again = setTimeout(() => this.readFiles(), 250); }); this.seeing.on('error', () => {}); this.seeing.unref(); } catch { /* read again when a chat speaks */ }
  }
  readFiles(quiet = false) {
    if (!this.files) return; const names = this.files.names();
    for (const p of this.data.preps) if (p.file && !p.unsaved) { const f = this.files.look(p.file); if (!f || f.same) { delete p.trouble; continue; } if (f.trouble) { if (p.trouble !== f.trouble) { p.trouble = f.trouble; if (!quiet) this.tell(p); } continue; } delete p.trouble; this.took(p, f); if (!quiet) this.tell(p); }
    for (const n of names) if (!this.data.preps.some((p) => p.file && this.files.has([n], p.file))) { const f = this.files.look(n, true); if (!f || f.trouble) continue; const p = { id: id(), title: f.doc.goal.slice(0, 80), at: Date.now(), active: Date.now(), plan: EMPTY(), notes: [], log: [], turns: [], file: n }; this.took(p, f); this.data.preps.unshift(p); if (!quiet) this.tell(p); }
  }
  took(p, f) {
    p.odd = f.odd; this.commit(p, housed(f.doc), { by: 'you', message: p.log.length ? 'Edited in the plan file' : 'Read from a file', alone: true }); const now = Date.now(), left = new Set(f.notes.map((n) => n.id)); for (const n of p.notes) if (!left.has(n.id)) (p.gone ||= []).push({ text: n.text, at: now });
    p.notes = f.notes.filter((n) => n.text).map((n) => { const o = n.id && p.notes.find((y) => y.id === n.id); return o ? (o.text === n.text && o.kind === n.kind ? o : { ...o, text: n.text, kind: n.kind, at: now }) : { id: n.id || id(2), text: n.text, kind: n.kind, by: 'you', at: now }; });
  }
  keep(p) {
    if (!this.files || p.trouble || !(p.plan.parts.length || p.notes.length)) return; const name = p.file || this.files.name(p.title || p.plan.goal);
    const bare = (l) => l.map((n) => ({ id: n.id, kind: n.kind, text: n.text })), notes = bare(p.notes), join = (base, now) => { const has = (l, n) => l.some((x) => x.text === n.text); return { notes: [...notes.filter((n) => !has(base.notes, n) || has(now.notes, n)), ...now.notes.filter((n) => !has(base.notes, n) && !has(notes, n))], odd: now.odd }; }, r = this.files.save(name, p.plan, { notes, odd: p.odd || [], join });
    if (r.trouble) p.trouble = r.trouble; if (r.joined) this.took(p, { ...r.joined, ...join(r.joined.base, r.joined) }); if (r.failed) p.unsaved = String(r.failed); else { p.file = name; delete p.unsaved; }
  }
  tell(p) { p.active = Date.now(); this.keep(p); this.send({ type: 'prep', prep: this.view(p) }); this.save(); }
  /* The page gets each version's differences, not a copy of every plan */
  view(p) { return { ...p, flags: check(p.plan, { odd: p.odd || [] }), log: p.log.map((v, i) => ({ v: v.v, at: v.at, by: v.by, turn: v.turn, message: v.message, diff: diff(i ? p.log[i - 1].plan : EMPTY(), v.plan) })), turns: p.turns.map(({ session, seen, ...t }) => t) }; }
  all() { return { preps: this.data.preps.map((p) => this.view(p)) }; }
  get(pid) { return this.data.preps.find((p) => p.id === pid) || null; }
  get busy() { return this.data.preps.some((p) => p.turns.some((t) => t.running)); }

  make({ title } = {}) { const p = { id: id(), title: str(title, 120).trim(), at: Date.now(), active: Date.now(), plan: EMPTY(), notes: [], log: [], turns: [] }; this.data.preps.unshift(p); this.tell(p); return { prep: p.id }; }
  rename({ prep, title }) { const p = this.get(prep), t = str(title, 120).trim(); if (!p || !t) return; p.title = t; this.tell(p); }
  drop({ prep }) { const p = this.get(prep); if (!p) return; for (const t of p.turns) if (t.running) this.agent.stop(t.id); if (p.file) this.files?.drop(p.file); this.data.preps = this.data.preps.filter((x) => x !== p); this.send({ type: 'prepGone', gone: prep }); this.save(); }
  /* Where boxes sit: q and the id for a question, a and the id for an answer. A question counts from the answer it hangs on, or from the middle of the space; an answer from its question. Without a spot it goes in the usual place. */
  place({ prep, spots }) { const p = this.get(prep); if (!p || !spots || typeof spots !== 'object') return; for (const [k, v] of Object.entries(spots)) { const t = p.turns.find((x) => x.id === k.slice(1)), at = spot(v), what = k[0] === 'a' ? 'apos' : 'pos'; if (!t) continue; if (at) t[what] = at; else delete t[what]; } this.send({ type: 'prep', prep: this.view(p) }); this.save(); }
  /* A question goes with its answer and everything asked from there. What it did to the plan stays. */
  cut({ prep, turn }) { const p = this.get(prep); if (!p?.turns.some((t) => t.id === turn)) return; const gone = below(p, turn); for (const t of p.turns) if (gone.has(t.id) && t.running) this.agent.stop(t.id); p.turns = p.turns.filter((t) => !gone.has(t.id)); this.tell(p); return { gone: gone.size }; }

  /* A new version of the plan. Your own small edits in a row count as one. */
  commit(p, plan, { by, message, turn = null, alone = false }) {
    const d = diff(p.plan, plan); if (!d.length) return null; const last = p.log[p.log.length - 1];
    if (by === 'you' && !alone && last?.by === 'you' && !last.back && Date.now() - last.at < 120000 && !p.turns.some((t) => t.seen?.v >= last.v)) { Object.assign(last, { plan, at: Date.now() }); p.plan = plan; return last; }
    const one = d.length === 1 && d[0], auto = one ? `${{ '+': 'Add', '-': 'Remove', '~': 'Change' }[one.k]} ${one.t || 'the order'}` : ['+', '-', '~'].map((k) => [k, d.filter((x) => x.k === k).length]).filter((x) => x[1]).map(([k, n]) => `${{ '+': 'Add', '-': 'Remove', '~': 'Change' }[k]} ${n}`).join(', ');
    const v = { v: (last?.v || 0) + 1, at: Date.now(), by, turn, message: str(message, 160).trim() || auto, plan }; p.log.push(v); if (p.log.length > 300) p.log.shift(); p.plan = plan; if (!p.title && plan.goal) p.title = plan.goal.slice(0, 80); return v;
  }
  edit({ prep, plan }) { this.readFiles(); const p = this.get(prep); if (!p || p.trouble) return; this.commit(p, tidyPlan(plan, p.plan), { by: 'you' }); this.tell(p); }
  /* Your changes in the blueprint, as lines. was: see lines() in agent.js */
  lines({ prep, text, was }) {
    this.readFiles(); const p = this.get(prep); if (!p) return { empty: true }; if (p.trouble) return { trouble: p.trouble }; const before = write(p.plan); let plan; text = str(text, 400000);
    if (was != null) { if (was !== before) return { moved: true }; const a = parse(text); if (a.version !== 1) return { empty: true }; plan = housed(a.doc); } else { const made = rewrite(p.plan, p.plan, 'change\n' + text); if (!made || made.bad) return { empty: true }; plan = made.plan; }
    this.commit(p, plan, { by: 'you' }); this.tell(p); return { ok: true, before, now: write(p.plan) };
  }
  back({ prep, v }) { const p = this.get(prep), x = p?.log.find((y) => y.v === v); if (!x) return; const made = this.commit(p, structuredClone(x.plan), { by: 'you', message: `Go back to version ${v}`, alone: true }); if (made) made.back = true; this.tell(p); }
  note({ prep, id: nid, text, kind, drop }) { const p = this.get(prep); if (!p) return; const n = p.notes.find((x) => x.id === nid); text = str(text, 600).trim(); if (drop) { if (n) { p.notes = p.notes.filter((x) => x !== n); (p.gone ||= []).push({ text: n.text, at: Date.now() }); p.gone = p.gone.slice(-40); } } else if (n) { if (text) n.text = text; if (kind) n.kind = kind === 'decision' ? 'decision' : 'fact'; n.at = Date.now(); } else if (text) p.notes.push({ id: id(2), text, kind: kind === 'decision' ? 'decision' : 'fact', by: 'you', at: Date.now() }); this.tell(p); }

  /* What this line hasn't heard yet: the plan if it changed, new notes, and what was said on the line since this agent last spoke on it */
  odd(p, was, text) { return found(p.plan, check(p.plan, { odd: p.odd || [] }), was || '', text); }
  news(p, seen, said, text = '') {
    const out = [], v = p.log[p.log.length - 1]?.v || 0, first = !seen.at, notes = p.notes.filter((n) => n.at > seen.at), own = said.filter((t) => t.gist || t.full).slice(-12);
    if (first || v !== seen.v) out.push(`THE PLAN NOW (version ${v}${first ? '' : ', use these ids'}):\n${planText(p.plan)}`);
    if (notes.length) out.push(`${first ? 'NOTES KEPT SO FAR' : 'NEW NOTES'}:\n${notes.map(noteText).join('\n')}`);
    const gone = (p.gone || []).filter((n) => !first && n.at > seen.at); if (gone.length) out.push(`NOTES THE USER REMOVED, no longer count on them:\n${gone.map((n) => '- ' + n.text).join('\n')}`);
    if (own.length) out.push(`SAID EARLIER IN THIS CONVERSATION:\n${own.map((t) => `- The user asked: ${t.text.slice(0, 200).replace(/\s+/g, ' ')}\n  You answered: ${t.gist || t.full.slice(0, 300)}`).join('\n')}`);
    const odd = this.odd(p, seen.odd, text).say.trim(); if (odd) out.push(odd); return out.length ? out.join('\n\n') + '\n\n---\n\n' : '';
  }
  /* key: the page's own name for the box you typed in, so it stays the same box. words: what you had selected in the answer. */
  async say({ prep, from = null, text, words, pos, key, reply, options }) {
    const p = this.get(prep), up = from && p?.turns.find((x) => x.id === from); text = str(text, 20000).trim(); words = str(words, 4000).trim(); if (!p || !text || (from && !up)) return { empty: true }; if (up?.running) return { busy: true }; this.readFiles(); if (p.trouble) return { trouble: p.trouble };
    const free = typeof key === 'string' && /^[a-z0-9]{6,16}$/.test(key) && !this.data.preps.some((x) => x.turns.some((y) => y.id === key)), t = { id: free ? key : id(), from: up ? up.id : null, text, at: Date.now(), ...(up && words ? { words } : {}), ...(spot(pos) ? { pos: spot(pos) } : {}), ...(reply ? { reply: true } : {}) }; p.turns.push(t); return this.answer(p, t, options);
  }
  /* An answer that failed is asked again in the same place */
  async again({ prep, turn, options }) { const p = this.get(prep), t = p?.turns.find((x) => x.id === turn); if (!t || t.running || !t.error) return { empty: true }; this.readFiles(); if (p.trouble) return { trouble: p.trouble }; return this.answer(p, t, options); }
  async answer(p, t, options) {
    const me = engineOf(options), line = lineTo(p, t).slice(0, -1), i = line.findLastIndex((x) => (x.engine || 'claude') === me && x.session && !x.error), base = line[i], plan = structuredClone(p.plan);
    const said = t.words ? `About these words from your answer:\n${t.words.replace(/^/gm, '> ')}\n\n${t.text}` : t.text, news = this.news(p, base?.seen || { v: 0, at: 0 }, line.slice(i + 1), said), seen = { v: p.log[p.log.length - 1]?.v || 0, at: Date.now(), odd: this.odd(p, '', said).now };
    for (const k of ['error', 'detail', 'full', 'gist', 'took', 'session', 'tokens', 'report', 'odd', 'v', 'title', 'notes']) delete t[k]; Object.assign(t, { running: true, doing: null, engine: me, seen, at: Date.now() }); this.tell(p);
    let last = 0; const go = (prompt, from) => this.agent.run(t.id, 'prep', prompt, { session: from, fork: !!from, options }, (d) => { t.doing = d; if (Date.now() - last > 150) { last = Date.now(); this.send({ type: 'prepDoing', prep: p.id, turn: t.id, doing: d }); } });
    let r = await go(news + said, base?.session); if (r.error === 'lost' && base) r = await go(this.news(p, { v: 0, at: 0 }, line, said) + said); // it no longer has this conversation, so it's told again
    const s = split(r.text), rep = s.report || {}; Object.assign(t, { running: false, doing: null, took: Date.now() - t.at, full: s.text, error: r.error, detail: r.detail, cost: r.cost, tokens: r.tokens, title: str(rep.title, 60).trim(), gist: str(rep.gist, 500) || s.text.slice(0, 300), report: { asks: list(rep.asks).filter((a) => a && a.question).map((a) => ({ question: str(a.question), options: list(a.options).map((o) => ({ label: str(o?.label ?? o), changes: [] })).filter((o) => o.label) })) } });
    if (r.error) delete t.gist; if (r.session && r.error !== 'signin' && r.error !== 'missing') t.session = r.session; if (!this.data.preps.includes(p) || !p.turns.includes(t)) return { gone: true };
    const gone = new Set(list(rep.drop).map((x) => str(x, 20))); p.notes = p.notes.filter((n) => !gone.has(n.id) || n.by === 'you'); t.notes = list(rep.notes).map((n) => ({ text: str(n?.text ?? n, 600).trim(), kind: n?.kind === 'decision' ? 'decision' : 'fact' })).filter((n) => n.text && !p.notes.some((x) => x.text === n.text)).slice(0, 12).map((n) => ({ id: id(2), ...n, by: 'claude', at: Date.now() })); p.notes.push(...t.notes); t.notes = t.notes.map((n) => n.id);
    const same = seen.v === (p.log[p.log.length - 1]?.v || 0), made = r.error || p.trouble ? null : s.plan ? rewrite(plan, p.plan, s.plan) : rep.plan && typeof rep.plan === 'object' && list(rep.plan.parts).length ? { plan: merge(plan, p.plan, tidyPlan(rep.plan, plan)) } : null; if (s.plan && !made && !r.error) t.odd = 1;
    if (made) { const v = this.commit(p, made.plan, { by: me, message: rep.change, turn: t.id }); if (made.bad) t.odd = made.bad; if (v) { t.v = v.v; if (made.sure && same) seen.v = v.v; } } // when its own words are what's kept, it needn't hear them again. Otherwise the plan comes along with the next question
    this.tell(p); return { turn: t.id };
  }
}
/* Prep has one agent of its own, working in an empty folder. Plans made when Prep was still part of a code project are copied here once. */
function openPrep(send) {
  const root = path.join(home(), 'prep'); fs.mkdirSync(root, { recursive: true, mode: 0o700 }); const agent = new Agent(root, send), first = !fs.existsSync(path.join(agent.dir, 'prep.json')), prep = new Prep(agent, send); if (!first) { prep.keepFiles(path.join(home(), 'prep-plans')); return prep; }
  for (const d of fs.readdirSync(home(), { withFileTypes: true })) { if (!d.isDirectory()) continue; let old; try { old = JSON.parse(fs.readFileSync(path.join(home(), d.name, 'prep.json'), 'utf8')).preps; } catch { continue; }
    for (const p of list(old)) if (p?.plan && Array.isArray(p.chats) && Array.isArray(p.log) && (p.log.length || p.chats.some((c) => c.turns.length))) { const x = { ...p, plan: whole(p.plan), log: p.log.map((v) => ({ ...v, plan: whole(v.plan) })), title: p.title || d.name.replace(/-[0-9a-f]{8}$/, ''), chats: p.chats.map((c) => ({ ...c, session: null, codex: undefined, seen: { v: 0, at: 0 }, turns: c.turns.map((t) => (t.running ? { ...t, running: false, error: 'stopped' } : t)) })) }; fromChats(x); prep.data.preps.push(x); } } // Claude's own memory of a chat stays with the old folder, so it is told again
  prep.data.preps.sort((a, b) => (b.active || 0) - (a.active || 0)); prep.flush(); prep.keepFiles(path.join(home(), 'prep-plans')); return prep;
}
module.exports = { Prep, openPrep, tidyPlan, diff, merge, stepsOf, planText, fromChats };
