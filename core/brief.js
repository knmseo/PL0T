'use strict';
/* What an inquiry is told before it starts: a small map of the project and where the plan stands.
   PL0T makes it from its own map, so it costs nothing to make. It's kept short, because every new thread reads it.
   It saves the search for the right files, which otherwise starts from nothing with every question. */
const crypto = require('crypto');
const NAMES = 2000, ABOUT = 1500, FILES = 9, WIDE = 230; // letters, about 1,000 tokens in all. Every file by name first, since that is what a question needs to find its way; then a line about the few that matter most
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s), one = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const some = (l, n) => l.slice(0, n).join(', ') + (l.length > n ? ` +${l.length - n}` : '');

/* Which files matter for this question: what you pointed at, its neighbours, names the question mentions, then what most others use */
function rank(project, refs, text) {
  const uses = new Map(), used = new Map(), add = (m, a, b) => { if (!m.has(a)) m.set(a, new Set()); m.get(a).add(b); }; for (const l of project.links) { add(uses, l.from, l.to); add(used, l.to, l.from); }
  const low = text.toLowerCase(), words = new Set((low.match(/[a-z_$][\w$]{2,}/g) || []).filter((x) => !COMMON.has(x))), hangul = [...new Set((text.match(/[가-힣]{2,}/g) || []).map((x) => x.slice(0, x.length > 3 ? 3 : 2)))].slice(0, 20);
  const at = new Set(refs.map((r) => r.path)), near = new Set([...at].flatMap((p) => [...(uses.get(p) || []), ...(used.get(p) || [])]));
  const parts = (p) => p.toLowerCase().split(/[^a-z0-9]+/), score = (f) => {
    let n = Math.min(12, used.get(f.path)?.size || 0) + Math.min(4, uses.get(f.path)?.size || 0) / 2; if (at.has(f.path)) n += 1000; if (near.has(f.path)) n += 60;
    if (words.size) { if (text.includes(f.path)) n += 300; if (parts(f.path).some((x) => x.length > 2 && words.has(x))) n += 80; if (f.funcs.some((x) => x.name && words.has(x.name.toLowerCase()))) n += 120; } if (f.note && hangul.length) n += 25 * hangul.filter((x) => f.note.includes(x)).length; return n;
  };
  return { uses, used, list: project.files.filter((f) => !f.hidden && f.lang !== 'Image').map((f) => ({ f, n: score(f) })).sort((a, b) => b.n - a.n || a.f.path.localeCompare(b.f.path)) };
}
const COMMON = new Set('the and for are was how why what when where which who does did can could should would this that these those with from into about have has not but you your its use used uses using file files code function functions project page work works working get set new all any out one two'.split(' '));

function mapText(project, refs = [], text = '') {
  if (!project?.files?.length) return ''; const { uses, used, list } = rank(project, refs, text), dirs = new Map(); let left = NAMES, missing = 0; const names = [];
  for (const { f } of list) { const i = f.path.lastIndexOf('/') + 1, d = f.path.slice(0, i) || './', n = f.path.slice(i), cost = n.length + 2 + (dirs.has(d) ? 0 : d.length + 3); if (cost > left) { missing++; continue; } left -= cost; if (!dirs.has(d)) dirs.set(d, []); dirs.get(d).push(n); }
  for (const [d, l] of [...dirs].sort((a, b) => a[0].localeCompare(b[0]))) names.push(`${d} ${l.sort().join(', ')}`);
  left = ABOUT; const about = [];
  for (const { f } of list) {
    const fns = !/^(JavaScript|TypeScript|JSX|TSX|Python|SQL)/.test(f.lang) ? [] : [...new Set(f.funcs.filter((x) => x.name && !x.on && x.parent == null).map((x) => x.name))], to = [...(uses.get(f.path) || [])], by = used.get(f.path)?.size || 0, line = cut([f.path, f.note && cut(one(f.note), 60), fns.length && `functions: ${some(fns, 8)}`, to.length && `uses ${some(to, 3)}`, by && `used by ${by}`].filter(Boolean).join(' | '), WIDE);
    if (about.length >= FILES || line.length > left) break; about.push('- ' + line); left -= line.length + 3;
  }
  return `${names.join('\n')}${missing ? `\n(and ${missing} more)` : ''}\n\nThe files closest to this question:\n${about.join('\n')}`;
}
/* Where the plan stands, in a few lines. The chat you're in counts first, then the one you used last. */
function planText(chats, id) {
  const l = chats.filter((c) => c.plan?.steps?.length), c = l.find((x) => x.id === id) || [...l].sort((a, b) => (b.active || b.at || 0) - (a.active || a.at || 0))[0]; if (!c) return '';
  const s = c.plan.steps, i = s.findIndex((x) => !x.done), now = s[i], busy = c.turns.some((t) => t.running && t.mode === 'code');
  return `${cut(one(c.plan.goal), 200)}\n${i < 0 ? `All ${s.length} steps are built.` : `${i} of ${s.length} steps built. ${busy ? 'Being built right now, so its files may be half changed' : 'Not built yet, next'}: ${cut(one(now.title), 160)}${now.files?.length ? ` (${some(now.files, 6)})` : ''}`}`;
}
const mark = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 8);
/* told: the plan as this thread last heard it. Without it the thread is new, and gets the map too if it's on. */
function brief({ project, chats, chat, refs, text, told }) {
  const plan = planText(chats, chat), h = plan && mark(plan), map = told == null ? mapText(project, refs, text) : '';
  const say = (map ? `THE PROJECT, from PL0T's own map (not the code itself):\n${map}\n\n` : '') + (plan && h !== told ? `THE PLAN THE USER IS WORKING ON${told ? ' NOW' : ''}:\n${plan}\n\n` : ''); return { say: say && say + '---\n\n', told: h || '' };
}
module.exports = { brief, mapText, planText };
