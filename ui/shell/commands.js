/* Every command, its shortcut and what it does. Shortcuts go by key position, so they work while Hangul typing is on. */
import { BP } from '../panels/blueprint/show.js';
import { setMode } from '../panels/chat/chat.js';
import { askAbout, focusPrompt, refFor } from '../panels/chat/refs.js';
import { stopRun, talkKey } from '../panels/chat/talk.js';
import { goBack, goFile } from '../panels/file/files.js';
import { drawInside } from '../panels/file/inside.js';
import { GIT, newBranch, showGit } from '../panels/git/actions.js';
import { level, setLevel } from '../panels/map/links.js';
import { fit, zoom } from '../panels/map/map.js';
import { toPlanLine } from '../panels/plan-line/line.js';
import { prepKey } from '../prep/clicks.js';
import { R } from '../prep/state.js';
import { $, isMac } from '../shared/dom.js';
import { hideMenu } from '../shared/menu.js';
import { SOLO, store } from '../shared/store.js';
import { w } from '../shared/text.js';
import { ARROWS } from '../space/zoom.js';
import { sketchCommand, startKey } from './arrange.js';
import { drawBars } from './bars.js';
import { act, step } from './clicks.js';
import { hideFinder, hitAt, hits, setHitAt, showFinder, useHit } from './finder.js';
import { allProjects, homeKey } from './home.js';
import { layoutMenu } from './layouts.js';
import { goPane, letGo, lifted, shiftPane, sizePane } from './pane-move.js';
import { closePane, drawTitles, focusPane, fullPane, showPane } from './pane-view.js';
import { narrow } from './panes.js';
import { closeSettings, openSettings, recordKey, recording, trapTab } from './settings.js';
import { P, S, bodyOf } from './state.js';
import { Tiles } from './tiles.js';
import { ELSE, popOut, post } from './windows.js';

const WAYS = Object.entries(ARROWS).map(([key, way]) => [key.replace('Arrow', ''), way]); // ['Left', [-1, 0]] and so on
export const COMMANDS = [
  {
    id: 'find',
    group: 'general',
    keys: ['Mod+KeyK'],
    run: () => ($('finder').hidden ? showFinder() : hideFinder()),
  },
  {
    id: 'settings',
    group: 'general',
    keys: ['Mod+Comma'],
    run: () => ($('settings').hidden ? openSettings() : closeSettings()),
  },
  { id: 'mode_plan', group: 'modes', keys: ['Alt+KeyP'], run: () => setMode('plan') },
  { id: 'mode_design', group: 'modes', keys: ['Alt+KeyD'], run: () => setMode('design') },
  { id: 'mode_code', group: 'modes', keys: ['Alt+KeyC'], run: () => setMode('code') },
  { id: 'projects', group: 'general', keys: ['Alt+KeyO'], run: () => allProjects() },
  { id: 'layout', group: 'general', keys: ['Alt+KeyL'], run: () => layoutMenu() },
  { id: 'more', group: 'general', keys: ['Alt+BracketRight'], run: () => setLevel(level() + 1) },
  { id: 'less', group: 'general', keys: ['Alt+BracketLeft'], run: () => setLevel(level() - 1) },
  { id: 'openAll', group: 'map', keys: [], run: () => $('bOpenAll').click() },
  { id: 'tidy', group: 'map', keys: [], run: () => $('bTidy').click() },
  { id: 'prompt', group: 'modes', keys: ['Slash'], run: () => focusPrompt() },
  { id: 'attach', group: 'modes', keys: ['Space'], run: () => act('attach') },
  {
    id: 'askAbout',
    group: 'modes',
    keys: ['Shift+Slash'],
    run: () => {
      const p = S.focus === 'map' || S.focus === 'info' ? S.pick : S.open;
      askAbout(p ? (S.focus === 'map' || S.focus === 'info' ? { path: p } : refFor(p, S.fn)) : null);
    },
  },
  { id: 'steps', group: 'modes', keys: ['Alt+KeyS'], run: () => (SOLO ? 0 : toPlanLine()) },
  { id: 'stop', group: 'modes', keys: ['Mod+Period'], run: () => stopRun() },
  {
    id: 'open',
    group: 'map',
    keys: ['Enter'],
    run: () => {
      if (/^f\d/.test(S.focus)) {
        if (S.fn != null) bodyOf(S.act).querySelector(`.fn[data-id="${S.fn}"]>.top`)?.click();
      } else act('open');
    },
  },
  { id: 'back', group: 'map', keys: ['Backspace'], run: () => act('back') },
  { id: 'lines', group: 'map', keys: ['KeyL'], run: () => act('lines') },
  { id: 'copy', group: 'map', keys: ['KeyC'], run: () => act('copy') },
  { id: 'changed', group: 'map', keys: ['KeyU'], run: () => $('bChanged').click() },
  {
    id: 'zoomIn',
    group: 'map',
    keys: ['Equal'],
    run: () => {
      if (S.focus === 'map') zoom(1.3);
    },
  },
  {
    id: 'zoomOut',
    group: 'map',
    keys: ['Minus'],
    run: () => {
      if (S.focus === 'map') zoom(1 / 1.3);
    },
  },
  {
    id: 'fit',
    group: 'map',
    keys: ['Digit0'],
    run: () => {
      if (S.focus === 'map') fit();
    },
  },
  ...WAYS.map(([n, [x, y]]) => ({
    id: 'focus' + n,
    group: 'panes',
    keys: ['Alt+Arrow' + n],
    run: () => goPane(x, y),
  })),
  ...WAYS.map(([n, [x, y]]) => ({
    id: 'move' + n,
    group: 'panes',
    keys: ['Alt+Shift+Arrow' + n],
    run: () => shiftPane(x, y),
  })),
  { id: 'grow', group: 'panes', keys: ['Alt+Equal'], run: () => sizePane(0.04) },
  { id: 'shrink', group: 'panes', keys: ['Alt+Minus'], run: () => sizePane(-0.04) },
  { id: 'full', group: 'panes', keys: ['Alt+Enter'], run: () => fullPane(S.focus) },
  { id: 'close', group: 'panes', keys: ['Alt+KeyQ'], run: () => closePane(S.focus) },
  { id: 'pane_map', group: 'panes', keys: ['Alt+Digit1'], run: () => showPane('map') },
  { id: 'pane_info', group: 'panes', keys: ['Alt+Digit2'], run: () => showPane('info') },
  { id: 'pane_chat', group: 'panes', keys: ['Alt+Digit3'], run: () => showPane('chat') },
  { id: 'pane_ask', group: 'panes', keys: ['Alt+Digit4', 'Alt+KeyI'], run: () => showPane('ask') },
  { id: 'pane_blueprint', group: 'panes', keys: ['Alt+KeyB'], run: () => showPane('blueprint') },
  { id: 'pane_preview', group: 'panes', keys: ['Alt+KeyV'], run: () => showPane('preview') },
  { id: 'pane_design', group: 'panes', keys: ['Alt+Shift+KeyD'], run: () => showPane('design') },
  { id: 'popout', group: 'panes', keys: ['Alt+KeyW'], run: () => (SOLO ? close() : popOut(S.focus)) },
  { id: 'pane_git', group: 'panes', keys: ['Alt+KeyG'], run: () => showGit() },
  {
    id: 'pane_code',
    group: 'panes',
    keys: ['Alt+Digit5'],
    run: () => {
      if (!S.docs.length) return;
      const c = 'c' + S.act.slice(1);
      showPane(Tiles.has(S.tree, c) ? c : 'code');
    },
  },
  ...[1, 2, 3, 4].map((n) => ({
    id: 'file_' + n,
    group: 'panes',
    keys: ['Alt+Digit' + (n + 5)],
    run: () => goFile(n),
  })),
];

export const cmdName = (c) =>
  c.id.startsWith('file_')
    ? w('goFile') + ' ' + c.id.slice(5)
    : w(c.id.startsWith('mode_') || c.id.startsWith('pane_') ? 'c_' + c.id : 'c_' + c.id);
export const byId = Object.fromEntries(COMMANDS.map((c) => [c.id, c]));
export const runCommand = (id) => byId[id]?.run();
export let ownKeys = store.get('keys'); // only the shortcuts that were changed
export const keysOf = (id) => ownKeys[id] ?? byId[id]?.keys ?? [];

export function setKeys(id, keys) {
  if (JSON.stringify(keys) === JSON.stringify(byId[id].keys)) delete ownKeys[id];
  else ownKeys[id] = keys;
  store.set('keys', ownKeys);
  drawBars();
  drawTitles();
}

const SAME = {
  NumpadAdd: 'Equal',
  NumpadSubtract: 'Minus',
  NumpadEnter: 'Enter',
  ...Object.fromEntries([...'0123456789'].map((d) => ['Numpad' + d, 'Digit' + d])),
};
export const comboOf = (e) =>
  (e.ctrlKey || e.metaKey ? 'Mod+' : '') +
  (e.altKey ? 'Alt+' : '') +
  (e.shiftKey ? 'Shift+' : '') +
  (SAME[e.code] || e.code);
const KEY_NAMES = {
  Enter: 'Enter',
  Backspace: 'Backspace',
  Space: 'Space',
  Escape: 'Esc',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Equal: '+',
  Minus: '-',
  Slash: '/',
  Period: '.',
  Comma: ',',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Backquote: '`',
  Delete: 'Del',
};

export function pretty(combo) {
  const p = combo.split('+');
  const k = p.pop();
  const name = k === 'Slash' && p.includes('Shift') ? '?' : KEY_NAMES[k] || k.replace(/^(Key|Digit)/, '');
  return (
    p
      .filter((x) => !(name === '?' && x === 'Shift'))
      .map(
        (x) => ({ Mod: isMac ? '⌘' : 'Ctrl ', Alt: isMac ? '⌥' : 'Alt ', Shift: isMac ? '⇧' : 'Shift ' })[x],
      )
      .join('') + name
  );
}

export const keyText = (id) => {
  const k = keysOf(id)[0];
  return k ? pretty(k) : '';
};
export const commandFor = (combo) =>
  COMMANDS.find((c) => keysOf(c.id).includes(combo)) ||
  (/Shift\+Equal$/.test(combo)
    ? COMMANDS.find((c) => keysOf(c.id).includes(combo.replace('Shift+', '')))
    : null);

export function setOwnKeys(value) {
  ownKeys = value;
}

export function listenToKeys() {
  COMMANDS.push(
    ...[
      [
        'Commit',
        () => {
          showGit('changes');
          bodyOf('git').querySelector('.t4 textarea')?.focus();
        },
      ],
      ['Fetch', () => GIT.fetch()],
      ['Pull', () => GIT.pull()],
      ['Push', () => GIT.push()],
      ['Branch', () => newBranch()],
      ['Stash', () => GIT.stash()],
      ['History', () => showGit('history')],
      ['Branches', () => showGit('branches')],
      ['Hub', () => showGit('github')],
      [
        'Pr',
        () => {
          showGit();
          GIT.newPr();
        },
      ],
    ].map(([n, run]) => ({
      id: 'git' + n,
      group: 'git',
      keys: n === 'Commit' ? ['Alt+Shift+KeyG'] : [],
      run,
    })),
  );
  addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    const c = e.code;
    const combo = comboOf(e);
    const hot = e.ctrlKey || e.metaKey || e.altKey;
    if (recording) return recordKey(e, combo);
    if (lifted && c === 'Escape') {
      e.preventDefault();
      letGo(false);
      return;
    }
    const cmd = commandFor(combo);
    const typing = e.target.matches('input,textarea,select');
    if (!$('settings').hidden) {
      if (c === 'Escape' || cmd?.id === 'settings') {
        e.preventDefault();
        closeSettings();
      } else trapTab(e);
      return;
    }
    if (!P && !R.on) {
      if (cmd?.id === 'settings') {
        e.preventDefault();
        openSettings();
      } else if (!hot && (!typing || /Arrow|Escape/.test(c))) homeKey(e);
      return;
    }
    if (R.on && $('menu').hidden) {
      prepKey(e, cmd, typing, hot);
      return;
    }
    if (!$('finder').hidden) {
      if (c === 'Escape' || cmd?.id === 'find') {
        e.preventDefault();
        hideFinder();
      } else if (c === 'ArrowDown' || c === 'ArrowUp') {
        e.preventDefault();
        setHitAt(Math.max(0, Math.min(hits.length - 1, hitAt + (c === 'ArrowDown' ? 1 : -1))));
        [...$('hits').children].forEach((x, i) => {
          x.classList.toggle('on', i === hitAt);
          if (i === hitAt) x.scrollIntoView({ block: 'nearest' });
        });
      } else if (c === 'Enter' || c === 'NumpadEnter') {
        e.preventDefault();
        useHit(hitAt);
      }
      return;
    }
    if (!$('menu').hidden) {
      const all = [...$('menu').querySelectorAll('button:not(:disabled)')];
      const at = all.indexOf(document.activeElement);
      if (c === 'ArrowDown' || c === 'ArrowUp') {
        e.preventDefault();
        all[(at + (c === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
      } else if (c === 'Escape') {
        hideMenu();
        if (P) focusPane(S.focus);
      }
      return;
    }
    if (typing && !hot) {
      if (talkKey(e)) return;
      if (c === 'Escape') {
        e.preventDefault();
        if (e.target.matches('.fq')) {
          S.q = '';
          drawInside(true);
        }
        focusPane(S.focus);
        bodyOf(S.focus)?.focus({ preventScroll: true });
      }
      return;
    }
    if (typing && !cmd) return;
    if (!S.tree && !hot && startKey(e)) return;
    if (!S.tree && cmd?.group === 'panes') {
      e.preventDefault();
      sketchCommand(cmd.id);
      return;
    }
    if (narrow() && cmd?.group === 'panes') return;
    const onButton = e.target.matches('button,a,select') && e.target.tabIndex >= 0;
    if (onButton && (c === 'Enter' || c === 'Space') && !hot) return;
    if (S.focus === 'blueprint' && BP.one && (!hot || combo === 'Mod+KeyZ') && BP.one.key1(e, combo)) return;
    if (cmd) {
      e.preventDefault();
      hideMenu();
      if (SOLO && ELSE.has(cmd.id)) {
        post({ to: 'main', do: 'run', id: cmd.id });
        opener?.focus();
        return;
      }
      cmd.run();
      return;
    }
    const go = ARROWS[c];
    if (go && !hot && !e.shiftKey) {
      e.preventDefault();
      step(...go);
    } else if (c === 'Escape') {
      e.preventDefault();
      goBack();
    }
  });
}
