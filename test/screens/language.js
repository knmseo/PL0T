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

const dir = tempDir('language');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
};

async function main() {
  let q;
  fake('claude', path.join(dir, 'bin'));
  const project = path.join(dir, 'shop');
  fs.cpSync(path.join(root, 'test', 'sample'), project, { recursive: true });
  const { server, url } = await startServer([], env, dir);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const wait = (n = 250) => page.waitForTimeout(n);
  const home = (q = undefined) => (q || page).isVisible('#home');

  async function lang(q, l) {
    await q.click('#bSet');
    if (await q.locator('#settings [data-sec=general]').count())
      await q.click('#settings [data-sec=general]');
    await q.selectOption('#settings [data-lang2]', l);
  }

  try {
    await page.goto(url);
    await page.waitForSelector('#home [data-hprepnew]');
    await lang(page, 'ko');
    await page.keyboard.press('Escape');
    await wait();
    check(
      'main page: language changes, page stays',
      (await home()) && (await page.innerText('#home')).includes('준비'),
    );
    await lang(page, 'en');
    await page.keyboard.press('Escape');
    await wait();
    await page.click('[data-hprepnew]');
    await page.waitForSelector('.sure');
    await page.keyboard.type('LineTracer');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#prep .pnew textarea');
    await page.keyboard.type('I want to make a 3D racing game');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('1. the camera is fixed, take long');
    await evaluate(() => {
      window.TT = [];
      return new MutationObserver(() => TT.push(document.querySelector('[data-rchat]')?.textContent)).observe(
        document.querySelector('#prep'),
        { subtree: true, childList: true, characterData: true },
      );
    });
    await page.keyboard.press('Enter');
    await wait(300);
    check('chat name stays on one line', !(await evaluate(() => TT)).some((x) => (x || '').includes('\n')));
    console.log(await evaluate(() => [...new Set(TT)]));
    await lang(page, 'ko');
    check('Prep, with Settings open: no main page', !(await home()));
    await page.click('#settings [data-closeset]');
    await wait();
    await page.screenshot({ path: shotPath('language', 'last') });
    check(
      'after closing it: no main page',
      !(await home()) && !(await evaluate(() => document.body.classList.contains('nohome'))),
    );
    check(
      'Prep is in Korean',
      (await page.innerText('#prepPlan')).includes('계획') &&
        (await page.innerText('#bSet')).includes('설정'),
    );
    check('the keys go to the space again', await evaluate(() => document.activeElement.matches('.pview')));
    await page.keyboard.press('KeyN');
    await wait();
    check(
      'Prep fills the screen',
      await evaluate(
        () => Math.abs(document.querySelector('#prep').getBoundingClientRect().bottom - innerHeight) < 4,
      ),
    );
    await page.keyboard.type('half a message');
    await page.click('#bSet');
    await page.keyboard.press('Escape');
    await wait();
    check(
      'closing with Esc too',
      !(await home()) && (await evaluate(() => document.activeElement.value)) === 'half a message',
    );
    await page.keyboard.press('Control+,');
    await page.keyboard.press('Control+,');
    await wait();
    check('and with the shortcut', !(await home()));
    await page.click('#bSet');
    await page.mouse.click(5, 450);
    await wait();
    check('and by clicking beside it', !(await home()));
    await evaluate(() => drawHome());
    check('something late can’t bring it up', !(await home()));
    check(
      'nothing scrolls below',
      await evaluate(() => document.documentElement.scrollHeight <= innerHeight),
    );
    await page.waitForFunction(() => !document.querySelector('.doing'));
    const pp = context.waitForEvent('page');
    await evaluate(() => popPrep('plan'));
    q = await pp;
    q.on('pageerror', (e) => errors.push(`win ${String(e)}`));
    await q.waitForSelector('#prepPlan');
    await q.waitForTimeout(500);
    if (await q.isVisible('#bSet')) {
      await lang(q, 'en');
      await q.keyboard.press('Escape');
      await q.waitForTimeout(300);
    } else {
      await q.evaluate(() => {
        openSettings();
        return closeSettings();
      });
    }
    check('a Prep window of its own', !(await home(q)));
    await q.close();
    await wait(1000);
    await evaluate(`void openProject(${JSON.stringify(project)})`);
    await page.waitForFunction(() => typeof P != 'undefined' && P);
    await wait(400);
    await lang(page, 'ko');
    await page.keyboard.press('Escape');
    await wait();
    check('Dev, before panels are open', !(await home()));
    await evaluate(() => useLayout('chat'));
    await wait();
    await lang(page, 'en');
    await page.keyboard.press('Escape');
    await wait();
    check('Dev, with panels', !(await home()));
  } finally {
    await page.screenshot({ path: shotPath('language', 'last') });
    noErrors(errors);
    check('no errors', errors.length === 0);
    await browser.close();
    server.kill('SIGKILL');
  }
}

screenTest(main);
