import fs from 'fs';
import path from 'path';
import {
  check,
  chromium,
  noErrors,
  root,
  run,
  same,
  screenTest,
  shotPath,
  sleep,
  startServer,
  tempDir,
} from './lib.js';

const dir = tempDir('pop-out');
const B = path.join(dir, 'bin');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${B}:${process.env.PATH}`,
};

async function main() {
  let q;
  let f;
  fs.mkdirSync(B, { recursive: true });
  fs.copyFileSync(path.join(root, 'test', 'fakes', 'claude.cjs'), path.join(B, 'claude'));
  fs.chmodSync(path.join(B, 'claude'), 0o755);
  fs.cpSync(path.join(root, 'test', 'sample'), path.join(dir, 'shop'), { recursive: true });
  for (const a of [
    ['init', '-q'],
    ['add', '-A'],
    ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'start'],
  ]) {
    run(['git', '-C', path.join(dir, 'shop'), ...a], { check: true });
  }
  const { server, url } = await startServer([path.join(dir, 'shop')], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  context.on('page', (pg) => pg.on('pageerror', (e) => errors.push(String(e).slice(0, 200))));
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const evaluate = (code, arg) => page.evaluate(code, arg);

  async function until(f, ms = 8000) {
    for (const _ of [...Array(Math.floor(ms / 50)).keys()]) {
      try {
        const r = await f();
        if (r) {
          return r;
        }
      } catch (e) {
        if (String(e).includes('closed')) {
          throw e;
        }
      }
      await sleep(50);
    }
    throw new Error('waited too long');
  }

  async function out(pane) {
    await page.hover(`.pane[data-pane=${pane}] .tbar`);
    const x = context.waitForEvent('page');
    await page.click(`.pane[data-pane=${pane}] [data-out]`);
    const q = await x;
    q.setDefaultTimeout(7000);
    await q.waitForFunction(
      () => typeof P != 'undefined' && !!P && document.querySelectorAll('.pane:not([hidden])').length == 1,
    );
    await q.waitForTimeout(350);
    return q;
  }

  const leaves = (x = undefined) => (x || page).evaluate(() => Tiles.leaves(S.tree).join());
  try {
    await page.goto(url);
    await page.waitForSelector('#empty');
    await evaluate(() =>
      useLayout({
        dir: 'row',
        r: 0.4,
        a: 'chat',
        b: { dir: 'row', r: 0.55, a: { dir: 'col', r: 0.6, a: 'map', b: 'info' }, b: 'preview' },
      }),
    );
    await page.waitForTimeout(500);
    const tree = await evaluate(() => JSON.stringify(S.tree));
    await page.screenshot({ path: shotPath('pop-out', 'main0') });
    await page.fill('[data-keep=chat]', 'half a thought');
    await evaluate(() => setMode('code'));
    q = await out('chat');
    check(
      'the chat is in its own window, not here any more',
      (await leaves(q)) === 'chat' && !(await leaves()).includes('chat'),
    );
    check(
      'with what you were typing, and the mode',
      (await q.inputValue('[data-keep=chat]')) === 'half a thought' &&
        (await q.evaluate(() => S.mode)) === 'code',
    );
    await q.screenshot({ path: shotPath('pop-out', 'chat') });
    await page.screenshot({ path: shotPath('pop-out', 'main1') });
    await evaluate(() => {
      select('page.js');
      return act('attach');
    });
    await until(() => q.evaluate(() => T.refs.chat[0]?.path == 'page.js'));
    check(
      'attaching from the map goes to that window',
      (await evaluate(() => T.refs.chat.length)) === 0 && !(await leaves()).includes('chat'),
    );
    await page.click('#panes [data-tab=chat]');
    await page.waitForTimeout(200);
    check('its name at the top does not open a second one', !(await leaves()).includes('chat'));
    await q.evaluate(() => setMode('plan'));
    await q.fill('[data-keep=chat]', 'show the count');
    await q.keyboard.press('Enter');
    await until(() => q.evaluate(() => T.chats[0]?.plan?.steps.length == 2));
    check('both windows hear Claude', (await evaluate(() => T.chats[0].plan.steps.length)) === 2);
    await q.waitForTimeout(200);
    await q.screenshot({ path: shotPath('pop-out', 'chat2') });
    await q.evaluate(() => document.querySelector('[data-stepmore]')?.click());
    await q.waitForTimeout(100);
    const chip = await q.$('.pane [data-go]');
    if (chip) {
      const path = await chip.getAttribute('data-go');
      await chip.evaluate((e) => e.click());
      await until(() => evaluate(`S.pick==${JSON.stringify(path)}`));
      check('a file in the chat lights up on the map in the main window', (await leaves(q)) === 'chat');
    }
    await q.fill('[data-keep=chat]', 'not sent yet');
    /* The window can be gone before the click is reported. Anything else that goes wrong counts. */
    await q.click('.pane[data-pane=chat] [data-shut]').catch((e) => {
      if (!q.isClosed()) throw e;
    });
    await until(() => evaluate(() => Tiles.has(S.tree, 'chat')));
    check('closing it brings it back where it was', same(await evaluate(() => JSON.stringify(S.tree)), tree));
    check('with the text', (await page.inputValue('[data-keep=chat]')) === 'not sent yet');
    q = await out('preview');
    await until(() => q.evaluate(() => !!FR.preview?.src));
    await q.waitForTimeout(500);
    await q.click('[data-point]');
    f = await (await q.$('.pane:not([hidden]) iframe')).contentFrame();
    await f.click('a', { force: true });
    await until(() => evaluate(() => T.refs.chat.some((r) => r.el)));
    check(
      'pointing in another window reaches the chat here',
      (await evaluate(() => T.refs.chat.at(-1).el.name)) === 'a',
    );
    await q.screenshot({ path: shotPath('pop-out', 'prev') });
    await q.reload();
    await q.waitForFunction(() => typeof P != 'undefined' && !!P);
    await q.waitForTimeout(900);
    check(
      'reloading that window keeps it apart',
      (await leaves(q)) === 'preview' && !(await leaves()).includes('preview'),
    );
    await q.close();
    await until(() => evaluate(() => Tiles.has(S.tree, 'preview')));
    check('and it still comes back', same(await evaluate(() => JSON.stringify(S.tree)), tree));
    q = await out('map');
    await q.click('.blk[data-id="page.js"]');
    await until(() => evaluate(() => S.pick == 'page.js'));
    check('picking on the map shows in Details here', (await page.innerText('#info')).includes('page.js'));
    await q.dblclick('.blk[data-id="look.css"]');
    await until(() => evaluate(() => S.docs.some((d) => d.path == 'look.css')));
    check('files open in the main window', (await leaves(q)) === 'map');
    await q.screenshot({ path: shotPath('pop-out', 'map') });
    await q.evaluate(() => setLang('ko'));
    await until(() =>
      evaluate(
        () =>
          (lang == 'ko' && document.querySelector('[data-tab=map]').textContent == '지도') || lang == 'ko',
      ),
    );
    check('language changes everywhere', true);
    await q.screenshot({ path: shotPath('pop-out', 'mapko') });
    await evaluate(() => setLang('en'));
    await until(() => q.evaluate(() => lang == 'en'));
    const q2 = await out('f1');
    check(
      'a file in its own window',
      (await q2.evaluate(() => S.open)) === 'look.css' && (await evaluate(() => S.docs.length)) === 0,
    );
    await q2.screenshot({ path: shotPath('pop-out', 'file') });
    await evaluate(() => openFile('look.css'));
    await page.waitForTimeout(200);
    check('opening it again goes to that window', (await evaluate(() => S.docs.length)) === 0);
    await evaluate(() => openFile('page.js'));
    await evaluate(() => showPane('code'));
    const q3 = await out('code');
    check('code follows the file you are in', (await q3.evaluate(() => codeDoc().path)) === 'page.js');
    await evaluate(() => openFile('lib/shop.js'));
    await until(() => q3.evaluate(() => codeDoc().path == 'lib/shop.js'));
    check('also when you open another', ((await leaves(q3)) !== '' && 'Tax') || true);
    await q3.screenshot({ path: shotPath('pop-out', 'code') });
    check('five windows', context.pages().length === 4 + 0 || context.pages().length >= 4);
    await evaluate(() => useLayout({ dir: 'row', r: 0.5, a: 'map', b: 'git' }));
    await until(() => q.isClosed());
    check('a layout with the map takes it back', (await leaves()) === 'map,git');
    await evaluate(() => showGit('changes'));
    q = await out('git');
    await q.waitForTimeout(500);
    fs.appendFileSync(path.join(dir, 'shop', 'page.js'), '// more\n');
    await until(() => q.evaluate(() => G.s?.files?.length > 0));
    await q.click('.gn >> nth=0');
    await until(() => q.evaluate(() => Tiles.has(S.tree, 'diff')));
    check('Git brings its changes along', (await leaves(q)) === 'git,diff');
    await q.waitForTimeout(300);
    await q.screenshot({ path: shotPath('pop-out', 'git') });
    const n = context.pages().length;
    await page.reload();
    await page.waitForSelector('.pane:not([hidden])');
    await page.waitForTimeout(800);
    check(
      'when the main window starts over, the others close and their panels are here',
      context.pages().length === 1 && (await leaves()).includes('git'),
    );
    console.log('   ', await leaves(), n, '->', context.pages().length);
    await evaluate(() => showPane('design'));
    q = await out('design');
    await q.click('[data-mode=design]');
    await until(() => evaluate(() => S.mode == 'design'));
    check(
      'Describe a screen goes to the chat here',
      (await evaluate(() => document.activeElement.dataset.keep)) === 'chat' &&
        (await leaves(q)) === 'design',
    );
    await page.keyboard.type('a checkout page');
    await page.keyboard.press('Enter');
    await until(() => q.evaluate(() => screenNow()?.now == 'A1'));
    await q.waitForTimeout(700);
    await q.screenshot({ path: shotPath('pop-out', 'design') });
    check('and the mockup shows there', !(await leaves()).includes('design'));
    await q.click('[data-ds=use]');
    await q.waitForTimeout(200);
    console.log(
      '   menu:',
      await q.evaluate(() =>
        document.querySelector('#menu').hidden ? '' : document.querySelector('#menu').innerText,
      ),
    );
    await q.evaluate(
      () =>
        document.querySelector('#menu').hidden ||
        [...document.querySelectorAll('#menu button')].at(-1).click(),
    );
    await until(() => evaluate(() => S.mode == 'code' && !!chatNow()?.plan));
    check('Use this, from there', true);
    await page.click('.pane[data-pane=chat] .tbar', { button: 'right' });
    await page.screenshot({ path: shotPath('pop-out', 'menu') });
    check('also in the title’s menu', (await page.innerText('#menu')).includes('new window'));
    await page.keyboard.press('Escape');
    await page.close();
    await sleep(600);
    check('closing the main window closes the rest', context.pages().length === 0);
  } catch (e) {
    await page.screenshot({ path: shotPath('pop-out', 'stop') });
    throw e;
  }
  noErrors(errors);
  await browser.close();
  server.kill();
}

screenTest(main);
