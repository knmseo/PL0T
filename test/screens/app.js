/* Preview for an app with its own window: the real thing is built and run, and takes new code while it runs. */
import fs from 'fs';
import path from 'path';
import { check, chromium, fake, noErrors, root, screenTest, shotPath, startServer, tempDir } from './lib.js';

const dir = tempDir('app');
const game = path.join(dir, 'counter');

async function main() {
  fake('claude', path.join(dir, 'bin'));
  fs.cpSync(path.join(root, 'test', 'sample-app'), game, { recursive: true });
  fs.copyFileSync(path.join(root, 'core', 'preview', 'hot', 'pl0t_hot.h'), path.join(game, 'pl0t_hot.h'));
  const env = {
    ...process.env,
    PL0T_HOME: path.join(dir, 'home'),
    HOME: dir,
    PATH: `${dir}/bin:${process.env.PATH}`,
  };
  const { url } = await startServer([game], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(40_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.stack)));
  await page.goto(url);
  await page.waitForFunction(() => typeof P !== 'undefined' && !!P);
  await page.evaluate(() => {
    showPane('chat');
    showPane('preview');
  });
  const pane = '.pane[data-pane=preview]';
  const text = () => page.innerText(pane);
  const has = (words) =>
    page.waitForFunction(([p, x]) => document.querySelector(p).innerText.includes(x), [pane, words]);
  const shot = (name) => page.screenshot({ path: shotPath('app', name) });
  const change = (from, to) => {
    const file = path.join(game, 'code.cpp');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(from, to));
  };

  await has('Build and run');
  check('a CMake project can be built and run', (await text()).includes('cmake --build build'));
  await shot('ready');
  await page.click('[data-pv=appstart]');
  await has('Hot reload is on');
  check('it runs, and takes new code', (await text()).includes('Running counter'));
  change('one %d', 'two %d');
  await has('New code is in, without closing it');
  await has('two ');
  check('saving a file puts the new code in', true);
  await shot('swapped');

  change('s->frames++;', 's->frames++; nonsense;');
  await has('The app goes on with the code from before');
  await shot('broken');
  const where = page.locator(`${pane} [data-pv=apperr]`).first();
  check('an error says where it is', (await where.innerText()) === 'code.cpp:5');
  await page.click('[data-pv=appfix]');
  check(
    'Claude can be asked to fix it',
    (await page.inputValue('[data-keep=chat]')).includes('code.cpp:5: '),
  );
  await where.click();
  await page.waitForFunction(() => S.pick === 'code.cpp');
  check('and a click opens that file', true);
  await page.evaluate(() => setLang('ko'));
  await has('핫 리로드 켜짐');
  await shot('korean');
  await page.evaluate(() => setLang('en'));
  change(' nonsense;', '');
  await page.waitForFunction((p) => !document.querySelector(p).innerText.includes('The app goes on'), pane);
  check('the error goes when it is fixed', true);

  await page.uncheck('[data-pvsave]');
  change('two %d', 'three %d');
  await page.waitForTimeout(2500);
  check('without the tick a save builds nothing', !(await text()).includes('three '));
  await page.click('[data-pv=appstop]');
  await has('Build and run');
  check('Stop ends it', !(await text()).includes('Running'));

  await page.evaluate(() => (T.draft.chat = ''));
  await page.evaluate(() => document.querySelector('[data-pv=setup]').click());
  await has('An app with its own window');
  await shot('setup');
  await page.evaluate(() => document.querySelector('[data-pv=setup][type=button]').click());

  // a program that doesn't know hot reload
  fs.writeFileSync(
    path.join(game, 'main.cpp'),
    '#include <chrono>\n#include <thread>\nint main() { std::this_thread::sleep_for(std::chrono::seconds(60)); }\n',
  );
  await page.click('[data-pv=appstart]');
  await has('Set up hot reload');
  await shot('cold');
  await page.click('[data-pv=hotset]');
  await page.waitForSelector('.pane[data-pane=chat] .chip:has-text("pl0t_hot.h")');
  check(
    'hot reload can be set up from the chat',
    (await page.inputValue('[data-keep=chat]')).includes('hot::Code'),
  );
  await shot('hotset');
  await page.click('[data-pv=appstop]');
  noErrors(errors);
  await browser.close();
}

screenTest(main);
