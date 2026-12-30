'use strict';

const fs = require('fs');
const path = require('path');
const {
  check,
  chromium,
  fake,
  noErrors,
  root,
  run,
  screenTest,
  shotPath,
  startServer,
  tempDir,
} = require('./lib.js');

const dir = tempDir('plan-files');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
};

async function main() {
  let f;
  fake('claude', path.join(dir, 'bin'));
  const project = path.join(dir, 'shop');
  fs.cpSync(path.join(root, 'test', 'sample'), project, { recursive: true });
  const git = (...a) => run(['git', '-C', project, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]).stdout;
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'start');
  const { server, url } = await startServer([project], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' ? errors.push(m.text()) : undefined));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const shot = (n) => page.screenshot({ path: shotPath('plan-files', n) });
  const txt = (s) => page.innerText(s);
  const idle = () => page.waitForFunction(() => T.chats.length && !document.querySelector('.doing'));
  const planFile = () =>
    fs
      .readdirSync(path.join(project, '.pl0t', 'plans'))
      .filter((name) => name.endsWith('.md'))
      .map((name) => path.join(project, '.pl0t', 'plans', name));
  try {
    await page.goto(url);
    await page.waitForFunction(() => typeof P != 'undefined' && P);
    await evaluate(() => useLayout({ dir: 'row', r: 0.4, a: 'map', b: 'chat' }));
    await evaluate(() => setMode('plan'));
    await page.waitForTimeout(200);
    await page.fill('.t4 textarea', 'show the cart count');
    await page.keyboard.press('Enter');
    await idle();
    await page.waitForTimeout(400);
    check('one plan file', planFile().length === 1);
    check('the answer lists steps with how many actions', (await txt('.turn')).includes('3 actions'));
    check('the text shows no raw lines', !(await txt('.turn')).includes('pl0t 1'));
    await page.click('#line [data-i="1"]');
    await page.waitForTimeout(150);
    await shot('dev');
    let x = await txt('.acts1');
    console.log(x);
    check(
      'each action with role and why',
      x.includes('New function') && x.includes('page.js is long already'),
    );
    check('no problems found', (await page.locator('#line .warn').count()) === 0);
    check(
      'map leaves the plans out',
      !(await evaluate(() => [...files.keys()].some((f) => f.startsWith('.pl0t')))),
    );
    fs.appendFileSync(planFile()[0], 'step s9 | From a teammate\nedit a9 nowhere.js | does it |\n');
    await page.waitForFunction(() => chatNow().plan.steps.length == 3);
    await page.waitForTimeout(200);
    check(
      'an edit outside shows up',
      '3. From a teammate' === (await page.getAttribute('#line [data-i="2"]', 'data-tip')),
    );
    check('its problems are marked', (await page.locator('#line li .warn').count()) === 1);
    await page.click('#line [data-i="2"]');
    await page.waitForTimeout(150);
    x = await txt('#stepbox');
    check('and said in words', x.includes('doesn’t exist: nowhere.js') && x.includes('No reason given'));
    await shot('flags');
    await page.keyboard.press('Escape');
    await page.fill('.t4 textarea', 'change it');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => T.chats[0].turns.length == 2);
    await idle();
    await page.waitForTimeout(300);
    x = await txt('.turn >> nth=-1');
    console.log(x);
    check(
      'the change is shown',
      x.toUpperCase().includes('CHANGED IN THE PLAN') && x.includes('Style the count'),
    );
    await shot('change');
    fs.writeFileSync(
      path.join(project, '.pl0t', 'plans', 'other-1234.md'),
      'pl0t 1 | A plan from a teammate\nstep s1 | Hello\n',
    );
    await page.waitForFunction(() => T.chats.length == 2);
    check(
      'a teammate’s plan doesn’t take over the screen',
      (await evaluate(() => chatNow().plan.goal)).includes('Show how many'),
    );
    await page.click('[data-allchats] >> nth=0');
    await page.waitForTimeout(200);
    check('it is in the list', (await txt('#menu')).includes('A plan from a teammate'));
    await shot('list');
    await page.keyboard.press('Escape');
    let keep = fs.readFileSync(planFile()[0], 'utf8');
    f = planFile().filter((x) => x.includes('show-how'))[0];
    keep = fs.readFileSync(f, 'utf8');
    fs.writeFileSync(
      f,
      `<<<<<<< HEAD
${keep}=======
x
>>>>>>> b
`,
    );
    await page.waitForFunction(() => chatNow().trouble == 'conflict');
    await page.waitForTimeout(200);
    check('a conflict is explained', (await txt('.t4')).includes('git conflict'));
    await shot('conflict');
    fs.writeFileSync(f, keep);
    await page.waitForFunction(() => !chatNow().trouble);
    await evaluate(() => setMode('code'));
    await page.waitForTimeout(100);
    await page.click('.todo [data-run]');
    await page.waitForFunction(() => chatNow().plan.steps[0].done);
    await idle();
    check('building ticks the file', fs.readFileSync(f, 'utf8').includes('step s1 done'));
    check(
      'the plan isn’t among the changed files',
      !(await evaluate(() => JSON.stringify(chatNow().turns.at(-1).files))).includes('.pl0t'),
    );
    check('git sees the plans', git('status', '--porcelain').includes('.pl0t/'));
    (await evaluate(() => typeof setLang == 'function'))
      ? await evaluate(() => setLang?.('ko'))
      : await evaluate(() =>
          (() => {
            lang = 'ko';
            resetTalk();
            drawAll();
          })(),
        );
    await page.click('#line [data-i="1"]');
    await page.waitForTimeout(300);
    await shot('ko');
    check('Korean', (await txt('#stepbox')).includes('이유:'));
  } finally {
    await shot('end');
    noErrors(errors);
    check('no errors', errors.length === 0);
    await browser.close();
    server.kill('SIGKILL');
  }
}

screenTest(main);
