/* Every panel in both languages, also when it is narrow: no short label broken over two lines, no word broken in the middle, nothing over something else. */
import fs from 'fs';
import path from 'path';
import {
  check,
  chromium,
  fake,
  noErrors,
  root,
  screenTest,
  shell,
  shotPath,
  startServer,
  tempDir,
} from './lib.js';

const dir = tempDir('wrapping');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
  FAKE_LOG: path.join(dir, 'log'),
};

/* Letters are half as wide as high in some fonts, and wider in others, such as the one on a Mac. What fits in one can break in the other. */
const LOOKS = ['ko', 'en', 'ko-wide', 'en-wide'];
const WIDE = 'DejaVu Sans Mono';

/* Runs in the page. -> what looks broken, in words */
function lookOver(where) {
  const out = new Set();
  const top = document.querySelector(where);
  const seen = (e) => {
    const r = e.getBoundingClientRect();
    return (
      r.width &&
      r.height &&
      getComputedStyle(e).visibility !== 'hidden' &&
      e.checkVisibility({ opacityProperty: true })
    );
  };
  const lines = (node, from, to) => {
    const r = document.createRange();
    r.setStart(node, from);
    r.setEnd(node, to);
    return new Set([...r.getClientRects()].filter((x) => x.width > 0.5).map((x) => Math.round(x.top / 4)))
      .size;
  };
  const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
  const PROSE =
    '.md, p, .said, textarea, pre, .code, .how, .opt, .go, .gline, .it, .pfar, .br, .bw, #blocks, h1, .hsub, [aria-expanded="true"].tok';
  while (walk.nextNode()) {
    const node = walk.currentNode;
    const e = node.parentElement;
    const text = node.data.trim();
    if (!text || !seen(e)) continue;
    if (/^[a-z]{1,3}\d?_\w+$/.test(text)) out.add(`"${text}" has no words yet`);
    const at = node.data.indexOf(text);
    if (text.length <= 26 && !e.closest(PROSE) && lines(node, at, at + text.length) > 1)
      out.add(`broken label "${text}" in ${e.parentElement.className || e.parentElement.tagName}`);
    if (e.closest('pre, .code, #blocks')) continue;
    for (const m of node.data.matchAll(/[\p{L}\p{N}]{2,12}/gu))
      if (lines(node, m.index, m.index + m[0].length) > 1)
        out.add(`broken word "${m[0]}" in "${text.slice(0, 40)}"`);
  }
  /* Things in one row may not lie over each other */
  for (const row of top.querySelectorAll(
    '.r, .chead, .who1, .pbh, .pah, .fbar, .meta, .tbar, .ptools, .modes, .foot2, .acts, header, footer',
  )) {
    if (!seen(row)) continue;
    const l = [...row.children].filter(seen).map((e) => [e, e.getBoundingClientRect()]);
    for (const [i, [a, x]] of l.entries())
      for (const [b, y] of l.slice(i + 1)) {
        const wide = Math.min(x.right, y.right) - Math.max(x.left, y.left);
        const high = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top);
        if (
          wide > 2 &&
          high > 4 &&
          getComputedStyle(a).position !== 'absolute' &&
          getComputedStyle(b).position !== 'absolute'
        )
          out.add(`"${a.innerText.slice(0, 24)}" over "${b.innerText.slice(0, 24)}" in ${row.className}`);
      }
    const box = row.getBoundingClientRect();
    for (const [e, r] of l)
      if (r.right > box.right + 3 && getComputedStyle(row).overflow === 'visible')
        out.add(`"${e.innerText.slice(0, 30)}" sticks out of ${row.className || row.tagName}`);
  }
  return [...out];
}

async function main() {
  fake('claude', path.join(dir, 'bin'));
  const shop = path.join(dir, 'shop');
  fs.cpSync(path.join(root, 'test', 'sample'), shop, { recursive: true });
  shell(
    'git init -q -b main && git add -A && git -c user.name=t -c user.email=t@t commit -qm "First version"',
    {
      cwd: shop,
    },
  );
  const { url } = await startServer([shop], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const wait = (ms = 250) => page.waitForTimeout(ms);
  const found = [];
  let looked = 0;
  const speak = (look) =>
    evaluate(
      ([lang, font]) => {
        setLang(lang);
        setLook({ font });
      },
      [look.slice(0, 2), look.includes('wide') ? WIDE : ''],
    );

  async function look(name, where = 'body') {
    await wait();
    looked++;
    const l = await page.evaluate(lookOver, where);
    if (l.length) await page.screenshot({ path: shotPath('wrapping', name) });
    for (const x of l) found.push(`${name}: ${x}`);
  }

  await page.goto(url);
  await page.waitForSelector('#empty');
  await evaluate(() => useLayout('chat'));
  await page.waitForSelector('[data-keep="chat"]');
  await evaluate(() => sendChat('Show the count', { mode: 'plan' }));
  await page.waitForFunction(() => chatNow()?.plan && !running());
  await evaluate(() => sendChat('do step 1', { mode: 'code' }));
  await page.waitForFunction(() => chatNow().turns.length === 2 && !running());
  await evaluate(() =>
    api('post', {
      title: '카트에 담은 물건의 개수는 어디에서 세나요?',
      text: '알려 주세요',
      refs: [],
      options: {},
    }),
  );
  await page.waitForFunction(() => T.posts[0]?.comments[0]?.text);
  await evaluate(() => {
    T.post = T.posts[0].id;
    store.set('tokens', false);
  });

  /* A file with a long name, on a message and later on the open space */
  const long = '레슨 시간표와 요금 안내 2027년 1월 최종 수정본.txt';
  const added = await evaluate(async (name) => (await keepUploads([new File(['a'], name)]))[0], long);
  await evaluate((x) => {
    T.refs.chat = [{ file: x.file }];
    drawTalk();
  }, added);

  for (const lang of LOOKS) {
    await speak(lang);
    for (const width of [1440, 900]) {
      await page.setViewportSize({ width, height: 900 });
      for (const pane of ['chat', 'ask', 'git', 'diff', 'info', 'blueprint', 'preview', 'design'])
        for (const r of [0.28, 0.5]) {
          if (width < 1000 && r < 0.4) continue;
          await evaluate(
            ([a, k]) => {
              useLayout({ dir: 'row', r: k, a, b: a === 'chat' ? 'map' : 'chat' }, true);
              focusPane(a);
            },
            [pane, r],
          );
          await look(`${lang}-${width}-${pane}-${r}`);
        }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const section of ['general', 'look', 'keys', 'accounts', 'agent', 'mapset']) {
      await evaluate(() => openSettings());
      if (await page.locator(`#settings [data-sec=${section}]`).count()) {
        await page.click(`#settings [data-sec=${section}]`);
        await look(`${lang}-settings-${section}`, '#settings');
      }
    }
    await evaluate(() => closeSettings());
  }

  // Prep, with everything there is in it
  await evaluate(async (name) => {
    R.on = true; // so it is kept with Prep
    window.boxFile = (await keepUploads([new File(['a'], name)]))[0].file;
    R.on = false;
  }, long);
  await evaluate(() => setLang('ko'));
  await evaluate(async () => {
    const { prep } = await prepDo('make', { title: '공연 표 팔기' });
    await prepDo('say', {
      prep,
      text: '표를 어떻게 팔까? sell tickets, long name',
      key: 'first0001',
      options: {},
    });
  });
  await page.waitForFunction(() => R.preps[0]?.turns[0]?.full);
  await evaluate(async () => {
    const prep = R.preps[0].id;
    await prepDo('say', {
      prep,
      from: 'first0001',
      text: 'make a plan',
      make: 'line',
      key: 'second001',
      options: {},
    });
    await prepDo('memo', { prep, text: '엄마에게 물어보기', key: 'memo00001' });
    await prepDo('file', { prep, key: 'filebox01', file: window.boxFile });
    await prepDo('place', {
      prep,
      regions: { region001: { pos: [0, 0], size: [500, 300], name: '표 파는 방법과 환불' } },
      into: { first0001: 'region001' },
    });
  });
  await page.waitForFunction(() => R.preps[0].plans.length);
  for (const lang of LOOKS) {
    await speak(lang);
    await evaluate(() => openPrep(R.preps[0].id));
    for (const width of [1440, 900])
      for (const tab of ['plan', 'log', 'notes', 'blue']) {
        await page.setViewportSize({ width, height: 900 });
        await evaluate((t) => {
          R.tab = t;
          R.wide = 300;
          drawPrep();
          R.plane.view.z = 1;
          R.plane.show('asecond001');
        }, tab);
        await look(`${lang}-${width}-prep-${tab}`);
      }
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const tokens of [false, true]) {
      await evaluate((on) => {
        store.set('tokens', on);
        drawPrep();
        R.plane.show('afirst0001');
      }, tokens);
      await look(`${lang}-prep-tokens-${tokens}`);
    }
  }
  await evaluate(() => void allProjects());
  await page.waitForSelector('.two1');
  for (const lang of LOOKS) {
    await speak(lang);
    await look(`${lang}-home`);
  }
  for (const x of [...new Set(found)].slice(0, 60)) console.log('  ' + x);
  check(
    `${looked} views, in both languages, with narrow and wide letters: nothing is broken or covered`,
    looked > 120 && !found.length,
  );
  noErrors(errors);
}

screenTest(main);
