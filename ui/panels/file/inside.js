/* A file from the inside: its functions, the values they share and what runs first. */
import { esc } from '../../shared/dom.js';
import { base, lang, num, w } from '../../shared/text.js';
import { S, bodyOf, files } from '../../shell/state.js';
import { noteHtml } from '../details.js';
import { callers } from '../map/links.js';

// ---------- inside a file ----------
export const fnTitle = (x) =>
  x.kind === 'event'
    ? lang === 'ko'
      ? `<i>${w('when')}</i> ${esc(x.name)} <i>${w('on')} ${esc(x.on)}</i>`
      : `<i>${w('when')}</i> ${esc(x.name)} <i>${w('on')} ${esc(x.on)}</i>`
    : x.kind === 'block'
      ? `<i>${w('runsNow')}</i>`
      : x.kind === 'inline'
        ? `<i>${w('inlineScript')}</i>`
        : x.kind === 'section'
          ? esc(x.name)
          : x.kind === 'test'
            ? `<i>${w('test')}</i> ${esc(x.name)}`
            : x.kind === 'function'
              ? `${esc(x.name)}<i>(${esc(x.params.join(', '))})</i>`
              : `<i>${esc(w(x.kind))}</i> ${esc(x.name)}${x.params.length ? `<i>(${esc(x.params.join(', '))})</i>` : ''}`;
export const plainTitle = (x) => {
  const d = document.createElement('div');
  d.innerHTML = fnTitle(x);
  return d.textContent;
};
export const chip = (f, x, v, i) =>
  `<button class="chip${S.mark && S.mark.n === v.n && S.mark.l === v.l ? ' on' : ''}" data-var="${x == null ? 'g' : x.id}:${i}" title="${esc(v.v || '')}">${esc(v.n)}${v.r.length ? ` <small>${v.r.length}</small>` : ''}</button>`;
const FLOW = { if: 'b', elseif: 'b', else: 'b', switch: 'b', case: 'b', catch: 'b', each: 'l', while: 'l' };

function flowRow(f, i, n) {
  const key =
    i.k === 'catch' && i.t
      ? 'catchNothing'
      : i.k === 'return' && !i.t
        ? 'returnEmpty'
        : i.k === 'while' && !i.t
          ? 'forever'
          : i.k === 'out' || i.k === 'sql'
            ? i.what
            : i.k;
  let body = '';
  if (i.k === 'each')
    body = `<span class="hi">${esc(i.t)}</span> <span class="k">${w('of')}</span> ${esc(i.of)}`;
  else if (i.to)
    body = `<button class="go" data-jump="${esc(i.to[0] || f.path)}" data-jfn="${i.to[1] ?? ''}">${esc(i.t)}</button>${i.to[0] ? ` <span class="k">${esc(base(i.to[0]))}</span>` : ''}`;
  else if (i.k === 'part') body = `${esc(i.t)} <span class="k">${esc(i.of)}</span>`;
  else if (i.k !== 'catch') body = esc(i.t);
  const lead =
    i.k === 'part' || i.k === 'rule' || i.k === 'atrule'
      ? ''
      : `<span class="k ${FLOW[i.k] || ''}">${esc(w(key))}</span> `;
  return `<li style="--d:${i.d}" data-line="${i.l}">${lead}${body}</li>`;
}

const flowList = (f, flow) =>
  flow.length
    ? `<ul class="flow">${flow.map((i) => flowRow(f, i)).join('')}</ul>`
    : `<span class="dim">${w('noSteps')}</span>`;

export function count(x) {
  const n = (ks) => x.flow.filter((i) => ks.includes(i.k)).length;
  const parts = [];
  const l = n(['each', 'while']);
  const c = n(['call']);
  if (l) parts.push(num(l, 'loop'));
  if (c) parts.push(num(c, 'calls'));
  return parts.join(', ');
}

function fnBlock(f, x, q) {
  const isOpen = S.shown.has(x.id);
  const kids = f.funcs.filter((k) => k.parent === x.id);
  const from = callers.get(f.path + '#' + x.id) || [];
  let h = `<div class="fn${isOpen ? ' open' : ''}${S.fn === x.id ? ' cur' : ''}" data-id="${x.id}"><button class="top" data-fn="${x.id}"><b><span class="sign">${isOpen ? '[-]' : '[+]'}</span> ${fnTitle(x)}</b><span class="dim">${count(x)}${count(x) ? ', ' : ''}${w('line')} ${x.line}</span></button>`;
  if (isOpen) {
    h += `<div class="in2">${x.note ? `<div class="say">${esc(x.note)}</div>` : ''}<dl>`;
    if (
      !/section|inline|block|event|test|table|policy|index|trigger|alter|drop|view|type|schema/.test(x.kind)
    ) {
      const seen = new Map();
      for (const c of from) {
        const k = c.file + '#' + c.fn;
        if (!seen.has(k)) seen.set(k, c);
      }
      const list = [...seen.values()];
      h += `<dt>${w('calledBy')}</dt><dd>${
        list.length
          ? `<div class="chips">${list
              .slice(0, 14)
              .map((c) => {
                const g = files.get(c.file);
                const y = g.funcs.find((z) => z.id === c.fn);
                return `<button class="chip" data-jump="${esc(c.file)}" data-jfn="${c.fn ?? ''}" data-jline="${c.line}">${y ? esc(plainTitle(y).replace(/\(.*/, '')) : w('onLoad')}${c.file !== f.path ? ` <small>${esc(base(c.file))}</small>` : ''}</button>`;
              })
              .join('')}${list.length > 14 ? `<span class="dim">+${list.length - 14}</span>` : ''}</div>`
          : `<span class="dim">${w('notCalled')}</span>`
      }</dd>`;
    }
    const ins = x.vars.map((v, i) => [v, i]).filter(([v]) => v.k === 'input');
    const loc = x.vars.map((v, i) => [v, i]).filter(([v]) => v.k !== 'input');
    if (ins.length)
      h += `<dt>${w('inputs')}</dt><dd><div class="chips">${ins.map(([v, i]) => chip(f, x, v, i)).join('')}</div></dd>`;
    if (loc.length)
      h += `<dt>${w(x.kind === 'table' ? 'columns' : 'locals')}</dt><dd><div class="chips">${loc.map(([v, i]) => chip(f, x, v, i)).join('')}</div></dd>`;
    if (x.flow.length || !kids.length)
      h += `<dt>${w(x.kind === 'section' ? 'rules' : 'steps')}</dt><dd>${flowList(f, x.flow)}</dd>`;
    h += '</dl>' + kids.map((k) => fnBlock(f, k)).join('') + '</div>';
  }
  return h + '</div>';
}

const PARTED = /Script|HTML|CSS|SQL|Python/;
const headWord = (lang) => ({ HTML: 'part', CSS: 'rules' })[lang] || 'onLoad';
const listWord = (lang) => ({ CSS: 'rules', SQL: 'sqlParts' })[lang] || 'functions';

function insideTop(f, q) {
  const crumbs = f.path.split('/');
  const last = S.back.at(-1);
  const all = S.shown.size ? 'collapseAll' : 'expandAll';
  const trail = crumbs.map((c, i) =>
    i === crumbs.length - 1 ? `<span class="hi">${esc(c)}</span>` : `<span class="dim">${esc(c)} /</span>`,
  );
  return `<div class="crumb">${last ? `<button data-back>&lt; ${esc(base(last.path))}</button>` : ''}<span>${trail.join(' ')}</span><span class="gap"></span>${
    f.funcs.length > 1
      ? `<input class="fq" placeholder="${w('filter')}" aria-label="${w('filter')}" value="${esc(q)}"><button data-all="${S.shown.size ? 0 : 1}">${w(all)}</button>`
      : ''
  }${S.off.has('code') && PARTED.test(f.lang) ? `<button data-show="code">${w('p_code')}</button>` : ''}<button data-copy="${esc(f.path)}">${w('copy')}</button></div>`;
}

/* A file that isn't taken apart is shown as it is */
function plainText(f) {
  if (f.hidden || !f.text) return `<p class="dim">${w(f.hidden ? 'hidden' : 'noCode')}</p>`;
  const lines = esc(f.text).split('\n').slice(0, 5000);
  return `<div class="code">${lines.map((l, i) => `<div data-n="${i + 1}"><span>${l || ' '}</span></div>`).join('')}</div>`;
}

function insideGlobals(f, hit) {
  if (f.lang === 'SQL' || f.lang === 'HTML') return '';
  const gs = f.globals.map((v, i) => [v, i]).filter(([v]) => hit(v.n));
  const one = ([v, i]) =>
    chip(f, null, v, i).replace('</button>', v.s ? ` <small>${w('shared')}</small></button>` : '</button>');
  return (
    `<h2>${w('globals')}<span class="dim">${f.globals.length}</span></h2>` +
    (gs.length
      ? `<div class="chips">${gs.map(one).join('')}</div>`
      : `<div class="dim">${w('noGlobals')}</div>`)
  );
}

/* The value you picked: what it is and where it is read */
function insideMark(m) {
  if (!m) return '';
  const lines = [...new Set(m.r.map((r) => r[0]))].slice(0, 24);
  const reads = lines.map((n) => `<button class="go" data-line="${n}">${n}</button>`).join(' ');
  return `<div class="say">${esc(m.n)}${m.v ? ` <span class="dim">= ${esc(m.v)}</span>` : ''}<small>${w('line')} ${m.l}${m.r.length ? `. ${w('readChange')} ${reads}` : ''}</small></div>`;
}

function insideParts(f, q) {
  const hit = (s) => !q || s.toLowerCase().includes(q.toLowerCase());
  const list = q
    ? f.funcs.filter((x) => hit(x.name) || hit(x.on || ''))
    : f.funcs.filter((x) => x.parent == null);
  return (
    insideGlobals(f, hit) +
    insideMark(S.mark) +
    (f.load.length && !q ? `<h2>${w(headWord(f.lang))}</h2>${flowList(f, f.load)}` : '') +
    (f.funcs.length
      ? `<h2>${w(listWord(f.lang))}<span class="dim">${f.funcs.length}</span></h2>` +
        (list.map((x) => fnBlock(f, x)).join('') || `<div class="dim">${w('noHits')}</div>`)
      : '')
  );
}

export function drawInside(keep) {
  const el = bodyOf(S.act);
  const f = files.get(S.open);
  const at = el.scrollTop;
  const q = S.q || '';
  el.innerHTML =
    insideTop(f, q) +
    noteHtml(f) +
    (f.failed ? `<p class="warn">${w('syntax')}</p>` : '') +
    (PARTED.test(f.lang) ? insideParts(f, q) : plainText(f));
  if (keep) el.scrollTop = at;
}
