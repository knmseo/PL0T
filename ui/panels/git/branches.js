/* The Branches tab. */
import { esc } from '../../shared/dom.js';
import { ago, w } from '../../shared/text.js';
import { gbtn } from './git.js';
import { G, arrows } from './state.js';

export function branchesHtml() {
  const s = G.s;
  const menu = (k, n) =>
    `<button class="ic" data-gmenu="${k}:${esc(n)}" aria-label="${w('g_moreFor')} ${esc(n)}">...</button>`;
  const sec = (t, n, b, body) =>
    `<h2>${t}<span class="dim">${n}</span></h2>${body}${b ? `<div class="acts">${b}</div>` : ''}`;
  const line = (cls, name, more, act) =>
    `<div class="gb${cls}"><span class="gm"><span>${name}</span><span class="dim">${more}</span></span>${act}</div>`;
  const local = new Set(s.heads.map((b) => b.up).filter(Boolean));
  const only = s.away.filter((b) => !local.has(b.name));
  return (
    sec(
      w('g_branches'),
      s.heads.length,
      gbtn('newBranch', '+ ' + w('g_newBranch')),
      s.heads
        .map((b) => {
          const me = !s.detached && b.name === s.head;
          return line(
            me ? ' on' : '',
            `<span class="${me ? 'acc' : 'hi'}">${me ? '* ' : ''}${esc(b.name)}</span>${arrows(b.ahead, b.behind) ? ` <span class="acc">${arrows(b.ahead, b.behind).trim()}</span>` : ''}`,
            `${esc(b.subject)}, ${ago(b.at)}${b.up ? (b.gone ? `, ${w('g_upGone')}` : '') : `, ${w('g_local')}`}`,
            (me
              ? ''
              : `<button data-gswitch="${esc(b.name)}"${G.now ? ' disabled' : ''}>${w('g_switch')}</button>`) +
              menu('head', b.name),
          );
        })
        .join(''),
    ) +
    sec(
      w('g_away'),
      only.length,
      '',
      only.length
        ? only
            .map((b) =>
              line(
                '',
                `<span class="hi">${esc(b.name)}</span>`,
                `${esc(b.subject)}, ${ago(b.at)}`,
                `<button data-gswitch="${esc(b.name)}" data-far="1"${G.now ? ' disabled' : ''}>${w('g_switch')}</button>` +
                  menu('away', b.name),
              ),
            )
            .join('')
        : `<p class="dim">${w('g_noAway')}</p>`,
    ) +
    sec(
      w('g_stashes'),
      s.stashes.length,
      gbtn('stash', w('g_stash'), '', !s.files.length),
      (G.lost ? `<p class="dim">${w('g_lostStash')} ${gbtn('keepStash', w('g_putBack'))}</p>` : '') +
        (s.stashes.length
          ? s.stashes
              .map((x) =>
                line(
                  '',
                  `<button class="gt" data-gshow="${x.hash}">${esc(x.title.replace(/^(WIP on|On) ([^:]+): /, (_, a, b) => (a === 'On' ? '' : '')))}</button>`,
                  `${esc((/^(?:WIP on|On) ([^:]+):/.exec(x.title) || [])[1] || '')}, ${ago(x.at)}`,
                  `<button data-gpop="${x.ref}"${G.now ? ' disabled' : ''}>${w('g_pop')}</button>` +
                    menu('stash', x.ref),
                ),
              )
              .join('')
          : `<p class="dim">${w('g_noStash')}</p>`),
    ) +
    sec(
      w('g_tags'),
      s.tags.length,
      '',
      s.tags.length
        ? s.tags
            .slice(0, 50)
            .map((t) =>
              line(
                '',
                `<button class="gt" data-gshow="${t.hash}">${esc(t.name)}</button>`,
                `${esc(t.subject)}, ${ago(t.at)}`,
                menu('tag', t.name),
              ),
            )
            .join('')
        : `<p class="dim">${w('g_noTags')}</p>`,
    ) +
    sec(
      w('g_remotes'),
      s.remotes.length,
      gbtn('addRemote', '+ ' + w('g_addRemote')),
      s.remotes
        .map((r) => line('', `<span class="hi">${esc(r.name)}</span>`, esc(r.url), menu('remote', r.name)))
        .join(''),
    )
  );
}
