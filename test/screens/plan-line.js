import fs from 'fs';
import path from 'path';
import {
  check,
  chromium,
  fake,
  noErrors,
  root,
  run,
  same,
  screenTest,
  shotPath,
  startServer,
  tempDir,
  times,
} from './lib.js';

const dir = tempDir('plan-line');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
  FAKE_LOG: path.join(dir, 'log'),
};

async function main() {
  let m;
  let s;
  fake('claude', path.join(dir, 'bin'));
  const project = path.join(dir, 'shop');
  fs.cpSync(path.join(root, 'test', 'sample'), project, { recursive: true });
  const seed = `const {Agent}=await import('${root}/core/agent/agent.js'),P=await import('${root}/shared/plan.js'),A=new Agent(${JSON.stringify(project)},()=>{});const mk=(id,g,n,d,at)=>{let t='pl0t 1 | '+g+'\\n';for(let i=1;i<=n;i++){if(i%4===1)t+='part p'+i+' | Part '+(1+(i>>2))+'\\n';t+='step s'+i+' | '+['Count the items','Show the count','Remember the cart after a reload','Style the count','Write a test','Undo the last change'][(i-1)%6]+'\\nabout | Does **one** thing.\\ncheck | It works after a reload\\nedit a'+i+' page.js#draw() | prints the count | people look at the total\\n'};const doc=P.parse(t).doc,plan=P.flat?P.flat(doc):null;plan.steps.forEach((s,i)=>s.done=i<d);return {id,title:g,at,active:at,session:null,plan,turns:[]}};A.data.chats=[mk('c1','Show how many items are in the cart',8,2,5),mk('c2','Redo the header',3,3,2)];A.flush();process.exit()`;
  run(['node', '--input-type=module', '-e', seed], { env: env, check: true });
  const { server, url } = await startServer([project], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' ? errors.push(m.text()) : undefined));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const wait = (ms = 200) => page.waitForTimeout(ms);
  const shot = (n) => page.screenshot({ path: shotPath('plan-line', n) });
  const clip = () => evaluate(() => navigator.clipboard.readText());
  const box = (s) =>
    page.$eval(s, (e) => {
      const r = e.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2, r.x, r.y, r.width, r.height];
    });
  const until = () => evaluate(() => chatNow().plan.steps.findIndex((s) => s.id == chatNow().plan.until));
  const idle = () => page.waitForFunction(() => !running() && !T.chats.some((c) => c.building));
  try {
    await page.goto(url);
    await page.waitForFunction(() => typeof P != 'undefined' && P && !document.querySelector('#line').hidden);
    await wait();
    await shot('start');
    check(
      'the line is there before any panel is open, with the newest plan',
      (await page.locator('#line li button[data-i]').count()) === 8 &&
        (await evaluate(() => T.chat)) === 'c1',
    );
    for (const l of ["'map'", "'chat'", "{dir:'row',r:.5,a:'map',b:'chat'}"]) {
      await evaluate(`useLayout(${l})`);
      await wait(100);
      check('it is there', await page.isVisible('#line'));
    }
    check('and with any panels', true);
    m = await box('#main');
    const l = await box('#line');
    check('beside them, not over them', l[2] + l[4] <= m[2] + 1);
    await page.hover('#line [data-i="3"]');
    await wait(100);
    check('its name shows under the mouse', '4. Style the count' === (await page.innerText('#lineTip')));
    await shot('hover');
    await page.click('#line [data-i="3"]');
    await wait();
    let x = await page.innerText('#stepbox');
    check(
      'pressing a dot shows what is in the step',
      [
        'Step 4 / 8',
        'Does one thing',
        'It works after a reload',
        'prints the count',
        'people look at the total',
      ].every((k) => x.includes(k)) && 'Style the count' === (await page.inputValue('#stepbox textarea')),
    );
    await shot('step');
    await page.click('#stepbox [data-ln=stophere]');
    await wait(250);
    check(
      'stop here',
      (await until()) === 3 &&
        (await page.getAttribute('.lstop', 'aria-valuenow')) === '4' &&
        (await page.locator('#line li.go').count()) === 2,
    );
    await page.click('#stepbox [data-ln=next]');
    await wait();
    check('on to the next one', (await page.innerText('#stepbox')).includes('Step 5 / 8'));
    await page.keyboard.press('Escape');
    await wait();
    check(
      'Escape closes it, back on its dot',
      (await page.isHidden('#stepbox')) && (await evaluate(() => document.activeElement.dataset.i)) === '4',
    );
    s = await box('.lstop');
    const d = await box('#line [data-i="6"]');
    await page.mouse.move(s[0], s[1]);
    await page.mouse.down();
    await page.mouse.move(s[0], s[1] + 20, { steps: 3 });
    await page.mouse.move(d[0], d[1] + d[5] / 2, { steps: 5 });
    await shot('drag');
    await page.mouse.up();
    await wait(250);
    check('drag the mark to another step', (await until()) === 6);
    check(
      'Build says the same',
      (await evaluate(() => S.mode)) === 'code'
        ? (await page.innerText('[data-pane=chat] .t4')).includes('Build steps 3 to 7')
        : (await page.getAttribute('#line [data-ln=build]', 'data-tip')).includes('steps 3 to 7'),
    );
    await page.focus('.lstop');
    await page.keyboard.press('ArrowUp');
    await wait(250);
    check('arrows move the mark too', (await until()) === 5);
    await page.keyboard.press('Alt+KeyS');
    await wait(100);
    check('Alt S goes to the next step', (await evaluate(() => document.activeElement.dataset.i)) === '2');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('KeyS');
    await wait(250);
    check('S stops there', (await until()) === 3);
    await page.click('#line [data-i="2"]');
    await page.fill('#stepbox textarea', 'Keep the cart');
    await page.keyboard.press('Enter');
    await wait(250);
    check('rename it in place', (await evaluate(() => chatNow().plan.steps[2].title)) === 'Keep the cart');
    await page.click('#stepbox [data-cp^=step]');
    await wait(100);
    x = await clip();
    check('copy a step', x.startsWith('3. Keep the cart') && x.includes('prints the count'));
    await page.click('#stepbox [data-ln=tick]');
    await wait(250);
    check(
      'mark it done',
      (await evaluate(() => chatNow().plan.steps[2].done)) &&
        (await page.locator('#line li.done').count()) === 3,
    );
    await page.click('#stepbox [data-ln=tick]');
    await wait(250);
    await page.mouse.click(900, 300);
    await wait();
    check('a click elsewhere closes it', await page.isHidden('#stepbox'));
    await page.click('#line [data-ln=wide]');
    await wait(250);
    check(
      'names beside the dots, when wanted',
      (await page.innerText('#line')).includes('Keep the cart') &&
        (await page.innerText('#line')).includes('Part 1'),
    );
    await shot('wide');
    await page.click('#line [data-ln=wide]');
    await page.click('.lplan');
    await wait();
    await shot('plan');
    await page.click('#stepbox [data-cp=plan]');
    await wait(100);
    check('copy the plan', (await clip()).startsWith('pl0t 1 | Show how many'));
    await page.click('[data-lnplan=c2]');
    await wait(250);
    check(
      'choose another plan there',
      (await evaluate(() => T.chat)) === 'c2' && (await page.innerText('#line .lfoot')).includes('done'),
    );
    await page.click('[data-allchats]');
    await wait(100);
    await shot('chats');
    await page.click('#menu button:has-text("Show how many")');
    await wait(250);
    check('or from the chat’s name', (await evaluate(() => T.chat)) === 'c1');
    await page.click('.lplan');
    await page.click('#stepbox [data-ln=add]');
    await page.keyboard.type('Say thanks');
    await page.keyboard.press('Enter');
    await wait(300);
    check('add a step', (await evaluate(() => chatNow().plan.steps.at(-1).title)) === 'Say thanks');
    await page.click('#stepbox [data-ln=cut]');
    await page.click('.sure [data-y]');
    await wait(300);
    check('and remove it', (await evaluate(() => chatNow().plan.steps.length)) === 8);
    check(
      'nothing to choose above the prompt',
      (await page.locator('[data-stopat],.tdrow,.plrow').count()) === 0,
    );
    await page.click('[data-mode=code]');
    await wait();
    await shot('code');
    check(
      'just what is next',
      (await page.innerText('.todo')).includes('Keep the cart') &&
        (await page.locator('.todo button').count()) === 1,
    );
    await page.click('#line [data-ln=build]');
    await page.waitForSelector('#line .busy');
    await shot('build');
    await idle();
    await wait(300);
    check(
      'Build runs up to the mark',
      (await evaluate(() =>
        chatNow()
          .plan.steps.map((s) => +s.done)
          .join(''),
      )) === '11110000',
    );
    await shot('built');
    await page.click('.turn:last-child [data-cp^=turn]');
    await wait(100);
    x = await clip();
    check(
      'copy an answer',
      x.includes('Done, the count is shown.') && x.includes('The page now shows the count'),
    );
    await page.click('.pane[data-pane=chat] .tbar .cp');
    await wait(100);
    check('copy the whole chat', times(await clip(), 'Claude: ') === 2);
    if (await page.locator('.prebox').count()) await page.hover('.prebox');
    await evaluate(() => void sendChat('count, tricky', { mode: 'code', refs: [] }));
    await page.waitForSelector('.askbox .own');
    await idle();
    await wait();
    await shot('ask');
    await page.fill('.askbox .own', 'Neither, put it in the footer');
    check('Send wakes up when you type', await page.isEnabled('.askbox [data-answers]'));
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => chatNow().turns.at(-1).text.includes('footer'));
    await idle();
    check(
      'your own answer to a single question',
      (await evaluate(() => chatNow().turns.at(-1).text)) === 'Which way?\nNeither, put it in the footer',
    );
    await evaluate(() => void sendChat('count, tricky', { mode: 'code', refs: [] }));
    await page.waitForFunction(() => chatNow().turns.at(-1).text == 'count, tricky' && !running());
    await wait();
    await page.fill('.askbox:not(.past) .own', 'but bigger');
    await page.click('.askbox:not(.past) .opt');
    await page.waitForFunction(() => chatNow().turns.at(-1).text.startsWith('Which way?'));
    await idle();
    check(
      'a pick takes your note along',
      (await evaluate(() => chatNow().turns.at(-1).text)) === 'Which way?\nLeft\nbut bigger',
    );
    await evaluate(() => {
      openFile('page.js');
      return showPane('code');
    });
    await wait(300);
    await page.click('.pane[data-pane=code] .tbar .cp');
    await wait(100);
    check('copy a file', same(await clip(), fs.readFileSync(path.join(project, 'page.js'), 'utf8')));
    await shot('codepane');
    for (const sz of [
      [1000, 560],
      [390, 800],
    ]) {
      await page.setViewportSize({ width: sz[0], height: sz[1] });
      await wait(300);
      await shot(`sz${sz[0]}`);
      check(`fits at ${sz[0]}`, (await evaluate(() => document.documentElement.scrollWidth)) <= sz[0]);
      await page.click('#line [data-i="4"]');
      await wait();
      const bx = await box('#stepbox');
      check(`the step fits at ${sz[0]}`, bx[2] + bx[4] <= sz[0] && bx[3] + bx[5] <= sz[1]);
      await shot(`szs${sz[0]}`);
      await page.keyboard.press('Escape');
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await evaluate(() => setLang('ko'));
    await evaluate(() => useLayout({ dir: 'row', r: 0.5, a: 'map', b: 'chat' }));
    await page.click('#line [data-i="5"]');
    await wait(300);
    await shot('ko');
  } catch (e) {
    await page.screenshot({ path: shotPath('plan-line', 'stop') });
    throw e;
  }
  noErrors(errors);
  await browser.close();
  server.kill();
}

screenTest(main);
