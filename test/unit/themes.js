/* Checks the colours of every theme: all of them there, and all text easy to read, in dark and in light. */
import { THEMES, THEME_KEYS } from '../../ui/shell/palettes.js';

const TEXT = ['dim', 'ink', 'hi', 'acc', 'in', 'warn', 'ok', 'str', 'kw', 'com', 'bad'];
let failed = false;

function check(rule, wrong) {
  console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${rule}${wrong.map((line) => `\n     ${line}`).join('')}`);
  if (wrong.length) failed = true;
}

/* How much light a colour gives off, and how far two colours are apart in it: the measure of WCAG */
function light(hex) {
  const [r, g, b] = [1, 3, 5]
    .map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const apart = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

const looks = Object.entries(THEMES).flatMap(([id, theme]) =>
  ['dark', 'light'].map((base) => ({ name: `${id}, ${base}`, base, list: (theme[base] || '').split(' ') })),
);
for (const look of looks)
  look.colour = Object.fromEntries(THEME_KEYS.map((key, i) => [key, look.list[i] || '#000000']));

const tooClose = (pairs) =>
  looks.flatMap(({ name, colour }) =>
    pairs
      .map(([a, b, least]) => ({ a, b, least, is: apart(colour[a], colour[b]) }))
      .filter(({ is, least }) => is < least)
      .map(({ a, b, is, least }) => `${name}: ${a} on ${b} is ${is.toFixed(2)}, at least ${least}`),
  );

check(
  'every theme has all its colours, in dark and in light',
  looks
    .filter(({ list }) => list.length !== THEME_KEYS.length || !list.every((c) => /^#[0-9a-f]{6}$/.test(c)))
    .map(({ name }) => name),
);
check(
  'dark is dark, and light is light',
  looks
    .filter(({ base, colour }) => light(colour.bg) > light(colour.ink) !== (base === 'light'))
    .map(({ name }) => name),
);
check(
  'text can be read, on the background and on what is raised',
  tooClose(TEXT.flatMap((key) => [[key, 'bg', 4.5], [key, 'up', 4.5]])), // prettier-ignore
);
check('text on the accent colour can be read', tooClose([['onacc', 'fill', 4.5]]));
check(
  'what is picked can be read, and boxes have an edge',
  tooClose([['ink', 'pick', 4.5], ['acc', 'pick', 3], ['line2', 'bg', 1.75]]), // prettier-ignore
);
check(
  'the two colours of lines on the map are not the same',
  looks.filter(({ colour }) => colour.acc === colour.in).map(({ name }) => name),
);
process.exit(failed ? 1 : 0);
