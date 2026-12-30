'use strict';

const fs = require('fs');
const path = require('path');
const {
  check,
  chromium,
  fake,
  noErrors,
  root,
  same,
  screenTest,
  shell,
  shotPath,
  startServer,
  tempDir,
} = require('./lib.js');

const dir = tempDir('blueprint');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
};

async function main() {
  let a;
  let i;
  let r;
  fake('claude', path.join(dir, 'bin'));
  const project = path.join(dir, 'lessons');
  fs.cpSync(path.join(root, 'test', 'sample'), project, { recursive: true });
  fs.mkdirSync(path.join(project, '.pl0t', 'plans'), { recursive: true });
  const planFile = path.join(project, '.pl0t', 'plans', 'reserve-1a2b.md');
  fs.copyFileSync(path.join(root, 'test', 'fixtures', 'plan.md'), planFile);
  fs.writeFileSync(path.join(project, 'server.js'), 'const routes={}\n');
  shell('git init -q;git add -A;git -c user.name=t -c user.email=t@t commit -qm s', { cwd: project });
  const { server, url } = await startServer([project], env);
  const read = () => fs.readFileSync(planFile, 'utf8');
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const wait = (n = 200) => page.waitForTimeout(n);
  const shot = (n) => page.screenshot({ path: shotPath('blueprint', n) });
  const n = (i) => `.pane[data-pane=blueprint] .bn[data-b=${i}]`;

  async function mid(sel, dx = 0, dy = 0) {
    const r = await page.locator(sel).boundingBox();
    return [r.x + r.width / 2 + dx, r.y + r.height / 2 + dy];
  }

  async function drag(a, b, steps = 8) {
    await page.mouse.move(...a);
    await page.mouse.down();
    await page.mouse.move(...b, { steps: steps });
    await page.mouse.up();
    await wait();
  }

  try {
    await page.goto(url);
    await page.waitForFunction(() => typeof P != 'undefined' && P);
    await evaluate(() => useLayout({ dir: 'row', r: 0.4, a: 'map', b: 'chat' }));
    await evaluate(() => {
      pickChat(T.chats[0].id);
      return drawTalk();
    });
    await page.keyboard.press('Alt+b');
    await wait(300);
    check('Alt B opens it', await page.isVisible('.pane[data-pane=blueprint] .bn'));
    await shot('opened');
    await evaluate(() => useLayout('blueprint'));
    await wait(300);
    check(
      'finished step starts closed, the rest open',
      (await page.locator('.bframe.shut').count()) === 1 && (await page.locator('.bn').count()) === 10,
    );
    check(
      'no block over another on screen',
      await evaluate(() =>
        (() => {
          const l = [...document.querySelectorAll('.bn')].map((e) => e.getBoundingClientRect());
          return l.every((a, i) =>
            l.every(
              (b, j) =>
                i >= j || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
            ),
          );
        })(),
      ),
    );
    check(
      'text fits its block',
      await evaluate(() =>
        [...document.querySelectorAll('.bn')].every((e) => e.scrollWidth <= e.clientWidth + 12),
      ),
    );
    await page.click(`${n('a6')} .bt`);
    await wait();
    let x = await page.innerText('.bpfoot');
    check(
      'details: role, why, file',
      x.includes('lets the page call reserve') && x.includes("can't write") && x.includes('server.js'),
    );
    check('its file can be opened', (await page.locator('.bpfoot [data-open="server.js"]').count()) === 1);
    const y0 = await mid(n('a4'));
    await page.keyboard.press('ArrowLeft');
    check('arrows move along', (await evaluate(() => BP.one.sel.id)) === 'a5');
    await page.keyboard.press('ArrowLeft');
    check('and again', (await evaluate(() => BP.one.sel.id)) === 'a4');
    check('nothing jumped', Math.abs((await mid(n('a4')))[0] - y0[0]) < 2);
    await page.keyboard.press('Enter');
    await wait(100);
    await page.fill('.bpform [name=why]', 'one go | so no two people\\');
    await page.keyboard.press('Enter');
    await wait();
    check('Enter edits, and the file says so', read().includes('| one go \\| so no two people\\\\\n'));
    check('shown', (await page.innerText(n('a4'))).includes('one go | so no two people\\'));
    await page.keyboard.press('Control+z');
    await wait();
    check('Ctrl Z takes it back', read().includes('it has to happen in one go'));
    await page.click(`${n('a4')} .bt`);
    await page.keyboard.press('n');
    await wait(100);
    await page.selectOption('.bpform [name=kind]', 'test');
    await page.fill('.bpform [name=aim]', 'npm run lint');
    await page.fill('.bpform [name=role]', 'finds typing mistakes');
    await page.fill('.bpform [name=why]', 'quicker than reading');
    await page.keyboard.press('Enter');
    await wait(300);
    let s = read();
    check(
      'N adds one after it',
      /fn a4 .*\ntest a14 npm run lint \| finds typing mistakes \| quicker than reading\npick a5/.exec(s),
    );
    check('and picks it', (await evaluate(() => BP.one.sel.id)) === 'a14');
    await page.keyboard.press('Delete');
    await wait();
    check('Delete removes it', !read().includes('a14'));
    await page.keyboard.press('Control+z');
    await wait();
    check('undo brings it back', read().includes('a14'));
    await page.keyboard.press('Control+z');
    await wait();
    await page.keyboard.press('Enter');
    await wait(100);
    await page.keyboard.press('Escape');
    check('Esc closes the form', (await page.locator('.bpform').count()) === 0);
    await page.keyboard.press('Escape');
    check('and then the details', !(await page.isVisible('.bpfoot')));
    await evaluate(() => BP.one.fit());
    await wait();
    await page.hover(n('a8'));
    a = await mid(`${n('a8')} .bpin.o`);
    await drag(a, await mid(`${n('a9')} .bt`));
    await wait();
    check('draw an order wire', read().includes('wire a8 > a9\n'));
    await page.hover(n('a9'));
    a = await mid(`${n('a9')} .bpin.o`);
    await drag(a, await mid(`${n('a8')} .bt`));
    await wait();
    check('no circles', !read().includes('wire a9 > a8'));
    await page.hover(n('a4'));
    a = await mid(`${n('a4')} .bpin.d`);
    await drag(a, await mid(`${n('a6')} .bt`));
    await wait();
    check('draw what it hands over', read().includes('pass a4.booking > a6.booking'));
    i = await evaluate(() => BP.one.wires.findIndex((x) => x.k == 'pass' && x.b == 'a6'));
    let q = await evaluate(
      `(()=>{const p=document.querySelector('[data-wire="${i}"] path:not(.grab)'),l=p.getTotalLength(),z=p.getPointAtLength(l*.5),m=p.getScreenCTM();return [z.x*m.a+m.e,z.y*m.d+m.f]})()`,
    );
    await page.mouse.click(...q);
    await wait(100);
    check('click a wire', (await evaluate(() => BP.one.sel?.t)) === 'wire');
    await shot('wire');
    await page.keyboard.press('Delete');
    await wait();
    check('and remove it', !read().includes('pass a4.booking > a6.booking'));
    await evaluate(() => BP.one.pick({ t: 'wire', k: 'order', a: 'a4', b: 'a5' }));
    check(
      'an automatic one explains itself',
      (await page.innerText('.bpfoot')).includes('one is above the other'),
    );
    await page.keyboard.press('Escape');
    const b4 = read();
    const o = await evaluate(() =>
      (() => {
        const o = {};
        for (const [k, b] of BP.one.L.box) o[k] = [b.x, b.y - b.f.y];
        return o;
      })(),
    );
    const z = await evaluate(() => BP.one.view.z);
    a = await mid(`${n('a6')} .bt`);
    await drag(a, [a[0] - 20, a[1] + 170 * z]);
    const o2 = await evaluate(() =>
      (() => {
        const o = {};
        for (const [k, b] of BP.one.L.box) o[k] = [b.x, b.y - b.f.y];
        return o;
      })(),
    );
    check('a block stays where you put it', o2.a6[1] > o.a6[1] + 100);
    check(
      'the others in that step don’t move',
      ['a4', 'a5', 'a7'].every((k) => same(o2[k], o[k])),
    );
    check('and the plan isn’t touched', same(read(), b4));
    await shot('moved');
    a = await mid(`${n('a6')} .bt`);
    await drag(a, await mid(`${n('a5')} .bt`));
    check(
      'it never covers another',
      await evaluate(() =>
        (() => {
          const l = [...BP.one.L.box.values()].filter((b) => !b.shut);
          return l.every((a, i) =>
            l.every(
              (b, j) =>
                i >= j || a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
            ),
          );
        })(),
      ),
    );
    const keep = await evaluate(() => JSON.stringify(BP.one.at));
    await wait(400);
    await page.reload();
    await page.waitForFunction(() => typeof P != 'undefined' && P && BP.one?.L);
    check('still there after a reload', same(await evaluate(() => JSON.stringify(BP.one.at)), keep));
    await page.click('[data-bp=tidy]');
    await wait();
    check(
      'Tidy puts them back',
      (await evaluate(() => JSON.stringify(BP.one.L.box.get('a6').x))) === String(o.a6[0]) ||
        (await evaluate(() => Object.keys(BP.one.at).length)) === 0,
    );
    await evaluate(() => BP.one.fit());
    await wait();
    r = await page.locator('[data-frame=s4]').boundingBox();
    a = await mid(`${n('a11')} .bt`);
    await drag(a, [r.x + r.width - 12, r.y + r.height - 12]);
    await wait();
    s = read();
    check('drop it in another step to move it there', s.indexOf('edit a11') > s.indexOf('step s4'));
    await page.focus('.bpview');
    await page.keyboard.press('Control+z');
    await wait();
    await page.click('[data-step1=s3]');
    await wait(100);
    check('a step has details too', (await page.innerText('.bpfoot')).includes('It works on a phone'));
    await page.click('.bpfoot [data-bp=up]');
    await wait();
    s = read();
    check('move a step up', s.indexOf('step s3') < s.indexOf('step s2'));
    await page.focus('.bpview');
    await page.keyboard.press('Control+z');
    await wait();
    check('and back', read().indexOf('step s2') < read().indexOf('step s3'));
    const y = (await page.locator('[data-shut1=s3]').boundingBox()).y;
    await page.click('[data-shut1=s3]');
    await wait();
    check(
      'closing a step: its title stays put',
      Math.abs((await page.locator('[data-shut1=s3]').boundingBox()).y - y) < 1 &&
        (await page.locator(n('a8')).count()) === 0,
    );
    await page.click('[data-shut1=s3]');
    await wait();
    await page.keyboard.press('Escape');
    await page.click('.bptools [data-bp=step]');
    await page.fill('.bpform [name=title]', 'Tell the teacher');
    await page.keyboard.press('Enter');
    await wait(300);
    check('add a step', read().includes('| Tell the teacher\n'));
    check('an empty step offers help', await page.isVisible('.bnone [data-bp=layout]'));
    await shot('newstep');
    await page.click('.bnone [data-bp=layout]');
    await wait(300);
    check(
      'which goes to the chat',
      (await evaluate(() => T.draft.chat)).includes('Lay out the actions of step s5 (Tell the teacher).') &&
        (await evaluate(() => S.mode)) === 'plan',
    );
    await evaluate(() => {
      T.draft.chat = '';
      return drawTalk();
    });
    await evaluate(() =>
      useLayout({ dir: 'row', r: 0.6, a: { dir: 'col', r: 0.4, a: 'map', b: 'blueprint' }, b: 'chat' }),
    );
    await wait(300);
    await evaluate(() => BP.one.pick({ t: 'act', id: 'a6' }));
    await wait();
    check('picking a block picks its file on the map', (await evaluate(() => S.pick)) === 'server.js');
    await shot('three');
    await evaluate(() => BP.one.do('bad'));
    await wait(100);
    check('problems open as a list', (await page.locator('.bplist li').count()) > 0);
    await evaluate(() => BP.one.do('nolist'));
    await evaluate(() => setMode('plan'));
    await page.click('[data-newchat]');
    await wait(100);
    await page.fill('.t4 textarea', 'show the cart count');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => chatNow()?.plan && !running());
    await wait(300);
    check('a new plan is drawn at once', (await page.locator('.bn').count()) === 4);
    await page.fill('.t4 textarea', 'change it');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => chatNow().turns.length == 2 && !running());
    await wait(300);
    check('and follows a change', (await page.innerText('.bpall')).includes('look.css'));
    await page.click('.turn >> nth=0 >> [data-blue]');
    await wait(300);
    x = await page.innerText('.pane[data-pane=blueprint]');
    check(
      'an earlier answer has its own',
      x.includes('From an earlier answer') && x.includes('Show the count'),
    );
    check(
      'which can’t be changed',
      (await page.locator('.bpin').count()) === 0 &&
        (await page.locator('.bptools [data-bp=step]').count()) === 0,
    );
    await shot('old');
    await page.click('.turn >> nth=1 >> [data-blue]');
    await wait(300);
    check('the newest one marks what it changed', (await page.locator('.bn.m-changed').count()) === 1);
    await page.click('[data-bplist]');
    await wait(100);
    check('the list has every answer', (await page.locator('#menu button').count()) >= 3);
    await shot('list');
    await page.keyboard.press('Escape');
    const pp = context.waitForEvent('page');
    await evaluate(() => popOut('blueprint'));
    q = await pp;
    q.on('pageerror', (e) => errors.push(`win ${String(e)}`));
    await q.waitForTimeout(1500);
    await q.screenshot({ path: shotPath('blueprint', 'win') });
    await q.waitForSelector('.bn');
    await wait(400);
    check(
      'in a window of its own',
      !(await page.isVisible('.pane[data-pane=blueprint]')) && (await q.locator('.bn').count()) === 4,
    );
    await q.click('.bn[data-b=a1] .bt');
    await q.keyboard.press('Delete');
    await wait(500);
    check(
      'changes there reach the plan',
      (await evaluate(() => chatNow().plan.steps[0].blocks.length)) === 0,
    );
    await q.screenshot({ path: shotPath('blueprint', 'win') });
    await q.close();
    await wait(1200);
    check('closing brings it back', await page.isVisible('.pane[data-pane=blueprint]'));
    await evaluate(() => setLang('ko'));
    await wait(300);
    check(
      'Korean',
      (await page.innerText('.bpall')).includes('새 함수') &&
        (await page.innerText('.bptools')).includes('맞춤'),
    );
    await shot('ko');
    await evaluate(() => setLang('en'));
    await evaluate(() => {
      pickChat(null);
      return drawTalk();
    });
    await wait(200);
    check('without a plan it says how to start', (await page.innerText('.bpnone')).includes('drawn here'));
    await shot('empty');
    await evaluate(() => void newPrep());
    await page.waitForSelector('.sure');
    await page.keyboard.type('Shop');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#prep .pnew textarea');
    await page.keyboard.type('make a plan');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.gpart');
    await page.waitForFunction(() => !document.querySelector('.doing'));
    await page.click('[data-rtab=blue]');
    await wait(400);
    check(
      'Prep has it as a tab',
      (await page.locator('#prepPlan .bn').count()) === 5 && !(await page.isVisible('#prepPlan>.scroll')),
    );
    await shot('prep');
    await page.click('#prepPlan .bn[data-b=a1] .bt');
    await page.keyboard.press('Enter');
    await wait(100);
    await page.fill('.bpform [name=role]', 'keeps the cart');
    await page.keyboard.press('Enter');
    await wait(300);
    check(
      'editing there makes a version',
      (await evaluate(() => prepNow().log.length)) === 2 &&
        (await page.innerText('#prepPlan .bpall')).includes('keeps the cart'),
    );
    await page.keyboard.press('Control+z');
    await wait(300);
    check('undo works too', !(await page.innerText('#prepPlan .bpall')).includes('keeps the cart'));
    await page.click('#prepPlan .bn[data-b=a4] .bt');
    await page.click('#prepPlan .bpfoot [data-bp=ask]');
    await wait(100);
    check('ask about a block', (await evaluate(() => document.activeElement.value)).includes('a4 ('));
    await page.click('[data-rtab=plan]');
    await wait(100);
    check('and the list is still there', (await page.locator('.gpart').count()) === 2);
  } finally {
    await shot('end');
    noErrors(errors);
    check('no errors', errors.length === 0);
    await browser.close();
    server.kill('SIGKILL');
  }
}

screenTest(main);
