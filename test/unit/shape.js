/* Checks how wide a box in Prep gets for what is in it. */
import assert from 'node:assert/strict';
import { MOST, cells, columnsFor, pictureSize, titleWide } from '../../ui/prep/shape.js';

const words = (n) => 'word '.repeat(n).trim();
/* As on the screen: a line is as high as 2.6 letters are wide */
const high = (text, columns) =>
  text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(cells(line) / columns)), 2) * 2.6;

const tests = {
  'a short text is a small box, a long one a broad one'() {
    const [a, b, c] = [words(4), words(60), words(400)].map((t) => columnsFor(t));
    assert(a < b && b < c, `${a} ${b} ${c}`);
    assert(c <= MOST);
  },
  'no box is a tower, before lines get too long to read'() {
    for (let n = 5; n < 200; n += 5) {
      const columns = columnsFor(words(n));
      assert(columns >= high(words(n), columns) || columns === MOST, `${n} words: ${columns}`);
    }
  },
  'a list of short lines is not broader than its longest line'() {
    const list = Array.from({ length: 12 }, (_, i) => `- thing ${i}`).join('\n');
    assert.equal(columnsFor(list, { least: 20 }), 20);
  },
  'a Korean letter counts for two'() {
    assert.equal(cells('ab 가나'), 7);
    assert.equal(columnsFor('가'.repeat(100)), columnsFor('a'.repeat(200)));
  },
  'code and tables keep their lines whole'() {
    const line = 'x'.repeat(70);
    assert(columnsFor('```\n' + line + '\n```') >= 70);
    assert(columnsFor(`| ${line} |`) >= 70);
    assert.equal(columnsFor('```\n' + 'x'.repeat(300) + '\n```'), MOST);
  },
  'the title bar always fits'() {
    assert.equal(columnsFor('Yes', { least: 46 }), 46);
    assert.equal(titleWide('a'.repeat(200)), 'calc(60ch + 30px)');
  },
  'a picture keeps its shape'() {
    for (const [x, y] of [
      [1600, 500],
      [500, 1300],
      [3000, 3000],
    ]) {
      const [a, b] = pictureSize(x, y);
      assert(Math.abs(a / b - x / y) < 0.03 && a <= 520 && b <= 380);
    }
    assert.deepEqual(pictureSize(40, 30), [40, 30]);
  },
};

for (const [name, run] of Object.entries(tests))
  try {
    run();
    console.log('ok   ' + name);
  } catch (e) {
    console.log('FAIL ' + name);
    console.log(e);
    process.exitCode = 1;
  }
