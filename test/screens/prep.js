'use strict';

const fs = require('fs');
const path = require('path');
const {
  bigProject,
  check,
  chromium,
  fake,
  noErrors,
  root,
  same,
  screenTest,
  shotPath,
  startServer,
  tempDir,
  times,
} = require('./lib.js');

const dir = tempDir('prep');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
};

async function main() {
  let n;
  fake('claude', path.join(dir, 'bin'));
  fs.mkdirSync(path.join(dir, 'code'), { recursive: true });
  fs.cpSync(path.join(root, 'test', 'sample'), path.join(dir, 'code', 'shop'), { recursive: true });
  bigProject(path.join(dir, 'code', 'toys'));
  const { server, url } = await startServer([], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' ? errors.push(m.text()) : undefined));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const shot = (n) => page.screenshot({ path: shotPath('prep', n) });
  const txt = (s) => page.innerText(s);

  async function dev() {
    await page.waitForFunction(() => !window.__old && document.readyState == 'complete');
    await page.waitForFunction(
      () => typeof P != 'undefined' && !R.on && document.querySelector('#home').hidden,
    );
    await page.waitForTimeout(120);
    await evaluate(() => useLayout('chat'));
  }

  async function idle() {
    await page.waitForFunction(() => !document.querySelector('.doing'));
  }

  try {
    await page.goto(url);
    await page.waitForSelector('.two1');
    await shot('home0');
    check(
      'Prep works before any code project is open',
      (await page.locator('[data-side=prep] [data-hprepnew]').count()) === 1,
    );
    await page.click('[data-hprepnew]');
    await page.waitForSelector('.sure');
    await shot('make');
    await page.keyboard.type('Space game');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#prep .pnew textarea');
    check(
      'New Prep project: a name, no folder',
      (await evaluate(() => typeof P)) === 'undefined' &&
        !fs.existsSync(path.join(dir, 'code', 'space-game')) &&
        (await txt('header')).includes('Space game'),
    );
    await shot('prep0');
    await page.keyboard.type('How are game files usually structured?');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#prep .pb.a');
    await idle();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    await page.keyboard.type('make a plan');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.gpart');
    await idle();
    await page.waitForTimeout(200);
    await shot('prep1');
    check('plan stays on the left', (await page.locator('.gstep').count()) > 1);
    await page.click('[data-r=newask]');
    await page.waitForTimeout(150);
    await page.keyboard.type('half a thought');
    await evaluate(() => prepDo('note', { prep: R.id, text: 'Saves are JSON', kind: 'decision' }));
    await page.waitForTimeout(250);
    check(
      'news doesn’t take what you are typing',
      (await evaluate(() => document.activeElement.value)) === 'half a thought',
    );
    await evaluate(() => dropBlank(R.blanks[0]));
    n = () => evaluate(() => stepCount(prepNow().plan));
    const lg = () => evaluate(() => prepNow().log.length);
    await page.click('.gstep .gline >> nth=0');
    await page.click('[data-r=edit]');
    await page.fill('.gform [name=title]', 'Pick a save format');
    await page.click('.gform .main');
    await page.waitForTimeout(200);
    check(
      'edit a step',
      (await evaluate(() => JSON.stringify(prepNow().plan.parts[0].steps[0].files))) ===
        '["+data.json","lib/store.js"]' && (await txt('.gplan')).includes('Pick a save format'),
    );
    const b4 = await n();
    await page.click('[data-r=addstep] >> nth=0');
    await page.keyboard.type('Write a test');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    check('add a step with only a title', (await n()) === b4 + 1);
    await page.click('.gstep .gline:has-text("Write a test")');
    await page.click('.gstep:has-text("Write a test") [data-r=down]');
    await page.waitForTimeout(200);
    check(
      'move it into the next part',
      (await evaluate(() => prepNow().plan.parts[1].steps[0].title)) === 'Write a test',
    );
    await page.fill('.gpart input >> nth=0', 'Base');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    check('rename a part', (await evaluate(() => prepNow().plan.parts[0].title)) === 'Base');
    await page.click('[data-r=addpart]');
    await page.keyboard.type('Sound');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    check('add a part', (await evaluate(() => prepNow().plan.parts.length)) === 3);
    await page.click('[data-r=about] >> nth=0');
    check(
      'ask about a step: waits in the prompt',
      (await evaluate(() => document.activeElement.value)).includes('Pick a save format'),
    );
    await evaluate(() => dropBlank(R.blanks[0]));
    await page.click('[data-rtab=log]');
    await page.waitForTimeout(100);
    const l0 = await lg();
    await page.click('.glog .gline >> nth=-1');
    await page.waitForTimeout(100);
    await shot('log2');
    check('history shows what changed', (await page.locator('.gd.add').count()) > 0);
    if (l0 > 1) {
      await page.click('[data-r=back]');
      if (await page.isVisible('.sure')) {
        await page.click('.sure [data-y]');
      }
      await page.waitForTimeout(300);
      check('go back: a new version, nothing lost', (await lg()) === l0 + 1 && same(await n(), b4));
    }
    await page.click('[data-rtab=notes]');
    await page.fill('#prepPlan .r3 input', 'Two players at most');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    check(
      'add a note by hand',
      await evaluate(() =>
        [...document.querySelectorAll('#prepPlan [data-note]')].some((x) => x.value == 'Two players at most'),
      ),
    );
    await shot('notes');
    await page.hover('.notes li >> nth=0');
    await page.click('.notes li >> nth=0 >> .x2');
    await page.waitForTimeout(200);
    check('remove a note', (await evaluate(() => prepNow().notes.length)) >= 1);
    await page.reload();
    await page.waitForSelector('.pb.a');
    check('a reload stays in Prep, same tab', (await evaluate(() => R.tab)) === 'notes');
    await page.click('[data-rtab=plan]');
    const bx = await (await page.$('#prepBar')).boundingBox();
    await page.mouse.move(bx.x + 4, 400);
    await page.mouse.down();
    await page.mouse.move(520, 400);
    await page.mouse.up();
    check('drag the border', Math.abs((await (await page.$('#prepBar')).boundingBox()).x - 520) < 6);
    check(
      'nothing of Dev in Prep',
      (await page.locator('[data-r=use]').count()) === 0 && !(await txt('#prep')).includes('Use in Dev'),
    );
    await page.click('#name');
    await shot('pmenu');
    await page.click('#menu button:has-text("All")');
    await page.waitForSelector('.two1');
    await shot('mid');
    check(
      'the plan is listed on the right, no code on that side',
      (await page.locator('[data-hprep]').count()) === 1 &&
        (await page.locator('[data-side=dev] .hrow').count()) === 0,
    );
    for (const n of ['toys', 'shop']) {
      await page.click('[data-side=dev] [data-hbrowse]');
      await page.fill('#hpath', `${dir}/code/${n}`);
      await page.keyboard.press('Enter');
      await page.waitForFunction(`document.querySelector('.acts .main').textContent.includes('${n}')`);
      await page.click('.acts .main');
      await page.waitForSelector('#empty [data-add]');
      await page.click('#name');
      await page.click('#menu button:has-text("All")');
      await page.waitForSelector('.two1');
    }
    check(
      'code projects stay on the left',
      (await page.locator('[data-side=dev] .hrow').count()) === 2 &&
        (await page.locator('[data-side=prep] .hrow').count()) === 1,
    );
    await shot('home');
    await page.click('[data-side=dev] .hrow:has-text("shop") >> nth=0');
    await page.waitForSelector('#empty');
    await evaluate(() => useLayout('chat'));
    await page.waitForTimeout(200);
    await page.click('[data-mode=code]');
    await page.click('[data-mode=plan]');
    await page.waitForTimeout(100);
    await shot('imp0');
    await page.click('[data-importmenu]');
    await page.waitForTimeout(100);
    await shot('imp1');
    await page.click('#menu button:has-text("Space game")');
    await page.waitForSelector('.sure');
    await shot('which');
    await page.click('.sure input >> nth=1');
    await page.click('.sure .main');
    await page.waitForSelector('#line [data-i="0"]');
    await page.waitForTimeout(300);
    check(
      'Import from Prep: only the parts you ticked',
      (await evaluate(() => chatNow().plan.steps.length)) === 2 &&
        (await evaluate(() => chatNow().from.v > 0)),
    );
    await shot('dev1');
    await page.click('[data-mode=code]');
    check(
      'Code shows the next step, the line where to stop',
      (await page.isVisible('.lstop')) &&
        (await page.isVisible('[data-run]')) &&
        (await page.locator('[data-pane=chat] .t4 button.main').count()) === 1,
    );
    await shot('dev2');
    await page.click('#line [data-i="0"]');
    check('a step opens to its details', (await txt('#stepbox')).includes('JSON'));
    await shot('dev2b');
    await page.keyboard.press('Escape');
    await evaluate(() => useLayout('chat'));
    await page.waitForTimeout(200);
    await page.click('.todo [data-run]');
    await page.waitForFunction(() => T.chats.some((c) => c.turns.length) && !T.chats.some((c) => c.building));
    await idle();
    await page.waitForTimeout(200);
    await shot('dev5');
    check('the step is ticked', await evaluate(() => chatNow().plan.steps[0].done));
    await evaluate(() =>
      (() => {
        const p = structuredClone(R.preps[0].plan);
        p.parts[0].steps.push({ title: 'One more', detail: '', check: '', files: [] });
        prepDo('edit', { prep: R.preps[0].id, plan: p });
      })(),
    );
    await page.waitForSelector('[data-refresh]');
    await shot('newer');
    await page.click('[data-refresh]');
    await page.waitForTimeout(300);
    check(
      'changes in Prep can be taken over, done stays done',
      (await evaluate(() => chatNow().plan.steps.length)) === 3 &&
        (await evaluate(() => chatNow().plan.steps[0].done)) &&
        !(await page.isVisible('[data-refresh]')),
    );
    await page.click('.chead [data-newchat]');
    await page.keyboard.type('make the header blue');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    await idle();
    await page.click('[data-mode=plan]');
    await page.click('.chead [data-newchat]');
    await page.keyboard.type('count');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    await idle();
    await page.click('.chead [data-allchats]');
    await page.waitForTimeout(100);
    await shot('list');
    const x = await txt('#menu');
    check(
      'the chat’s name lists every chat, and Prep',
      ['New chat', 'Import from Prep', 'A shop that remembers'].every((k) => x.includes(k)) &&
        times(x, 'plan ') >= 2,
    );
    await page.click('#menu button:has-text("Import from Prep")');
    await page.click('#menu button:has-text("Space game")');
    await page.waitForSelector('.sure');
    await page.click('.sure .main');
    await page.waitForTimeout(400);
    check(
      'bring in from the chooser: a second plan',
      (await evaluate(() => T.chats.filter((c) => c.from).length)) === 2,
    );
    await page.click('[data-mode=code]');
    await page.click('.lplan');
    await page.waitForTimeout(100);
    const k = await evaluate(() => T.chat);
    check('choose another plan on the line', (await page.locator('[data-lnplan]').count()) >= 2);
    await page.click('[data-lnplan] >> nth=-1');
    check('and work on it', !same(await evaluate(() => T.chat), k));
    const bad = [];
    for (const sz of [
      [1440, 900],
      [1000, 700],
      [390, 800],
    ]) {
      await page.setViewportSize({ width: sz[0], height: sz[1] });
      for (const d of [0, 1, 2]) {
        for (const pg of ['prep', 'dev']) {
          await evaluate(`setLevel(${d})`);
          await evaluate(
            pg === 'prep' ? 'openPrep(R.preps[0].id)' : `window.__old=1;void openProject('${dir}/code/shop')`,
          );
          await (pg === 'prep' ? page.waitForSelector('.pb.a') : dev());
          await page.waitForTimeout(120);
          const o = await evaluate(() => {
            const r = [];
            if (document.documentElement.scrollWidth > innerWidth) r.push('page');
            for (const e of document.querySelectorAll(
              '#prep .scroll,#prep .r1,#prep .r3,.ptools,.body.talk .t1,.body.talk .t4,.body.talk .scroll',
            ))
              if (e.offsetParent && e.scrollWidth > e.clientWidth + 1)
                r.push(e.className + e.scrollWidth + '>' + e.clientWidth);
            return r;
          });
          if (o.length) {
            bad.push([sz[0], d, pg, o]);
          }
          if (d === 1) {
            await shot(`sz_${sz[0]}_${pg}`);
          }
        }
      }
    }
    check(`nothing sticks out at any size ${String(bad)}`, bad.length === 0);
    await page.setViewportSize({ width: 1440, height: 900 });
    await evaluate(() => setLang('ko'));
    await evaluate(() => openPrep(R.preps[0].id));
    await page.waitForTimeout(200);
    await shot('ko');
    await evaluate(`window.__old=1;void openProject('${dir}/code/shop')`);
    await dev();
    await page.waitForTimeout(200);
    await shot('ko2');
    await page.click('#name');
    await page.click('#menu button:has-text("모든")');
    await page.waitForSelector('.two1');
    await shot('home2');
    await page.setViewportSize({ width: 390, height: 800 });
    await page.waitForTimeout(100);
    await shot('homeph');
    check('main page on a phone', (await evaluate(() => document.documentElement.scrollWidth)) <= 390);
    await page.setViewportSize({ width: 1440, height: 900 });
    await evaluate(() => setLang('en'));
    await page.hover('[data-hprep]');
    await page.click('[data-hdrop]');
    await page.click('.sure [data-y]');
    await page.waitForTimeout(300);
    check('deleting asks first, then it is gone', (await page.locator('[data-hprep]').count()) === 0);
    await evaluate(`window.__old=1;void openProject('${dir}/code/shop')`);
    await dev();
    check(
      'what was imported stays in the code project',
      (await evaluate(() => T.chats.filter((c) => c.from).length)) >= 1,
    );
  } catch (e) {
    await page.screenshot({ path: shotPath('prep', 'stop') });
    throw e;
  }
  noErrors(errors);
  await browser.close();
  server.kill();
}

screenTest(main);
