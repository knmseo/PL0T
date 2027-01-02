/* Preview for a program with a window of its own (core/preview/app.js): whether it runs, what the last save did, and what went wrong. */
import { api } from '../../shared/api.js';
import { keepUploads } from '../../shared/attach.js';
import { esc } from '../../shared/dom.js';
import { say } from '../../shared/menu.js';
import { w } from '../../shared/text.js';
import { openFile } from '../file/files.js';
import { sayInChat } from './frame.js';
import { logBox, previewDo } from './preview.js';

const act = (what) => previewDo('app', { what });
const button = (what, word, main = '') => `<button${main} data-pv="${what}">${w(word)}</button>`;
const MAIN = ' class="main"';

export const appTitle = (a) => (a.status === 'running' ? a.program : '');

const field = (name, value, hint, word) =>
  `<input type="text" name="${name}" value="${esc(value)}" placeholder="${esc(hint)}" aria-label="${w(word)}" spellcheck="false" autocomplete="off">`;

export const appSetup = (a) =>
  `<span class="pvrow">${field('build', a.build, 'cmake -S . -B build && cmake --build build', 'pa_build')}${field('run', a.run, w('pa_run'), 'pa_run')}${field('appdir', a.dir, w('pv_dir'), 'pv_dir')}</span>`;

/* How to get what is missing. Both lines, as a teammate may ask for the other. */
const GET = {
  cmake: 'Windows   winget install Kitware.CMake\nMac       brew install cmake',
  cargo: 'https://rustup.rs',
  make: 'Mac       xcode-select --install',
  compiler:
    'Windows   winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"\nMac       xcode-select --install',
};

function missing({ need }) {
  if (need === 'program') return `<p class="warn">! ${w('pa_noprogram')}</p>`;
  if (!need) return '';
  return `<p class="warn">! ${w('pa_need')} ${need === 'compiler' ? w('pa_compiler') : esc(need)}</p><pre>${esc(GET[need])}</pre><p class="dim">${w('pa_needAfter')}</p>`;
}

const problem = (x) =>
  x.path
    ? `<li><button class="go" data-pv="apperr" data-path="${esc(x.path)}" data-at="${x.line}">${esc(x.path)}:${x.line}</button> ${esc(x.text)}</li>`
    : `<li>${esc(x.text)}</li>`;

/* What the last save did. Only the time of the clock, so nothing has to be drawn again as time goes by. */
function lastLine({ last, status }) {
  if (!last || status !== 'running') return '';
  const bad = last.how === 'silent' || last.how === 'failed';
  const word = w(last.how === 'failed' ? 'pa_swapfailed' : 'pa_' + last.how);
  const why = last.why === 'program' ? `, ${w('pa_program')}` : last.why ? `: ${esc(last.why)}` : '';
  const at = new Date(last.at).toTimeString().slice(0, 8);
  return `<p${bad ? ' class="warn"' : ''}>${bad ? '! ' : ''}${word}${why} <span class="dim">${at}, ${(last.took / 1000).toFixed(1)} s</span></p>`;
}

const hotLine = (a) =>
  a.hot
    ? `<p class="dim">${w('pa_hotOn')}</p>`
    : `${a.onSave ? `<p class="dim">${w('pa_hotOff')}</p>` : ''}<div class="acts">${button('hotset', 'pa_hotSet')}</div>`;

export function appNote(a) {
  const runs = a.status === 'running';
  const busy = a.building ? `<span class="spin"></span> ${w('pa_building')}` : '';
  if (a.status === 'off')
    return `<div class="blank"><p class="hi">${w('pa_ready')}</p><pre>${esc(a.build || a.run)}${a.dir ? `   <span class="dim">${w('pv_in')} ${esc(a.dir)}/</span>` : ''}</pre><p class="dim">${w('pv_yours')} ${w('pa_window')}</p><div class="acts">${button('appstart', 'pa_start', MAIN)}${button('setup', 'pv_else')}</div></div>`;
  const bad = a.status === 'failed' || a.status === 'crashed';
  const code =
    a.status === 'crashed' && a.code != null ? ` <span class="dim">(${esc(String(a.code))})</span>` : '';
  const state =
    a.status === 'building'
      ? busy
      : `<span class="${bad ? 'warn' : 'hi'}">${bad ? '! ' : ''}${w('pa_' + a.status)}${runs ? ` ${esc(a.program)}` : ''}</span>${code} ${busy}`;
  const buttons = [
    a.status === 'building' ? '' : button('appstart', runs ? 'pa_restart' : 'pa_start', runs ? '' : MAIN),
    runs || a.building ? button('appstop', 'stop') : '',
    a.broken || bad ? button('appfix', 'pv_fix') : '',
    button('setup', 'pv_else'),
  ];
  return `<div class="pvapp"><p>${state}</p>${lastLine(a)}${missing(a)}${runs && a.broken ? `<p class="warn">! ${w('pa_keeps')}</p>` : ''}${a.problems.length ? `<ul class="pverrs">${a.problems.map(problem).join('')}</ul>` : ''}<div class="acts">${buttons.join('')}</div><label class="ckl"><input type="checkbox" data-pvsave${a.onSave ? ' checked' : ''}> ${w('pa_save')}</label>${runs ? hotLine(a) : ''}<h2>${w('pa_log')}</h2>${logBox(a)}</div>`;
}

async function setUpHot() {
  const r = await api('preview', { do: 'hot' }).catch((e) => void say(e.message, 5000));
  if (!r) return;
  const refs = await keepUploads([new File([r.code], 'pl0t_hot.h', { type: 'text/plain' })]);
  if (refs.length)
    sayInChat({ refs: refs.map(({ file }) => ({ file })), mode: 'plan', text: w('pa_hotSay') });
}

/* The lines that say what is wrong when there are some, else the end of everything */
function fixText(a) {
  const lines = a.problems.length
    ? a.problems.slice(0, 12).map((x) => (x.path ? `${x.path}:${x.line}: ${x.text}` : x.text))
    : a.log.split('\n').slice(-30);
  return `${w('pv_logSay')} \`${a.status === 'crashed' ? a.program || a.run : a.build}\`${a.status === 'crashed' ? ` (${a.code})` : ''}:\n\`\`\`\n${lines.join('\n')}\n\`\`\``;
}

export const APP_BUTTONS = {
  appstart: () => act('start'),
  appstop: () => act('stop'),
  appfix: ({ s }) => sayInChat({ mode: 'code', text: fixText(s.app) }),
  apperr: ({ d }) => openFile(d.path, null, +d.at),
  hotset: setUpHot,
};
