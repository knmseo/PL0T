'use strict';
/* Loads the project, then listens for saves and for news from Claude Code. */
async function load() { const r = await fetch(window.MAP_DATA || 'api/project' + location.search); if (!r.ok) throw Error(r.status); return r.json(); }
applyLook();
(async () => {
  say(w('loading'), 60000);
  try { const [p, t] = await Promise.all([load(), (window.TALK_DATA ? fetch(window.TALK_DATA) : window.MAP_DATA ? Promise.reject() : fetch('api/talk' + location.search)).then((r) => r.json()).catch(() => ({}))]); takeTalk(t); take(p); if (window.GIT_DATA) G.sample = await fetch(window.GIT_DATA).then((r) => r.json()).catch(() => null); loadGit(); $('note').classList.remove('on'); } catch (e) { say(w('failed') + ' ' + e.message, 60000); return; }
  if (T.offline) { $('live').hidden = true; return; }
  const es = new EventSource('api/events' + location.search); let was = true;
  const again = async () => { try { const next = await load(), keep = [...document.querySelectorAll('.pane>.body')].map((x) => [x, x.scrollTop]); take(next); for (const [x, t] of keep) x.scrollTop = t; } catch { /* the next save tries again */ } };
  es.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'files') { again(); loadGit(); } else if (m.type === 'git') loadGit(); else hear(m); };
  es.onerror = () => { if (was) { was = false; say(w('lost'), 600000); } };
  es.onopen = async () => { if (was) return; was = true; $('note').classList.remove('on'); try { takeTalk(await (await fetch('api/talk' + location.search)).json()); } catch { /* keep what is shown */ } again(); };
})();
