/* Turns what an agent or a person wrote into safe HTML: a few harmless tags, never the HTML they sent. File names in it become links. */
import { files } from '../shell/state.js';
import { cpBtn } from './copy.js';
import { esc } from './dom.js';
import { base } from './text.js';

/* The file a piece of text names, by its path, or by its name when only one file has it */
let nameOf = { of: null, map: new Map() };

export function fileNamed(x) {
  x = x.replace(/^@?\.?\//, '');
  if (files.has(x)) return x;
  if (nameOf.of !== files) {
    nameOf = { of: files, map: new Map() };
    for (const p of files.keys()) nameOf.map.set(base(p), nameOf.map.has(base(p)) ? null : p);
  }
  return (!x.includes('/') && nameOf.map.get(x)) || null;
}

export const goBtn = (p, text, line = '') =>
  `<button class="go" data-jump="${esc(p)}" data-jfn="" data-jline="${line}" title="${esc([p, files.get(p).note].filter(Boolean).join(': '))}">${text}</button>`;
export const PATHISH = /[\p{L}\p{N}_@.\-/]*[\p{L}\p{N}_\-]\.[\p{L}\p{N}]{1,8}(?![\p{L}\p{N}])/gu;
/* Files written without backticks become links too. Leaves alone what is already a link or code. */
const linkFiles = (html) =>
  html.replace(/<(button|code|a)\b[\s\S]*?<\/\1>|<[^>]*>|[^<]+/g, (x) =>
    x[0] === '<'
      ? x
      : x.replace(PATHISH, (y) => {
          const p = fileNamed(y);
          return p ? goBtn(p, y) : y;
        }),
  );

/* A little Markdown. Everything is escaped first, so a reply can only ever become the few tags made here. */
export function md(text) {
  const inline = (s) =>
    linkFiles(
      esc(s)
        .replace(/`([^`\n]+)`/g, (_, c) => {
          const raw = c
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'");
          const m = /^@?\.?\/?([^\s:#]+)(?:[:#]L?(\d+)(?:-\d+)?)?$/.exec(raw);
          const p = m && fileNamed(m[1]);
          return p ? goBtn(p, c, m[2] || '') : `<code>${c}</code>`;
        })
        .replace(
          /!?\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)<>"]+)\)|(^|[\s(])(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/g,
          (_, t, u, pre, bare) =>
            u || bare
              ? `${pre || ''}<a href="${u || bare}" title="${u || bare}" target="_blank" rel="noopener noreferrer">${t || bare}</a>`
              : _,
        )
        .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
        .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,)!?]|$)/g, '$1<em>$2</em>'),
    );
  return text
    .split(/(```[^\n]*\n[\s\S]*?(?:```|$))/)
    .map((part) => {
      if (part.startsWith('```'))
        return preBox(
          part
            .replace(/^```[^\n]*\n/, '')
            .replace(/```$/, '')
            .trimEnd(),
        );
      return part
        .split(/\n\s*\n/)
        .filter((x) => x.trim())
        .map((b) => {
          const rows = b.trim().split('\n');
          if (rows.every((x) => /^\s*([-*•]|\d+[.)])\s+/.test(x)))
            return (
              (/^\s*\d/.test(rows[0]) ? '<ol>' : '<ul>') +
              rows.map((x) => `<li>${inline(x.replace(/^\s*([-*•]|\d+[.)])\s+/, ''))}</li>`).join('') +
              (/^\s*\d/.test(rows[0]) ? '</ol>' : '</ul>')
            );
          if (/^#{1,6}\s/.test(rows[0]))
            return (
              `<h3>${inline(rows[0].replace(/^#+\s*/, ''))}</h3>` +
              (rows.length > 1 ? md(rows.slice(1).join('\n')) : '')
            );
          const at = rows.findIndex((x) => /^\s*([-*•]|\d+[.)])\s+/.test(x));
          if (at > 0)
            return `<p>${rows.slice(0, at).map(inline).join('<br>')}</p>` + md(rows.slice(at).join('\n'));
          return `<p>${rows.map(inline).join('<br>')}</p>`;
        })
        .join('');
    })
    .join('');
}

export const preBox = (text) => `<div class="prebox"><pre>${esc(text)}</pre>${cpBtn('pre')}</div>`;

export const inlineText = (s) => md(String(s)).replace(/^<p>|<\/p>$/g, '');
