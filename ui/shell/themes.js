import { SIZE } from '../panels/map/layout.js';
import { store } from '../shared/store.js';
import { Tiles } from './tiles.js';

/* Colour themes. The colours come from each theme's palette; no theme's code is used here.
   Order: background, raised, picked, border, strong border, quiet text, text, strong text, accent, text on accent, second colour, warning, good, strings, keywords, comments */
const THEME_KEYS = [
  'bg',
  'up',
  'pick',
  'line',
  'line2',
  'dim',
  'ink',
  'hi',
  'acc',
  'onacc',
  'in',
  'warn',
  'ok',
  'str',
  'kw',
  'com',
];
export const THEMES = {
  terminal: {
    name: 'Terminal',
    by: 'The original look',
    dark: '#16140f #211e18 #3a362f #45413a #5b574e #9a9488 #cfc9bd #ffffff #f2765e #16140f #83bccd #f0b93a #9dbf7a #c9b38a #83bccd #948f85',
    light:
      '#faf8f3 #f1eee6 #e4dfd3 #d8d2c4 #b3ab9a #6b6558 #3b372f #14120d #b9402a #ffffff #22687f #8a5d00 #3f6b1f #7a5a1c #22687f #6f695d',
  },
  myos: {
    name: 'My OS',
    by: 'From My OS',
    dark: '#1d2021 #282828 #3c3836 #504945 #665c54 #bdae93 #ebdbb2 #fbf1c7 #fe8019 #1d2021 #83a598 #fabd2f #b8bb26 #b8bb26 #fc6552 #a89984',
    light:
      '#f9f5d7 #ebdbb2 #e0cfa5 #d5c4a1 #a89984 #665c54 #3c3836 #1d2021 #9d3b00 #ffffff #076678 #7c5a00 #666000 #666000 #9d0006 #675c52',
  },
  anuppuccin: {
    name: 'AnuPpuccin',
    by: 'Catppuccin colours',
    dark: '#1e1e2e #181825 #313244 #313244 #585b70 #a6adc8 #cdd6f4 #ffffff #cba6f7 #1e1e2e #89b4fa #f9e2af #a6e3a1 #a6e3a1 #cba6f7 #9399b2',
    light:
      '#eff1f5 #e6e9ef #ccd0da #ccd0da #9ca0b0 #5c5f77 #4c4f69 #1e2030 #7d2ee6 #ffffff #1a57d6 #8a5600 #2a701b #2a701b #7d2ee6 #62657a',
  },
  typewriter: {
    name: 'Typewriter',
    by: 'crashmoney',
    font: '"Courier Prime","Courier New","Nanum Gothic Coding",Courier,monospace',
    dark: '#1a1a1a #202020 #333333 #333333 #5e5e5e #9c9384 #c5b8a1 #efe5d0 #6fbf7c #15180f #8fb7d0 #e5b567 #b4d273 #e5b567 #8fb7d0 #8f887a',
    light:
      '#fdf6e3 #f5eed9 #e6dfc8 #e0d8bf #b8b096 #6a6655 #3f3d33 #1c1b16 #35713f #ffffff #2f5f86 #875a00 #197300 #875a00 #2f5f86 #6f6b58',
  },
  things: {
    name: 'Things',
    by: 'colineckert',
    font: 'ui-monospace,"SF Mono",Menlo,Consolas,"Noto Sans Mono CJK KR",monospace',
    round: 6,
    dark: '#1c2127 #282c34 #35393e #35393e #555555 #a0a4aa #dadada #ffffff #79a9ec #10161d #53dfdd #e5b567 #44cf6e #e5b567 #a882ff #8f949b',
    light:
      '#ffffff #f5f6f8 #e2e5e9 #e2e5e9 #b4b9c0 #5f656d #2f3338 #0f1215 #1f66d0 #ffffff #11787a #8a5a00 #0a7a35 #a34f00 #6a4fd0 #6a7078',
  },
  tokyo: {
    name: 'Tokyo Night',
    by: 'tcmmichaelb139',
    dark: '#1a1b26 #16161e #292e42 #292e42 #545c7e #9aa5ce #c0caf5 #ffffff #7aa2f7 #16161e #7dcfff #e0af68 #9ece6a #9ece6a #bb9af7 #7f88b5',
    light:
      '#d5d6db #cbccd1 #bfc1c8 #b8bac2 #9699a3 #4a4f68 #343b58 #1a1f36 #34548a #ffffff #0f4b6e #6f470c #2d5a53 #2d5a53 #5a4a78 #4f5367',
  },
  transparent: {
    name: 'Transparent',
    by: 'oczko24',
    round: 10,
    glass: true,
    dark: '#1b2a22 #22352b #34493d #3c5346 #5f7a6a #b0c4b7 #e2ede5 #ffffff #ffa200 #1b2a22 #8fd6c0 #ffd166 #9be08a #ffd9a0 #8fd6c0 #a3b8ab',
    light:
      '#eef5ee #e2ece2 #d0dfd1 #c6d6c8 #93aa98 #4d6354 #26382c #0e1a12 #945500 #ffffff #12695a #875000 #2f6f22 #875000 #12695a #566b5c',
  },
  gruvbox: {
    name: 'Gruvbox',
    by: 'insanum',
    dark: '#282828 #1d2021 #3c3836 #3c3836 #665c54 #bdae93 #ebdbb2 #fbf1c7 #fe8019 #1d2021 #83a598 #fabd2f #b8bb26 #b8bb26 #fc6552 #a89984',
    light:
      '#f9f5d7 #ebdbb2 #e0cfa5 #d5c4a1 #a89984 #665c54 #3c3836 #1d2021 #9d3b00 #ffffff #076678 #7c5a00 #666000 #666000 #9d0006 #675c52',
  },
  claudewarm: {
    name: 'Claude Warm',
    by: 'amm10090',
    round: 8,
    dark: '#2d2e2d #2a2b2a #3d3e3b #42433f #63645d #b9b6a9 #eae8e0 #ffffff #e6bf7a #2a2b2a #9fc0c9 #e6bf7a #a9c48b #d9b98a #9fc0c9 #a5a296',
    light:
      '#f8f7f2 #f0eee6 #e3e0d4 #dcd8ca #b3ad9a #69655a #494536 #23211a #8c5a10 #ffffff #2b6777 #8c5a10 #4a6b27 #7d541a #2b6777 #6d695c',
  },
  solarized: {
    name: 'Solarized',
    by: 'harmtemolder',
    dark: '#002b36 #073642 #0f4552 #12495a #586e75 #93a1a1 #b3c0c0 #eee8d5 #f58055 #002b36 #4fa8e5 #d3a520 #a3b820 #35bfb3 #a3b820 #8d9e9f',
    light:
      '#fdf6e3 #eee8d5 #e2dbc5 #dcd5be #93a1a1 #566a71 #3f535a #073642 #b03c10 #ffffff #1c6ca8 #7d5e00 #5c6a00 #146f69 #5c6a00 #586a70',
  },
};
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
    v.acc = l.accent;
    v.onacc = readableOn(l.accent);
  }
  for (const [k, c] of Object.entries(v)) root.style.setProperty('--' + k, c);
  root.style.setProperty('--bad', light ? '#b3261e' : '#ff8a80');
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
  document.body?.classList.toggle('glass', !!t.glass);
  document.body?.classList.toggle('soft', !!t.round);
  root.dataset.light = light ? 1 : 0;
}

export function followSystemLook() {
  if (typeof matchMedia !== 'undefined')
    matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => applyLook());
}
