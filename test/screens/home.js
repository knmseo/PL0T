'use strict';

const fs = require('fs');
const path = require('path');
const {
  bigProject,
  check,
  chromium,
  exited,
  fake,
  noErrors,
  root,
  same,
  screenTest,
  shotPath,
  startServer,
  tempDir,
} = require('./lib.js');

const dir = tempDir('home');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
};

async function main() {
  fake('claude', path.join(dir, 'bin'));
  fs.mkdirSync(path.join(dir, 'code', 'empty'), { recursive: true });
  fs.cpSync(path.join(root, 'test', 'sample'), path.join(dir, 'code', 'shop'), { recursive: true });
  bigProject(path.join(dir, 'code', 'toys'));
  let { server, url } = await startServer([], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  let page = await context.newPage();
  await page.addInitScript(() =>
    addEventListener('DOMContentLoaded', () => {
      T.steps = true;
    }),
  );
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => (m.type() === 'error' ? errors.push(m.text()) : undefined));
  let evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const shot = (n) => page.screenshot({ path: shotPath('home', n) });
  const txt = (s) => page.innerText(s);
  const T = () => evaluate(() => JSON.stringify(K.tree));
  const tiles = () => evaluate(() => Tiles.leaves(K.tree).join());

  async function at(k, fx = 0.5, fy = 0.5) {
    const b = await (await page.$(k)).boundingBox();
    return [b.x + b.width * fx, b.y + b.height * fy];
  }

  async function dragto(a, b) {
    await page.mouse.move(...a);
    await page.mouse.down();
    await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    await page.mouse.move(...b);
    await page.waitForTimeout(30);
  }

  async function arrange() {
    await page.click('[data-add=chat]');
    check('click a name: it fills the sketch', (await tiles()) === 'chat');
    await page.click('[data-add=file]');
    check(
      'second one goes beside it',
      same(JSON.parse(await T()), { dir: 'row', r: 0.5, a: 'chat', b: 'file' }),
    );
    await dragto(await at('[data-add=git]'), await at('.tile[data-k=file]', 0.5, 0.9));
    check('shows where it will land', await page.isVisible('#sdrop'));
    await page.screenshot({ path: shotPath('home', 'drag') });
    await page.mouse.up();
    check(
      'drag a name in: lands under File',
      same(JSON.parse(await T()).b, { dir: 'col', r: 0.5, a: 'file', b: 'git' }),
    );
    await dragto(await at('.tile[data-k=chat]'), await at('.tile[data-k=git]'));
    await page.mouse.up();
    check('drag a tile onto another: they swap', (await tiles()) === 'git,file,chat');
    await dragto(await at('#sketch .split.row'), await at('#sketch', 0.7, 0.5));
    await page.mouse.up();
    check('drag a border: resized', Math.abs(JSON.parse(await T()).r - 0.7) < 0.03);
    await dragto(await at('.tile[data-k=chat]'), await at('#sketch', 0.5, 0.985));
    await page.mouse.up();
    check(
      'drag to the outer edge: whole width',
      JSON.parse(await T()).b === 'chat' && JSON.parse(await T()).dir === 'col',
    );
    const b4 = await T();
    await dragto(await at('.tile[data-k=chat]'), [5, 5]);
    await page.mouse.up();
    await dragto(await at('.tile[data-k=chat]'), await at('.tile[data-k=git]'));
    await page.keyboard.press('Escape');
    await page.mouse.up();
    check('dropped outside, or Escape: nothing changes', same(await T(), b4));
    await page.reload();
    await page.waitForSelector('.tile');
    check('an unopened sketch survives a reload', same(await T(), b4));
    await page.focus('.tile[data-k=git]');
    await page.keyboard.press('ArrowRight');
    check('arrows move between tiles', (await evaluate(() => K.at)) === 'file');
    await page.keyboard.press('Alt+Shift+ArrowLeft');
    check('and shortcuts move them', (await tiles()) === 'file,git,chat');
    const r0 = JSON.parse(await T()).a.r;
    await page.keyboard.press('Alt+Equal');
    check('grow', JSON.parse(await T()).a.r > r0);
    await page.keyboard.press('Delete');
    await page.keyboard.press('Alt+KeyG');
    check('delete, and a panel shortcut takes out', (await tiles()) === 'chat');
    await shot('sk1');
    await page.click('[data-ar=clear]');
    check('clear', (await evaluate(() => K.tree)) == null);
    await page.click('[data-add=code]');
    await page.click('[data-ar=open]');
    check(
      'only Code: says what is missing',
      (await txt('#note')).includes('one more panel') && (await evaluate(() => S.tree)) == null,
    );
    await evaluate(() =>
      setSketch({ dir: 'row', r: 0.3, a: { dir: 'col', r: 0.4, a: 'code', b: 'file' }, b: 'map' }),
    );
    await page.waitForTimeout(100);
    await shot('sk2');
    await page.click('[data-ar=open]');
    check(
      'File and Code stay away until needed',
      (await evaluate(() => Object.keys(placed.panes).join())) === 'map',
    );
    await evaluate(() => openFile('index.html'));
    check(
      'then open where they were put',
      (await evaluate(() => JSON.stringify(S.tree))) ===
        '{"dir":"row","r":0.3,"a":{"dir":"col","r":0.4,"a":"code","b":"f1"},"b":"map"}',
    );
    await evaluate(() => closePane('f1'));
    await evaluate(() => openFile('pages/mail.html'));
    check(
      'also for the next file',
      (await evaluate(() => JSON.stringify(S.tree))).replace('f2', 'f1') ===
        '{"dir":"row","r":0.3,"a":{"dir":"col","r":0.4,"a":"code","b":"f1"},"b":"map"}',
    );
    await page.screenshot({ path: shotPath('home', 'places') });
    await page.click('#bPanes');
    await page.click('#menu button:has-text("Arrange panels")');
    check(
      'the sketch starts as what was open',
      (await T()) === '{"dir":"row","r":0.3,"a":{"dir":"col","r":0.4,"a":"code","b":"file"},"b":"map"}',
    );
    await shot('sk3');
    await evaluate(() => setSketch({ dir: 'row', r: 0.4, a: 'git', b: 'diff' }));
    await page.click('[data-ar=save]');
    await page.keyboard.type('Review');
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-ar=use]');
    await page.click('[data-add=info]');
    await page.click('[data-ar=edit]');
    check(
      'edit brings the saved one back',
      (await tiles()) === 'git,diff' && (await txt('#sfrom')) === 'Review',
    );
    await page.click('[data-add=chat]');
    await page.click('[data-ar=save]');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    check(
      'save under the same name: updated',
      ['git,diff,chat', 'git,chat,diff'].includes(
        await evaluate(() => named().length == 1 && Tiles.leaves(named()[0].tree).join()),
      ),
    );
    await evaluate(() => document.activeElement.blur());
    await shot('sk4');
    await page.keyboard.press('1');
    await page.waitForTimeout(200);
    check(
      'press 1: opens it',
      (await evaluate(() => Object.keys(placed.panes).sort().join())) === 'chat,diff,git',
    );
    await evaluate(() => closeAll());
    await page.click('[data-ar=drop]');
    await page.click('.sure [data-y]');
    await page.waitForTimeout(100);
    check('delete a layout', (await evaluate(() => named().length)) === 0);
    await page.click('.cta');
    check(
      'main button: back to the last panels',
      (await evaluate(() => Object.keys(placed.panes).sort().join())) === 'chat,diff,git',
    );
    await evaluate(() => useLayout('map'));
  }

  await page.goto(url);
  await page.waitForSelector('#home .hin');
  check(
    'first start: blank, one button',
    (await txt('#home')).includes('Open your first project') &&
      !(await page.isVisible('#panes')) &&
      !(await page.isVisible('main')),
  );
  await shot('first');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#hpath');
  check('browse starts at home', same(await page.inputValue('#hpath'), dir));
  check('hidden folders are left out', !(await txt('.hlist')).includes('.config'));
  check('a home folder can’t be opened', await page.isDisabled('.acts .main'));
  await page.click('.hrow:has-text("code/")');
  await page.waitForFunction(() => document.getElementById('hpath').value.endsWith('/code'));
  check('git folders can be opened right away', await page.$('[data-hopen$="/toys"]'));
  await shot('browse');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Backspace');
  await page.waitForFunction(() => !document.getElementById('hpath').value.endsWith('/code'));
  check('backspace goes up', true);
  await page.fill('#hpath', '/nope/x');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.warn');
  check('a wrong path is explained', (await txt('.warn')).includes('doesn’t exist'));
  await page.fill('#hpath', `"${dir}/code/toys"`);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.acts .main').textContent.includes('toys'));
  await page.click('.acts .main');
  await page.waitForSelector('#empty [data-add]');
  await page.waitForTimeout(200);
  check(
    'project opens without panels: names to add, an empty sketch',
    (await evaluate(() => Object.keys(placed.panes).length)) === 0 &&
      (await page.locator('#empty [data-add]').count()) === 11 &&
      (await page.locator('.tile').count()) === 0 &&
      !(await txt('#empty')).includes('Start where') &&
      (await page.isDisabled('[data-ar=open]')),
  );
  check('top line is quiet too', !(await page.isVisible('#panes')) && (await page.isVisible('#bFind')));
  await shot('choose');
  await arrange();
  await evaluate(() => setLang('ko'));
  await evaluate(() => closeAll());
  await evaluate(() =>
    setSketch({ dir: 'row', r: 0.4, a: 'map', b: { dir: 'col', r: 0.5, a: 'file', b: 'chat' } }),
  );
  await shot('ko1');
  await evaluate(() => {
    setLang('en');
    return useLayout('map');
  });
  await page.waitForTimeout(150);
  check('opens just what was arranged', (await evaluate(() => Object.keys(placed.panes).join())) === 'map');
  const n1 = await evaluate(() => map.blocks.length);
  await shot('look');
  await page.dblclick('.blk[data-id="share-worker.js"]');
  await page.waitForTimeout(150);
  check(
    'a file opens by itself, code is one click away',
    (await evaluate(() => Object.keys(placed.panes).join())) === 'map,f1' &&
      (await page.$('.crumb [data-show=code]')),
  );
  await page.click('.crumb [data-show=code]');
  check('and opens', await evaluate(() => !!placed.panes.code));
  await shot('file');
  await page.keyboard.press('Alt+BracketRight');
  await page.waitForTimeout(100);
  const n2 = await evaluate(() => map.blocks.length);
  await page.keyboard.press('Alt+BracketLeft');
  await page.keyboard.press('Alt+BracketLeft');
  await page.waitForTimeout(100);
  const n0 = await evaluate(() => map.blocks.length);
  check(`more and less on screen (${n0}, ${n1}, ${n2} blocks)`, n0 < n1 && n1 < n2);
  await shot('min');
  await page.keyboard.press('Alt+BracketRight');
  await page.click('#bPanes');
  await shot('menu');
  await page.keyboard.press('Escape');
  await evaluate(() => useLayout({ dir: 'row', r: 0.5, a: 'map', b: 'chat' }));
  await page.click('[data-tab=git]');
  await page.click('#bPanes');
  await page.click('#menu button:has-text("Save this layout")');
  await page.keyboard.type('My setup');
  await page.keyboard.press('Enter');
  await page.click('#bPanes');
  await page.click('#menu button:has-text("Arrange panels")');
  check(
    'saved layout is offered',
    (await txt('#empty')).includes('My setup') && (await txt('#empty')).includes('Start where you left off'),
  );
  await shot('saved');
  await page.click('#empty [data-ar=use]');
  check('and restores', (await evaluate(() => Object.keys(placed.panes).sort().join())) === 'chat,git,map');
  await page.reload();
  await page.waitForSelector('.pane:not([hidden])');
  check(
    'a page reload carries on',
    (await evaluate(() => Object.keys(placed.panes).sort().join())) === 'chat,git,map',
  );
  await evaluate(() => setLook({ theme: 'tokyo' }));
  await evaluate(() => setLang('ko'));
  await page.waitForTimeout(500);
  await shot('ko');
  await page.click('#name');
  await page.click('#menu button:has-text("모든")');
  await page.waitForSelector('#home .hrow');
  check(
    'back to the list, project remembered',
    (await txt('#home')).includes('toys') && (await txt('#home')).includes('code'),
  );
  await page.click('[data-hbrowse]');
  await page.click('.hrow:has-text("shop/")');
  await page.waitForFunction(() => document.getElementById('hpath').value.endsWith('/shop'));
  await page.click('.acts .main');
  await page.waitForSelector('#empty [data-add]');
  check(
    'another project, own state',
    (await txt('#empty h1')) === 'shop' &&
      !(await txt('#empty')).includes('하던 곳에서') &&
      (await txt('#empty')).includes('My setup'),
  );
  await evaluate(() => useLayout({ dir: 'row', r: 0.5, a: 'map', b: 'chat' }));
  await page.click('[data-mode=code]');
  await page.fill('[data-keep=chat]', 'add it');
  await page.keyboard.press('Enter');
  await page.waitForSelector('[data-more]');
  const x = await txt('.turn');
  await page.waitForTimeout(100);
  await shot('turn');
  await page.click('[data-more]');
  check(
    'relaxed answers fold the details',
    !x.includes('A plain number') && (await txt('.turn')).includes('A plain number'),
  );
  await page.fill('[data-keep=chat]', 'slow one');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !!running());
  await page.click('#name');
  await page.click('#menu button:has-text("toys")');
  await page.waitForSelector('.sure');
  check('asks before leaving a running Claude', true);
  await page.click('.sure [data-n]');
  await evaluate(() => stopRun());
  await page.waitForFunction(() => !running(), undefined, { timeout: 9000 });
  await evaluate(() => setLang('en'));
  await page.click('#name');
  await page.click('#menu button:has-text("toys")');
  await page.waitForSelector('#empty .cta');
  await page.waitForFunction(() => P.name == 'toys');
  check(
    'the main button is ready to press',
    (await evaluate(() => document.activeElement.className)) === 'main cta' &&
      (await page.locator('#empty .main').count()) === 1,
  );
  await page.waitForTimeout(400);
  server.kill();
  await exited(server);
  ({ server, url } = await startServer([], env));
  const context2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await context2.newPage();
  await page.addInitScript(() =>
    addEventListener('DOMContentLoaded', () => {
      T.steps = true;
    }),
  );
  page.on('pageerror', (e) => errors.push(String(e)));
  evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  await page.goto(url);
  await page.waitForSelector('#home .hrow');
  check(
    'after a restart: theme, language and projects are kept',
    (await evaluate(() => lookPref().theme)) === 'tokyo' &&
      (await evaluate(() => lang)) === 'en' &&
      (await page.locator('#home .hrow').count()) === 2,
  );
  await page.screenshot({ path: shotPath('home', 'list') });
  await page.keyboard.press('Enter');
  await page.waitForSelector('#empty .cta');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check(
    'Enter, Enter: back where you were',
    (await evaluate(() => P.name)) === 'toys' &&
      (await evaluate(() => Object.keys(placed.panes).sort().join())) === 'chat,git,map',
  );
  await page.keyboard.press('Alt+KeyO');
  await page.waitForSelector('#home .hrow');
  fs.rmSync(path.join(dir, 'code', 'shop'), { recursive: true, force: true });
  await page.reload();
  await page.waitForSelector('#home .hrow');
  check('a missing project is marked', (await page.innerText('#home')).includes('not found'));
  await page.hover('.hline:has-text("shop") >> nth=0');
  await page.click('.hline:has-text("shop") [data-hforget] >> nth=0');
  await page.waitForFunction(() => document.querySelectorAll('#home .hrow').length == 2);
  check('and can be taken off', true);
  await page.keyboard.press('Control+,');
  check('settings work before a project is open', await page.isVisible('.box'));
  await page.click('[data-sec=look]');
  await page.waitForTimeout(100);
  await page.screenshot({ path: shotPath('home', 'set') });
  await page.click('[data-sec=general]');
  await page.selectOption('[data-openwith]', 'last');
  await page.keyboard.press('Escape');
  check('escape', !(await page.isVisible('#settings')));
  await page.click('#home .hrow');
  await page.waitForSelector('.pane:not([hidden])');
  check('can be set to skip the choice', (await evaluate(() => Object.keys(placed.panes).length)) === 3);
  let r = await context2.request.get(url.split('?')[0]);
  check('settings stay out of a page without the key', !(await r.text()).includes('PREFS ='));
  r = await context2.request.get(`${url.split('?')[0]}api/browse?path=/`);
  check('folders need the key', r.status() === 403);
  await page.setViewportSize({ width: 390, height: 800 });
  await evaluate(() => closeAll());
  await page.waitForTimeout(100);
  await page.screenshot({ path: shotPath('home', 'ph') });
  check('phone', (await evaluate(() => document.documentElement.scrollWidth)) <= 390);
  noErrors(errors);
  await browser.close();
  server.kill();
}

screenTest(main);
