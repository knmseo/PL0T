/* Formatted text everywhere, messages that wait in line, @ for files, and the small helps while you type. */
import fs from 'fs';
import path from 'path';
import { check, chromium, fake, noErrors, root, screenTest, shotPath, startServer, tempDir } from './lib.js';

const dir = tempDir('formatting');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
  FAKE_LOG: path.join(dir, 'log'),
};

const TEXT = `# Title
Some **bold**, *slanted*, ~~gone~~ and \`code\`, in page.js too.
Next line, [a link](https://example.com/a_b) and https://example.com/x.

1. first
   - inside
     - deeper
2. second

- [ ] to do
- [x] done

> A quote
> - with a list

| Name | Price |
| :--- | ----: |
| Tea \\| milk | 3 |

---

\`\`\`js
const a = 'text'; // a comment
\`\`\`

\`\`\`diff
+ new
- old
\`\`\`
`;

async function main() {
  fake('claude', path.join(dir, 'bin'));
  const shop = path.join(dir, 'shop');
  fs.cpSync(path.join(root, 'test', 'sample'), shop, { recursive: true });
  const { url } = await startServer([shop], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1300, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' ? errors.push(m.text()) : undefined));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const shot = (n) => page.screenshot({ path: shotPath('formatting', n) });
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const BOX = '[data-keep="chat"]';
  const idle = () => page.waitForFunction(() => !running() && !T.queue.length);

  await page.goto(url);
  await page.waitForSelector('#empty');
  await evaluate(() => useLayout('chat'));
  await page.waitForSelector(BOX);

  // formatted text
  await evaluate((text) => {
    const e = document.createElement('div');
    e.className = 'md';
    e.id = 'try';
    e.innerHTML = md(text);
    document.body.append(e);
  }, TEXT);
  const has = (s) => page.locator(`#try ${s}`).count();
  check(
    'headings, bold, slanted and struck',
    (await has('h3')) + (await has('b')) + (await has('em')) + (await has('s')) === 4,
  );
  check('lists in lists', (await has('ol > li > ul > li > ul > li')) === 1 && (await has('ol > li')) === 2);
  check('ticks', (await has('.todo1')) === 2 && (await has('.todo1.done')) === 1);
  check('a quote with a list in it', (await has('blockquote ul li')) === 1);
  check('a table, with a | in a cell', (await page.innerText('#try td >> nth=0')) === 'Tea | milk');
  check(
    'code in colour',
    (await has('.prebox .w')) === 1 && (await has('.prebox .s')) === 1 && (await has('.prebox .c')) === 1,
  );
  check('what a patch adds and takes away', (await has('.add')) === 1 && (await has('.del')) === 1);
  check('links, and files of the project', (await has('a')) === 2 && (await has('.go')) === 1);

  /* Whatever the text, only harmless tags come out of it */
  const odd = await evaluate(() => {
    const parts =
      '<script>alert(1)</script>|<img src=x onerror=alert(1)>|**|__|*|_|~~|`|```|```js|[a](javascript:alert(1))|[a](https://a.b"onclick=1)|<https://a.b>|https://a.b/"x|\n|\n\n|- |1. |  - |> |# |## |-- |---|[ ] |[x] |\\|&lt;|\u0001|\u0002|0|\u00010\u0002|"|\'|한글|text|page.js| '
        .split('|')
        .concat('|');
    const fine = new Set(
      'P,H3,H4,H5,UL,OL,LI,BLOCKQUOTE,HR,B,EM,S,CODE,PRE,DIV,SPAN,A,BUTTON,BR,TABLE,THEAD,TBODY,TR,TH,TD'.split(
        ',',
      ),
    );
    let seed = 5;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const bad = [];
    for (let i = 0; i < 6000; i++) {
      const text = Array.from(
        { length: 1 + Math.floor(next() * 24) },
        () => parts[Math.floor(next() * parts.length)],
      ).join('');
      const box = document.createElement('template');
      box.innerHTML = md(text);
      for (const e of box.content.querySelectorAll('*')) {
        const wrong =
          !fine.has(e.tagName) ||
          [...e.attributes].some((x) => /^on/i.test(x.name)) ||
          (e.tagName === 'A' && !/^https?:/.test(e.getAttribute('href')));
        if (wrong) bad.push([text, e.outerHTML]);
      }
      if (/[\u0001\u0002]\d/.test(md(text.replace(/[\u0001\u0002]/g, '')))) bad.push([text, 'left over']);
    }
    return bad.slice(0, 3);
  });
  if (odd.length) console.log(JSON.stringify(odd, null, 1));
  check('6,000 odd texts: never anything but harmless tags', odd.length === 0);
  const slow = await evaluate(() => {
    const t = performance.now();
    md(
      '- a\n'.repeat(3000) +
        '  '.repeat(200) +
        '- b\n' +
        '> '.repeat(300) +
        'x\n' +
        '*a'.repeat(5000) +
        '\n' +
        '[a]('.repeat(2000),
    );
    return performance.now() - t;
  });
  check(`a huge, odd text is quick (${Math.round(slow)} ms)`, slow < 1500);
  await evaluate(() => document.getElementById('try').remove());

  // typing
  await page.click('[data-mode=code]');
  await page.click(BOX);
  await page.keyboard.type('- one');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('two');
  check('a list goes on by itself', (await page.inputValue(BOX)) === '- one\n- two');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.press('Shift+Enter');
  check('and ends on an empty item', (await page.inputValue(BOX)) === '- one\n- two\n');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('big');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+b');
  check('Ctrl B', (await page.inputValue(BOX)) === '**big**');
  await page.keyboard.press('Control+b');
  check('and off again', (await page.inputValue(BOX)) === 'big');
  await page.keyboard.press('Control+a');
  await page.keyboard.type('look at @pag');
  await page.waitForSelector('.mention');
  await shot('mention');
  check('@ lists files that fit', (await page.innerText('.mention .on')).startsWith('page.js'));
  await page.keyboard.press('Enter');
  check(
    'picking one attaches it, and doesn’t send',
    (await page.inputValue(BOX)) === 'look at `page.js` ' &&
      (await evaluate(() => T.refs.chat[0].path)) === 'page.js' &&
      (await page.locator('.t4 .chip').count()) === 1,
  );

  // waiting in line
  await page.keyboard.press('Control+a');
  await page.keyboard.type('**take long** please, quietly\n');
  await page.waitForFunction(() => running());
  check('your message is formatted', (await page.locator('.said .md b').innerText()) === 'take long');
  await page.keyboard.type('second thing, quietly\n');
  await page.waitForSelector('.queue li');
  await page.keyboard.type('third thing\n');
  await wait();
  await shot('queue');
  check('while it works, messages wait in line', (await page.locator('.queue li').count()) === 2);
  await page.click('[data-qdrop="1"]');
  check('take one out', (await page.locator('.queue li').count()) === 1);
  await idle();
  await page.waitForFunction(() => chatNow().turns.length === 2 && !running());
  await wait();
  check(
    'then it goes by itself',
    (await evaluate(() => chatNow().turns[1].text)) === 'second thing, quietly',
  );
  await page.click(BOX);
  await page.keyboard.press('ArrowUp');
  check('the up arrow brings back what you sent', (await page.inputValue(BOX)) === 'second thing, quietly');
  await page.keyboard.press('ArrowUp');
  check('and what was before that', (await page.inputValue(BOX)).includes('take long'));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  check('and down again to an empty box', (await page.inputValue(BOX)) === '');
  await page.keyboard.type('take long, then break\n');
  await page.waitForFunction(() => running());
  await page.keyboard.type('after that, quietly\n');
  await page.waitForFunction(() => !running());
  await page.waitForSelector('[data-qgo]');
  await shot('held');
  check('after something went wrong it waits for you', (await page.locator('.queue li').count()) === 1);
  await page.reload();
  await page.waitForSelector('.queue li');
  check('it is still there after a reload, and still waits', await evaluate(() => T.held && !running()));
  await page.click('[data-qgo]');
  await page.waitForFunction(() => chatNow().turns.at(-1).text === 'after that, quietly' && !running());
  check('sent when you say so', await evaluate(() => chatNow().turns.at(-1).text === 'after that, quietly'));
  noErrors(errors);
}

screenTest(main);
