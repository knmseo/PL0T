/* Files you add: dropped, pasted or chosen, in Chat, Inquiries and on the open space of Prep. */
import fs from 'fs';
import path from 'path';
import { check, chromium, fake, noErrors, screenTest, shotPath, startServer, tempDir } from './lib.js';

const dir = tempDir('files');
const project = path.join(dir, 'shop');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
  FAKE_LOG: path.join(dir, 'log'),
};
const text = (name, words) => ({ name, type: 'text/plain', body: words });
const DOCX = { name: 'offer.docx', type: '', body: 'PK\x03\x04\x00\x00' };
const PDF = { name: '레슨 계약서.pdf', type: 'application/pdf', body: '%PDF-1.4 a' };

/* In the page: hands files to an element, the way a real drop or paste does. A picture is drawn there, so it's a real one. */
async function hand({ how, to, files, at, words }) {
  const all = new DataTransfer();
  for (const { name, type, body, size } of files) {
    let data = body;
    if (size) {
      const canvas = Object.assign(document.createElement('canvas'), { width: size[0], height: size[1] });
      const pen = canvas.getContext('2d');
      pen.fillStyle = '#4a7';
      pen.fillRect(0, 0, size[0], size[1] / 2);
      data = await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
    }
    all.items.add(new File([data], name, { type }));
  }
  if (words) all.setData('text/plain', words);
  const el = document.querySelector(to);
  if (how === 'paste')
    return !el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: all, bubbles: true, cancelable: true }),
    );
  const r = el.getBoundingClientRect();
  const [x, y] = at || [r.width / 2, r.height / 2];
  const event = { dataTransfer: all, bubbles: true, cancelable: true, clientX: r.x + x, clientY: r.y + y };
  el.dispatchEvent(new DragEvent('dragover', event));
  const seen = !!document.querySelector('.dropat');
  el.dispatchEvent(new DragEvent('drop', event));
  return seen && !document.querySelector('.dropat');
}

async function main() {
  fs.cpSync(new URL('../sample', import.meta.url), project, { recursive: true });
  fake('claude', path.join(dir, 'bin'));
  const { url } = await startServer([project], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1400, height: 860 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const shot = (n) => page.screenshot({ path: shotPath('files', n) });
  const give = (what) => page.evaluate(hand, what);
  const until = (f, arg) => page.waitForFunction(f, arg);
  const log = () => fs.readFileSync(path.join(dir, 'log'), 'utf8').trim().split('\n').map(JSON.parse);

  await page.goto(url);
  await page.waitForSelector('#empty [data-add]');
  await evaluate(() => useLayout({ dir: 'row', r: 0.5, a: 'ask', b: 'chat' }));
  const chat = '.pane[data-pane=chat]';

  // ---------- Chat ----------
  const big = { name: 'screen.png', type: 'image/png', size: [4000, 1000] };
  check(
    'it shows where a file will land',
    await give({ how: 'drop', to: `${chat} textarea`, files: [big, PDF] }),
  );
  await until(() => T.refs.chat.length === 2);
  const [picture] = await evaluate(() => T.refs.chat);
  check('a big picture is made smaller first', picture.file.w === 2000 && picture.file.h === 500);
  await until(() => document.querySelector('.seeup img')?.naturalWidth === 2000);
  check('and shown on the message', true);
  await give({ how: 'drop', to: chat, files: [DOCX] });
  await until(() => /offer.docx/.test(document.body.innerText));
  check('a file it can’t read says what to do', (await page.innerText('body')).includes('as a PDF first'));
  await shot('chat');
  check(
    'a copied table stays words',
    !(await give({ how: 'paste', to: `${chat} textarea`, files: [big], words: 'a\tb' })) &&
      (await evaluate(() => T.refs.chat.length)) === 2,
  );
  await give({
    how: 'paste',
    to: `${chat} textarea`,
    files: [{ ...big, name: 'image.png', size: [300, 200] }],
  });
  await until(() => T.refs.chat.length === 3);
  check(
    'a pasted screenshot gets a name',
    /^screenshot [\d.]+\.png$/.test(await evaluate(() => T.refs.chat[2].file.name)),
  );
  await page.click(`${chat} .chip:nth-child(1) .seeup`);
  await page.waitForSelector('.viewer img');
  await page.keyboard.press('Escape');
  check('a click shows it large, Escape closes it', (await page.locator('.viewer').count()) === 0);
  await page.click(`${chat} .chip:nth-child(3) [data-unref]`);
  check('it can be taken off again', (await evaluate(() => T.refs.chat.length)) === 2);

  await evaluate(() => store.set('agent', { ...store.get('agent'), engine: 'codex' }) || findEngine());
  await page.focus(`${chat} textarea`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  check(
    'Codex can’t open a PDF: it isn’t sent, and nothing is lost',
    await evaluate(() => !T.chats.length && T.refs.chat.length === 2),
  );
  check(
    'and it says what to choose',
    (await page.innerText('body')).includes('Choose Claude for this message'),
  );
  await evaluate(() => store.set('agent', { ...store.get('agent'), engine: 'claude' }) || findEngine());
  await page.focus(`${chat} textarea`);
  await page.keyboard.press('Enter');
  await until(() => T.chats[0]?.turns[0]?.full);
  check(
    'files alone are a message too',
    (await evaluate(() => chatNow().turns[0].text)) === 'Take a look at this.',
  );
  check('Claude got both', log().findLast((x) => x.added).added.length === 2);
  check('they stay with what you said', (await page.locator(`${chat} .said .seeup`).count()) === 2);

  // ---------- waiting in line ----------
  await page.fill(`${chat} textarea`, 'take long');
  await page.keyboard.press('Enter');
  await until(() => !!running());
  await give({ how: 'drop', to: `${chat} textarea`, files: [text('notes.txt', 'be brief')] });
  await until(() => T.refs.chat.length === 1);
  await page.fill(`${chat} textarea`, 'then read this');
  await page.keyboard.press('Enter');
  check(
    'a file waits in line with its message',
    await evaluate(() => T.queue[0]?.refs[0].file.name === 'notes.txt'),
  );
  await until(() => chatNow().turns.length === 3 && !running());
  check(
    'and goes with it',
    log()
      .findLast((x) => x.prompt)
      .prompt.includes('<file name="notes.txt">\nbe brief'),
  );

  // Enter right after a paste, and a file that comes while the message is on its way
  await context.route(/\/api\/(upload|do\/say)/, async (route) => {
    await new Promise((ok) => setTimeout(ok, 500));
    await route.continue();
  });
  await page.fill(`${chat} textarea`, 'and this?');
  await give({ how: 'paste', to: `${chat} textarea`, files: [text('quick.txt', 'q')] });
  await page.focus(`${chat} textarea`);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  await evaluate(() => addRef({ file: { ...T.refs.chat[0].file, name: 'late.txt' } }, 'chat'));
  await until(() => chatNow().turns.length === 4);
  check(
    'a message waits for its file',
    await evaluate(() => chatNow().turns[3].refs[0].file.name === 'quick.txt'),
  );
  await page.waitForTimeout(400);
  check(
    'one that came later stays for the next message',
    await evaluate(() => T.refs.chat.length === 1 && T.refs.chat[0].file.name === 'late.txt'),
  );
  await context.unroute(/\/api\/(upload|do\/say)/);
  await page.click(`${chat} .t4 [data-unref]`);

  // ---------- Inquiries ----------
  await page.click('[data-write]');
  await give({ how: 'drop', to: '[data-form=post]', files: [text('error.log', 'TypeError')] });
  await until(() => T.refs.ask.length === 1);
  await page.fill('[data-keep=title]', 'What went wrong?');
  await page.click('[data-form=post] .main');
  await until(() => T.posts[0]?.comments[0]?.text);
  check('an inquiry can have one', (await page.innerText('.post.big .meta')).includes('error.log'));
  await shot('dev');

  // ---------- Prep ----------
  await evaluate(() => void allProjects());
  await page.click('[data-hprepnew]');
  await page.keyboard.type('Lessons');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.pnew textarea');
  await give({ how: 'drop', to: '.pnew textarea', files: [text('hours.csv', 'mon,3pm')] });
  await page.waitForSelector('.pnew .seeup');
  await page.focus('.pnew textarea');
  await page.keyboard.type('Is this enough?\n');
  await until(() => prepNow().turns[0]?.full);
  check('a question in Prep can have one', (await page.locator('.pb.q .seeup').count()) === 1);
  check(
    'Prep still has only the web',
    log()
      .findLast((x) => x.args)
      .args.includes('WebSearch,WebFetch'),
  );

  await evaluate(() => R.plane.choose(null));
  await give({ how: 'drop', to: '.pview', files: [{ ...big, size: [900, 600] }], at: [120, 480] });
  await page.waitForSelector('.pb.file2 img');
  await until(() => prepNow().files.length === 1);
  check('on the open space it is a box of its own', (await page.locator('.pb.file2').count()) === 1);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.pnew textarea');
  await page.keyboard.type('What is the green part?\n');
  await until(() => prepNow().turns[1]?.full);
  const box = await evaluate(() => 'f' + prepNow().files[0].id);
  check(
    'what you ask from it hangs on it',
    (await evaluate(() => R.plane.get('q' + prepNow().turns[1].id).up)) === box,
  );
  check('and knows it', log().findLast((x) => x.added).added[0][0] === 'image');
  await evaluate(() => R.plane.on.newArea(R.plane.pick && R.plane.rootOf(R.plane.pick)));
  await page.keyboard.type('Look');
  await page.keyboard.press('Enter');
  await until(() => prepNow().regions.length === 1 && prepNow().files[0].region === prepNow().regions[0].id);
  check(
    'a region takes the file and what hangs on it',
    await evaluate(() => prepNow().turns[1].region === prepNow().regions[0].id),
  );
  await evaluate(() => R.plane.fit());
  await page.waitForTimeout(500);
  await shot('prep');
  await page.reload();
  await page.waitForSelector('.pb.file2 img');
  check('it is all there after a reload', (await page.locator('.pb.q').count()) === 2);
  await evaluate((id) => R.plane.choose(id), box);
  await page.keyboard.press('Delete');
  await page.click('.sure [data-y]');
  await until(() => !prepNow().files.length);
  check(
    'taken away, the questions stay, with their file',
    (await page.locator('.pb.q .seeup').count()) === 2,
  );
  await page.keyboard.press('Control+f');
  await page.keyboard.type('green');
  check('nothing else broke: finding still works', (await page.locator('#hits li').count()) > 0);
  await page.keyboard.press('Escape');
  noErrors(errors);
  await browser.close();
}

screenTest(main);
