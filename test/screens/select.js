/* The mouse in Prep: picking and moving several boxes, near and from far away, walking around, and the ring on the right button. Also that boxes are shaped after what is in them. */
import fs from 'fs';
import path from 'path';
import { check, chromium, fake, noErrors, screenTest, shotPath, startServer, tempDir } from './lib.js';

const dir = tempDir('select');
const text = 'Keep the list of who came to the show. ';

function project() {
  const turn = (id, from, asked, full, more) => ({
    id,
    from,
    text: asked,
    full,
    title: 'Title ' + id,
    at: Date.now() - 36e5,
    ...more,
  });
  const turns = [
    turn('a1', null, 'Short?', 'Yes.', { pos: [0, 0] }),
    turn('a2', null, 'Long?', text.repeat(40), { pos: [700, 0] }),
    turn('a3', 'a1', 'And then?', `Two ways.\n\n## option: One\n${text}\n\n## option: Two\n${text}`, {
      split: true,
      pos: [0, 400],
    }),
  ];
  const memos = [{ id: 'm1', text: 'call mom', pos: [0, -140] }];
  return JSON.stringify({ pl0t: 'prep', version: 2, project: { title: 'Show', turns, memos }, files: {} });
}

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
  const context = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.stack)));
  await page.goto(url);
  const file = path.join(dir, 'show.pl0t');
  fs.writeFileSync(file, project());
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-hprepfile]')]);
  await chooser.setFiles(file);
  await page.waitForSelector('.pb.a');
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const wait = (ms = 120) => page.waitForTimeout(ms);
  const home = async () => {
    await evaluate(() => {
      R.plane.view = { x: 60, y: 200, z: 0.8 };
      R.plane.look();
    });
    await wait(300);
  };
  const shot = (name) => page.screenshot({ path: shotPath('select', name) });
  await home();

  const [t1, t2, t3] = await evaluate(() => prepNow().turns.map((t) => t.id));
  const memo = await evaluate(() => 'm' + prepNow().memos[0].id);
  const picked = () => evaluate(() => [...R.picked].sort());
  const spots = () =>
    evaluate(() => Object.fromEntries([...R.plane.box].map(([id, b]) => [id, [b.x, b.y, b.w, b.h]])));
  const view = () => evaluate(() => ({ ...R.plane.view }));
  /* The middle of the title bar of a box, or of all of it */
  const on = async (id, part = '.pbh') => {
    const r = await page
      .locator(`[data-box="${id}"]${part ? ` ${part}` : ''}`)
      .first()
      .boundingBox();
    return [r.x + Math.min(r.width / 2, 130), r.y + r.height / 2];
  };
  const drag = async (from, to, button = 'left') => {
    await page.mouse.move(...from);
    await page.mouse.down({ button });
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 3 });
    await page.mouse.move(...to, { steps: 3 });
    await wait(40);
    await page.mouse.up({ button });
    await wait();
  };
  /* A frame around these boxes, from open ground to open ground */
  const frame = async (ids) => {
    const all = [];
    for (const id of ids) all.push(await page.locator(`[data-box="${id}"]`).boundingBox());
    const [x, y] = [Math.min(...all.map((r) => r.x)) - 12, Math.min(...all.map((r) => r.y)) - 10];
    const to = [
      Math.max(...all.map((r) => r.x + r.width)) + 5,
      Math.max(...all.map((r) => r.y + r.height)) + 5,
    ];
    return [[x, y], to];
  };
  const movedBy = (a, b, id) => [b[id][0] - a[id][0], b[id][1] - a[id][1]];
  const ring = async (at) => {
    await page.mouse.click(...at, { button: 'right' });
    await wait(60);
    return page.locator('#ring button span').allInnerTexts();
  };

  // shapes
  const size = await spots();
  const broad = (id) => size[id][2];
  check('a short answer is a small box, a long one a broad one', broad('a' + t1) < broad('a' + t2) - 100);
  check('a short question is smaller than an answer', broad('q' + t1) < broad('a' + t1));
  check(
    'no box is much higher than it is broad',
    Object.values(size).every(([, , width, high]) => high < width * 1.3),
  );
  const titlesFit = () =>
    evaluate(() => [...document.querySelectorAll('.pbh')].every((e) => e.scrollWidth <= e.clientWidth + 1));
  check('every title bar fits in its box', await titlesFit());
  await shot('shapes');

  // picking with a frame, and moving
  const before = await view();
  await drag(...(await frame(['q' + t1, 'a' + t1])));
  check('a frame picks what it touches', (await picked()).join() === ['a' + t1, 'q' + t1].join());
  check('and the view stays where it is', JSON.stringify(await view()) === JSON.stringify(before));
  await shot('picked');
  let was = await spots();
  const head = await on('q' + t1);
  await drag(head, [head[0] + 40, head[1] + 24]);
  let now = await spots();
  const moved = (id) => movedBy(was, now, id).map(Math.round).join();
  check('they move together', moved('q' + t1) === '50,30' && moved('a' + t1) === '50,30');
  check(
    'and nothing else does',
    moved('a' + t2) === '0,0' && moved(memo) === '0,0' && moved('q' + t3) === '0,0',
  );
  check('they are still picked after', (await picked()).length === 2);
  await page.keyboard.press('Control+z');
  await wait();
  now = await spots();
  check('undo brings them back', moved('q' + t1) === '0,0' && moved('a' + t1) === '0,0');
  await page.keyboard.press('Escape');
  await wait();
  check('Escape lets go of them', (await picked()).length === 0);

  await page.mouse.click(...(await on(memo)));
  await page.keyboard.down('Shift');
  await page.mouse.click(...(await on('a' + t2)));
  await page.keyboard.up('Shift');
  await wait();
  check('Shift and a click adds one', (await picked()).join() === ['a' + t2, memo].join());
  const saved = () =>
    evaluate(() =>
      prepNow()
        .turns.find((t) => t.text === 'Long?')
        .pos.join(),
    );
  const place = await saved();
  await page.keyboard.press('Escape');

  // from far away
  await evaluate(() => {
    R.plane.view = { x: 300, y: 250, z: 0.35 };
    R.plane.look();
  });
  await wait(300);
  await drag(...(await frame(['q' + t2, 'a' + t2, memo])));
  const far = await picked();
  check(
    'a frame works from far away too',
    ['q' + t2, 'a' + t2, memo].every((id) => far.includes(id)),
  );
  was = await spots();
  const middle = await on('a' + t2, '');
  await shot('far');
  await drag(middle, [middle[0] + 35, middle[1] - 70]);
  now = await spots();
  check(
    'all of them move, held anywhere',
    far.every((id) => moved(id) === '100,-200'),
  );
  await wait(500);
  check('and it is kept', (await saved()) !== place);
  await page.keyboard.press('Control+z');
  await wait();
  check('until you undo it', (await saved()) === place);
  await page.mouse.dblclick(...(await on('a' + t2, '')));
  await wait(500);
  check('a double click goes near one', (await view()).z > 0.5);
  await page.keyboard.press('Escape');

  // walking
  await home();
  const [x0, y0] = [420, 820];
  await drag([x0, y0], [x0 + 60, y0 - 50], 'right');
  let to = await view();
  check('the right button dragged walks', to.x === 120 && to.y === 150);
  check('and opens no ring', (await page.locator('#ring').count()) === 0);
  await page.keyboard.down('Space');
  await drag([x0 + 60, y0 - 50], [x0, y0]);
  await page.keyboard.up('Space');
  to = await view();
  check('so does Space held down', to.x === 60 && to.y === 200 && (await picked()).length === 0);

  // the ring
  const ground = [1300, 800];
  let words = await ring(ground);
  check(
    'the right button on open ground: new things to put there',
    ['Question', 'Memo', 'File', 'Region'].every((x) => words.some((y) => y.includes(x))),
  );
  await shot('ring');
  await page.keyboard.press('Escape');
  check('Escape closes it', (await page.locator('#ring').count()) === 0);
  await ring(ground);
  await page.mouse.move(ground[0] + 80, ground[1] - 30);
  await page.mouse.click(1300, 830 - 300);
  check('so does a click beside it', (await page.locator('#ring').count()) === 0);
  await ring(ground);
  await page.click('#ring button:has-text("Memo")');
  await page.waitForSelector('.memo textarea');
  await wait(300);
  const made = await evaluate(() => R.plane.box.get('m' + R.memo));
  const spot = [(ground[0] - 389 - 60) / 0.8, (ground[1] - 44 - 200) / 0.8];
  check('a memo comes where you pressed', Math.abs(made.x - spot[0]) < 30 && Math.abs(made.y - spot[1]) < 60);
  check('and the small map steps aside', await page.isHidden('.pmini'));
  await page.keyboard.type('hello');
  await page.keyboard.press('Escape');
  await wait();
  await ring([500, 830]);
  await page.keyboard.press('n');
  await wait();
  check('a key works in the ring as well', (await page.locator('.pnew textarea').count()) === 1);
  await page.keyboard.press('Escape');
  await wait();

  await home();
  words = await ring(await on('a' + t1));
  check('on an answer: go on from it', words.includes('Go on') && words.includes('Copy'));
  await page.click('#ring button:has-text("Go on")');
  await wait();
  check('which asks from there', (await evaluate(() => R.blanks[0]?.from)) === t1);
  await page.keyboard.press('Escape');
  await home();
  words = await ring(await on('a' + t3, '[data-part]'));
  check('on an idea: decide or drop it', words.includes('Decide') && words.includes('Drop'));
  await page.keyboard.press('Escape');
  words = await ring(await on(memo));
  check('on a memo: write in it', words.includes('Write'));
  await page.keyboard.press('Escape');

  await page.mouse.click(...(await on('a' + t1)));
  await page.keyboard.press('Shift+F10');
  await wait();
  check('Shift F10 opens it on the box you picked', (await page.innerText('.ringtitle')) === 'Answer');
  await shot('key');
  await page.keyboard.press('Escape');

  await ring([390, 60]);
  const edge = await page.locator('.ringbox').boundingBox();
  check('near the edge all of it stays on the screen', edge.x >= 0 && edge.y >= 0);
  await page.keyboard.press('Escape');

  // several at once
  await drag(...(await frame(['q' + t1, 'a' + t1])));
  words = await ring(await on('a' + t1));
  check('on picked boxes it is about all of them', words.includes('Region') && (await picked()).length === 2);
  await page.click('#ring button:has-text("Close")');
  await wait(300);
  check('and closes them all', await evaluate((l) => l.every((id) => R.shut.has(id)), ['q' + t1, 'a' + t1]));
  await page.keyboard.press('c');
  await wait(300);
  check('C opens them again', await evaluate((id) => !R.shut.has(id), 'a' + t1));
  await page.keyboard.press('Control+a');
  await wait();
  check('Ctrl A picks everything', (await picked()).length === (await evaluate(() => R.plane.boxes.length)));
  await page.keyboard.press('Escape');
  await wait();
  await page.mouse.click(...(await on(memo)));
  await page.keyboard.down('Shift');
  await page.mouse.click(...(await on('a' + t2)));
  await page.keyboard.up('Shift');
  await page.keyboard.press('Delete');
  await page.waitForSelector('[role=alertdialog]');
  await shot('remove');
  check('removing several asks first', (await evaluate(() => prepNow().turns.length)) === 3);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => prepNow().turns.length === 2);
  await wait(300);
  check('then takes exactly those away', (await page.locator(`[data-box="${memo}"]`).count()) === 0);

  // in a narrow window the tools take two rows, and fewer once you picked several
  await page.setViewportSize({ width: 1000, height: 900 });
  await wait(300);
  await home();
  const room = () => evaluate(() => R.plane.pane.clientHeight);
  const [low, top] = [await room(), await on('a' + t1)];
  await page.keyboard.press('Control+a');
  await wait(300);
  check(
    'nothing jumps when the tools below change',
    (await room()) !== low && (await on('a' + t1)).join() === top.join(),
  );
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1500, height: 900 });
  await wait(300);
  await home();

  await evaluate(() => setLang('ko'));
  await wait(200);
  words = await ring([500, 830]);
  check('title bars fit in Korean too', await titlesFit());
  check('in Korean too', words.includes('질문') || words.some((x) => x.includes('질문')));
  check(
    'every word fits in its piece',
    await evaluate(() => [...document.querySelectorAll('#ring button')].every((e) => e.scrollWidth <= 92)),
  );
  await shot('korean');
  noErrors(errors);
  await browser.close();
}

screenTest(main);
