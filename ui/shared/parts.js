/* Pieces that more than one panel uses: what you typed but didn't send, and small windows that ask something. */
import { countAnswers, turnOf2 } from '../panels/chat/questions.js';
import { T } from '../panels/chat/state.js';
import { drawGit } from '../panels/git/git.js';
import { G } from '../panels/git/state.js';
import { api } from './api.js';
import { esc } from './dom.js';
import { say } from './menu.js';
import { w } from './text.js';

// ---------- what you typed ----------
/* Every box with data-keep="a name" keeps its words in T.draft under that name, also when the panel is drawn again. */

/** Makes a box as tall as its words, up to a point. */
export const tall = (box) => {
  box.style.height = 'auto';
  box.style.height = Math.min(220, box.scrollHeight + 2) + 'px';
};

export const draftOf = (key) => (T.draft[key] || '').trim();

/** Puts words in a box, or empties it: in what is kept, and in every place it is on screen. */
export function setDraft(key, text = '') {
  if (text) T.draft[key] = text;
  else delete T.draft[key];
  for (const box of document.querySelectorAll(`[data-keep="${CSS.escape(key)}"]`)) {
    box.value = text;
    if (box.matches('textarea')) tall(box);
  }
}

/** Call it when something was typed. Returns the name of the box, or nothing when it isn't one that is kept. */
export function keepTyped(e) {
  const key = e.target.dataset.keep;
  if (!key) return;
  T.draft[key] = e.target.value;
  if (key.startsWith('answer:')) countAnswers(turnOf2(key.split(':')[1]));
  if (e.target.matches('textarea')) tall(e.target);
  return key;
}

/** Sends what is in a box. The box is empty the moment you send. Waiting for the answer first isn't safe: the page can be drawn again meanwhile, with a new box in it.
    When it couldn't be sent, your words come back, in front of what you typed since. */
export async function sendBox(key, send) {
  const was = T.draft[key] || '';
  setDraft(key);
  let ok = false;
  try {
    ok = await send(was.trim());
  } finally {
    if (!ok && was) setDraft(key, [was, T.draft[key]].filter(Boolean).join('\n'));
  }
  return ok;
}

/** Marks an option as your answer, or takes it back. False when there is only one question: then a click is the whole answer. */
export function markAnswer(turn, question, option) {
  if (turn.report.asks.length < 2) return false;
  const picked = (T.picks[turn.id] ||= {});
  if (picked[question] === +option) delete picked[question];
  else picked[question] = +option;
  return true;
}

// ---------- small windows ----------
/** A window over the app, in the app's own look. Escape, Cancel [data-n] and a click beside it close it with `none`.
    wire(box, end) makes the rest work; end(answer) closes it. */
function smallWindow(html, none, wire) {
  return new Promise((resolve) => {
    const box = document.createElement('div');
    box.className = 'sure';
    box.innerHTML = html;
    const end = (answer) => {
      box.remove();
      removeEventListener('keydown', escape, true);
      resolve(answer);
    };
    const escape = (e) => {
      if (e.code !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      end(none);
    };
    box.addEventListener('click', (e) => {
      if (e.target === box || e.target.closest('[data-n]')) end(none);
    });
    addEventListener('keydown', escape, true);
    document.body.append(box);
    wire(box, end);
  });
}

/** A yes-or-no question. */
export const sure = (text, yes = w('yes')) =>
  smallWindow(
    `<div role="alertdialog" aria-modal="true"><p>${esc(text)}</p><div class="acts"><button data-n>${w('cancel')}</button><button class="main" data-y>${esc(yes)}</button></div></div>`,
    false,
    (box, end) => {
      const button = box.querySelector('[data-y]');
      button.addEventListener('click', () => end(true));
      button.focus();
    },
  );

const fieldHtml = (f) => {
  if (f.pick)
    return `<fieldset><legend class="dim">${esc(f.label)}</legend>${f.pick
      .map(
        ([value, text], i) =>
          `<label class="ckl"><input type="radio" name="pick" value="${value}"${i ? '' : ' checked'}> ${esc(text)}</label>`,
      )
      .join('')}</fieldset>`;
  if (f.check)
    return `<label class="ckl"><input type="checkbox"${f.on ? ' checked' : ''}> ${esc(f.label)}</label>`;
  const box = f.tall
    ? `<textarea rows="8">${esc(f.value || '')}</textarea>`
    : `<input type="text" value="${esc(f.value || '')}" placeholder="${esc(f.hint || '')}" spellcheck="false" autocomplete="off">`;
  return `<label><span class="dim">${esc(f.label || '')}</span>${box}</label>`;
};

/** Asks for a name or two. Resolves with the texts, or null.
    fields: { label, value, hint, tall } a text, { pick: [[value, text]] } a choice, { check, on } a tick. free: may stay empty. */
export const askFor = (title, fields, yes) =>
  smallWindow(
    `<form role="dialog" aria-modal="true"><p>${esc(title)}</p>${fields.map(fieldHtml).join('')}<div class="acts"><button type="button" data-n>${w('cancel')}</button><button class="main">${esc(yes)}</button></div></form>`,
    null,
    (box, end) => {
      const valueOf = (x) => (x.type === 'checkbox' ? (x.checked ? 'on' : '') : x.value.trim());
      box.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        const all = box.querySelectorAll('input:not([type=radio]),input[type=radio]:checked,textarea');
        const answers = [...all].map(valueOf);
        if (answers.every((x, i) => x || fields[i].free || fields[i].check)) end(answers);
      });
      const first = box.querySelector('input[type=text],input');
      first.focus();
      if (first.type === 'text') first.select();
    },
  );

/** Says what went wrong. For .catch(). */
export const complain = (error) => {
  say(error.message, 5000);
};

// ---------- git and GitHub ----------
/** Runs one action, one at a time. What went wrong stays on screen in G.err, in plain words, with the program's own message under it. */
export async function runOp(kind, op, body) {
  G.now = op;
  G.err = null;
  drawGit();
  let result;
  try {
    result = await api(kind, { op, ...body });
  } catch (e) {
    result = { why: 'failed', said: e.message };
  }
  G.now = '';
  if (!result.ok && result.why !== 'conflict') G.err = { op, b: body, ...result };
  return result;
}

/* Redraw part of a pane without losing what is being typed there */
export function put(el, html) {
  if (el.last === html) return;
  const a = document.activeElement;
  const k = el.contains(a) && a.dataset.keep;
  const at = k && [a.selectionStart, a.selectionEnd];
  el.last = html;
  el.innerHTML = html;
  for (const f of el.querySelectorAll('[data-keep]'))
    if (T.draft[f.dataset.keep] != null) f.value = T.draft[f.dataset.keep];
  if (k) {
    const f = el.querySelector(`[data-keep="${CSS.escape(k)}"]`);
    if (f) {
      f.focus({ preventScroll: true });
      try {
        f.setSelectionRange(...at);
      } catch {
        /* not a text box */
      }
    }
  }
  el.querySelectorAll('textarea').forEach(tall);
}
