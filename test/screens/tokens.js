'use strict';
const fs = require('fs');
const path = require('path');
const {
  check,
  chromium,
  noErrors,
  root,
  same,
  screenTest,
  shell,
  shotPath,
  sleep,
  startServer,
  tempDir,
} = require('./lib.js');

const dir = tempDir('tokens');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  FIXTURES: path.join(root, 'test', 'fixtures'),
  PATH: `${dir}/bin:${process.env.PATH}`,
};
async function main() {
  fs.copyFileSync(path.join(root, 'test', 'fixtures', 'lesson-claude.js'), path.join(dir, 'bin', 'claude'));
  fs.chmodSync(path.join(dir, 'bin', 'claude'), 0o755);
  const project = path.join(dir, 'lesson-booking');
  fs.cpSync(path.join(root, 'test', 'fixtures', 'lesson-booking'), project, { recursive: true });
  shell('git init -qb main;git add -A;git -c user.name=t -c user.email=t@t commit -qm s', { cwd: project });
  let { server, url } = await startServer([project], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const wait = (n = 200) => page.waitForTimeout(n);
  async function until(f) {
    for (const _ of [...Array(160).keys()]) {
      if (await evaluate(f)) {
        return;
      }
      await sleep(50);
    }
    throw new Error(f);
  }
  try {
    await page.goto(url);
    await page.waitForFunction(() => typeof P != 'undefined' && P);
    await evaluate(() => useLayout({ dir: 'row', r: 0.5, a: 'ask', b: 'chat' }));
    await wait();
    const bad =
      "(()=>{const l=[...document.querySelectorAll('#bar>*:not([hidden])')].flatMap(e=>e.id==='panes'?[...e.children]:e.className==='gap'?[]:[e]).map(e=>[e.textContent,e.getBoundingClientRect()]).filter(x=>x[1].width);const o=[];l.forEach((a,i)=>l.forEach((b,j)=>{if(i<j&&a[1].right>b[1].left+1&&b[1].right>a[1].left+1&&a[1].bottom>b[1].top+2&&b[1].bottom>a[1].top+2)o.push(a[0]+'/'+b[0])}));if(l.some(x=>x[1].right>innerWidth+1))o.push('off screen');return o.join(' ')})()";
    const out = [];
    for (const lang of ['en', 'ko']) {
      await evaluate(`setLang('${lang}')`);
      for (const new_ of [true, false]) {
        await evaluate(`N.fresh=${String(new_).toLowerCase()};V.now=null;drawNew()`);
        for (let x = 620; x < 1500; x += 20) {
          await page.setViewportSize({ width: x, height: 800 });
          await wait(30);
          const r = await evaluate(bad);
          if (r) {
            out.push([lang, new_, x, r]);
          }
        }
      }
    }
    check('nothing in the top line overlaps, 620 to 1480 wide, both languages', out.length === 0);
    console.log(out.slice(0, 4));
    await evaluate(() => {
      setLang('en');
      N.fresh = true;
      return drawNew();
    });
    await page.setViewportSize({ width: 1080, height: 700 });
    await wait();
    await page.screenshot({
      path: shotPath('tokens', 'bar'),
      clip: { x: 0, y: 0, width: 1080, height: 120 },
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.fill('[data-keep=chat]', 'reserve without calling');
    await page.keyboard.press('Enter');
    await until('T.chats[0]?.turns[0]&&!T.chats[0].turns[0].running');
    await wait();
    check(
      'chat: the short number',
      (await page.innerText('[data-pane=chat] .who1.cl')).includes('6.1k tokens'),
    );
    await evaluate(() =>
      api('post', { title: 'What happens when two people press at once?', text: '', chat: T.chat }),
    );
    await until('T.posts[0]?.comments[0]&&!T.posts[0].comments[0].running');
    await evaluate(() => {
      T.post = T.posts[0].id;
      return drawTalk();
    });
    await wait();
    check('inquiry: the same', (await page.locator('[data-pane=ask] .tok').innerText()) === '6.1k tokens');
    await page.screenshot({ path: shotPath('tokens', '1') });
    await page.click('[data-pane=ask] .tok');
    await wait();
    const x = await page.innerText('[data-pane=chat] .tok');
    check(
      'a click shows all of it, everywhere',
      x === 'new 5.2k, read again 38.2k, written 900' &&
        same(await page.locator('[data-pane=ask] .tok').innerText(), x),
    );
    await page.focus('[data-pane=ask] .tok');
    await page.screenshot({ path: shotPath('tokens', '2') });
    await evaluate(() => openSettings('agent'));
    await wait();
    await page.click('[data-toggle2=projectMap]');
    check(
      'the map switch turns on, and stays with the agent settings',
      (await evaluate(() => store.get('agent').projectMap)) === true &&
        (await page.getAttribute('[data-toggle2=projectMap]', 'aria-checked')) === 'true',
    );
    await page.screenshot({ path: shotPath('tokens', '3') });
    await page.click('[data-toggle2=projectMap]');
    await page.keyboard.press('Escape');
    await evaluate(() => setLang('ko'));
    await wait();
    await page.screenshot({ path: shotPath('tokens', '4') });
    await evaluate(() => setLang('en'));
    await evaluate(() => void allProjects());
    await page.waitForSelector('[data-hprepnew]');
    await page.click('[data-hprepnew]');
    await page.keyboard.type('Booking');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.pnew textarea');
    await page.keyboard.type('how');
    await page.keyboard.press('Enter');
    await until('prepNow().turns[0]&&!prepNow().turns[0].running');
    await wait();
    check('Prep too', (await page.locator('#prep .tok').count()) === 1);
    await page.click('#prep .tok');
    await wait();
    check('and it switches there', (await page.innerText('#prep .tok')) === '6.1k tokens');
    await page.screenshot({ path: shotPath('tokens', '5') });
  } catch (e) {
    await page.screenshot({ path: shotPath('tokens', 'stop') });
    throw e;
  }
  noErrors(errors);
  await browser.close();
  server.kill('SIGKILL');
}
screenTest(main);
