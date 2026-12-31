/* The Inquiries panel: a forum of questions with branching replies. */
import { attachBtn } from '../shared/attach.js';
import { cpBtn } from '../shared/copy.js';
import { esc } from '../shared/dom.js';
import { md } from '../shared/markdown.js';
import { put } from '../shared/parts.js';
import { AI, ago, num, w } from '../shared/text.js';
import { bodyOf } from '../shell/state.js';
import { composer, refsBox } from './chat/chat.js';
import { tokensHtml } from './chat/engines.js';
import { T, pState } from './chat/state.js';
import { doing, fileChip, liveBox, refChip, trouble } from './chat/turn.js';

const upBtn = (x, attr) =>
  `<button class="up${x.up ? ' on' : ''}" data-up="${attr}" aria-pressed="${!!x.up}" title="${w('useful')}">^</button>`;

function postList() {
  const q = T.find.toLowerCase();
  const hit = (p) =>
    !q ||
    [
      p.title,
      p.text,
      ...p.refs.map((r) => r.path || r.file?.name || ''),
      ...p.comments.map((c) => c.text),
    ].some((x) => x.toLowerCase().includes(q));
  const useful = (p) => (p.up ? 1 : 0) + p.comments.filter((c) => c.up).length;
  const sorts = {
    active: (a, b) => b.active - a.active,
    new: (a, b) => b.at - a.at,
    useful: (a, b) => useful(b) - useful(a) || b.active - a.active,
    open: (a, b) => b.active - a.active,
  };
  const list = T.posts
    .filter(hit)
    .filter((p) => T.sort !== 'open' || !p.solved)
    .sort(sorts[T.sort]);
  return (
    list
      .map((p) => {
        const a = p.comments.find((c) => c.by === 'claude' && c.text);
        return `<article class="post">${upBtn(p, p.id)}<div><button class="ptitle" data-post="${p.id}">${esc(p.title)}</button>${a ? `<p class="dim two">${esc(a.text.replace(/[`*#]/g, '').slice(0, 180))}</p>` : ''}<div class="meta">${pState(p)}<span>${num(p.comments.length, 'replies')}</span><span>${ago(p.active)}</span>${p.refs.map((r) => (r.el || r.file ? refChip(r) : fileChip(r.path))).join('')}</div></div></article>`;
      })
      .join('') ||
    `<div class="blank"><p class="hi">${w(T.posts.length ? 'noHits' : 'blank_ask')}</p><p class="dim">${T.posts.length ? '' : w('mode_ask_why')}</p></div>`
  );
}

function commentHtml(p, c, depth) {
  const kids = p.comments.filter((x) => x.parent === c.id);
  const shut = T.folded.has(c.id);
  const below = (x) => p.comments.filter((y) => y.parent === x.id).reduce((n, y) => n + 1 + below(y), 0);
  let h = `<div class="cm ${c.by}"><button class="rail" data-fold2="${c.id}" aria-label="${w(shut ? 'unfold' : 'fold')}"></button><div><div class="who"><button data-fold2="${c.id}">${shut ? '[+]' : '[-]'}</button> <b>${c.by === 'claude' ? AI[c.engine] || 'Claude' : w('you')}</b> <span class="dim">${c.running ? '' : ago(c.at)}${shut && kids.length ? ', ' + num(below(c), 'replies') : ''}</span>${c.running || shut ? '' : tokensHtml(c.tokens)}</div>`;
  if (shut) return h + '</div></div>';
  if (c.running) h += liveBox(c) + doing(c.doing, c.at, c.id);
  else if (c.error) h += trouble(c, `<button data-retry="${c.id}">${w('again')}</button>`);
  if (c.text && !c.running) h += `<div class="md">${md(c.text)}</div>`;
  if (c.refs?.length) h += `<div class="chips">${c.refs.map((r) => refChip(r)).join('')}</div>`;
  if (!c.running)
    h += `<div class="cacts">${upBtn(c, p.id + ':' + c.id)}<button data-reply="${c.id}">${w('reply')}</button>${c.text ? `${cpBtn(`reply:${p.id}:${c.id}`)}<button data-toprompt="${c.id}">${w('toPrompt')}</button>` : ''}</div>`;
  if (T.replyTo === c.id) h += replyBox(p, c.id);
  return (
    h +
    (kids.length ? `<div class="kids">${kids.map((k) => commentHtml(p, k, depth + 1)).join('')}</div>` : '') +
    '</div></div>'
  );
}

const replyBox = (p, id) =>
  composer(
    'reply:' + (id || p.id),
    w('hint_reply'),
    w('reply'),
    id ? `<button type="button" data-cancel>${w('cancel')}</button>` : '',
    (T.replyTo || null) === id ? refsBox('ask') : '',
  );

export function drawAsk() {
  const el = bodyOf('ask');
  if (!el || el.closest('.pane').hidden) return;
  if (!el.firstChild) el.innerHTML = '<div class="t1"></div><div class="scroll" tabindex="-1"></div>';
  const [a, sc] = el.children;
  const p = T.posts.find((x) => x.id === T.post);
  const key = p ? p.id : 'list';
  const at = sc.dataset.of === key ? sc.scrollTop : p ? 0 : T.listTop || 0;
  if (sc.dataset.of === 'list' && p) T.listTop = sc.scrollTop;
  if (p) {
    put(
      a,
      `<div class="r bar2"><button data-posts>&lt; ${w('allPosts')}</button><span class="gap"></span><button data-solved>${w(p.solved ? 'reopenPost' : 'markSolved')}</button><button data-droppost title="${w('deletePost')}" aria-label="${w('deletePost')}">x</button></div>`,
    );
    put(
      sc,
      `<article class="post big">${upBtn(p, p.id)}<div><h1>${esc(p.title)}</h1><div class="meta">${pState(p)}<span>${num(p.comments.length, 'replies')}</span><span>${ago(p.at)}</span>${p.refs.map((r) => (r.el || r.file ? refChip(r) : fileChip(r.path))).join('')}</div>${p.text ? `<div class="md">${md(p.text)}</div>` : ''}</div></article>${replyBox(p, null)}<div class="thread">${p.comments
        .filter((c) => !c.parent)
        .map((c) => commentHtml(p, c, 0))
        .join('')}</div>`,
    );
  } else {
    put(
      a,
      `<div class="r bar2"><button class="main" data-write>+ ${w('newPost')}</button><input type="search" data-keep="findpost" placeholder="${w('findPost')}" aria-label="${w('findPost')}"><select data-sort aria-label="${w('sort')}">${['active', 'new', 'useful', 'open'].map((k) => `<option value="${k}"${T.sort === k ? ' selected' : ''}>${w('sort_' + k)}</option>`).join('')}</select></div>`,
    );
    put(
      sc,
      (T.writing
        ? `<form class="write newpost" data-form="post">${refsBox('ask')}<input data-keep="title" placeholder="${w('hint_title')}" aria-label="${w('hint_title')}" maxlength="300"><textarea rows="2" data-keep="body" placeholder="${w('hint_body')}" aria-label="${w('hint_body')}"></textarea><div class="r"><button type="button" data-cancel>${w('cancel')}</button>${attachBtn()}<button class="main">${w('postIt')}</button></div></form>`
        : '') + postList(),
    );
  }
  sc.dataset.of = key;
  sc.scrollTop = at;
}
