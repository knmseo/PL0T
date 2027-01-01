import fs from 'fs';
import path from 'path';
import { check, chromium, fake, noErrors, same, screenTest, shotPath, startServer, tempDir } from './lib.js';

const dir = tempDir('prep-space');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
  FAKE_LOG: path.join(dir, 'log'),
};

async function main() {
  fake('claude', path.join(dir, 'bin'));
  const { server, url } = await startServer([], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' ? errors.push(m.text()) : undefined));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const shot = (n) => page.screenshot({ path: shotPath('prep-space', n) });
  const n = () => evaluate(() => prepNow().turns.length);
  const bl = () => page.locator('.pnew').count();
  const wait = (ms = 150) => page.waitForTimeout(ms);
  const runs = () =>
    fs
      .readFileSync(path.join(dir, 'log'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));

  async function idle() {
    await page.waitForFunction(() => !document.querySelector('.doing'));
    await wait(250);
  }

  async function box(s) {
    return await (await page.$(s)).boundingBox();
  }

  try {
    await page.goto(url);
    await page.waitForSelector('.two1');
    await page.click('[data-hprepnew]');
    await page.waitForSelector('.sure');
    await page.keyboard.type('Space game');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.pnew textarea');
    await wait();
    await shot('empty');
    check(
      'an empty project opens with a blank box, ready to type',
      await evaluate(() => document.activeElement.matches('.pnew textarea')),
    );
    await page.keyboard.type('How are game files usually structured?');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.pb.a');
    await wait(50);
    await shot('busy');
    await idle();
    await shot('one');
    check(
      'the answer hangs under the question by a line',
      (await n()) === 1 && (await bl()) === 0 && (await page.locator('.plines path.u').count()) === 1,
    );
    const q = await box('.pb.q');
    let a = await box('.pb.a');
    check('right under it', Math.abs(a.x - q.x) < 2 && 0 < a.y - q.y - q.height && a.y - q.y - q.height < 40);
    await page.click('.pb.a .pbb p >> nth=0');
    await wait();
    check(
      'a click only picks the answer',
      (await bl()) === 0 && (await evaluate(() => R.plane.pick[0])) === 'a',
    );
    await page.keyboard.press('Enter');
    await wait();
    check(
      'Enter asks on from it: a blank box right beside it',
      (await bl()) === 1 &&
        (await box('.pnew')).x > (await box('.pb.a')).x + a.width &&
        (await evaluate(() => document.activeElement.matches('.pnew textarea'))),
    );
    await shot('beside');
    await page.mouse.click(1300, 780);
    await wait();
    check('click away without typing: it vanishes, and nothing new appears', (await bl()) === 0);
    await page.mouse.click(1200, 700);
    await wait();
    check('a click on an empty spot asks nothing', (await bl()) === 0);
    await page.mouse.dblclick(1200, 700);
    await wait();
    check(
      'a double click there: a blank box',
      (await bl()) === 1 && !(await evaluate(() => R.blanks[0].from)),
    );
    await page.keyboard.press('Escape');
    await wait();
    check('Escape drops it', (await bl()) === 0);
    await evaluate(() => R.plane.show('a' + prepNow().turns[0].id)); // that moved the view
    await wait(300);
    await page.click('.pb.a .pbb p >> nth=0');
    await page.keyboard.press('Enter');
    await wait();
    await page.keyboard.type('and sounds?');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => prepNow().turns.length == 2);
    await idle();
    const x = runs().at(-1);
    check(
      'goes on from that answer, as a fork',
      x.resumed != null &&
        x.prompt.endsWith('and sounds?') &&
        runs().some((r) => (r.args ?? []).includes('--fork-session')),
    );
    await evaluate(() => R.plane.show('a' + prepNow().turns[0].id));
    await wait(300);
    await page.click('.pb.a >> nth=0 >> .pbb p >> nth=0');
    await page.keyboard.press('Enter');
    await wait();
    await page.keyboard.type('and levels?');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => prepNow().turns.length == 3);
    await idle();
    let r = runs();
    check(
      'a second branch from the same answer doesn’t hear the first',
      !r.at(-1).prompt.includes('sounds') && same(r.at(-1).resumed, x.resumed),
    );
    await shot('branch');
    await page.click('[data-r=fit]');
    await wait(300);
    await page.keyboard.press('KeyN');
    await wait(300);
    check('N: a new line of its own', (await bl()) === 1);
    await page.keyboard.type('make a plan');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.gpart');
    await idle();
    r = runs();
    check(
      'it knows nothing of the other line',
      r.at(-1).resumed == null &&
        !r.at(-1).prompt.includes('sounds') &&
        !r.at(-1).prompt.split('NOTES')[0].includes('game files'),
    );
    await shot('plan');
    check(
      'its answer says which version it made',
      (await page.locator('.pb .kept [data-r=see]').count()) === 1,
    );
    await page.click('.pb .kept [data-r=see]');
    await wait();
    check('and the history leads back to it', (await page.locator('[data-r=goturn]').count()) === 1);
    await page.click('[data-r=goturn]');
    await page.click('[data-rtab=plan]');
    await page.click('[data-r=fit]');
    await wait(300);
    await shot('fit');
    const id = await evaluate(() => 'a' + prepNow().turns[0].id);
    await evaluate(`R.plane.choose(${JSON.stringify(id)});R.plane.show(${JSON.stringify(id)})`);
    await wait(300);
    a = await box(`[data-box=${id}]`);
    await page.mouse.move(a.x + a.width + 1, a.y + a.height - 60);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width + 60, a.y + a.height - 20, { steps: 4 });
    await page.mouse.move(a.x + a.width + 80, a.y + a.height + 60, { steps: 4 });
    await shot('pull');
    await page.mouse.up();
    await wait(300);
    check(
      'drag from the edge: a blank box there, on a line',
      (await bl()) === 1 && same(await evaluate(() => R.blanks[0].from), id.slice(1)),
    );
    await shot('pulled');
    await page.keyboard.type('half a thought');
    await page.mouse.click(a.x + 30, a.y + a.height + 160);
    await wait();
    check(
      'what you typed stays',
      await evaluate(() => R.blanks.some((b) => T.draft['prep:' + b.id] == 'half a thought')),
    );
    await wait(700);
    await page.reload();
    await page.waitForSelector('.pb.a');
    await wait(300);
    check(
      'also after a reload, with the view where it was',
      await evaluate(() =>
        [...document.querySelectorAll('.pnew textarea')].some((x) => x.value == 'half a thought'),
      ),
    );
    await evaluate(() => R.blanks.slice().forEach(dropBlank));
    await wait();
    await evaluate(`R.plane.choose(${JSON.stringify(id)});R.plane.show(${JSON.stringify(id)})`);
    await wait(300);
    let li = await box(`[data-box=${id}] .md p`);
    await page.mouse.dblclick(li.x + 14, li.y + 8);
    await wait(450);
    check('select words: Ask about this shows up', (await page.isVisible('.pask')) && (await bl()) === 0);
    await shot('words');
    const wd = await evaluate(() => getSelection().toString().trim());
    await page.click('.pask');
    await wait(200);
    check('and asks about just those', same(await evaluate(() => R.blanks[0].words), wd));
    await shot('words2');
    await page.keyboard.type('why?');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => prepNow().turns.length == 5);
    await idle();
    check(
      'the agent hears which words',
      runs().at(-1).prompt.includes(`About these words from your answer:
> ${wd}

why?`),
    );
    await evaluate(`R.plane.choose(${JSON.stringify(id)});R.plane.show(${JSON.stringify(id)})`);
    await wait(300);
    li = false ? await box(`[data-box=${id}] li >> nth=0`) : await box(`[data-box=${id}] .md p`);
    await page.mouse.dblclick(li.x + 14, li.y + 8);
    await wait(450);
    const r1 = await evaluate(() =>
      (() => {
        const r = getSelection().getRangeAt(0).getBoundingClientRect();
        return [r.x + r.width / 2, r.y + r.height / 2];
      })(),
    );
    await page.mouse.move(...r1);
    await page.mouse.down();
    await page.mouse.move(r1[0] + 80, r1[1] + 40, { steps: 3 });
    await page.mouse.move(r1[0] + 80, 820, { steps: 5 });
    await page.mouse.up();
    await wait(300);
    check(
      'drag selected words out: the same, where you drop them',
      same(await evaluate(() => R.blanks.length == 1 && R.blanks[0].words), wd),
    );
    await shot('wdrag');
    await evaluate(() => dropBlank(R.blanks[0]));
    await wait();
    await page.click('[data-r=fit]');
    await wait(300);
    const rid = await evaluate(() => 'q' + prepNow().turns.at(-1).id);
    const h = await box(`[data-box=${rid}] .pbh`);
    const pos = (i) => evaluate(`(()=>{const b=R.plane.box.get(${JSON.stringify(i)});return [b.x,b.y]})()`);
    const b0 = await pos(rid);
    const kid = `a${rid.slice(1)}`;
    const k0 = await pos(kid);
    await page.mouse.move(h.x + 20, h.y + 5);
    await page.mouse.down();
    await page.mouse.move(h.x + 60, h.y + 140, { steps: 5 });
    await page.mouse.up();
    await wait(250);
    const b1 = await pos(rid);
    const k1 = await pos(kid);
    check(
      'drag a title: the box moves, its answer along with it',
      !same(b1, b0) &&
        Math.abs(k1[0] - k0[0] - (b1[0] - b0[0])) < 2 &&
        Math.abs(k1[1] - k0[1] - (b1[1] - b0[1])) < 2,
    );
    check(
      'nothing covers anything',
      await evaluate(() =>
        (() => {
          const l = [...R.plane.box.values()];
          return l.every((a, i) => l.every((b, j) => i >= j || !planeHit(a, b, 0)));
        })(),
      ),
    );
    await page.keyboard.press('Control+KeyZ');
    await wait(250);
    check('Ctrl+Z puts it back', same(await pos(rid), b0));
    await page.keyboard.press('Shift+ArrowDown');
    await wait(250);
    check(
      'Shift and an arrow move it too',
      !same((await pos(rid))[1], b0[1]) || !same(await evaluate(() => R.plane.pick), rid),
    );
    await evaluate(`R.plane.choose(${JSON.stringify(id)})`);
    await page.keyboard.press('ArrowRight');
    await wait(300);
    check('arrows walk from box to box', !same(await evaluate(() => R.plane.pick), id));
    await page.keyboard.press('Enter');
    await wait(300);
    check('Enter asks beside it', (await bl()) === 1);
    await page.keyboard.press('Escape');
    await wait();
    await page.keyboard.press('KeyN');
    await wait(200);
    await page.keyboard.type('which way');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.pb .askbox');
    await idle();
    await shot('asks');
    await page.click('.pb .opt:has-text("Red")');
    await page.click('.pb .opt:has-text("Large")');
    await page.click('.pb [data-answers]');
    await page.waitForFunction(() => prepNow().turns.at(-1).text.startsWith('1. Which colour?'));
    await idle();
    check(
      'picked answers go on from the answer that asked',
      await evaluate(() => prepNow().turns.at(-1).from == prepNow().turns.at(-2).id),
    );
    check('and the questions are then done', (await page.locator('.pb .askbox.past').count()) === 1);
    await page.keyboard.press('KeyN');
    await wait(200);
    await page.keyboard.type('crash');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.pb .say.warn');
    await idle();
    const k = await n();
    await page.click('.pb [data-r=again]');
    await wait(100);
    await idle();
    check('a failed answer is asked again in the same place', same(await n(), k));
    await evaluate(() => R.plane.choose('q' + prepNow().turns[0].id));
    await evaluate(() => R.plane.pane.focus());
    await page.keyboard.press('Delete');
    await page.waitForSelector('.sure');
    await shot('cut');
    await page.click('.sure [data-y]');
    await wait(300);
    check('Delete takes a question with all that hangs on it', (await n()) === k - 4);
    await page.click('[data-r=fit]');
    await wait(300);
    await page.click('[data-r=lines]');
    await wait();
    await shot('lines');
    check(
      'the list of lines opens',
      (await page.isVisible('#menu')) &&
        same(
          await page.locator('#menu button').count(),
          await evaluate(() => prepNow().turns.filter((t) => !t.from).length),
        ),
    );
    await page.keyboard.press('Escape');
    await page.click('.pb.a .pbh .x2 >> nth=0');
    await wait();
    await shot('menu');
    check('and a box’s own menu', (await page.locator('#menu button').count()) >= 3);
    await page.keyboard.press('Escape');
    await wait();
    await page.click('#prepPlan [data-r=menu]');
    check('and the plan’s menu', await page.isVisible('#menu'));
    await page.mouse.click(1300, 800);
    await wait();
    check('a click beside a menu only closes it', (await page.isHidden('#menu')) && (await bl()) === 0);
    await evaluate(() => prepAsk('About the step "X": '));
    await wait(200);
    check(
      'asking about a step waits in a blank box',
      (await evaluate(() => document.activeElement.value)).includes('About the step'),
    );
    await evaluate(() => dropBlank(R.blanks[0]));
    await page.keyboard.press('Alt+ArrowLeft');
    check(
      'Alt and arrows go between plan and space',
      await evaluate(() => $('prepPlan').contains(document.activeElement)),
    );
    await page.keyboard.press('Alt+ArrowRight');
    check('and back', await evaluate(() => document.activeElement.matches('.pview')));
    await page.click('[data-rtab=blue]');
    await wait(400);
    await shot('blue');
    await page.click('[data-rtab=plan]');
    for (const sz of [
      [1000, 700],
      [390, 800],
    ]) {
      await page.setViewportSize({ width: sz[0], height: sz[1] });
      await wait(300);
      await shot(`sz${sz[0]}`);
      check(
        `nothing sticks out at ${sz[0]}`,
        (await evaluate(() => document.documentElement.scrollWidth)) <= sz[0],
      );
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await evaluate(() => setLang('ko'));
    await wait(300);
    await page.click('[data-r=fit]');
    await wait(300);
    await shot('ko');
    const pi = context.waitForEvent('page');
    await page.click('.ptools [data-r=popout]');
    const q2 = await pi;
    await q2.waitForSelector('.pb.a');
    await wait(500);
    await q2.screenshot({ path: shotPath('prep-space', 'out') });
    check(
      'the questions in a window of their own, the plan stays',
      (await page.isHidden('#prepSpace')) && (await q2.isHidden('#prepPlan')),
    );
    if (await page.locator('[data-r=about]').count()) await page.click('[data-r=about] >> nth=0');
    await q2.close();
    await page.waitForFunction(() => !$('prep').classList.contains('nospace'), undefined, { timeout: 4000 });
    await wait(300);
    check('and come back when it closes', await page.isVisible('.pb.a'));
  } catch (e) {
    await page.screenshot({ path: shotPath('prep-space', 'stop') });
    throw e;
  }
  noErrors(errors);
  await browser.close();
  server.kill();
}

screenTest(main);
