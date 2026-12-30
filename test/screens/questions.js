'use strict';

const fs = require('fs');
const path = require('path');
const {
  check,
  chromium,
  fake,
  noErrors,
  root,
  screenTest,
  shotPath,
  startServer,
  tempDir,
} = require('./lib.js');

const dir = tempDir('questions');

async function main() {
  fs.cpSync(path.join(root, 'test', 'sample'), path.join(dir, 'shop'), { recursive: true });
  fake('claude', path.join(dir, 'bin'));
  const env = {
    ...process.env,
    PL0T_HOME: path.join(dir, 'home'),
    PATH: `${path.join(dir, 'bin')}:${process.env.PATH}`,
  };
  const { url } = await startServer([path.join(dir, 'shop')], env);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.addInitScript(() =>
    addEventListener('DOMContentLoaded', () => {
      T.steps = true;
    }),
  );
  const e = [];
  page.on('pageerror', (x) => e.push(String(x)));
  page.setDefaultTimeout(8000);
  const evaluate = (code, arg) => page.evaluate(code, arg);
  await page.goto(url);
  await page.waitForSelector('[data-add=map]');
  await evaluate(() => useLayout({ dir: 'row', r: 0.45, a: 'map', b: 'chat' }));

  async function ask() {
    if (await page.locator('[data-newchat]').count()) await page.click('[data-newchat]');
    await page.click('[data-mode=plan]');
    await page.fill('[data-keep=chat]', 'several questions');
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-answers]');
    await page.waitForTimeout(200);
  }

  const last = () => evaluate(() => chatNow().turns.at(-1).text);
  const n = () => evaluate(() => chatNow().turns.length);
  await ask();
  check(
    'three questions, nothing to send yet',
    (await page.locator('.ask1').count()) === 3 && (await page.isDisabled('[data-answers]')),
  );
  await page.click('.opt:has-text("Blue")');
  await page.waitForTimeout(200);
  check(
    'answering one stays on the page',
    (await n()) === 1 && (await page.innerText('[data-count]')) === '1 / 3',
  );
  await page.click('.opt:has-text("Red")');
  check(
    'changing your mind swaps it',
    (await evaluate(() =>
      [...document.querySelectorAll('.opt[aria-pressed=true]')].map((x) => x.innerText).join(),
    )) === '1 Red',
  );
  await page.click('.opt:has-text("Large")');
  await page.fill('.own >> nth=1', 'but not huge');
  await page.fill('.own >> nth=2', 'Plotty');
  check(
    'all answered: the button lights up',
    (await page.innerText('[data-count]')) === '3 / 3' &&
      (await page.getAttribute('[data-answers]', 'class')).includes('main'),
  );
  await page.screenshot({ path: shotPath('questions', 'last') });
  await evaluate(() => drawTalk());
  check(
    'a redraw keeps picks and text',
    (await page.inputValue('.own >> nth=2')) === 'Plotty' &&
      (await page.locator('.opt[aria-pressed=true]').count()) === 2,
  );
  await page.click('[data-answers]');
  await page.waitForFunction(() => chatNow().turns.length == 2);
  check(
    'sent together',
    (await last()) ===
      `1. Which colour?
Red

2. Which size?
Large
but not huge

3. What is it called?
Plotty`,
  );
  await page.waitForSelector('#line li');
  check(
    'nothing left behind',
    (await evaluate(
      () => JSON.stringify(T.picks) + Object.keys(T.draft).filter((k) => k.startsWith('answer')).length,
    )) === '{}0',
  );
  await page.waitForTimeout(200);
  await page.click('.opt:has-text("In the header")');
  await page.waitForFunction(() => chatNow().turns.length == 3);
  check(
    'a single question still sends on one click',
    (await last()) === 'Where should the count go?\nIn the header',
  );
  await page.waitForTimeout(1500);
  await ask();
  await page.click('.opt:has-text("Small")');
  await page.fill('[data-keep=chat]', 'Keep it simple');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => chatNow().turns.length == 2);
  const x = await last();
  check(
    'sending from the box below takes the answers along',
    x.startsWith('1. Which colour?\nNo answer.') && x.includes('Small') && x.endsWith('Keep it simple'),
  );
  await page.waitForTimeout(1500);
  await ask();
  await page.click('.opt:has-text("Small")');
  await page.fill('.own >> nth=0', 'green');
  await page.focus('.own >> nth=0');
  await page.keyboard.press('Enter');
  check(
    'Enter goes to the next open question',
    (await evaluate(() => document.activeElement.dataset.keep.endsWith(':2'))) && (await n()) === 1,
  );
  await page.keyboard.type('Ada');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => chatNow().turns.length == 2);
  check('Enter on the last one sends', (await last()).endsWith('Ada'));
  noErrors(e);
  await browser.close();
}

screenTest(main);
