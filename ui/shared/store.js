/* What the page remembers, and the line to PL0T's other windows. */
import { REMEMBERED } from '../config.js';

export const SOLO = new URLSearchParams(location.search).get('panel'); // set in a window that shows one panel (shell/windows.js)
export const bus = typeof BroadcastChannel === 'function' ? new BroadcastChannel('pl0t') : null; // to PL0T's other windows

/* What the page remembers. The app keeps it in a file and hands it over as window.PREFS. What there is, is listed in config.js. */
export const store = {
  get(key, none) {
    const name = key.includes(':') ? key.slice(0, key.indexOf(':') + 1) : key;
    if (!(name in REMEMBERED)) throw new Error(`"${name}" isn't in REMEMBERED in ui/config.js`);
    return structuredClone(window.PREFS[key] ?? none ?? REMEMBERED[name]);
  },
  set(key, value) {
    window.PREFS[key] = value == null ? null : structuredClone(value);
    bus?.postMessage({ do: 'pref', k: key, v: value });
    fetch('api/do/pref' + location.search, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ k: key, v: value }),
    }).catch(() => {});
  },
};
