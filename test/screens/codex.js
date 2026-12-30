import fs from 'fs';
import path from 'path';
import {
  check,
  chromium,
  noErrors,
  root,
  run,
  screenTest,
  shotPath,
  sleep,
  startServer,
  tempDir,
} from './lib.js';

const dir = tempDir('codex');
const B = path.join(dir, 'bin');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  CODEX_HOME: path.join(dir, 'codex'),
  PATH: `${B}:${process.env.PATH}`,
};

function fake(n) {
  fs.copyFileSync(path.join(root, 'test', 'fakes', `${n}.cjs`), `${B}/${n}`);
  fs.chmodSync(`${B}/${n}`, 0o755);
}

async function main() {
  let x;
  let q;
  let n;
  let r;
  fs.mkdirSync(B, { recursive: true });
  fs.mkdirSync(path.join(dir, 'codex'), { recursive: true });
  fake('claude');
  fake('codex');
  fs.cpSync(path.join(root, 'test', 'sample'), path.join(dir, 'shop'), { recursive: true });
  for (const a of [
    ['init', '-q'],
    ['add', '-A'],
    ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'start'],
  ]) {
    run(['git', '-C', path.join(dir, 'shop'), ...a], { check: true });
  }
  const { server, url } = await startServer([path.join(dir, 'shop')], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  context.on('page', (pg) => pg.on('pageerror', (e) => errors.push(String(e).slice(0, 200))));
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const evaluate = (s) => page.evaluate(s);
  const shot = (n, x = undefined) => (x || page).screenshot({ path: shotPath('codex', n) });

  async function until(f, ms = 9000) {
    for (const _ of [...Array(Math.floor(ms / 50)).keys()]) {
      const r = await f();
      if (r) {
        return r;
      }
      await sleep(50);
    }
    throw new Error('waited too long');
  }

  async function win(do_) {
    const x = context.waitForEvent('page');
    await do_();
    const q = await x;
    q.setDefaultTimeout(7000);
    await q.waitForFunction(() => typeof R != 'undefined' && R.on && !!prepNow());
    await q.waitForTimeout(400);
    return q;
  }

  try {
    await page.goto(url);
    await page.waitForSelector('#empty');
    await evaluate(() => useLayout({ dir: 'row', r: 0.55, a: 'chat', b: 'map' }));
    await page.waitForSelector('[data-engine]');
    check('starts with Claude, with a way to switch', (await page.innerText('[data-engine]')) === 'Claude v');
    await page.click('[data-engine]');
    await shot('menu');
    await page.click('#menu button:has-text("Codex")');
    await page.waitForTimeout(200);
    x = await page.innerText('body');
    check(
      'everything on screen says Codex now',
      x.includes('Codex writes or changes the plan') &&
        x.includes('Codex is idle') &&
        !x.replaceAll('PL0T', '').includes('Claude'),
    );
    await shot('codex0');
    await page.fill('[data-keep=chat]', 'show the count');
    await page.keyboard.press('Enter');
    await until(() => evaluate(() => T.chats[0]?.plan?.steps.length == 2 && !running()));
    check('Codex planned it', (await page.innerText('.cl b')) === 'Codex');
    await shot('codex1');
    await page.click('.askbox .opt >> nth=0');
    await until(() => evaluate(() => T.chats[0].turns.length == 2 && !running()));
    check('its questions can be answered', true);
    await evaluate(() => setMode('code'));
    await page.fill('[data-keep=chat]', 'blocked thing');
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-allow]');
    await page.waitForTimeout(150);
    x = await page.innerText('.turn:last-child');
    check(
      'it says what needs the internet',
      x.includes('sandbox has none') &&
        x.includes('npm install left-pad') &&
        x.includes('Allow internet for one message'),
    );
    await shot('codex2');
    await page.click('[data-allow]');
    await until(() => evaluate(() => !running() && T.chats[0].turns.length == 4));
    check('allowed once', (await evaluate(() => T.chats[0].turns.at(-1).denied.length)) === 0);
    await page.click('[data-engine]');
    await page.click('#menu button:has-text("Claude")');
    await page.waitForTimeout(200);
    await evaluate(() => setMode('plan'));
    await page.fill('[data-keep=chat]', 'and prices?');
    await page.keyboard.press('Enter');
    await until(() => evaluate(() => T.chats[0].turns.at(-1).engine == 'claude' && !running()));
    check(
      'one chat, both names',
      (await page.evaluate(() =>
        [...document.querySelectorAll('.cl b')].map((x) => x.textContent).join(),
      )) === 'Codex,Codex,Codex,Codex,Claude',
    );
    await shot('both');
    await evaluate(() => openSettings('agent'));
    await page.selectOption('[data-agent=engine]', 'codex');
    await page.waitForTimeout(200);
    await page.selectOption('[data-model]', '?');
    await page.fill('[data-agent=cxModel]', 'gpt-x');
    await page.keyboard.press('Tab');
    await shot('set_agent');
    check(
      'settings follow',
      (await evaluate(() => store.get('agent').cxModel)) === 'gpt-x' &&
        (await page.innerText('#settings')).includes('sandbox'),
    );
    await page.click('[data-sec=accounts]');
    await page.waitForSelector('[data-signin=codex]');
    await shot('set_acc');
    check('Codex is under Accounts', (await page.innerText('#settings')).includes('ChatGPT'));
    await page.click('[data-signin=codex]');
    await page.waitForSelector('#settings a[href*="auth.openai.com"]');
    check('sign-in is on its own page', true);
    await page.waitForTimeout(900);
    await page.keyboard.press('Escape');
    await evaluate(() => setLang('ko'));
    await page.waitForTimeout(200);
    x = await page.innerText('body');
    check('Korean too', x.includes('Codex가 계획을 쓰거나'));
    await shot('ko');
    await evaluate(() => setLang('en'));
    await page.evaluate(() => void allProjects());
    await page.waitForSelector('[data-hprepnew]');
    await page.click('[data-hprepnew]');
    await page.keyboard.type('Space game');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.pnew textarea');
    check('the blank box says who answers', (await page.locator('.pnew [data-engine]').count()) === 1);
    await page.keyboard.type('make a plan');
    await page.keyboard.press('Enter');
    await until(() => evaluate(() => planNow()?.log.length == 1 && !prepNow().turns.at(-1).running));
    await evaluate(() => {
      R.tab = 'log';
      return drawPrep();
    });
    check('Prep with Codex, also in the history', (await page.innerText('#prepPlan')).includes('Codex'));
    await evaluate(() => {
      R.tab = 'plan';
      return drawPrep();
    });
    await shot('prep1');
    await evaluate(() => prepAsk('', planNow().id)); // a line that knows the plan
    await page.waitForTimeout(200);
    await page.keyboard.type('half a thought');
    await shot('prep2');
    q = await win(() => page.click('.ptools [data-r=popout]'));
    await q.waitForSelector('.pnew textarea');
    check(
      'the questions in their own window, with what you were typing',
      (await q.inputValue('.pnew textarea')) === 'half a thought' &&
        (await page.isHidden('#prepSpace')) &&
        !(await q.isVisible('#prepPlan')) &&
        !(await q.isVisible('#bar')),
    );
    await shot('prep_win', q);
    await shot('prep_main');
    await q.fill('.pnew textarea', 'add a step');
    await q.press('.pnew textarea', 'Enter');
    await until(() => evaluate(() => planNow()?.log.length == 2));
    await q.waitForFunction(() => document.querySelectorAll('[data-r=see]').length == 2);
    await q.click('[data-r=see] >> nth=1');
    await until(() => evaluate(() => R.tab == 'log' && R.v == 2));
    check('what it changes shows in the main window', true);
    await page.click('[data-rtab=plan]');
    await page.click('.gstep .gline >> nth=0');
    await page.click('[data-r=about]');
    await until(() =>
      q.evaluate(() => document.querySelector('.pnew textarea')?.value.includes('Choose where')),
    );
    check('asking about a step goes to that window', true);
    n = context.pages().length;
    await page.click('[data-r=showspace]');
    await page.waitForTimeout(200);
    check('not a second copy', context.pages().length === n);
    await q.fill('.pnew textarea', 'do not lose me');
    await q.close();
    await until(() => page.isVisible('.pnew textarea'));
    check(
      'closing it brings everything back',
      (await page.inputValue('.pnew textarea')) === 'do not lose me',
    );
    r = await win(() => page.click('#prepPlan [data-r=popout]'));
    check(
      'the plan too',
      (await r.isVisible('#prepPlan')) &&
        !(await r.isVisible('#prepSpace')) &&
        !(await page.isVisible('#prepPlan')) &&
        (await page.isVisible('[data-r=showplan]')) &&
        (await page.locator('.ptools [data-r=popout]').count()) === 0,
    );
    await shot('plan_win', r);
    await shot('prep_main2');
    await page.reload();
    await page.waitForSelector('.pnew textarea');
    await page.waitForTimeout(900);
    check(
      'main window starts over: the other closes, nothing typed is lost',
      context.pages().length === 1 && (await page.inputValue('.pnew textarea')) === 'do not lose me',
    );
    await evaluate(() => R.plane.pane.focus());
    q = await win(() => page.keyboard.press('Alt+KeyW'));
    check('Alt W', true);
    await evaluate(() => setLang('ko'));
    await until(() => q.evaluate(() => lang == 'ko'));
    await q.setViewportSize({ width: 420, height: 700 });
    await q.waitForTimeout(200);
    check('narrow, Korean', await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot('prep_ko', q);
    await evaluate(() => setLang('en'));
    await page.evaluate(() => void allProjects());
    await page.waitForSelector('[data-hprepnew]');
    await until(() => context.pages().length === 1);
    check('leaving Prep closes its windows', true);
    await evaluate(() => {
      setInstalled({ claude: false, codex: true });
      window.PREFS.agent = null;
      return findEngine();
    });
    check('only Codex installed: Codex, without choosing', (await evaluate(() => ENGINE)) === 'codex');
    await evaluate(() => {
      setInstalled({ claude: true, codex: false });
      return findEngine();
    });
    check(
      'only Claude installed: no switch to look at',
      (await evaluate(() => ENGINE)) === 'claude' && (await evaluate(() => engineBtn())) === '',
    );
  } catch (e) {
    await page.screenshot({ path: shotPath('codex', 'stop') });
    throw e;
  }
  noErrors(errors);
  await browser.close();
  server.kill();
}

screenTest(main);
