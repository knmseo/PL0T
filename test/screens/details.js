'use strict';

const fs = require('fs');
const path = require('path');
const { check, chromium, fake, noErrors, root, screenTest, startServer, tempDir } = require('./lib.js');

const dir = tempDir('details');
const project = path.join(dir, 'shop');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
};

/** A file long enough that its last functions are far off screen. */
function longFile(count) {
  const part = (n) =>
    `function part${n}(a) {\n  const total = a + ${n};\n  console.log(total);\n  return total;\n}\n`;
  return Array.from({ length: count }, (_, n) => part(n + 1)).join('\n');
}

async function main() {
  fs.cpSync(path.join(root, 'test', 'sample'), project, { recursive: true });
  fs.writeFileSync(path.join(project, 'long.js'), longFile(80));
  fake('claude', path.join(dir, 'bin'));
  const { url } = await startServer([project], env);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));

  await page.goto(url);
  await page.waitForFunction(() => typeof P !== 'undefined' && P);
  await page.evaluate(() => useLayout({ dir: 'row', r: 0.5, a: 'info', b: 'code' }));
  await page.evaluate(() => openFile('long.js'));
  await page.evaluate(() => {
    showPane('code');
    showPane('info');
  });
  const functions = page.locator('.fn .top');
  await functions.nth(60).waitFor({ state: 'attached' });

  const lineInView = (text) =>
    page.waitForFunction((wanted) => {
      const line = [...document.querySelectorAll('.code > *')].find((row) =>
        row.textContent.includes(wanted),
      );
      const at = line?.getBoundingClientRect();
      const box = line?.closest('.code').parentElement.getBoundingClientRect();
      return at && at.top >= box.top && at.bottom <= box.bottom;
    }, text);
  const shows = (text) =>
    lineInView(text).then(
      () => true,
      () => false,
    );

  check(
    'a function far down is out of sight at first',
    !(await page.evaluate(() => document.querySelector('.code').parentElement.scrollTop)),
  );
  await functions.nth(60).click();
  check('press a function: its code comes into view', await shows('function part61('));
  await functions.nth(0).click();
  check('and back to the first one', await shows('function part1('));
  await page.evaluate(() => openFile('long.js', null, 350));
  check('opening a file at a line shows that line', await shows('function part59('));
  check('and marks it', (await page.locator('.code .at').count()) > 0);
  noErrors(errors);
  await browser.close();
}

screenTest(main);
