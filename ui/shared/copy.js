/* The copy button on everything that shows text. */
import * as PLAN from '../../shared/plan.js';
import { BP } from '../panels/blueprint/show.js';
import { turnOf2 } from '../panels/chat/questions.js';
import { T, chatNow } from '../panels/chat/state.js';
import { codeDoc } from '../panels/file/code.js';
import { notesText } from '../prep/notes.js';
import { R, prepNow, planNow } from '../prep/state.js';
import { esc } from './dom.js';
import { say } from './menu.js';
import { AI, w } from './text.js';
import { S, bodyOf, docOf, files, refOf } from '../shell/state.js';

export async function copy(path) {
  const x = S.open === path && S.fn != null ? files.get(path).funcs.find((k) => k.id === S.fn) : null;
  const t = refOf(path, x);
  try {
    await navigator.clipboard.writeText(t);
    say(w('copied') + ': ' + t);
  } catch {
    say(w('copyFail') + t, 6000);
  }
}

/* Copies text. The button says so for a moment. */
export async function copyOut(text, b) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return say(w('r_noCopy'), 5000);
  }
  if (!b) return say(w('copied'));
  const was = b.textContent;
  b.textContent = w('copied').toLowerCase();
  b.classList.add('ok');
  setTimeout(() => {
    if (b.isConnected) {
      b.textContent = was;
      b.classList.remove('ok');
    }
  }, 1300);
}

export const cpBtn = (what, cls = '') =>
  `<button class="cp ${cls}" data-cp="${esc(what)}" title="${w('cp_why')}">${w('cp')}</button>`;

/* An answer as plain text, the way it reads on screen */
export function turnText(t) {
  const r = t.report;
  const list = (k, l) => (l?.length ? `${w(k)}:\n${l.map((x) => '- ' + x).join('\n')}` : '');
  const asks = r?.asks?.length
    ? r.asks
        .map((a) => `${a.question}\n${a.options.map((o, i) => `${i + 1}. ${o.label}`).join('\n')}`.trim())
        .join('\n\n')
    : '';
  return [
    t.full,
    list('did', r?.did),
    list(
      'filesL',
      (t.files || []).map((f) => f.path),
    ),
    list('found', r?.found),
    list(
      'decided',
      r?.decided?.map((d) => [d.chose, d.why].filter(Boolean).join(': ')),
    ),
    r?.next ? `${w('next')}: ${r.next}` : '',
    asks,
    t.error ? w('err_' + t.error) : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

const saidBy = (e) => AI[e] || 'Claude';
const stepText = (s, i) =>
  [
    `${i + 1}. ${s.title}`,
    s.detail,
    s.check && `${w('doneWhen')}: ${s.check}`,
    (s.blocks || [])
      .map(
        (b) =>
          `- ${w('k_' + b.kind)} ${PLAN.aimText(b)}${b.role ? `: ${b.role}` : ''}${b.why ? ` (${b.why})` : ''}`,
      )
      .join('\n'),
  ]
    .filter(Boolean)
    .join('\n');

/* Everything a panel says */
function paneText(id) {
  if (/^(f\d|c\d|code)/.test(id)) {
    const d = id === 'code' ? codeDoc() : docOf(id);
    return files.get(d?.path)?.text || '';
  }
  if (id === 'chat')
    return (chatNow()?.turns || [])
      .map((t) => `${w('you')}: ${t.text}\n\n${saidBy(t.engine)}: ${turnText(t)}`)
      .join('\n\n---\n\n');
  if (id === 'ask') {
    const p = T.posts.find((x) => x.id === T.post);
    return p
      ? [
          `${p.title}\n${p.text}`.trim(),
          ...p.comments
            .filter((c) => c.text)
            .map((c) => `${c.by === 'claude' ? saidBy(c.engine) : w('you')}: ${c.text}`),
        ].join('\n\n')
      : T.posts.map((x) => x.title).join('\n');
  }
  if (id === 'blueprint') return BP.one?.doc ? PLAN.write(BP.one.doc) : '';
  const el = bodyOf(id);
  return (el?.querySelector('.scroll') || el)?.innerText.trim() || '';
}

function cpText(what, b) {
  const [k, x, y] = what.split(':');
  if (k === 'pre') return b.parentElement.querySelector('pre').textContent;
  if (k === 'pane') return paneText(x);
  if (k === 'turn') return turnText(turnOf2(x));
  if (k === 'asked') return turnOf2(x).text;
  if (k === 'reply') return T.posts.find((p) => p.id === x)?.comments.find((c) => c.id === y)?.text || '';
  if (k === 'step') {
    const l = chatNow().plan.steps;
    const i = l.findIndex((s) => s.id === x);
    return stepText(l[i], i);
  }
  const p = prepNow();
  if (k === 'prepplan')
    return R.tab === 'notes'
      ? notesText(p)
      : R.tab === 'log'
        ? [...(planNow(p)?.log || [])]
            .reverse()
            .map((v) => `v${v.v} ${v.message}`)
            .join('\n')
        : planNow(p)
          ? PLAN.write(planNow(p).plan)
          : '';
  return k === 'plan' ? PLAN.write(PLAN.full(chatNow().plan)) : '';
}

export function listenToCopy() {
  document.addEventListener(
    'click',
    (e) => {
      const b = e.target.closest('[data-cp]');
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      const x = cpText(b.dataset.cp, b);
      x ? copyOut(x, b) : say(w('cp_none'));
    },
    true,
  );
}
