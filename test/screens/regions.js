'use strict';
const fs = require('fs');
const path = require('path');
const {
  check,
  chromium,
  fake,
  noErrors,
  same,
  screenTest,
  shotPath,
  startServer,
  tempDir,
  walk,
} = require('./lib.js');

const dir = tempDir('regions');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
  FAKE_LOG: path.join(dir, 'log'),
};
async function main() {
  let a, f, s, n;
  fake('claude', path.join(dir, 'bin'));
  let { server, url } = await startServer([], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1600, height: 950 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' ? errors.push(m.text()) : undefined));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const wait = (ms = 220) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: shotPath('regions', n) });
  const runs = () =>
    fs
      .readFileSync(path.join(dir, 'log'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
  const idle = () =>
    page.waitForFunction(() => !prepNow().turns.some((t) => t.running) && !R.blanks.some((b) => b.sent));
  async function bx(s) {
    const e = await page.$(s);
    return await e.boundingBox();
  }
  async function ask(text, js = undefined) {
    const n = await evaluate(() => prepNow().turns.length);
    await evaluate(js || 'R.plane.ask()');
    await wait(150);
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await page.waitForFunction(`prepNow().turns.length==${n + 1}`);
    await idle();
    await wait(150);
    return await evaluate(() => prepNow().turns.at(-1).id);
  }
  const clear = () =>
    evaluate(() =>
      (() => {
        const P1 = R.plane,
          l = [...P1.box.values()];
        if (!l.every((a, i) => l.every((b, j) => i >= j || !planeHit(a, b, 0)))) return 'boxes';
        const z = [...P1.area.values()];
        if (!z.every((a, i) => z.every((b, j) => i >= j || !planeHit(a, b, 0)))) return 'areas';
        for (const [id, q] of P1.box)
          for (const [aid, a] of P1.area) if ((P1.zoneOf(id) === aid) !== planeHit(q, a, 0)) return id + aid;
        return 'ok';
      })(),
    );
  const drag = (a, b, steps = 8) => g_drag(a, b, steps);
  async function g_drag(a, b, steps) {
    await page.mouse.move(...a);
    await page.mouse.down();
    await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 });
    await page.mouse.move(...b, { steps: steps });
    await wait(60);
  }
  try {
    await page.goto(url);
    await page.click('[data-hprepnew]');
    await page.waitForSelector('.sure');
    await page.keyboard.type('Tickets');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.pnew textarea');
    await wait();
    await page.keyboard.type('How are game files usually structured?');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => prepNow().turns.length == 1);
    await idle();
    a = await evaluate(() => prepNow().turns[0].id);
    await page.click('[data-r=fit]');
    await wait(350);
    const z = await bx('.pb.q');
    let A = await bx('.pb.a');
    await page.click('[data-r=newregion]');
    await wait(100);
    await g_drag([z.x - 60, z.y - 10], [A.x + A.width + 60, A.y + A.height + 40], 8);
    await shot('sketch');
    await page.mouse.up();
    await wait(300);
    check(
      'drag a box around a line: a region, and the line is in it',
      (await evaluate(() => prepNow().regions.length)) === 1 &&
        (await evaluate(() => prepNow().turns[0].region == prepNow().regions[0].id)),
    );
    check('ready to name it', await evaluate(() => document.activeElement.matches('.pah input')));
    await page.keyboard.type('Selling');
    await page.keyboard.press('Enter');
    await wait(300);
    check('named', (await evaluate(() => prepNow().regions[0].name)) === 'Selling');
    await shot('one');
    const rid = await evaluate(() => prepNow().regions[0].id);
    const q0 = await evaluate(`[R.plane.box.get('q${a}').x,R.plane.box.get('q${a}').y]`);
    await evaluate(`R.plane.chooseArea('${rid}')`);
    await evaluate(() => R.plane.pane.focus());
    await page.keyboard.press('KeyN');
    await wait(200);
    check('N with a region picked asks inside it', same(await evaluate(() => R.blanks[0].region), rid));
    await page.keyboard.type('make a plan');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => prepNow().turns.length == 2);
    await idle();
    let x = runs().at(-1).prompt;
    check(
      'a new line in the region reads what the others know',
      x.includes('WHAT THE OTHER LINES IN THIS REGION KNOW ("Selling")') &&
        x.includes('Folders by kind') &&
        !x.includes('usually structured'),
    );
    check('the region grew, nothing covers anything', (await clear()) === 'ok');
    const m2 = await evaluate(() => prepNow().turns[1].id);
    await page.click('[data-r=fit]');
    await wait(350);
    await shot('two');
    f = walk(path.join(dir, 'home')).filter((x) => x.includes('selling'));
    check(
      'one file for the region',
      f.length === 1 && fs.readFileSync(f[0], 'utf8').startsWith('pl0t region 1 | Selling'),
    );
    console.log(fs.readFileSync(f[0], 'utf8'));
    const o = await ask('and sounds?', 'R.plane.chooseArea(null);R.plane.ask()');
    check(
      'a line outside hears nothing of it',
      !runs().at(-1).prompt.includes('REGION') && !(await evaluate(() => prepNow().turns.at(-1).region)),
    );
    check('and sits outside', (await clear()) === 'ok');
    await page.click('[data-r=fit]');
    await wait(350);
    let h = await bx(`[data-box=q${o}] .pbh`);
    let r = await bx('.parea');
    await g_drag([h.x + 20, h.y + 5], [r.x + r.width / 2, r.y + r.height - 20], 8);
    await shot('into');
    await page.mouse.up();
    await wait(350);
    check(
      'drag a line in: it joins',
      same(await evaluate(() => prepNow().turns.at(-1).region), rid) && (await clear()) === 'ok',
    );
    check(
      'its notes are in the file',
      fs.readFileSync(f[0], 'utf8').includes('and sounds') ||
        fs.readFileSync(f[0], 'utf8').split('line ').at(-1).includes('File structure'),
    );
    await page.click('[data-r=fit]');
    await wait(350);
    await shot('three');
    h = await bx(`[data-box=q${o}] .pbh`);
    r = await bx('.parea');
    await g_drag([h.x + 20, h.y + 5], [r.x + r.width + 150, r.y + 60], 8);
    await page.mouse.up();
    await wait(350);
    check(
      'drag it out: it leaves',
      !same(await evaluate(() => prepNow().turns.at(-1).region), rid) &&
        (await clear()) === 'ok' &&
        !fs.readFileSync(f[0], 'utf8').includes(o),
    );
    await evaluate(() => R.plane.pane.focus());
    await page.keyboard.press('Control+KeyZ');
    await wait(300);
    check('Ctrl+Z puts it back in', same(await evaluate(() => prepNow().turns.at(-1).region), rid));
    await page.keyboard.press('Control+KeyZ');
    await wait(300);
    await evaluate(() => R.blanks.slice().forEach(dropBlank));
    await evaluate(() => R.plane.fit());
    await wait(350);
    await evaluate(`R.plane.on.newArea('q${o}')`);
    await wait(300);
    check(
      'G or the menu: a region around one line',
      (await evaluate(() => prepNow().regions.length)) === 2 &&
        (await evaluate(() => prepNow().turns.at(-1).region == prepNow().regions[1].id)) &&
        (await clear()) === 'ok',
    );
    await page.keyboard.type('Sound');
    await page.keyboard.press('Enter');
    await wait();
    await evaluate(() => R.plane.fit());
    await wait(350);
    h = false
      ? await bx('.parea >> nth=1 >> .pah')
      : await evaluate(() =>
          (() => {
            const e = document.querySelectorAll('.parea')[1].querySelector('.pah').getBoundingClientRect();
            return { x: e.x, y: e.y, width: e.width, height: e.height };
          })(),
        );
    r = await bx('.parea');
    await g_drag([h.x + 4, h.y + 6], [r.x + 60, r.y + 40], 8);
    await page.mouse.up();
    await wait(350);
    check('a region dropped on another stops at its edge', (await clear()) === 'ok');
    await evaluate(() => R.plane.fit());
    await wait(350);
    await shot('regions');
    s = await evaluate(() =>
      (() => {
        const e = document.querySelector('.parea .pas').getBoundingClientRect();
        return [e.x + 8, e.y + 8];
      })(),
    );
    const b4 = await evaluate(`R.plane.area.get('${rid}').w`);
    await g_drag(s, [s[0] + 60, s[1] + 30], 5);
    await page.mouse.up();
    await wait(300);
    check(
      'drag the corner: bigger, the other makes room',
      (await evaluate(`R.plane.area.get('${rid}').w`)) > b4 && (await clear()) === 'ok',
    );
    await evaluate(() => R.plane.fit());
    await wait(350);
    A = await bx(`[data-box=a${o}]`);
    const B = await bx(`[data-box=q${a}]`);
    await g_drag([A.x + A.width + 1, A.y + A.height / 2], [B.x + B.width / 2, B.y + B.height / 2], 8);
    await shot('linking');
    await page.mouse.up();
    await wait(300);
    check(
      'drag from an answer onto another line: linked',
      same(await evaluate(() => JSON.stringify(prepNow().links)), JSON.stringify([{ from: o, to: a }])) &&
        (await page.locator('.plines .also').count()) === 1,
    );
    await ask('go on', `R.plane.ask({from:'a${a}'})`);
    x = runs().at(-1).prompt;
    check('that line now knows the answer', x.includes('THE USER LINKED THIS FROM ANOTHER LINE'));
    await page.click('.pah [data-r=regionnotes] >> nth=0');
    await wait(300);
    await shot('notes');
    x = await page.innerText('#prepPlan .scroll');
    check(
      'what each region knows, line by line',
      x.includes('Selling') && x.includes('Sound') && x.includes('prep-regions/'),
    );
    n = await evaluate(() => prepNow().notes.find((n) => n.text.startsWith('Data lives')).id);
    await page.fill(`[data-note="${n}"]`, 'Data lives in SQLite');
    await page.keyboard.press('Enter');
    await wait(300);
    check('change a note: the file changes', fs.readFileSync(f[0], 'utf8').includes('Data lives in SQLite'));
    await page.click(`[data-r=notekind][data-id="${n}"]`);
    await page.click('#menu button:has-text("rejected")');
    await wait(300);
    check('and its kind', fs.readFileSync(f[0], 'utf8').includes(`rejected ${n} | Data lives in SQLite`));
    await page.fill('#prepPlan .r3 input', 'At most 300 tickets');
    await page.keyboard.press('Enter');
    await wait(300);
    check('add one for the whole region', same(await evaluate(() => prepNow().notes.at(-1).region), rid));
    fs.appendFileSync(f[0], '\nopen | Refunds after the doors open\n');
    await evaluate(`prepSay(prepNow(),'what is open',{region:'${rid}'})`);
    await wait(300);
    await idle();
    check(
      'a change in the file counts',
      (await evaluate(() =>
        prepNow().notes.some((n) => n.text == 'Refunds after the doors open' && n.kind == 'open'),
      )) && runs().at(-1).prompt.includes('STILL OPEN: Refunds'),
    );
    await evaluate(() => {
      R.plane.fit();
      return R.plane.zoom(0.6);
    });
    await wait(350);
    await shot('far');
    await evaluate(() => setLang('ko'));
    await wait(300);
    await evaluate(() => R.plane.fit());
    await wait(350);
    await shot('ko');
    await evaluate(() => setLang('en'));
    await evaluate(`R.plane.chooseArea('${rid}')`);
    await evaluate(() => R.plane.pane.focus());
    const k = await evaluate(() => prepNow().turns.length);
    await page.keyboard.press('Delete');
    await page.click('.sure [data-y]');
    await wait(400);
    check(
      'take a region away: its lines stay',
      (await evaluate(() => prepNow().regions.length)) === 1 &&
        same(await evaluate(() => prepNow().turns.length), k) &&
        !fs.existsSync(f[0]) &&
        (await clear()) === 'ok',
    );
    await evaluate(() => R.plane.tidy());
    await wait(400);
    check('Tidy still leaves nothing covered', (await clear()) === 'ok');
    await page.reload();
    await page.waitForSelector('.pb.a');
    await wait(400);
    check(
      'all there after a reload',
      (await evaluate(() => prepNow().regions.length)) === 1 &&
        (await page.locator('.parea').count()) === 1 &&
        (await clear()) === 'ok',
    );
    await shot('end');
  } catch (e) {
    await page.screenshot({ path: shotPath('regions', 'stop') });
    throw e;
  }
  noErrors(errors);
  await browser.close();
  server.kill();
}
screenTest(main);
