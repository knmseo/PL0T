'use strict';
/* Opens the list of projects, or the project that is already open. Then listens for saves and for news from Claude Code. */
async function load() { const r = await fetch(window.MAP_DATA || 'api/project' + location.search); if (!r.ok) throw Error(r.status); return r.json(); }
applyLook();
async function enterProject() {
  say(w('loading'), 60000);
  try { const [p, t] = await Promise.all([load(), (window.TALK_DATA ? fetch(window.TALK_DATA) : window.MAP_DATA ? Promise.reject() : fetch('api/talk' + location.search)).then((r) => r.json()).catch(() => ({}))]); $('home').hidden = true; document.body.classList.remove('nohome'); document.activeElement?.blur?.(); takeTalk(t, p.root || p.name); take(p); if (window.GIT_DATA) G.sample = await fetch(window.GIT_DATA).then((r) => r.json()).catch(() => null); loadGit(); $('note').classList.remove('on'); } catch (e) { console.error(e.stack); say(w('failed') + ' ' + e.message, 60000); }
}
(async () => {
  if (T.offline) { $('live').hidden = true; H.list = window.HOME_DATA || []; return H.list.length ? drawHome() : enterProject(); }
  let h; try { h = await (await fetch('api/home' + location.search)).json(); } catch (e) { return say(w('failed') + ' ' + e.message, 60000); } H.list = h.list; if (h.open) await enterProject(); else drawHome();
  const es = new EventSource('api/events' + location.search); let was = true;
  const again = async () => { if (!P) return; try { const next = await load(), keep = [...document.querySelectorAll('.pane>.body')].map((x) => [x, x.scrollTop]); if (next.root !== P.root) return location.reload(); take(next); for (const [x, t] of keep) x.scrollTop = t; } catch { /* the next save tries again */ } };
  es.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'signin') hear(m); else if (m.type === 'download') downloadNews(m.download); else if (!P) return; else if (m.type === 'files') { again(); loadGit(); } else if (m.type === 'git') loadGit(); else hear(m); };
  es.onerror = () => { if (was) { was = false; say(w('lost'), 600000); } };
  es.onopen = async () => { if (was) return; was = true; $('note').classList.remove('on'); if (!P) return; try { takeTalk(await (await fetch('api/talk' + location.search)).json(), P.root); } catch { /* keep what is shown */ } again(); };
})();
