'use strict';

const fs = require('fs');
const path = require('path');
const {
  check,
  chromium,
  noErrors,
  root,
  run,
  same,
  screenTest,
  shotPath,
  startServer,
  tempDir,
} = require('./lib.js');

const dir = tempDir('github');
const HUB = path.join(dir, 'hub');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
  FAKE_HUB: HUB,
  GIT_CONFIG_GLOBAL: path.join(dir, 'config'),
};

function sh(d, ...a) {
  return run(['git', '-C', d, ...a], { env: env }).stdout.trim();
}

function db() {
  return JSON.parse(fs.readFileSync(path.join(HUB, 'db.json'), 'utf8'));
}

function setdb(f) {
  const d = db();
  f(d);
  fs.writeFileSync(path.join(HUB, 'db.json'), JSON.stringify(d));
}

async function main() {
  for (const d of ['/bin', '/code', '/hub/boss', '/hub/hans']) {
    fs.mkdirSync(dir + d, { recursive: true });
  }
  for (const [a, b] of [
    ['fake-gh.js', 'gh'],
    ['fake-claude.js', 'claude'],
  ]) {
    fs.copyFileSync(path.join(root, 'test', a), path.join(dir, 'bin', b));
    fs.chmodSync(path.join(dir, 'bin', b), 0o755);
  }
  fs.writeFileSync(
    path.join(dir, 'config'),
    `[user]
name=Hans
email=h@x.y
[init]
defaultBranch=main
[url "${HUB}/"]
insteadOf=https://github.com/
`,
  );
  const R = path.join(dir, 'code', 'shop');
  fs.cpSync(path.join(root, 'test', 'sample'), R, { recursive: true });
  sh(dir, 'init', '-q', R);
  sh(R, 'add', '-A');
  sh(R, 'commit', '-qm', 'start');
  run(['git', 'clone', '-q', '--bare', R, path.join(HUB, 'boss', 'toys.git')], { env: env });
  fs.writeFileSync(
    path.join(HUB, 'db.json'),
    JSON.stringify({
      me: 'hans',
      id: 100,
      n: 0,
      repos: [{ repo: 'boss/toys', perm: { pull: true }, note: 'Wooden toys' }],
      prs: [],
      issues: [],
      people: ['hans', 'boss', 'mina'],
      checks: [
        { name: 'test', status: 'completed', conclusion: 'success', html_url: 'https://github.com/x' },
      ],
    }),
  );
  fs.writeFileSync(path.join(HUB, 'signed-out'), '');
  const { server, url } = await startServer([R], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.addInitScript(() =>
    addEventListener('DOMContentLoaded', () => {
      T.steps = true;
    }),
  );
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e) + (e.stack || '').slice(0, 500)));
  page.on('console', (m) => (m.type() === 'error' ? errors.push(m.text()) : undefined));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const shot = (n) => page.screenshot({ path: shotPath('github', n) });
  const txt = (s) => page.innerText(s);
  const idle = () =>
    page.waitForFunction(
      () =>
        !G.now &&
        !loading &&
        !!G.s &&
        (G.tab !== 'github' || (!!Q.s && (!Q.s.base || !!Q.list))) &&
        (!isHub(G.view) || !!G.d),
      undefined,
      { timeout: 20000 },
    );

  async function click(s, k = {}) {
    await page.click(s, k);
    await page.waitForTimeout(120);
    await idle();
  }

  const menu = (x) => page.click(`#menu button:has-text("${x}")`);
  const GP = '[data-pane=git] ';
  const DP = '[data-pane=diff] ';
  await page.goto(url);
  await page.waitForSelector('#empty [data-add]');
  await page.evaluate(() => useLayout({ dir: 'row', r: 0.4, a: 'git', b: 'diff' }));
  await click('[data-gtab=github]');
  check(
    'signed out: says so, with the way in',
    (await txt(GP)).includes('aren’t signed in') && (await page.$(`${GP}[data-accounts2]`)),
  );
  fs.rmSync(path.join(HUB, 'signed-out'));
  await click('[data-g=hubAgain]');
  check('not on GitHub yet', (await txt(GP)).includes('isn’t on GitHub yet'));
  await shot('none');
  await page.click('[data-g=publish]');
  check('private unless you say so', !(await page.isChecked('.sure input[type=checkbox]')));
  await page.click('.sure .main');
  await page.waitForFunction(() => Q.s && Q.s.base, undefined, { timeout: 15000 });
  await idle();
  check('published, private', db().repos.at(-1).repo === 'hans/shop' && db().repos.at(-1).private);
  check('lists are empty', (await txt(GP)).includes('No open pull requests'));
  await page.click('[data-hkind=issues]');
  await idle();
  await click('[data-g=newIssue]');
  await page.fill('[data-keep=istitle]', 'Show the cart count');
  await page.fill(
    '[data-keep=isbody]',
    'People can’t see it. See https://example.com/a?b=1 and <img src=x onerror=alert(1)>',
  );
  await page.click('.hnew button.main');
  await page.waitForFunction(() => G.view.hub == 'issue' && G.d && G.d.n);
  await idle();
  check(
    'issue created and shown, links work, markup doesn’t',
    (await page.$(`${DP}.md a[href="https://example.com/a?b=1"]`)) && !(await page.$(`${DP}.md img`)),
  );
  await shot('issue');
  await page.click(`${DP}[data-g=planIssue]`);
  check(
    'plan this: waits in the prompt, nothing sent',
    (await page.inputValue('.t4 [data-keep=chat]')).startsWith('#1 Show the cart count') &&
      (await evaluate(() => S.mode)) === 'plan' &&
      (await evaluate(() => T.chats.length)) === 0,
  );
  await page.focus('.t4 [data-keep=chat]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#line li');
  check('chat remembers the issue', (await evaluate(() => chatNow().issue.n)) === 1);
  await evaluate(() =>
    (() => {
      const c = chatNow();
      c.plan.steps = [{ id: 'a', title: 'Count the items', files: ['page.js', 'extra.js'], done: false }];
      savePlan(c);
    })(),
  );
  await evaluate(() => gitDo('branch', { name: 'cart-count' }));
  await idle();
  await page.click('[data-mode=code]');
  await page.click('[data-run]');
  await page.waitForFunction(
    () =>
      T.chats.some((c) => c.turns.some((t) => t.step)) &&
      T.chats.every((c) => !c.building && c.turns.every((t) => !t.running)),
    undefined,
    { timeout: 15000 },
  );
  await page.waitForTimeout(700);
  await click('[data-gcommit]');
  await page.click('[data-gform] .main');
  await page.waitForTimeout(900);
  await idle();
  await click('[data-gtab=github]');
  await page.click('[data-hkind=prs]');
  await idle();
  check('offers a pull request for this branch', (await txt(GP)).includes('cart-count'));
  await click('[data-g=newPr]');
  check(
    'title and text come from the plan and the issue',
    (await page.inputValue('[data-keep=prtitle]')) === 'Show how many items are in the cart' &&
      (await page.inputValue('[data-keep=prbody]')) === '- Count the items\n\nCloses #1',
  );
  await shot('new');
  await page.click('.hnew button.main');
  await page.waitForFunction(() => G.view.hub == 'pr' && G.d && G.d.n, undefined, { timeout: 15000 });
  await idle();
  const N = await evaluate(() => G.d.n);
  check(
    'created, pushed, opened',
    sh(path.join(HUB, 'hans', 'shop.git'), 'branch', '--list', 'cart-count') !== '' &&
      (await txt(DP)).includes('Ready to merge'),
  );
  check(
    'lights its files on the map',
    (await evaluate(() => [...S.lit].sort().join())) === 'extra.js,page.js',
  );
  await shot('pr');
  check('own pull request: no approve button', !(await page.$(`${DP}button[value=approve]`)));
  await page.fill(`${DP}[data-keep^="hub:"]`, 'Please look');
  await page.click(`${DP}button[value=comment]`);
  await page.waitForSelector(`${DP}.cm:has-text("Please look")`);
  check('comment, box empties', (await page.inputValue(`${DP}[data-keep^="hub:"]`)) === '');
  await page.click('[data-htab=files]');
  await page.waitForSelector(`${DP}.dl.add`);
  await page.click(`${DP}.dl.add i[data-hline] >> nth=0`);
  await page.keyboard.type('Is this right?');
  await page.click('.nt button.main');
  await page.waitForSelector('.nt .cm:has-text("Is this right?")');
  await page.click('[data-hanswer]');
  await page.keyboard.type('Yes');
  await page.click('.nt button.main');
  await page.waitForSelector('.nt .cm:has-text("Yes")');
  check(
    'line comment and reply sit under the line',
    (await evaluate(() => document.querySelectorAll('.nt .cm').length)) === 2,
  );
  await shot('files');
  await page.click('[data-hfix]');
  check(
    'fix in chat: comment and file, not sent',
    (await page.inputValue('.t4 [data-keep=chat]')).includes('Is this right?') &&
      (await evaluate(() => T.refs.chat.length)) === 1 &&
      (await evaluate(() => S.mode)) === 'code',
  );
  await evaluate(() =>
    (() => {
      T.draft.chat = '';
      T.refs.chat = [];
      bodyOf('chat').querySelector('.t4 textarea').value = '';
      drawTalk();
    })(),
  );
  await page.click(`${DP}[data-gmenu^="hub:"]`);
  await menu('Ask for a review');
  await page.waitForSelector('#menu button:has-text("mina")');
  await menu('mina');
  await page.waitForTimeout(500);
  await idle();
  check('ask a teammate for a review', same(db().prs[0].asked, ['mina']));
  await page.click('[data-htab=checks]');
  check('checks', (await txt(`${DP}.scroll`)).includes('test'));

  function mate(d) {
    d.me = 'mina';
    d.repos.at(-1).perm = { admin: false, maintain: false, push: true };
  }

  setdb(mate);
  await click('[data-gtab=changes]');
  await click('[data-gtab=github]');
  await evaluate(() => loadHub(true));
  await idle();
  check('teammate sees it wants their review', (await txt(GP)).includes('wants your review'));
  await click('.ptitle >> nth=0');
  await page.click('[data-htab=talk]');
  check(
    'teammate: no merge, told who merges',
    !(await page.$('[data-g=mergePr]')) && (await txt(DP)).includes('owner merges: hans'),
  );
  await page.fill(`${DP}[data-keep^="hub:"]`, 'Rename it');
  await page.click(`${DP}button[value=changes]`);
  await page.waitForSelector(`${DP}.tag.warn`);
  check('asks for changes shows at the top', (await txt(DP)).includes('Changes wanted by: mina'));
  await shot('review');
  await page.click(`${DP}button[value=approve]`);
  await page.waitForSelector(`${DP}.tag:has-text("approved")`);

  function own(d) {
    d.me = 'hans';
    d.repos.at(-1).perm = { admin: true, push: true };
  }

  setdb(own);
  await evaluate(() => loadHub(true));
  await idle();
  await evaluate(`lookHub({hub:'pr',n:${N}})`);
  await idle();
  await page.click('[data-g=mergePr]');
  await page.check('.sure input[value=squash]');
  await page.check('.sure input[type=checkbox]');
  await shot('merge');
  await page.click('.sure .main');
  await page.waitForSelector('[data-g=leaveMerged]', { timeout: 15000 });
  await idle();
  check(
    'owner merges as one commit, branch gone',
    db().prs[0].state === 'merged' &&
      sh(path.join(HUB, 'hans', 'shop.git'), 'branch', '--list', 'cart-count') === '' &&
      sh(path.join(HUB, 'hans', 'shop.git'), 'rev-list', '--count', 'main') === '2',
  );
  await click('[data-g=leaveMerged]');
  await page.waitForFunction(() => G.s.head == 'main' && !G.now && !loading && !G.s.behind);
  check(
    'back on main with the merge pulled',
    sh(R, 'branch', '--show-current') === 'main' && fs.readdirSync(R).join(' ').includes('extra'),
  );
  await page.keyboard.press('Alt+KeyO');
  await page.waitForSelector('[data-hget]');
  await page.click('[data-hget]');
  await page.waitForSelector('[data-hrepo]');
  check(
    'your projects are listed',
    (await txt('#home')).includes('boss/toys') &&
      (await page.inputValue('#hinto')) === path.join(dir, 'code'),
  );
  await shot('get');
  await page.fill('#hfrom', 'toy');
  check('typing filters', (await page.locator('[data-hrepo]').count()) === 1);
  await page.fill('#hfrom', 'https://example.com/x y');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#home .warn');
  check('a wrong address is explained', (await txt('#home .warn')).includes('project address'));
  await page.fill('#hfrom', 'https://github.com/boss/toys');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => P && P.name == 'toys', undefined, { timeout: 15000 });
  check('downloaded and opened', fs.existsSync(path.join(dir, 'code', 'toys', '.git')));
  await page.waitForSelector('#empty [data-add]');
  await page.evaluate(() => useLayout({ dir: 'row', r: 0.4, a: 'git', b: 'diff' }));
  await click('[data-gtab=github]');
  check('someone else’s project: offers a fork', (await txt(GP)).includes('not push to it'));
  await page.click(`${GP}[data-g=fork]`);
  await page.click('.sure [data-y]');
  await page.waitForFunction(() => Q.s && Q.s.base && Q.s.mine.fork, undefined, { timeout: 20000 });
  await idle();
  check(
    'forked, remotes renamed',
    same(
      sh(path.join(dir, 'code', 'toys'), 'remote')
        .trim()
        .split(/\s+/),
      ['origin', 'upstream'],
    ) && (await txt(GP)).includes('your fork: hans/toys'),
  );
  await shot('fork');
  await evaluate(() => setLang('ko'));
  await idle();
  await shot('ko');
  check('Korean', (await txt(GP)).includes('풀 리퀘스트'));
  await evaluate(() => setLang('en'));
  await page.setViewportSize({ width: 390, height: 800 });
  await page.waitForTimeout(200);
  await shot('ph');
  check('phone', (await evaluate(() => document.documentElement.scrollWidth)) <= 390);
  const r = await context.request.get(`${url.split('?')[0]}api/hub/state`);
  check('no key, no GitHub', r.status() === 403);
  noErrors(errors);
  await browser.close();
  server.kill();
}

screenTest(main);
