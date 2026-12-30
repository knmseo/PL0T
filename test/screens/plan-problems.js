'use strict';

const fs = require('fs');
const path = require('path');
const {
  check,
  chromium,
  fake,
  noErrors,
  root,
  same,
  screenTest,
  shotPath,
  startServer,
  tempDir,
} = require('./lib.js');

const dir = tempDir('plan-problems');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
  FAKE_LOG: path.join(dir, 'log'),
};

async function main() {
  let n;
  let f;
  fs.writeFileSync(path.join(dir, 'log'), '');
  fake('claude', path.join(dir, 'bin'));
  const project = path.join(dir, 'shop');
  fs.cpSync(path.join(root, 'test', 'sample'), project, { recursive: true });
  fs.mkdirSync(path.join(project, '.pl0t', 'plans'), { recursive: true });
  fs.copyFileSync(
    path.join(root, 'test', 'fixtures', 'plan-with-problems.md'),
    path.join(project, '.pl0t', 'plans', 'ship-1a2b.md'),
  );
  fs.mkdirSync(path.join(dir, 'home', 'prep-plans'), { recursive: true });
  fs.copyFileSync(
    path.join(root, 'test', 'fixtures', 'plan-with-problems.md'),
    path.join(dir, 'home', 'prep-plans', 'ship.md'),
  );
  const { server, url } = await startServer([project], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1300, height: 860 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const wait = (n = 200) => page.waitForTimeout(n);
  const shot = (n) => page.screenshot({ path: shotPath('plan-problems', n) });
  const D = '.pane[data-pane=blueprint] ';
  try {
    await page.goto(url);
    await page.waitForFunction(() => typeof P != 'undefined' && P);
    await evaluate(() => {
      pickChat(T.chats[0].id);
      return useLayout({ dir: 'row', r: 0.66, a: 'blueprint', b: 'chat' });
    });
    await wait(400);
    const v0 = await evaluate(() => JSON.stringify(BP.one.view));
    await page.click(`${D}[data-bp=bad]`);
    await wait();
    let x = await page.innerText(`${D}.bpfoot`);
    console.log(x);
    n = await page.locator(`${D}.bplist li`).count();
    check(
      'a list, by step, one row each',
      same(n, await evaluate(() => BP.one.s.flags.length)) &&
        x.includes('1. Draw the ship') &&
        x.includes('2. Move it'),
    );
    check('each says what to do', x.includes('Say why the plan needs it.'));
    check('the drawing didn’t jump', same(await evaluate(() => JSON.stringify(BP.one.view)), v0));
    await shot('list');
    await page.click(`${D}[data-bpbad=a5] >> nth=0`);
    await wait();
    check(
      'picking one shows its block, list stays',
      (await evaluate(() => BP.one.sel.id)) === 'a5' &&
        same(await page.locator(`${D}.bplist li`).count(), n) &&
        (await page.locator(`${D}.bplist .on`).count()) >= 1,
    );
    const r = await page.locator(`${D}.bn[data-b=a5]`).boundingBox();
    f = await page.locator(`${D}.bptools`).boundingBox();
    check('and it is in sight', r.y + 20 < f.y);
    await shot('picked');
    await page.click(`${D}[data-bpmend=a3]`);
    await wait();
    check(
      'Edit goes to the field that is missing',
      (await evaluate(() => document.activeElement.name)) === 'why',
    );
    await page.keyboard.type('it looks fast');
    await page.keyboard.press('Enter');
    await wait(400);
    const m = await page.locator(`${D}.bplist li`).count();
    check('back to a shorter list', m === n - 1);
    await page.click(`${D}[data-bpmend=a4] >> nth=0`);
    await page.keyboard.press('Escape');
    await wait();
    check('Esc goes back to the list too', same(await page.locator(`${D}.bplist li`).count(), m));
    await page.click(`${D}[data-bpmend=a5][data-code=nomaker]`);
    await wait();
    check(
      'what gives nothing is edited where it is made',
      (await evaluate(() => BP.one.sel.id)) === 'a3' &&
        (await evaluate(() => document.activeElement.name)) === 'aim',
    );
    await page.keyboard.press('Escape');
    await wait();
    check('wires have no Edit', (await page.locator(`${D}[data-code=loop]`).count()) === 0);
    await page.click(`${D}[data-bp=mend]`);
    await page.waitForFunction(() => chatNow().turns.length == 1 && !running());
    await wait(300);
    const q = await evaluate(() => chatNow().turns[0].text);
    console.log(q);
    check(
      'Claude is asked, in words',
      q.includes('Fix these problems in the plan:\n- a') && q.includes('has no role'),
    );
    check('not told twice', !fs.readFileSync(path.join(dir, 'log'), 'utf8').includes('check found'));
    await page.keyboard.press('Escape');
    check('Esc closes it', !(await page.isVisible(`${D}.bplist`)));
    await page.click(`${D}[data-bp=key]`);
    await wait();
    await shot('key');
    check('what the lines mean', (await page.locator('.bpkey dd').count()) === 6);
    await page.click(`${D}[data-bp=key]`);
    check('and again closes it', !(await page.isVisible('.bpkey')));
    await page.click(`${D}.bn[data-b=a2] .bt`);
    await wait();
    x = await page.innerText(`${D}.bpfoot`);
    check(
      'details say what comes next and what is unused',
      x.includes('nothing uses it yet') && x.includes('glow(mesh)'),
    );
    check(
      'gives, in the block',
      (await page.innerText(`${D}.bn[data-b=a2]`)).replaceAll('\n', ' ').includes('gives Mesh'),
    );
    await page.hover(`${D}.bn[data-b=a2] .bpin.d`);
    await wait(100);
    await shot('pin');
    await page.evaluate(() => setLang('ko'));
    await page.click(`${D}[data-bp=key]`);
    await wait();
    await shot('ko');
    await evaluate(() => setLang('en'));
    await evaluate(() =>
      (() => {
        const x = R.preps[0];
        openPrep(x.id);
        R.tab = 'blue';
        drawPrep();
      })(),
    );
    await wait(500);
    await page.click('#prepPlan [data-bp=bad]');
    await wait();
    const k = await page.locator('#prepPlan .bplist li').count();
    check('Prep too, without the file checks', 0 < k && k < n);
    await shot('prep');
    await page.click('#prepPlan [data-bp=mend]');
    await wait(300);
    check(
      'asks in the chat there',
      (await evaluate(() => prepNow().turns[0].text)).includes('Fix these problems'),
    );
    await page.waitForFunction(() => !prepNow().turns[0].running);
  } finally {
    await shot('end');
    noErrors(errors);
    check('no errors', errors.length === 0);
    await browser.close();
    server.kill('SIGKILL');
  }
}

screenTest(main);
