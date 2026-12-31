/* How PL0T looks: puts the chosen theme, text size, font and density on the page. The colours are in palettes.js. */
import { SIZE } from '../panels/map/layout.js';
import { store } from '../shared/store.js';
import { THEMES, THEME_KEYS } from './palettes.js';
import { Tiles } from './tiles.js';

export const lookPref = () => ({
  theme: 'terminal',
  base: 'dark',
  accent: '',
  size: 14,
  font: '',
  dense: 1,
  ...store.get('look'),
});
export const isLight = (l) =>
  l.base === 'light' || (l.base === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
export const themeVars = (id, light) =>
  Object.fromEntries(THEMES[id][light ? 'light' : 'dark'].split(' ').map((c, i) => [THEME_KEYS[i], c]));

/* Black or white, whichever is easier to read on a colour */
function readableOn(hex) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (l + 0.05) > (l + 0.05) / 0.05 ? '#ffffff' : '#111111';
}

export function applyLook() {
  const l = lookPref();
  const id = THEMES[l.theme] ? l.theme : 'terminal';
  const t = THEMES[id];
  const light = isLight(l);
  const v = themeVars(id, light);
  const root = document.documentElement;
  if (/^#[0-9a-f]{6}$/i.test(l.accent)) {
    v.acc = v.fill = l.accent;
    v.onacc = readableOn(l.accent);
  }
  for (const [k, c] of Object.entries(v)) root.style.setProperty('--' + k, c);
  const bar = document.querySelector('meta[name=theme-color]');
  if (bar) bar.content = v.bg;
  /* How much is on screen also sets the space between panes and between files on the map */
  root.dataset.dense = l.dense;
  Tiles.space(l.dense === 2 ? 6 : l.dense ? 10 : 14);
  Object.assign(
    SIZE,
    l.dense === 2
      ? { h: 26, gap: 7, pad: 13 }
      : l.dense
        ? { h: 30, gap: 11, pad: 18 }
        : { h: 34, gap: 14, pad: 24 },
  );
  root.style.setProperty('--size', l.size + 'px');
  root.style.setProperty('--round', (t.round || 0) + 'px');
  root.style.colorScheme = light ? 'light' : 'dark';
  const font = l.font.replace(/[;{}<>]/g, '').trim() || t.font;
  if (font) root.style.setProperty('--font', font + ',monospace');
  else root.style.removeProperty('--font');
  const glow = t.glow?.[light ? 'light' : 'dark'] || [];
  root.style.setProperty('--glow', glow[0] || v.bg);
  root.style.setProperty('--glow2', glow[1] || v.bg);
  document.body?.classList.toggle('glass', !!t.glow);
  document.body?.classList.toggle('soft', !!t.round);
  root.dataset.light = light ? 1 : 0;
}

export function followSystemLook() {
  if (typeof matchMedia !== 'undefined')
    matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => applyLook());
}
