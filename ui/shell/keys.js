/* What a key does. Each part of the app that can want a key gets it in turn, from the top of the list down. */
import { BP } from '../panels/blueprint/show.js';
import { talkKey } from '../panels/chat/talk-keys.js';
import { goBack } from '../panels/file/files.js';
import { drawInside } from '../panels/file/inside.js';
import { prepKey } from '../prep/clicks.js';
import { R } from '../prep/state.js';
import { $ } from '../shared/dom.js';
import { hideMenu } from '../shared/menu.js';
import { SOLO } from '../shared/store.js';
import { sketchCommand, startKey } from './arrange.js';
import { step } from './clicks.js';
import { COMMANDS, GIT_COMMANDS, comboOf, commandFor } from './commands.js';
import { hideFinder, hitAt, hits, setHitAt, useHit } from './finder.js';
import { homeKey } from './home.js';
import { letGo, lifted } from './pane-move.js';
import { focusPane } from './pane-view.js';
import { narrow } from './panes.js';
import { closeSettings, openSettings, recordKey, recording, trapTab } from './settings.js';
import { P, S, bodyOf } from './state.js';
import { ELSE, post } from './windows.js';
import { ARROWS } from '../space/zoom.js';

/* What gets a key first, from top to bottom. Each one answers true when the key was for it. */
const TAKERS = [
  keyWhileRecording,
  keyWhileMoving,
  keyInSettings,
  keyAtHome,
  keyInFinder,
  keyInPrep,
  keyInMenu,
  keyWhileTyping,
  keyOnBlankPage,
  keyOnButton,
  keyInBlueprint,
  keyForCommand,
  keyToWalk,
];

const isUpDown = (c) => c === 'ArrowDown' || c === 'ArrowUp';

function keyWhileRecording({ e, combo }) {
  if (!recording) return false;
  recordKey(e, combo);
  return true;
}

function keyWhileMoving({ e, c }) {
  if (!lifted || c !== 'Escape') return false;
  e.preventDefault();
  letGo(false);
  return true;
}

function keyInSettings({ e, c, cmd }) {
  if ($('settings').hidden) return false;
  if (c === 'Escape' || cmd?.id === 'settings') {
    e.preventDefault();
    closeSettings();
  } else trapTab(e);
  return true;
}

function keyAtHome({ e, c, cmd, typing, hot }) {
  if (P || R.on) return false;
  if (cmd?.id === 'settings') {
    e.preventDefault();
    openSettings();
  } else if (!hot && (!typing || /Arrow|Escape/.test(c))) homeKey(e);
  return true;
}

function keyInPrep({ e, cmd, typing, hot }) {
  if (!R.on || !$('menu').hidden) return false;
  prepKey(e, cmd, typing, hot);
  return true;
}

function keyInFinder({ e, c, cmd }) {
  if ($('finder').hidden) return false;
  if (c === 'Escape' || cmd?.id === 'find') {
    e.preventDefault();
    hideFinder();
  } else if (isUpDown(c)) {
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
  return true;
}

function keyInMenu({ e, c }) {
  if ($('menu').hidden) return false;
  const all = [...$('menu').querySelectorAll('button:not(:disabled)')];
  const at = all.indexOf(document.activeElement);
  if (isUpDown(c)) {
    e.preventDefault();
    all[(at + (c === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
  } else if (c === 'Escape') {
    hideMenu();
    if (P) focusPane(S.focus);
  }
  return true;
}

function keyWhileTyping({ e, c, cmd, typing, hot }) {
  if (!typing) return false;
  if (hot) return !cmd;
  if (talkKey(e) || c !== 'Escape') return true;
  e.preventDefault();
  if (e.target.matches('.fq')) {
    S.q = '';
    drawInside(true);
  }
  focusPane(S.focus);
  bodyOf(S.focus)?.focus({ preventScroll: true });
  return true;
}

function keyOnBlankPage({ e, cmd, hot }) {
  if (S.tree) return false;
  if (!hot && startKey(e)) return true;
  if (cmd?.group !== 'panes') return false;
  e.preventDefault();
  sketchCommand(cmd.id);
  return true;
}

/* On a button, Enter and Space press it. In a narrow window there is nothing to arrange. */
function keyOnButton({ e, c, cmd, hot }) {
  if (narrow() && cmd?.group === 'panes') return true;
  const onButton = e.target.matches('button,a,select') && e.target.tabIndex >= 0;
  return onButton && (c === 'Enter' || c === 'Space') && !hot;
}

function keyInBlueprint({ e, combo, hot }) {
  return S.focus === 'blueprint' && !!BP.one && (!hot || combo === 'Mod+KeyZ') && !!BP.one.key1(e, combo);
}

function keyForCommand({ e, cmd }) {
  if (!cmd) return false;
  e.preventDefault();
  hideMenu();
  if (SOLO && ELSE.has(cmd.id)) {
    post({ to: 'main', do: 'run', id: cmd.id });
    opener?.focus();
  } else cmd.run();
  return true;
}

function keyToWalk({ e, c, hot }) {
  const go = ARROWS[c];
  if (go && !hot && !e.shiftKey) {
    e.preventDefault();
    step(...go);
  } else if (c === 'Escape') {
    e.preventDefault();
    goBack();
  }
  return true;
}

export function listenToKeys() {
  for (const [n, run] of Object.entries(GIT_COMMANDS))
    COMMANDS.push({ id: 'git' + n, group: 'git', keys: n === 'Commit' ? ['Alt+Shift+KeyG'] : [], run });
  addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    const combo = comboOf(e);
    const key = {
      e,
      combo,
      c: e.code,
      cmd: commandFor(combo),
      hot: e.ctrlKey || e.metaKey || e.altKey,
      typing: e.target.matches('input,textarea,select'),
    };
    TAKERS.some((take) => take(key));
  });
}
