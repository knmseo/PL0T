/* A ring of things you can do, around the spot where you pressed the right button. Every one has its own direction, so after a few times the hand knows the way.
   An item: [word, run, key] with the same words and keys as a menu. Without run it can't be done now. */
import { esc } from './dom.js';
import { w } from './text.js';
import { comboOf } from '../shell/commands.js';

const OUT = 138;
const IN = 42;
const MID = (OUT + IN) / 2 + 4;
const KEY_NAMES = { Enter: 'Enter', Del: 'Delete', Space: 'Space' };

let ring = null;

export function hideRing() {
  if (!ring) return;
  removeEventListener('keydown', ring.press, true);
  ring.element.remove();
  const { back } = ring;
  ring = null;
  back?.focus?.({ preventScroll: true });
}

/* Clockwise from the top, as on a clock. part: from 0 to 1 */
const at = (part, r) => {
  const a = part * 2 * Math.PI - Math.PI / 2;
  return [Math.cos(a) * r, Math.sin(a) * r];
};
const fixed = (l) => l.map((n) => n.toFixed(1)).join(' ');

/* One piece of the ring, from a little after its beginning to a little before its end */
function piece(i, n) {
  const [from, to] = [(i - 0.5) / n, (i + 0.5) / n];
  const gap = (r) => 2 / (2 * Math.PI * r);
  const edge = (part, r, side) => fixed(at(part + side * gap(r), r));
  const big = n < 2 ? 1 : 0;
  return `M${edge(from, IN, 1)}L${edge(from, OUT, 1)}A${OUT} ${OUT} 0 ${big} 1 ${edge(to, OUT, -1)}L${edge(to, IN, -1)}A${IN} ${IN} 0 ${big} 0 ${edge(from, IN, 1)}Z`;
}

/* "D" is KeyD, "Shift C" is Shift+KeyC, "Ctrl A" is Mod+KeyA */
const comboFor = (key) =>
  key
    ?.replace('Ctrl ', 'Mod+')
    .replace('Shift ', 'Shift+')
    .replace(
      /(^|\+)(\w+)$/,
      (_, before, k) => before + (KEY_NAMES[k] || (/^\d$/.test(k) ? 'Digit' : 'Key') + k),
    );

const draw = (items, title) =>
  `<div class="ringbox" role="menu" aria-label="${esc(title)}"><svg viewBox="${-OUT - 2} ${-OUT - 2} ${2 * OUT + 4} ${2 * OUT + 4}" aria-hidden="true"><circle r="${OUT}"/>${items.map((x, i) => `<path data-i="${i}"${x[1] ? '' : ' class="no"'} d="${piece(i, items.length)}"/>`).join('')}</svg>${items
    .map(([word, run, key], i) => {
      const [x, y] = at(i / items.length, MID);
      return `<button role="menuitem" data-i="${i}"${run ? '' : ' disabled'} style="left:${(x + OUT + 2).toFixed(0)}px;top:${(y + OUT + 2).toFixed(0)}px"><span>${esc(w(word))}</span>${key ? `<kbd>${key}</kbd>` : ''}</button>`;
    })
    .join('')}<span class="ringtitle">${esc(title)}</span></div>`;

/** title: what it is about, in a word or two. It stands in the middle. */
export function openRing(x, y, title, items) {
  hideRing();
  const element = document.createElement('div');
  element.id = 'ring';
  element.innerHTML = draw(items, title);
  const back = document.activeElement;
  document.body.append(element);
  const box = element.firstChild;
  const half = OUT + 2;
  const keep = (v, most) => Math.max(half + 4, Math.min(v, most - half - 4));
  box.style.left = `${keep(x, innerWidth) - half}px`;
  box.style.top = `${keep(y, innerHeight) - half}px`;
  const buttons = [...box.querySelectorAll('button')];

  /* The whole piece counts, not only its word. null in the middle and outside */
  const under = (e) => {
    const r = box.getBoundingClientRect();
    const [dx, dy] = [e.clientX - r.left - half, e.clientY - r.top - half];
    const far = Math.hypot(dx, dy);
    if (far < IN || far > OUT + 6) return null;
    const turn = (Math.atan2(dy, dx) + Math.PI / 2) / (2 * Math.PI);
    return Math.round((turn + 1) * items.length) % items.length;
  };
  const light = (i) => {
    for (const e of box.querySelectorAll('[data-i]'))
      e.classList.toggle('on', +e.dataset.i === i && !!items[i][1]);
  };
  const run = (i) => {
    const go = items[i]?.[1];
    if (!go) return;
    hideRing();
    go();
  };
  const step = (by) => {
    const now = buttons.indexOf(document.activeElement);
    let i = now;
    do i = (i + by + items.length) % items.length;
    while (!items[i][1] && i !== now);
    buttons[i].focus();
    light(i);
  };
  const press = (e) => {
    e.stopPropagation();
    const combo = comboOf(e);
    const i = items.findIndex((t) => comboFor(t[2]) === combo);
    const here = buttons.indexOf(document.activeElement);
    if (e.key === 'Escape') hideRing();
    else if (/^Arrow(Right|Down)$|^Tab$/.test(e.code)) step(e.shiftKey ? -1 : 1);
    else if (/^Arrow/.test(e.code)) step(-1);
    else if (/^(Enter|Space)$/.test(e.code) && here >= 0 && box.querySelector('button.on')) run(here);
    else if (i >= 0) run(i);
    else return;
    e.preventDefault();
  };

  element.addEventListener('pointermove', (e) => light(under(e)));
  element.addEventListener('pointerdown', (e) => {
    if (under(e) === null) hideRing();
    e.preventDefault();
  });
  element.addEventListener('click', (e) => run(under(e)));
  element.addEventListener('contextmenu', (e) => e.preventDefault());
  element.addEventListener('wheel', hideRing, { passive: true });
  addEventListener('keydown', press, true);
  ring = { element, press, back };
  box.tabIndex = -1;
  box.focus({ preventScroll: true });
}
