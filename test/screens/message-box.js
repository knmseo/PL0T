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
  sleep,
  startServer,
  tempDir,
} = require('./lib.js');

const dir = tempDir('message-box');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
};

async function main() {
  let idle;
  let cd;
  let box;
  fake('claude', path.join(dir, 'bin'));
  const project = path.join(dir, 'shop');
  fs.cpSync(path.join(root, 'test', 'sample'), project, { recursive: true });
  const { server, url } = await startServer([], env, dir);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const wait = (n = 250) => page.waitForTimeout(n);
  const mode = { d: 0, fail: false };

  async function slow(r) {
    if (mode.fail) {
      return await r.abort();
    }
    if (mode.d < 0) {
      await sleep(-mode.d);
      return await r.continue();
    }
    const a = await r.fetch();
    await sleep(mode.d);
    await r.fulfill({ response: a });
  }

  await context.route(/\/api\/do\/(say|prep|reply)/, slow);

  async function round(name, box, idle) {
    const val = () => evaluate((s) => document.querySelector(s).value, box);
    for (const d of [0, 350, -350]) {
      mode.d = d;
      await page.click(box);
      await page.keyboard.type(`message ${d}, take long`);
      await page.keyboard.press('Enter');
      await wait(60);
      check(`${name} ${d}: empty at once`, (await val()) === '');
      await page.keyboard.type('next thought');
      await wait(700);
      check(`${name} ${d}: what you type next stays`, (await val()) === 'next thought');
      await page.waitForFunction(idle);
      await wait(150);
      check(`${name} ${d}: and after the answer`, (await val()) === 'next thought');
      await page.fill(box, '');
    }
    mode.d = 0;
    mode.fail = true;
    await page.click(box);
    await page.keyboard.type('not lost');
    await page.keyboard.press('Enter');
    await wait(400);
    check(
      `${name}: comes back when it can’t be sent`,
      (await val()) === 'not lost' && (await evaluate(() => document.activeElement.value)) === 'not lost',
    );
    mode.fail = false;
    await page.keyboard.press('Enter');
    await wait(300);
    check(`${name}: and sends the second time`, (await val()) === '');
    await page.waitForFunction(idle);
    const cd = await context.newCDPSession(page);
    await page.click(box);
    await cd.send('Input.imeSetComposition', { text: '안녕', selectionStart: 2, selectionEnd: 2 });
    await page.keyboard.press('Enter');
    await wait(80);
    const mid = await val();
    await cd.send('Input.insertText', { text: '안녕' });
    await page.keyboard.press('Enter');
    await wait(300);
    check(`${name}: Korean typing, too`, (await val()) === '');
    console.log('   while composing:', JSON.stringify(mid));
    await page.waitForFunction(idle);
    await wait(100);
  }

  try {
    await page.goto(url);
    await page.waitForSelector('[data-hprepnew]');
    await page.click('[data-hprepnew]');
    await page.waitForSelector('.sure');
    await page.keyboard.type('Line');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.pnew textarea');
    idle = () =>
      page.waitForFunction(() => !prepNow().turns.some((t) => t.running) && !R.blanks.some((b) => b.sent));
    for (const d of [0, 350, -350]) {
      mode.d = d;
      if (d) {
        await page.keyboard.press('KeyN');
        await wait(150);
      }
      await page.keyboard.type(`message ${d}, take long`);
      await page.keyboard.press('Enter');
      await wait(60);
      check(
        `Prep ${d}: shows as asked at once`,
        (await page.locator('.pnew').count()) === 0 &&
          (await page.innerText('.pb.q:last-of-type, #prepSpace .pall')).includes(`message ${d}`),
      );
      await page.mouse.click(1250, 120);
      await wait(250);
      await page.keyboard.type('next thought');
      await wait(700);
      check(
        `Prep ${d}: what you type next stays`,
        (await evaluate(() => document.activeElement.value)) === 'next thought' &&
          (await page.locator('.pnew').count()) === 1,
      );
      await idle();
      await wait(200);
      check(
        `Prep ${d}: and after the answer`,
        await evaluate(() => R.blanks.length == 1 && T.draft['prep:' + R.blanks[0].id] == 'next thought'),
      );
      await evaluate(() => dropBlank(R.blanks[0]));
      await wait(100);
    }
    mode.d = 0;
    mode.fail = true;
    await page.keyboard.press('KeyN');
    await wait(150);
    await page.keyboard.type('not lost');
    await page.keyboard.press('Enter');
    await wait(400);
    check('Prep: comes back when it can’t be sent', (await page.inputValue('.pnew textarea')) === 'not lost');
    mode.fail = false;
    await page.click('.pnew textarea');
    await page.keyboard.press('Enter');
    await wait(300);
    check('Prep: and sends the second time', (await page.locator('.pnew').count()) === 0);
    await idle();
    await page.keyboard.press('KeyN');
    await wait(150);
    cd = await context.newCDPSession(page);
    await cd.send('Input.imeSetComposition', { text: '안녕', selectionStart: 2, selectionEnd: 2 });
    await page.keyboard.press('Enter');
    await wait(80);
    await cd.send('Input.insertText', { text: '안녕' });
    await page.keyboard.press('Enter');
    await wait(300);
    await idle();
    const x = await evaluate(() =>
      prepNow()
        .turns.map((t) => t.text)
        .join('|'),
    );
    check(
      'every message went once',
      x === 'message 0, take long|message 350, take long|message -350, take long|not lost|안녕',
    );
    console.log(x);
    await evaluate(`void openProject(${JSON.stringify(project)})`);
    await page.waitForFunction(() => typeof P != 'undefined' && P);
    await wait(400);
    await evaluate(() => {
      useLayout({ dir: 'row', r: 0.5, a: 'chat', b: 'ask' });
      return setMode('plan');
    });
    await wait(300);
    await round('Dev', '.pane[data-pane=chat] .t4 textarea', '!running()');
    await evaluate(() => askAbout?.(null));
    await wait(200);
    await page.fill('[data-keep=title]', 'Why?');
    await page.fill('[data-keep=body]', 'tell me');
    await page.press('[data-keep=body]', 'Enter');
    await wait(300);
    await page.waitForFunction(() => T.posts.length && !T.posts[0].comments.some((x) => x.running));
    await wait(200);
    const k = await evaluate(
      () => document.querySelector('.pane[data-pane=ask] textarea[data-keep^="reply:"]')?.dataset.keep,
    );
    console.log(k);
    if (k) {
      box = `[data-keep="${k}"]`;
      mode.d = 350;
      await page.fill(box, 'and this?');
      await page.press(box, 'Enter');
      await wait(60);
      check(
        'Inquiry reply: empty at once',
        (await evaluate((s) => document.querySelector(s)?.value || '', box)) === '',
      );
      await wait(700);
      check('and stays empty', (await evaluate((s) => document.querySelector(s)?.value || '', box)) === '');
    }
  } finally {
    await page.screenshot({ path: shotPath('message-box', 'last') });
    noErrors(errors);
    check('no errors', errors.length === 0);
    await browser.close();
    server.kill('SIGKILL');
  }
}

screenTest(main);
