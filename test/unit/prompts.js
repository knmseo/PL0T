/* Every text PL0T sends to Claude or Codex, compared with the copies in test/prompts.
   A change here changes what people pay for, so it should never happen by accident.
   Changed one on purpose? Run `npm run test:prompts -- --update` and look at the difference before you commit it. */
import assert from 'node:assert/strict';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const testDir = fileURLToPath(new URL('..', import.meta.url));

if (process.platform === 'win32') {
  console.log('skipped on Windows');
  process.exit(0);
}

const update = process.argv.includes('--update');
const kept = path.join(testDir, 'prompts');
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pl0t-prompts-')));
const bin = path.join(tmp, 'bin');
const shop = path.join(tmp, 'shop');
const log = path.join(tmp, 'log');
fs.mkdirSync(bin);
fs.cpSync(path.join(testDir, 'sample'), shop, { recursive: true });
for (const name of ['claude', 'codex']) {
  fs.copyFileSync(path.join(testDir, `fakes/${name}.cjs`), path.join(bin, name));
  fs.chmodSync(path.join(bin, name), 0o755);
}
process.env.PATH = bin + path.delimiter + process.env.PATH;
process.env.PL0T_HOME = path.join(tmp, 'home');
process.env.CODEX_HOME = path.join(tmp, 'codex');
process.env.FAKE_LOG = log;

// The same ids every time
let count = 0;
crypto.randomBytes = (size) => Buffer.alloc(size, (count += 1));

const { Agent } = await import('../../core/agent/agent.js');
const { keepUpload } = await import('../../core/agent/attach.js');
const { Prep } = await import('../../core/prep/prep.js');
const agent = new Agent(shop, () => {});
const prep = new Prep(agent, () => {});

/** Everything the stand-ins were started with and told since the last call. */
let read = 0;

function newRuns() {
  const lines = fs.readFileSync(log, 'utf8').trim().split('\n').slice(read);
  read += lines.length;
  return lines.map((line) => JSON.parse(line));
}

/** Leaves out what differs from one computer or run to the next. */
function plain(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  const files = text.replace(/"([^"]*\/(?:home|codex)\/[^"]+\.(?:txt|md|json))"/g, (whole, file) =>
    fs.existsSync(file) ? `"${file}\n${fs.readFileSync(file, 'utf8')}"` : whole,
  );
  return files
    .replaceAll(tmp, '<tmp>')
    .replaceAll(path.join(testDir, '..'), '<pl0t>')
    .replaceAll(process.execPath, '<node>')
    .replace(/\bfake-[a-z0-9]{4,}\b|\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/g, '<conversation>')
    .replaceAll('\\n', '\n')
    .replace(/<tmp>\/home\/[a-z-]*[0-9a-f]{8,}/g, '<tmp>/home/<project>');
}

async function idle() {
  for (
    let i = 0;
    i < 400 && (agent.live.size || prep.data.preps.some((p) => p.turns.some((t) => t.running)));
    i++
  ) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

const failed = [];

async function scene(name, act) {
  await act();
  await idle();
  const text =
    newRuns()
      .map((run) => (run.prompt === undefined ? plain(run) : `PROMPT\n${plain(run.prompt)}`))
      .join('\n\n') + '\n';
  const file = path.join(kept, `${name}.txt`);
  if (update) {
    fs.mkdirSync(kept, { recursive: true });
    fs.writeFileSync(file, text);
    return console.log(`saved ${name}`);
  }
  try {
    assert.equal(text, fs.readFileSync(file, 'utf8'));
    console.log(`ok   ${name}`);
  } catch (error) {
    failed.push(name);
    console.log(`FAIL ${name}\n${error.message}`);
  }
}

async function main() {
  await scene('plan', () =>
    agent.say({
      mode: 'plan',
      text: 'Show the cart count',
      refs: [{ path: 'page.js', fn: 'draw', line: 4 }],
    }),
  );
  const chat = agent.data.chats[0];
  await scene('plan-change', () =>
    agent.say({ chat: chat.id, mode: 'plan', text: 'Change it: keep the total' }),
  );
  await scene('code', () => agent.say({ chat: chat.id, mode: 'code', text: 'do step 1' }));
  await scene('build', () => agent.build({ chat: chat.id, until: chat.plan.steps.at(-1).id }));
  await scene('design', () => agent.say({ chat: chat.id, mode: 'design', text: 'A calmer header' }));
  await scene('inquiry', () => agent.post({ title: 'How is the page drawn?', refs: [{ path: 'page.js' }] }));
  const post = agent.data.posts[0];
  await scene('inquiry-reply', () =>
    agent.reply({ post: post.id, parent: post.comments[0].id, text: 'And the total?' }),
  );

  const id = prep.make({ title: 'A ticket shop' }).prep;
  await scene('prep', () =>
    prep.say({ prep: id, from: null, text: 'What should people see first?', key: 'first0001' }),
  );
  await scene('prep-follow-up', () =>
    prep.say({ prep: id, from: 'first0001', text: 'Why that one?', key: 'second001' }),
  );
  await scene('prep-other-line', () =>
    prep.say({ prep: id, from: null, text: 'Where do tickets live?', key: 'third0001' }),
  );
  await scene('prep-plan', () =>
    prep.say({ prep: id, from: 'second001', text: 'Please make a plan', key: 'fourth001' }),
  );

  prep.edit({ prep: id, plan: { ...prep.get(id).plans[0].plan, goal: 'A shop you change yourself' } });
  await scene('prep-plan-goes-on', () =>
    prep.say({ prep: id, from: 'fourth001', text: 'Is that everything?', key: 'fifth0001' }),
  );
  await scene('prep-tickets', () =>
    prep.say({ prep: id, from: null, text: 'How to sell tickets?', key: 'sixth0001' }),
  );
  prep.mark({ prep: id, turn: 'sixth0001', idea: '1', as: 'decision' });
  await scene('prep-idea', () =>
    prep.say({ prep: id, from: 'sixth0001', idea: '1.1', text: 'How do others do it?', key: 'seventh01' }),
  );
  await scene('prep-picked', () =>
    prep.say({
      prep: id,
      from: null,
      text: 'Do these two fit together?',
      about: [{ turn: 'sixth0001', idea: '2' }, { turn: 'third0001' }],
      key: 'eighth001',
    }),
  );
  const text = keepUpload(agent, 'prices.csv', Buffer.from('adult,12\nchild,6'));
  const pdf = keepUpload(agent, 'hall.pdf', Buffer.from('%PDF-1.4'));
  await scene('prep-files', () =>
    prep.say({
      prep: id,
      from: null,
      text: 'Are these prices fair?',
      refs: [{ file: text.file }, { file: pdf.file }],
      key: 'tenth0001',
    }),
  );
  prep.place({
    prep: id,
    regions: { selling01: { pos: [0, 0], size: [900, 500], name: 'Selling' } },
    into: { sixth0001: 'selling01', third0001: 'selling01' },
  });
  await scene('prep-region-plan', () =>
    prep.say({
      prep: id,
      from: null,
      text: 'Please make a plan from this region',
      region: 'selling01',
      make: 'region',
      key: 'ninth0001',
    }),
  );

  await scene('codex-plan', () =>
    agent.say({ mode: 'plan', text: 'Show the cart count', options: { engine: 'codex' } }),
  );
  await scene('codex-code', () =>
    agent.say({
      chat: agent.data.chats[0].id,
      mode: 'code',
      text: 'do step 1',
      options: { engine: 'codex' },
    }),
  );

  fs.rmSync(tmp, { recursive: true, force: true });
  if (failed.length)
    console.log(`\n${failed.length} texts changed. If you meant to, run: npm run test:prompts -- --update`);
  process.exit(failed.length ? 1 : 0);
}

main();
