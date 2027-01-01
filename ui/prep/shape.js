/* How wide a box is, from what is in it: a short question is a small box, a long answer a broad one, and none of them a tower.
   It counts letters instead of measuring on the screen. So it's the same each time, and a big project stays quick. */

/* A Korean, Chinese or Japanese letter takes two places */
export const cells = (line) => {
  let n = 0;
  for (const letter of line) n += letter > '\u1100' ? 2 : 1;
  return n;
};

const LINE = 2.6; // how many letters wide a line is high
const LOOK = 1.7; // as broad against its height as a box wants to be
export const MOST = 84; // longer lines than this are hard to read
const known = new Map();

/* Code and tables break badly, so their lines want to stay whole. -> { soft: lengths of lines that may break, hard: the longest that may not } */
function read(text) {
  const soft = [];
  let hard = 0;
  let code = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('```')) code = !code;
    else if (code || line.startsWith('|')) {
      hard = Math.max(hard, cells(raw) + 2);
      soft.push(1);
    } else soft.push(cells(line));
  }
  return { soft, hard };
}

/** Letters per line for this text. least: for what stands in its title bar. more: lines it has apart from the text */
export function columnsFor(text, { least = 28, more = 2 } = {}) {
  const key = `${least} ${more} ${text}`;
  if (known.has(key)) return known.get(key);
  const { soft, hard } = read(text);
  const whole = Math.max(hard, ...soft) + 1;
  const most = Math.min(MOST, Math.max(whole, least));
  let columns = Math.min(most, Math.max(least, hard));
  const high = (c) => (more + soft.reduce((n, length) => n + Math.max(1, Math.ceil(length / c)), 0)) * LINE;
  while (columns < most && columns < LOOK * high(columns)) columns += 2;
  columns = Math.min(columns, most);
  if (known.size > 3000) known.clear();
  known.set(key, columns);
  return columns;
}

/** The same as a width for the stylesheet. 30px: the room beside the words */
export const wideFor = (text, how) => `calc(${columnsFor(text, how)}ch + 30px)`;

/** A closed box: its title on one line, with room for the buttons beside it */
export const titleWide = (name) => `calc(${Math.min(60, Math.max(12, cells(name)) + 9)}ch + 30px)`;

/** A picture keeps its shape: every one takes about as much room, whether it is broad or tall */
export function pictureSize(wide, high) {
  if (!wide || !high) return [300, 200];
  const k = Math.min(1, Math.sqrt(84_000 / (wide * high)), 520 / wide, 380 / high);
  return [Math.round(wide * k), Math.round(high * k)];
}
