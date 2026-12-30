/* Runs inside a previewed page or a mockup, never in PL0T itself. It tells PL0T where the page is, what went wrong and which part you point at,
   and reloads the page when a file changes. PL0T treats everything it says as plain text. */
(() => {
  if (window.__pl0t) return;
  Object.defineProperty(window, '__pl0t', { value: true });
  const me = document.currentScript;
  const up = window.parent !== window ? window.parent : null;
  const cut = (s, n) =>
    String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, n);
  const tell = (m) => {
    try {
      up?.postMessage({ pl0t: 1, ...m }, '*');
    } catch {
      /* can't be sent */
    }
  };

  // ---------- what went wrong ----------
  const wrong = (text, where) => tell({ k: 'error', text: cut(text, 600), where: cut(where, 200) });
  addEventListener(
    'error',
    (e) => {
      const t = e.target;
      if (t && t !== window && (t.src || t.href))
        wrong('Could not load ' + (t.getAttribute('src') || t.getAttribute('href')));
      else if (e.message)
        wrong(e.message, e.filename ? e.filename.replace(location.origin, '') + ':' + e.lineno : '');
    },
    true,
  );
  addEventListener('unhandledrejection', (e) => wrong(e.reason?.message || e.reason || 'A promise failed'));
  const err = console.error;
  console.error = function (...a) {
    try {
      wrong(
        a
          .map((x) => (x instanceof Error ? x.message : typeof x === 'string' ? x : JSON.stringify(x)))
          .join(' '),
      );
    } catch {
      /* nothing to show */
    }
    return err.apply(this, a);
  };

  // ---------- where the page is ----------
  const at = () =>
    tell({
      k: 'at',
      at: cut(location.pathname + location.search + location.hash, 500),
      title: cut(document.title, 120),
    });
  for (const f of ['pushState', 'replaceState']) {
    const real = history[f];
    history[f] = function (...a) {
      const r = real.apply(this, a);
      at();
      return r;
    };
  }
  addEventListener('popstate', at);
  addEventListener('hashchange', at);
  addEventListener('DOMContentLoaded', at);
  addEventListener('load', at);
  /* Links to other websites open in your own browser, so the frame always shows your project */
  addEventListener('click', (e) => {
    const a = up && !e.defaultPrevented && e.target.closest?.('a[href]');
    if (!a || !/^https?:$/.test(a.protocol)) return;
    if (a.origin !== location.origin || a.target === '_blank') {
      e.preventDefault();
      tell({ k: 'out', url: a.href.slice(0, 2000) });
    }
  });

  // ---------- reload when a file changes ----------
  if (me?.dataset.live) {
    // a page that a form was sent to is opened again, so the form isn't sent twice
    const listen = () => {
      const es = new EventSource('/__pl0t/events');
      es.onmessage = (e) => {
        if (e.data === 'css') freshStyles();
        else if (me.dataset.sent) location.replace(location.href.split('#')[0]);
        else location.reload();
      };
      addEventListener('pagehide', () => es.close(), { once: true });
    };
    const freshStyles = () => {
      for (const l of document.querySelectorAll('link[rel~=stylesheet][href]')) {
        const u = new URL(l.href);
        if (u.origin !== location.origin) continue;
        u.searchParams.set('__pl0t', Date.now());
        const n = l.cloneNode();
        n.href = u.href;
        n.onload = n.onerror = () => l.remove();
        l.after(n);
      }
    };
    listen();
  }

  // ---------- pointing at a part ----------
  let on = false;
  let box = null;
  let now = null;
  const mark = () => {
    if (box) return box;
    const host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML =
      '<style>div{position:fixed;display:none;box-sizing:border-box;border:2px solid #7aa2f7;background:#7aa2f733}b{position:absolute;left:-2px;top:-22px;font:12px/20px ui-monospace,Menlo,Consolas,monospace;background:#7aa2f7;color:#111;padding:0 6px;white-space:nowrap}.low b{top:auto;bottom:-22px}</style><div><b></b></div>';
    document.documentElement.append(host);
    return (box = { host, el: root.querySelector('div'), name: root.querySelector('b') });
  };
  const nameOf = (e) =>
    e.tagName.toLowerCase() +
    (e.id
      ? '#' + e.id
      : typeof e.className === 'string' && e.className.trim()
        ? '.' + e.className.trim().split(/\s+/)[0]
        : '');
  const show = (e) => {
    now = e;
    const m = mark();
    if (!e) {
      m.el.style.display = 'none';
      return;
    }
    const r = e.getBoundingClientRect();
    Object.assign(m.el.style, {
      display: 'block',
      left: r.x + 'px',
      top: r.y + 'px',
      width: r.width + 'px',
      height: r.height + 'px',
    });
    m.el.className = r.y < 24 ? 'low' : '';
    m.name.textContent = nameOf(e).slice(0, 50);
  };
  const selector = (e) => {
    const out = [];
    for (let x = e; x && x !== document.documentElement && out.length < 5; x = x.parentElement) {
      if (x.id) {
        out.unshift('#' + CSS.escape(x.id));
        break;
      }
      const same = x.parentElement
        ? [...x.parentElement.children].filter((y) => y.tagName === x.tagName)
        : [x];
      out.unshift(x.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(x) + 1})` : ''));
    }
    return out.join(' > ');
  };
  /* React and Vue know which component drew a part, which makes it much easier to find in the code */
  const parts = (e) => {
    const names = [];
    try {
      const k = Object.keys(e).find((x) => x.startsWith('__reactFiber$'));
      for (let f = k && e[k]; f && names.length < 3; f = f.return) {
        const n = typeof f.type === 'function' && (f.type.displayName || f.type.name);
        if (n && !names.includes(n)) names.push(n);
      }
      for (let v = e; v && !names.length; v = v.parentElement) {
        const f = v.__vueParentComponent?.type?.__file;
        if (f) names.push(f.split(/[\\/]/).slice(-2).join('/'));
      }
    } catch {
      /* some other framework */
    }
    return names.join(' < ');
  };
  const describe = (e) => {
    const r = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    const c = e.cloneNode(true);
    for (const x of c.querySelectorAll?.('script,style') || []) x.remove();
    return {
      name: nameOf(e).slice(0, 80),
      tag: e.tagName.toLowerCase(),
      text: cut(e.innerText || e.value || e.alt || e.getAttribute('aria-label'), 140),
      sel: selector(e).slice(0, 400),
      html: c.outerHTML.replace(/\s+/g, ' ').slice(0, 1200),
      in: cut(parts(e), 200),
      look: `${Math.round(r.width)} x ${Math.round(r.height)}, ${s.fontSize} ${s.fontWeight}, ${s.color} on ${s.backgroundColor}`,
      at: cut(location.pathname, 300),
    };
  };
  const pick = (want) => {
    on = want;
    if (!on) show(null);
    document.documentElement.style.cursor = on ? 'crosshair' : '';
  };
  addEventListener('message', (e) => {
    if (e.source !== up || e.data?.pl0t !== 1) return;
    if (e.data.do === 'pick') pick(!!e.data.on);
    if (e.data.do === 'back') history.back();
  });
  addEventListener(
    'pointermove',
    (e) => {
      if (on) show(document.elementFromPoint(e.clientX, e.clientY));
    },
    true,
  );
  document.addEventListener('pointerleave', () => {
    if (on) show(null);
  });
  for (const t of [
    'pointerdown',
    'mousedown',
    'pointerup',
    'mouseup',
    'click',
    'dblclick',
    'touchstart',
    'touchend',
    'submit',
  ])
    addEventListener(
      t,
      (e) => {
        if (!on) return;
        if (t !== 'touchstart' && t !== 'touchend') e.preventDefault();
        e.stopImmediatePropagation();
        if (t !== 'click') return;
        const el = document.elementFromPoint(e.clientX, e.clientY) || now;
        pick(false);
        tell({ k: 'picked', el: el ? describe(el) : null });
      },
      { capture: true, passive: false },
    );
  addEventListener(
    'keydown',
    (e) => {
      if (on && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        pick(false);
        tell({ k: 'picked', el: null });
      } else if (e.altKey && !e.ctrlKey && !e.metaKey)
        tell({ k: 'key', code: cut(e.code, 30), shift: e.shiftKey });
    },
    true,
  );
  tell({ k: 'ready' });
})();
