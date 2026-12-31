/* The colours of every theme, dark and light. Only the colours come from the themes; no code of theirs is used here.
   Backgrounds are the theme's own. So is every other colour, only lighter or darker where it was hard to read at a small size:
   text stands out from its background by at least 4.5 to 1. `test/unit/themes.js` checks that. */

/* In the order they are written below:
   background, raised, picked, border, strong border, quiet text, text, strong text,
   accent for text and lines, text on a filled accent, second colour, warning, good,
   strings, keywords, comments, bad, accent that fills a whole button */
export const THEME_KEYS = 'bg up pick line line2 dim ink hi acc onacc in warn ok str kw com bad fill'.split(
  ' ',
);

export const THEMES = {
  terminal: {
    name: 'Terminal',
    by: 'The original look',
    dark: '#16140f #211e18 #3a362f #45413a #5b574e #9a9488 #cfc9bd #ffffff #f2765e #16140f #83bccd #f0b93a #9dbf7a #c9b38a #83bccd #948f85 #ff8a80 #f2765e',
    light:
      '#faf8f3 #f1eee6 #e4dfd3 #d8d2c4 #b3ab9a #6b6558 #3b372f #14120d #b9402a #ffffff #22687f #8a5d00 #3f6b1f #7a5a1c #22687f #6f695d #b3261e #b9402a',
  },
  myos: {
    name: 'My OS',
    by: 'From My OS',
    dark: '#1d2021 #282828 #3c3836 #504945 #665c54 #bdae93 #ebdbb2 #fbf1c7 #fe8019 #1d2021 #83a598 #fabd2f #b8bb26 #b8bb26 #fc6552 #a89984 #ff8a80 #fe8019',
    light:
      '#f9f5d7 #ebdbb2 #e0cfa5 #d5c4a1 #a89984 #665c54 #3c3836 #1d2021 #9d3b00 #ffffff #076678 #7c5a00 #666000 #666000 #9d0006 #675c52 #b3261e #9d3b00',
  },
  anuppuccin: {
    name: 'AnuPpuccin',
    by: 'AnubisNekhet',
    dark: '#1e1e2e #181825 #313244 #313244 #585b70 #a6adc8 #cdd6f4 #ffffff #cba6f7 #1e1e2e #89b4fa #f9e2af #a6e3a1 #a6e3a1 #cba6f7 #9399b2 #f38ba8 #cba6f7',
    light:
      '#eff1f5 #e6e9ef #ccd0da #ccd0da #acb0be #65687e #4c4f69 #1e2030 #8737ed #eff1f5 #135cea #945b05 #1f7902 #1f7902 #8737ed #65687b #d00a38 #8839ef',
  },
  bluetopaz: {
    name: 'Blue Topaz',
    by: 'pkm-er',
    round: 6,
    dark: '#202020 #151515 #222e3a #343434 #4a4a4a #8a8a8a #c6c6c6 #ffffff #388bd7 #151515 #3abbbb #e9973f #96c22e #abd58e #fa99cd #669170 #fb464c #2d82cd',
    light:
      '#ffffff #f3f3f3 #e0effb #dddddd #c1c1c1 #6f6f6f #0e0e0e #000000 #0073be #ffffff #037b79 #b05602 #088135 #088135 #ca2d7b #047e56 #d9193a #017ac9',
  },
  claudewarm: {
    name: 'Claude Warm',
    by: 'amm10090',
    round: 8,
    dark: '#2d2e2d #373837 #433f36 #434340 #63645d #bfbcb0 #ebeae5 #ffffff #e6bf7a #2a1e1b #98c379 #d19a66 #b5c88d #b5c88d #c891d9 #9ca299 #fe7874 #e6bf7a',
    light:
      '#f8f7f2 #ebe9e2 #f0e9dc #d9d7d0 #bcbab0 #6f6959 #494536 #23211a #945d00 #fff8f3 #4f6f2b #8a5e16 #536b2c #536b2c #6f3f82 #6e685b #d10834 #a06605',
  },
  composer: {
    name: 'Composer',
    by: 'vran-dev',
    round: 8,
    dark: '#1e252f #282f39 #3d3e52 #454a54 #5a616a #9198a1 #e3e7eb #f0f4f8 #c9a682 #1e252f #53dfdd #e9973f #44cf6e #44cf6e #fa99cd #8e96a0 #ff7b72 #c9a682',
    light:
      '#f3ede9 #e8dfd9 #e1d7d0 #ded2cb #b6a79d #554d47 #3a3330 #2d3748 #87574b #000000 #54657a #9f4d02 #00742d #00742d #bc1b6f #6d6159 #bd2931 #b98679',
  },
  cupertino: {
    name: 'Cupertino',
    by: 'svnaxis',
    font: 'ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,"Noto Sans Mono CJK KR","Apple SD Gothic Neo","Malgun Gothic"',
    round: 10,
    dark: '#161616 #1c1c1c #292929 #292929 #555555 #898989 #c1c1c1 #ffffff #0a84ff #161616 #3fbab6 #db8650 #48c45a #a5d6ff #ff7b72 #8b949e #d95a5f #0a84ff',
    light:
      '#fdfdfd #f5f5f5 #ebebeb #e8e8e8 #bfbfbf #707070 #3d3d3d #000000 #006ce4 #ffffff #007e7b #ab5a20 #068228 #0a3069 #cf222e #68717b #c93f44 #0572ed',
  },
  dracula: {
    name: 'Dracula',
    by: 'dracula',
    dark: '#282a36 #21222c #44475a #44475a #6272a4 #bababa #f8f8f2 #ffffff #bd93f9 #282a36 #8be9fd #ffb86c #50fa7b #f1fa8c #ff79c6 #7f90c4 #ff5555 #bd93f9',
    light:
      '#fffbeb #efeddc #cfcfde #dedccf #bcbab3 #6c664b #1f1f1f #000000 #644ac9 #fffbeb #036a96 #a34d14 #14710a #7e680a #a3144d #6c664b #c63525 #644ac9',
  },
  github: {
    name: 'GitHub',
    by: 'krios2146',
    font: 'ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,"Noto Sans Mono CJK KR","Apple SD Gothic Neo","Malgun Gothic"',
    round: 6,
    dark: '#0d1117 #161b22 #182739 #30363d #6e7681 #8b949e #c9d1d9 #ffffff #57a5ff #0d1117 #d2a8ff #d29922 #7ee787 #a5d6ff #f47067 #7b838e #f47067 #57a5ff',
    light:
      '#ffffff #f6f8fa #dae9fa #d0d7de #afb8c1 #57606a #24292f #000000 #096cdc #ffffff #7a5dd1 #966a02 #028437 #037f7e #cf222e #6a737d #cf222e #096cdc',
  },
  gruvbox: {
    name: 'Gruvbox',
    by: 'insanum',
    dark: '#282828 #1d2021 #3c3836 #3c3836 #665c54 #d5c4a1 #fbf1c7 #ffffff #e66b26 #1d2021 #83a598 #d79921 #98971a #98971a #d3869b #a89984 #f95546 #db6218',
    light:
      '#f9f5d7 #ebdbb2 #d5c4a1 #d5c4a1 #a89984 #504945 #282828 #1d2021 #a44300 #f9f5d7 #296a6e #825901 #646400 #646400 #92466a #665c54 #c11310 #ba4e00',
  },
  kanagawa: {
    name: 'Kanagawa',
    by: 'sspaeti',
    dark: '#1f1f28 #181820 #2a2a37 #2a2a37 #54546d #c8c093 #dcd7ba #ffffff #6b8b9a #181820 #957fb8 #e6c384 #98bb6c #98bb6c #957fb8 #88877f #fb3c36 #668696',
    light:
      '#f2efe9 #f8f8f8 #f2ecbc #dcd7ba #9fb5c9 #706d60 #545464 #43436c #357489 #ffffff #72678b #a65700 #547645 #5b743a #624c83 #6e6d64 #c33b4f #407e94',
  },
  minimal: {
    name: 'Minimal',
    by: 'kepano',
    round: 4,
    dark: '#262626 #212121 #323232 #363636 #4e4e4e #999999 #d1d1d1 #ffffff #889eaa #212121 #9e86c8 #e5b567 #a8c373 #a8c373 #d06f95 #8c8c8c #ec5d6c #889eaa',
    light:
      '#ffffff #f5f5f5 #eeeeee #e6e6e6 #c1c1c1 #6f6f6f #0f0f0f #000000 #597483 #ffffff #7d65a5 #95680c #617929 #617929 #ae5178 #6f6f6f #c93b4f #5e7a89',
  },
  pln: {
    name: 'PLN',
    by: 'pipeittodevnull',
    round: 6,
    dark: '#3b4252 #2e3440 #4c566a #4c566a #677288 #d8dee9 #f5f7f9 #ffffff #90b1d1 #2e3440 #c9a2c2 #ebcb8b #a3be8c #a3be8c #88c0d0 #d8dee9 #f6929a #81a1c1',
    light:
      '#f5f7f9 #eceff4 #dee6ee #d8dee9 #b1bac9 #3b4252 #2e3440 #000000 #4d6e98 #ffffff #84607e #8c6600 #5c7446 #5c7446 #3c7382 #4c566a #ab4f59 #5677a1',
  },
  solarized: {
    name: 'Solarized',
    by: 'harmtemolder',
    dark: '#002b36 #073642 #1e2f30 #113e4a #586e75 #8a9c9e #9eacac #eee8d5 #f57243 #002b36 #3f9fe8 #bf921a #8ea219 #35a9a0 #8ea219 #859ca4 #ff695d #e76535',
    light:
      '#fdf6e3 #eee8d5 #f5dcc4 #e1dbc8 #93a1a1 #576c74 #495e65 #073642 #ba3e00 #fdf6e3 #036cab #846300 #606e04 #01746d #606e04 #5a6b6d #cc1d20 #c6460e',
  },
  things: {
    name: 'Things',
    by: 'colineckert',
    font: 'ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,"Noto Sans Mono CJK KR","Apple SD Gothic Neo","Malgun Gothic"',
    round: 6,
    dark: '#1c2127 #282c34 #35393e #35393e #555555 #bec6cf #dadada #ffffff #79a9ec #1c2127 #53dfdd #e9973f #44cf6e #44cf6e #fa99cd #8394a6 #ff5758 #79a9ec',
    light:
      '#ffffff #f6f7f8 #e2e5e9 #e8eaed #c1c1c1 #555e68 #222222 #000000 #3270c8 #ffffff #037f7e #b35904 #008335 #008335 #c32b74 #6b727b #d72841 #3876ce',
  },
  tokyo: {
    name: 'Tokyo Night',
    by: 'tcmmichaelb139',
    dark: '#1a1b26 #16161e #292e42 #292e42 #565f89 #a9b1d6 #c0caf5 #ffffff #bb9af7 #1a1b26 #7dcfff #e0af68 #9ece6a #9ece6a #bb9af7 #7882ae #ff757f #bb9af7',
    light:
      '#d5d6db #cbccd1 #bfc1c8 #bec0c4 #9699a3 #272e4b #343b58 #1a1f36 #5a4a78 #d5d6db #0f4b6e #794c01 #2f5f58 #2f5f58 #5a4a78 #53565f #89404e #5a4a78',
  },
  transparent: {
    name: 'Transparent',
    by: 'oczko24',
    round: 10,
    glow: { dark: ['#1b2e28', '#2b2a10'], light: ['#f4fbf7', '#c8e6d4'] }, // behind the panes, from corner to corner
    dark: '#1b2118 #252c22 #343c30 #30382c #54544a #b3b3b3 #dadada #ffffff #ffa200 #11140f #53dfdd #e0de71 #44cf6e #ffa200 #fa99cd #929292 #ff5355 #ffa200',
    light:
      '#e8f5ee #d8ede1 #c8e6d4 #c5e3d1 #9dbdaa #5c5c5c #222222 #000000 #935b02 #000000 #007573 #846400 #00792f #a55103 #c12374 #686868 #d10834 #ffa200',
  },
  typewriter: {
    name: 'Typewriter',
    by: 'crashmoney',
    font: '"iA Writer Mono S","iA Writer Mono","IBM Plex Mono",D2Coding,"Cascadia Mono",ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,"Noto Sans Mono CJK KR","Apple SD Gothic Neo","Malgun Gothic"',
    dark: '#262626 #3a342e #4a433a #453f38 #5e5e5e #9e9e9e #c5b8a1 #efe5d0 #61ad6b #1b1b1b #75a2c5 #e5b567 #b4d273 #e5b567 #aa92d5 #9e9e9e #ed8243 #519d5c',
    light:
      '#fcf5e4 #e4dcc8 #d8cfb8 #d7cfba #b8b096 #595959 #262626 #000000 #206f31 #000000 #396584 #815903 #516800 #a04600 #6d5593 #616161 #990000 #519d5c',
  },
};
