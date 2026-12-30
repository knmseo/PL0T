import fs from 'fs';
import path from 'path';
import {
  check,
  chromium,
  fake,
  noErrors,
  root,
  run,
  screenTest,
  shotPath,
  startServer,
  tempDir,
} from './lib.js';

const dir = tempDir('answers');
const env = {
  ...process.env,
  PL0T_HOME: path.join(dir, 'home'),
  HOME: dir,
  PATH: `${dir}/bin:${process.env.PATH}`,
  FAKE_LOG: path.join(dir, 'log'),
};

async function main() {
  fake('claude', path.join(dir, 'bin'));
  const project = path.join(dir, 'shop');
  fs.cpSync(path.join(root, 'test', 'sample'), project, { recursive: true });
  fs.mkdirSync(path.join(project, 'backend'), { recursive: true });
  fs.writeFileSync(
    path.join(project, 'backend', 'check.sql'),
    `-- Read-only check: which of the migrations 001 to 008 are already in the database
select 1;
`,
  );
  fs.writeFileSync(
    path.join(project, 'backend', '008_rename_sync.sql'),
    'alter table a rename to b;\n'.repeat(12),
  );
  const seed = `const {Agent}=await import('${root}/core/agent/agent.js'),A=new Agent(${JSON.stringify(project)},()=>{});const T=(id,text,x)=>({id,text,mode:'code',refs:[],at:Date.now()-60000,took:10000,running:false,engine:'claude',files:[],denied:[],tokens:{fresh:74000,again:9000,out:1100},...x}),r=(x)=>({goal:'',did:[],found:[],next:'',finished:[],decided:[],asks:[],steps:[],...x});
    const old=r({found:['The command was blocked again because this session cannot receive approvals, so backend/check.sql is still untested.','Running backend/check.sql in Supabase is safe as a first test because it only reads.'],next:'Run backend/check.sql in Supabase and send me the eight rows or the error.',asks:[{question:'What did backend/check.sql show in Supabase?',options:[{label:'001 to 007 present, 008 missing',changes:['Step 2 can start','backend/008_rename_sync.sql']},{label:'Something else is incomplete or missing',changes:['Send the not_found text','Fix that before step 2']},{label:'It gave an error',changes:['Send the error message','check.sql']}]}]});
    A.data.chats=[{id:'c1',title:'Rename sync',at:1,active:2,session:null,plan:null,turns:[T('t1','write a check',{report:r({did:['Wrote backend/check.sql, which lists which migrations are in the database'],next:'Run it once'}),full:'Wrote the check.',files:[{path:'backend/check.sql',how:'new'}]}),T('t2','why can’t you run it?',{report:old,full:'I could not run the check, because PL0T only lets me run commands you allow and nobody can answer that question while I work.\\n\\n\`backend/check.sql\` is the small script I made in the last message. It only reads your database and lists which of the eight migrations are in it.\\n\\nTo run it: open your project on supabase.com, then **SQL Editor**, paste the file in and press Run. You should see eight rows.',denied:[{tool:'Bash',command:"which psql postgres initdb docker node npm; ls /opt/homebrew/opt 2>/dev/null | grep -i postgres; docker info --format '{{.ServerVersion}}' 2>&1 | tail -1"}]})]}];A.flush();process.exit()`;
  run(['node', '--input-type=module', '-e', seed], { env: env, check: true });
  const { server, url } = await startServer([project], env);
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1200, height: 1250 } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const evaluate = (f, arg = undefined) => page.evaluate(f, arg);
  const wait = (ms = 250) => page.waitForTimeout(ms);
  try {
    await page.goto(url);
    await page.waitForFunction(() => typeof P != 'undefined' && P);
    await evaluate(() => useLayout('chat'));
    await evaluate(() => {
      pickChat('c1');
      return drawTalk();
    });
    await wait(400);
    const x = await page.innerText('.turn >> nth=1');
    await page.screenshot({ path: shotPath('answers', '1') });
    check(
      'nothing was changed: the explanation comes first, not hidden',
      x.includes('only reads your database') &&
        x.indexOf('could not run the check') < x.indexOf('Next') &&
        !x.includes('full answer'),
    );
    check(
      'the file is a link in every part',
      (await page.locator('.turn >> nth=1 >> [data-jump="backend/check.sql"]').count()) >= 3,
    );
    check(
      'and says what it is',
      x.includes('which of the migrations 001 to 008') && x.includes('Made in this chat'),
    );
    check(
      'no more sentences after “changes”',
      !x.includes('changes Send') && !x.includes('changes Step') && x.includes('Send the error message'),
    );
    check('an option still says which file', x.includes('changes backend/008_rename_sync.sql'));
    check('no link inside an option', (await page.locator('.opt .go').count()) === 0);
    await page.click('.go[data-jump="backend/check.sql"] >> nth=0');
    await wait(500);
    check('a click opens it', (await evaluate(() => S.open)) === 'backend/check.sql');
    await evaluate(() => useLayout('chat'));
    await wait();
    await page.click('[data-allow]');
    await page.waitForFunction(() => chatNow().turns.length == 3 && !chatNow().turns[2].running);
    const a = fs
      .readFileSync(path.join(dir, 'log'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    const args = a
      .filter((y) => y.args)
      .map((y) => y.args)
      .at(-1);
    const ok = JSON.parse(
      fs.readFileSync(args[args.indexOf('--settings') + 1].replaceAll('allow-settings', 'allowed'), 'utf8'),
    );
    check(
      'Allow passes the whole command on',
      ok[0].command.includes('docker info') && ok[0].command.startsWith('which psql'),
    );
    await wait();
    await page.screenshot({ path: shotPath('answers', '2') });
    await evaluate(() => setLevel(0));
    await wait();
    await page.screenshot({ path: shotPath('answers', '3') });
    await page.setViewportSize({ width: 390, height: 900 });
    await evaluate(() => {
      setLevel(1);
      return setLang('ko');
    });
    await wait();
    check('phone width', (await evaluate(() => document.documentElement.scrollWidth)) <= 390);
    await page.screenshot({ path: shotPath('answers', '4') });
  } catch (e) {
    await page.screenshot({ path: shotPath('answers', 'stop') });
    throw e;
  }
  noErrors(errors);
  await browser.close();
  server.kill();
}

screenTest(main);
