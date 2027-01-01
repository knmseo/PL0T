/* A big project in Prep stays quick. Times differ from machine to machine, so this counts what the browser is made to do. */
import fs from 'fs';
import path from 'path';
import { check, chromium, fake, noErrors, screenTest, shotPath, startServer, tempDir } from './lib.js';

const dir = tempDir('big');
const text = 'Keep the list of who came. '.repeat(12);
const answer = (i) => `Start with ${i}.\n\n## option: Own page\n${text}\n\n## reason: Phones\n${text}`;

/* Twelve lines of ten questions, far apart */
function project() {
  const turns = [];
  for (let i = 0; i < 120; i++)
    turns.push({
      id: 't' + i,
      from: i % 10 ? 't' + (i - 1) : null,
      text: 'Question ' + i,
      at: Date.now() - 3 * 864e5,
      full: answer(i),
      title: 'Answer ' + i,
      split: true,
      ...(i % 10 ? {} : { pos: [0, i * 90] }),
    });
  return JSON.stringify({ pl0t: 'prep', version: 1, project: { title: 'Big', turns }, files: {} });
}

/* In the page: how many things in the document change while this runs */
const changes = (page, what, arg) =>
  page.evaluate(
    async ([source, x]) => {
      const seen = [];
      const watch = new MutationObserver((l) => seen.push(...l));
      watch.observe(document, { attributes: true, childList: true, characterData: true, subtree: true });
      (0, eval)(`(${source})`)(x);
      await new Promise((ok) => setTimeout(ok, 100));
      watch.disconnect();
      return seen.map(
        (m) => `${m.target.id || m.target.className || m.target.nodeName} ${m.attributeName || 'inside'}`,
      );
    },
    [String(what), arg],
  );

async function main() {
  fake('claude', path.join(dir, 'bin'));
  const env = {
    ...process.env,
    PL0T_HOME: path.join(dir, 'home'),
    HOME: dir,
    PATH: `${dir}/bin:${process.env.PATH}`,
  };
  const { url } = await startServer([], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1400, height: 860 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  const file = path.join(dir, 'big.pl0t');
  fs.writeFileSync(file, project());
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-hprepfile]')]);
  await chooser.setFiles(file);
  await page.waitForSelector('.pb.a');
  await page.waitForTimeout(500);
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const away = () => evaluate(() => document.querySelectorAll('.pb.away').length);

  const still = await changes(page, () => drawPrep());
  check(
    'drawing again when nothing changed touches nothing on the space',
    !still.some((x) => /^(pb|pw|pv|HTML)/.test(x)),
  );
  check(
    'and never the page as a whole, which would style everything anew',
    !still.some((x) => x.startsWith('HTML')),
  );
  const ids = await evaluate(() => prepNow().turns.map((t) => t.id));
  const opened = await changes(page, (id) => toggleIdea(`i${id}.1`), ids[0]);
  check('opening an idea only fills that one box', opened.filter((x) => x.startsWith('pbb')).length === 1);

  check('what is out of sight isn’t painted', (await away()) > 200);
  const shown = () =>
    evaluate(() =>
      [...R.plane.el.values()].every((e) => {
        const r = e.getBoundingClientRect();
        const pane = R.plane.pane.getBoundingClientRect();
        const seen = r.right > pane.left && r.left < pane.right && r.bottom > pane.top && r.top < pane.bottom;
        return !seen || getComputedStyle(e.children[1]).visibility === 'visible';
      }),
    );
  check('everything in sight is', await shown());
  const sizes = () => evaluate(() => [...R.plane.box.values()].map((b) => b.h).join());
  const before = await sizes();
  await evaluate((id) => goBox('a' + id), ids[95]);
  await page.waitForTimeout(500);
  check('also after going to the other end', await shown());
  await evaluate(() => R.plane.lay());
  check('and no box has another size for it', (await sizes()) === before);
  await page.screenshot({ path: shotPath('big', 'there') });

  await evaluate((id) => R.plane.ask({ from: 'a' + id }), ids[95]);
  await page.waitForSelector('.pnew textarea');
  await page.waitForTimeout(500);
  await page.keyboard.type('half a ');
  await evaluate(() => {
    R.plane.view.x -= 6000;
    R.plane.look();
  });
  await page.waitForTimeout(300);
  await page.keyboard.type('thought');
  check(
    'what you are typing in keeps the cursor, also out of sight',
    (await page.inputValue('.pnew textarea')) === 'half a thought',
  );
  await evaluate(() => R.plane.fit());
  await page.waitForTimeout(500);
  check('from far away all of them are there', (await away()) === 0);
  await page.screenshot({ path: shotPath('big', 'all') });
  noErrors(errors);
  await browser.close();
}

screenTest(main);
