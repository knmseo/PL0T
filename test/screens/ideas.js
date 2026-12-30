/* Prep: answers in pieces, memos, several boxes at once, and a plan for each line or region. */
import fs from 'fs';
import path from 'path';
import { check, chromium, fake, noErrors, screenTest, shotPath, startServer, tempDir } from './lib.js';

const dir = tempDir('ideas');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
  FAKE_LOG: path.join(dir, 'log'),
};

async function main() {
  fake('claude', path.join(dir, 'bin'));
  const { url } = await startServer([], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1500, height: 950 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' ? errors.push(m.text()) : undefined));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const shot = (n) => page.screenshot({ path: shotPath('ideas', n) });
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const lastPrompt = () =>
    fs
      .readFileSync(path.join(dir, 'log'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l))
      .findLast((x) => x.prompt).prompt;
  const turns = () => evaluate(() => prepNow().turns.length);

  async function idle(n) {
    await page.waitForFunction((x) => prepNow().turns.length === x, n);
    await page.waitForFunction(() => !prepNow().turns.some((t) => t.running));
    await wait(350);
  }

  /* Nothing on the space lies over anything else */
  const clear = () =>
    evaluate(() => {
      const l = [...R.plane.box.values()];
      return l.every((a, i) =>
        l.every(
          (b, j) => i >= j || a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h,
        ),
      );
    });

  await page.goto(url);
  await page.click('[data-hprepnew]');
  await page.keyboard.type('Tickets');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.pnew textarea');
  await page.keyboard.type('**How** to sell tickets, take long?\n');
  await page.waitForSelector('.pb.busy [data-live] h3');
  check('an answer can be read while it is written', !(await page.innerText('.pb.busy')).includes('report'));
  await shot('live');
  await idle(1);
  await evaluate(() => R.plane.fit());
  await wait(350);
  await shot('pieces');
  check('it comes in pieces, one idea each', (await page.locator('.pb.i').count()) === 5);
  check(
    'each says what kind of idea it is',
    (await page.locator('.ik').allInnerTexts()).join() === 'option,worry,option,reason,to do',
  );
  check(
    'the answer itself keeps only what it comes down to',
    (await page.innerText('.pb.a .md')).length < 90,
  );
  check('your own words are formatted too', (await page.locator('.asked b').innerText()) === 'How');
  check('a table is a table', (await page.locator('.pb.i table td').count()) === 4);
  check('nothing covers anything', await clear());

  const t1 = await evaluate(() => prepNow().turns[0].id);
  const idea = (k) => `[data-box="i${t1}.${k}"]`;
  await page.hover(idea(1));
  await page.click(`${idea(1)} .mk.decision`);
  await page.hover(idea(2));
  await page.click(`${idea(2)} .mk.rejected`);
  await page.waitForSelector(`${idea(2)}.is-rejected`);
  check(
    'decide on one, drop another: both are notes of the line',
    await evaluate(() => prepNow().notes.filter((n) => n.idea).length === 2),
  );
  await page.click(`${idea(1)} .it`);
  await page.waitForSelector('.pnew textarea');
  await wait(400);
  await page.keyboard.type('what does it cost?\n');
  await idle(2);
  check(
    'asked from an idea: it hangs there, and the agent hears which one and what you decided',
    (await evaluate((id) => R.plane.get('q' + prepNow().turns[1].id).up === id, `i${t1}.1`)) &&
      lastPrompt().includes('About this part of your answer: "Your own page"') &&
      lastPrompt().includes('DECIDED: Your own page') &&
      lastPrompt().includes('REJECTED: A ticket service'),
  );
  check('still nothing covers anything', await clear());

  // memos
  await page.click('[data-r=newmemo]');
  await page.waitForSelector('.memo textarea');
  await page.keyboard.type('SECRET\n- ask **mum**');
  await shot('memo');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.memo .md li');
  check('a memo keeps what you wrote, formatted', (await page.innerText('.memo .md')).includes('ask mum'));
  check(
    'from far away a memo is its words, line by line, without signs',
    (await evaluate(() => document.querySelector('.memo .pfar').textContent)) === 'SECRET\nask mum',
  );
  check(
    'and an answer what it says itself, in the language it was given in',
    (await evaluate((id) => document.querySelector(`[data-box="a${id}"] .pfar`).textContent, t1)).endsWith(
      'Sell them on your own page, with a payment service behind it.',
    ),
  );
  await page.click('.memo .md');
  await page.waitForSelector('.memo textarea');
  check('a click writes on in it', (await page.inputValue('.memo textarea')).startsWith('SECRET'));
  await page.keyboard.press('Escape');
  await wait();
  await evaluate(() => R.plane.choose(null));
  await page.click('[data-r=newmemo]');
  await page.waitForSelector('.memo textarea');
  await page.keyboard.press('Escape');
  await wait();
  check('an empty memo goes away', (await page.locator('.pb.memo').count()) === 1);

  // several at once
  await evaluate(() => R.plane.fit());
  await wait(350);
  await page.click(`${idea(1)} .it`, { modifiers: ['Shift'] });
  await page.click(`${idea(4)} .it`, { modifiers: ['Shift'] });
  check('Shift-click picks several', (await page.locator('.pb.many').count()) === 2);
  await shot('many');
  await page.click('[data-r=askmany]');
  await page.waitForSelector('.pnew textarea');
  await page.keyboard.type('do these fit?\n');
  await idle(3);
  check(
    'asked about them together, in a line of its own',
    lastPrompt().includes('asks about them together') &&
      lastPrompt().includes('Ask the hall') &&
      (await evaluate(() => !prepNow().turns[2].from)),
  );

  // plans
  check('no plan until you make one', await evaluate(() => prepNow().plans.length === 0));
  await evaluate((id) => R.plane.choose(id), 'a' + (await evaluate(() => prepNow().turns[1].id)));
  await page.click('[data-r=planhere]');
  await idle(4);
  check(
    'a plan from the line up to here comes up on the left',
    (await page.locator('.gstep').count()) === 3 && lastPrompt().includes('from this line up to here'),
  );
  await evaluate((id) => R.plane.choose(id), 'a' + (await evaluate(() => prepNow().turns[2].id)));
  await evaluate(() => R.plane.pane.focus());
  await page.keyboard.press('KeyP');
  await idle(5);
  check(
    'P on another line: a plan of its own, and the one before stays',
    await evaluate(() => prepNow().plans.length === 2 && planNow() === prepNow().plans[1]),
  );
  await page.click('[data-r=plans]');
  await shot('plans');
  await page.click('#menu button >> nth=0');
  await wait();
  check('pick which plan to see', await evaluate(() => planNow() === prepNow().plans[0]));
  const before = await evaluate(() => prepNow().plans.map((x) => x.log.length));
  await page.click('.gstep .gline >> nth=0');
  await page.click('.gstep.open [data-r=down]');
  await wait(300);
  check(
    'a change goes to the plan you see',
    await evaluate((b) => {
      const l = prepNow().plans.map((x) => x.log.length);
      return l[0] === b[0] + 1 && l[1] === b[1];
    }, before),
  );

  // a region with a plan
  await evaluate(() => R.plane.fit());
  await wait(350);
  await evaluate((id) => R.plane.on.newArea('q' + id), t1);
  await wait(300);
  await page.keyboard.type('Selling');
  await page.keyboard.press('Enter');
  await wait(300);
  await evaluate(() => R.plane.show(prepNow().regions[0].id));
  await wait(400);
  await page.click('[data-r=regionplan]');
  await idle(6);
  check(
    'a plan for the region, known by every line in it',
    await evaluate(() => prepNow().regions[0].plan === prepNow().plans[2].id),
  );
  await evaluate(() => R.plane.fit());
  await wait(350);
  await shot('region');

  // fold, find, pieces
  const n0 = await page.locator('.pb').count();
  await evaluate((id) => foldBox(id), 'a' + t1);
  await wait();
  check('fold: what comes after is put away', (await page.locator('.pb').count()) < n0 - 5);
  await shot('folded');
  await evaluate((id) => R.plane.show('a' + id), t1);
  await wait(400);
  await page.click('.unfold');
  await wait();
  check('and back', (await page.locator('.pb').count()) === n0);
  await evaluate((id) => foldBox(id), 'a' + t1);
  await evaluate(() => R.plane.pane.focus());
  await page.keyboard.press('Control+KeyF');
  await page.keyboard.type('hall');
  await wait();
  await shot('find');
  const hits = await page.locator('#hits li').allInnerTexts();
  check(
    'find: the idea, and not its whole answer again',
    hits.length && !hits.some((x) => x.endsWith('answer')),
  );
  await page.keyboard.press('Enter');
  await wait(400);
  check(
    'it goes there, also when it was folded away',
    await evaluate((id) => R.plane.pick === id, `i${t1}.4`),
  );
  await evaluate((id) => R.plane.on.menu('a' + id, 200, 200), t1);
  await shot('menu');
  await page.click('#menu button:has-text("one text")');
  await wait(300);
  check(
    'one text again, if you like that better',
    (await page.locator(`[data-box^="i${t1}"]`).count()) === 0 &&
      (await page.locator(`[data-box="a${t1}"] h3`).count()) === 4,
  );
  await page.reload();
  await page.waitForSelector('.pb.a');
  await wait(300);
  check(
    'all of it is there after a reload',
    (await page.locator('.pb.memo').count()) === 1 &&
      (await page.locator(`[data-box^="i${t1}"]`).count()) === 0 &&
      (await evaluate(() => prepNow().plans.length)) === 3,
  );
  check('no agent ever read the memo', !fs.readFileSync(path.join(dir, 'log'), 'utf8').includes('SECRET'));
  check('six questions, no more', (await turns()) === 6);
  noErrors(errors);
}

screenTest(main);
