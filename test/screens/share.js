/* A project in Prep saved as one file, and opened in a PL0T that never saw it. */
import fs from 'fs';
import path from 'path';
import { check, chromium, fake, noErrors, screenTest, shotPath, startServer, tempDir } from './lib.js';

const dir = tempDir('share');
fake('claude', path.join(dir, 'bin'));
const envOf = (who) => ({
  ...process.env,
  PL0T_HOME: path.join(dir, who),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
});
const errors = [];

async function openApp(browser, who) {
  const { url } = await startServer([], envOf(who));
  const context = await browser.newContext({ viewport: { width: 1400, height: 860 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForSelector('[data-hprepfile]');
  return page;
}

/* Everything that is drawn, and where */
const drawn = (page) =>
  page.evaluate(() => {
    const l = [...R.plane.box.values()].map((b) => [b.x, b.y, b.w].map(Math.round).join());
    return [...l, ...document.querySelectorAll('.pb .asked, .pb .it, .pb .mkd')]
      .map((x) => x.innerText ?? x)
      .join('\n');
  });

/* A file dropped on the page */
const drop = (page, name, text) =>
  page.evaluate(
    ([n, t]) => {
      const all = new DataTransfer();
      all.items.add(new File([t], n));
      const event = { dataTransfer: all, bubbles: true, cancelable: true };
      const el = document.querySelector('[data-side=prep]') || document.querySelector('.pview');
      el.dispatchEvent(new DragEvent('dragover', event));
      el.dispatchEvent(new DragEvent('drop', event));
    },
    [name, text],
  );

async function main() {
  /* Without a language, Chrome on Linux can't write a Korean file name */
  const browser = await chromium.launch({ env: { ...process.env, LC_ALL: 'C.UTF-8' } });
  const mine = await openApp(browser, 'mine');
  await mine.click('[data-hprepnew]');
  await mine.keyboard.type('Tickets: 공연');
  await mine.keyboard.press('Enter');
  await mine.waitForSelector('.pnew textarea');
  await mine.keyboard.type('How to sell tickets?\n');
  await mine.waitForFunction(() => prepNow().turns[0]?.full);
  await mine.waitForSelector('.idea');
  await mine.evaluate(() => markIdea(`i${prepNow().turns[0].id}.1`, 'decision'));
  await mine.waitForSelector('.mkd');
  const save = async (press) => {
    await mine.click('[data-r=menu]');
    await mine.click('#menu button:has-text("Export")');
    const [download] = await Promise.all([mine.waitForEvent('download'), press()]);
    const file = path.join(dir, download.suggestedFilename());
    await download.saveAs(file);
    return file;
  };
  const file = await save(() => mine.click('.sure [data-y]'));
  check('it is saved under its own name', path.basename(file) === 'Tickets 공연.pl0t');
  check('and says where', (await mine.innerText('body')).includes('saved with your downloads'));
  const was = await drawn(mine);

  await mine.evaluate(() => {
    newMemo();
    T.draft['memo:' + R.memo] = 'SECRET';
    keepMemo();
  });
  await mine.waitForSelector('.pb.memo .md');
  const noMemo = await save(async () => {
    await mine.screenshot({ path: shotPath('share', 'export') });
    await mine.click('form .main:has-text("Export")');
  });
  check('a memo stays out', !fs.readFileSync(noMemo, 'utf8').includes('SECRET'));
  fs.copyFileSync(noMemo, path.join(dir, 'from a friend.pl0t'));
  const withMemo = await save(async () => {
    await mine.click('form label:has-text("My memos too")');
    await mine.click('form .main:has-text("Export")');
  });
  check('unless you tick it', fs.readFileSync(withMemo, 'utf8').includes('SECRET'));

  const theirs = await openApp(browser, 'theirs');
  await theirs.screenshot({ path: shotPath('share', 'home') });
  await drop(theirs, 'notes.txt', 'hello');
  await theirs.waitForFunction(() => /isn’t a project from PL0T/.test(document.body.innerText));
  check('another file is refused, with the reason', true);
  const [chooser] = await Promise.all([theirs.waitForEvent('filechooser'), theirs.click('[data-hprepfile]')]);
  await chooser.setFiles(path.join(dir, 'from a friend.pl0t'));
  await theirs.waitForSelector('.mkd');
  await theirs.waitForTimeout(300);
  check('opened elsewhere, it looks the same', (await drawn(theirs)) === was);
  await theirs.screenshot({ path: shotPath('share', 'opened') });
  await theirs.click('.ih');
  await theirs.click('[data-r=askidea]');
  await theirs.waitForSelector('.pnew textarea');
  await theirs.keyboard.type('And refunds?\n');
  await theirs.waitForFunction(() => prepNow().turns[1]?.full);
  check('and you can go on from it', true);
  await drop(theirs, 'again.pl0t', fs.readFileSync(withMemo, 'utf8'));
  await theirs.waitForSelector('.pb.memo .md');
  check(
    'dropped on the space, it opens as a project of its own',
    (await theirs.evaluate(() => R.preps.length)) === 2,
  );
  await theirs.reload();
  await theirs.waitForSelector('.pb.memo .md');
  check('it is there after a reload', true);
  noErrors(errors);
  await browser.close();
}

screenTest(main);
