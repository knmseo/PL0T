#!/usr/bin/env node
/* Stands in for Claude Code in the tests: same input, same output lines, no account needed. */
const fs = require('fs');
const a = process.argv.slice(2);
const has = (x) => a.includes(x);
const val = (x) => a[a.indexOf(x) + 1];
const say = (o) => console.log(JSON.stringify({ session_id: sid, ...o }));
const tool = (name, input) =>
  say({
    type: 'assistant',
    parent_tool_use_id: null,
    message: { content: [{ type: 'tool_use', id: 't', name, input }] },
  });
const sid =
  has('--resume') && !has('--fork-session')
    ? val('--resume')
    : 'fake-' + Math.random().toString(36).slice(2, 10);
if (a[0] === '--version') {
  console.log('9.9.9 (Claude Code)');
  process.exit(0);
}
if (a[0] === 'auth' && a[1] === 'status') {
  console.log(
    JSON.stringify({
      loggedIn: !fs.existsSync('/tmp/fake-signed-out'),
      email: 'test@example.com',
      subscriptionType: 'pro',
    }),
  );
  process.exit(0);
}
if (a[0] === 'auth') {
  console.log(
    'Opening browser to sign in…\nIf it did not open, visit: https://claude.ai/oauth/authorize?x=1\nand not https://evil.example/claude.ai/',
  );
  setTimeout(() => process.exit(0), 700);
  return;
}
if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ args: a }) + '\n');
if (has('--model'))
  say({
    type: 'assistant',
    parent_tool_use_id: null,
    message: { model: { opus: 'claude-opus-5-6' }[val('--model')] || val('--model'), content: [] },
  });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const end = (result, extra) =>
  say({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result,
    total_cost_usd: 0.01,
    usage: {
      input_tokens: 40,
      cache_creation_input_tokens: 1160,
      cache_read_input_tokens: 8000,
      output_tokens: 300,
    },
    permission_denials: [],
    ...extra,
  });
/* The words while they are written, as Claude Code sends them with --include-partial-messages */
const write = async (text, ms) => {
  if (!has('--include-partial-messages')) return;
  const event = (e) => say({ type: 'stream_event', parent_tool_use_id: null, event: e });
  event({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
  for (let i = 0; i < text.length; i += 30) {
    event({
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'text_delta', text: text.slice(i, i + 30) },
    });
    if (ms) await wait(ms);
  }
};
const report = (o) => '\n```report\n' + JSON.stringify(o) + '\n```\n';
const mem = require('path').join(require('os').tmpdir(), 'fakeplan-');
const lines = (t) => {
  fs.writeFileSync(mem + sid, '');
  return '\n```plan\n' + t.trim() + '\n```\n';
};
const PREP1 = `pl0t 1 | A shop that remembers the cart
part p1 | Foundations
step s1 | Choose where data lives
about | Keep it in one JSON file, because the shop is small.
check | Reloading keeps the cart
new a1 data.json | holds the cart | one small file is enough for one shop
edit a2 lib/store.js#Store > cart | reads and writes the file | everything already asks Store
step s2 | Load it on start
about | Read the file once.
check | No error in the console
edit a3 page.js#start() | loads the cart before drawing | otherwise the page flashes empty
part p2 | The page
step s3 | Show the cart count
about | Next to the total.
check | It says 2 after adding two
edit a4 page.js#draw() | prints the count | people look at the total before paying
test a5 npm test | proves the count | a wrong number is easier to find here
pass a2.cart > a4.items`;
const DEV1 = `pl0t 1 | Show how many items are in the cart
step s1 | Count the items
edit a1 lib/store.js#Store > count | adds up quantities | one row can hold several items
step s2 | Show the count
check | It says 2 after adding two
new a2 count.js | draws the number | the header will need it later
fn a3 count.js#showCount(count) | puts the number beside the total | page.js is long already
edit a4 page.js#draw() | calls showCount | the total is drawn there
pass a1.count > a3.count`;
(async () => {
  /* With --input-format stream-json the message is a line of JSON, which can hold pictures and PDFs */
  let q = fs.readFileSync(0, 'utf8');
  if (val('--input-format') === 'stream-json' && has('--input-format')) {
    const parts = JSON.parse(q).message.content;
    q = parts.find((x) => x.type === 'text').text;
    const added = parts
      .filter((x) => x.source)
      .map((x) => [x.type, x.source.media_type, x.title || '', Buffer.from(x.source.data, 'base64').length]);
    if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ added }) + '\n');
  }
  const readOnly = val('--tools') === 'Read,Grep,Glob';
  if (process.env.FAKE_LOG)
    fs.appendFileSync(
      process.env.FAKE_LOG,
      JSON.stringify({ prompt: q, resumed: has('--resume') ? val('--resume') : null }) + '\n',
    );
  say({
    type: 'system',
    subtype: 'init',
    tools: val('--tools').split(','),
    permissionMode: val('--permission-mode'),
  });
  if (/signed out/.test(q)) {
    say({
      type: 'assistant',
      error: 'authentication_failed',
      message: { content: [{ type: 'text', text: 'Please run /login' }] },
    });
    say({
      type: 'result',
      subtype: 'success',
      is_error: true,
      result: 'Please run /login',
      permission_denials: [],
    });
    process.exit(1);
  }
  if (/crash/.test(q)) {
    console.error('something broke');
    process.exit(3);
  }
  tool('Read', { file_path: process.cwd() + '/page.js' });
  await wait(/slow/.test(q) ? 20000 : 120);
  if (/PREP mode/.test(fs.readFileSync(val('--append-system-prompt-file'), 'utf8'))) {
    const ask1 = q.split('---\n\n').pop();
    await wait(/take long/.test(ask1) ? 700 : 60);
    if (/make a plan/i.test(ask1))
      return end(
        '## A plan\n\nTwo parts. The first ends in something you can run.' +
          lines(PREP1) +
          report({
            title: 'First plan',
            gist: 'Proposed a two part plan.',
            notes: [{ text: 'Data lives in one JSON file', kind: 'decision' }],
            change: 'First plan, in two parts',
            asks: [],
          }),
      );
    if (/add a step/.test(ask1))
      return end(
        'Added it.' +
          lines(
            'change\nstep s1\nstep s4 | Undo the last change\nabout | Keep ten.\ncheck | Undo works\nfn a6 lib/store.js#undo() | takes back the last change | people press the wrong button\ndrop s2',
          ) +
          report({ title: 'Undo', gist: 'Added an undo step.', change: 'Add undo, drop loading', asks: [] }),
      );
    if (/sell tickets/.test(ask1)) {
      const text =
        'Sell them on your own page, with a payment service behind it.\n\n## option: Your own page\nYou keep the price of the ticket, and the list of who comes.\n\n### worry: Refunds are yours\nYou answer the mail when somebody can’t come.\n\n## option: A ticket service\nReady in an hour. It takes about ten percent.\n\n## reason: People buy on a phone\nSo the page has to work on a small screen first:\n\n| Step | Taps |\n| --- | --- |\n| Pick a day | 1 |\n| Pay | 2 |\n\n## todo: Ask the hall about the door\nThey may want a list on paper.' +
        report({
          title: /long name/.test(ask1) ? 'Learn git from the objects up, first' : 'Selling tickets',
          gist: 'Own page with a payment service, or a ticket service that takes ten percent.',
          notes: [{ text: 'Ticket services take about ten percent', kind: 'found' }],
          asks: [],
        });
      await write(text, /take long/.test(ask1) ? 60 : 0);
      return end(text);
    }
    if (/which way/.test(ask1))
      return end(
        'It depends.' +
          report({
            title: 'Two ways',
            gist: 'Asked which way.',
            asks: [
              { question: 'Which colour?', options: [{ label: 'Red' }, { label: 'Blue' }] },
              { question: 'Which size?', options: [{ label: 'Small' }, { label: 'Large' }] },
            ],
          }),
      );
    return end(
      'Most small games keep **one folder per kind of thing**:\n\n- `src/` for code\n- `assets/` for pictures and sound\n- `levels/` for data\n\n### The other way\n\nOne folder per feature. It pays off once several people work on it.\n\nFor this project I would start with the first.' +
        report({
          title: 'File structure',
          gist: 'Small games keep one folder per kind of thing: src, assets, levels.',
          notes: [{ text: 'Folders by kind: src, assets, levels', kind: 'fact' }],
          asks: [],
        }),
    );
  }
  if (/DESIGN mode/.test(fs.readFileSync(val('--append-system-prompt-file'), 'utf8'))) {
    const ask1 = q.split('\n').pop();
    const had = /```html\n([\s\S]*?)\n```/.exec(q)?.[1];
    const take = /ANOTHER VERSION/.test(q);
    const rep = (o) => report({ title: 'Checkout page', did: [], found: [], asks: [], next: '', ...o });
    const page = (cls, extra = '') =>
      `<!doctype html>\n<html lang="en"><head><title>Checkout</title><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/look.css"><style>body{margin:0;font:16px/1.5 Georgia,serif;background:#fbf7f0;color:#2b2118}main{max-width:${take ? 760 : 420}px;margin:0 auto;padding:28px 20px;${take ? 'display:grid;grid-template-columns:1fr 1fr;gap:28px' : ''}}h1{font-size:26px;margin:0 0 14px}.row{display:flex;justify-content:space-between;border-bottom:1px solid #e0d5c3;padding:9px 0}.pay{display:block;width:100%;margin-top:18px;padding:13px;border:0;border-radius:10px;background:#a5462c;color:#fff;font:inherit}</style></head><body><main class="${cls}"><section><h1>Your order</h1><div class="row"><span>Linen shirt</span><span>48,000</span></div><div class="row"><span>Delivery</span><span>3,000</span></div>${extra}</section><section><div class="row total"><b>Total</b><b>51,000</b></div><button class="pay" id="pay">Pay</button></section></main></body></html>`;
    if (/ask me first/.test(ask1))
      return end(
        'One thing first.' +
          rep({
            title: 'Checkout page',
            asks: [
              {
                question: 'One column or two?',
                options: [
                  { label: 'One', changes: [] },
                  { label: 'Two', changes: [] },
                ],
              },
            ],
          }),
      );
    if (/why/.test(ask1)) return end('Because the total is what people look for.' + rep({}));
    if (/half a page/.test(ask1))
      return end('Here:\n```html\n<!doctype html>\n<html><body>and then it stopped');
    if (had && !take && !/fit the page/.test(q))
      return end(
        'The button is wider now.\n\n```edits\n<<<<\n' +
          (/wrong place/.test(q) ? 'nothing like this' : '>Pay</button>') +
          '\n====\n>Pay 51,000</button>\n>>>>\n<<<<\n.pay{display:block;\n====\n.pay{display:block;letter-spacing:.02em;\n>>>>\n```\n' +
          rep({ did: ['The button says the amount'] }),
      );
    await wait(/take long/.test(ask1) ? 1500 : 60);
    return end(
      'Here is the page.\n\n```html\n' +
        page(take ? 'two' : 'one', '<!-- ``` -->') +
        '\n```\n' +
        rep({ did: ['One column with the total above the button'], found: ['The prices are made up'] }),
    );
  }
  if (/forum thread/.test(fs.readFileSync(val('--append-system-prompt-file'), 'utf8')))
    return end(
      `The page draws itself in \`page.js\`, using **Store** from \`lib/store.js\`. You asked: ${q.split('\n').pop()}`,
    );
  if (readOnly && /just answer/.test(q))
    return end('Because Store does that.' + report({ found: [], asks: [], next: '' }));
  if (readOnly && /whole plan/.test(q))
    return end(
      'Changed.' +
        lines(
          'pl0t 1 | Show how many items are in the cart\nstep s1 | Count the items\nedit a1 lib/store.js | counts | it knows the cart\nstep s2 | Style the count\nedit a2 look.css | makes it stand out | it is easy to miss',
        ) +
        report({ found: [], asks: [], next: '' }),
    );
  if (readOnly && /old way/.test(q))
    return end(
      'Planned.' +
        report({
          goal: 'The old way',
          steps: [
            { title: 'Count the items', files: ['lib/store.js'] },
            { title: 'Style the count', files: ['look.css'] },
          ],
          found: [],
          asks: [],
          next: '',
        }),
    );
  if (readOnly && (/```plan/.test(q) || (has('--resume') && fs.existsSync(mem + sid)))) {
    if (/take long/.test(q)) await wait(900);
    return end(
      'Changed.' +
        lines(
          'change\nstep s2 | Style the count\nedit a4 look.css | makes the count stand out | it is easy to miss',
        ) +
        report({ found: [], asks: [], next: '' }),
    );
  }
  if (readOnly && /several questions/.test(q) && !/1\. Which/.test(q))
    return end(
      'A few things first.' +
        report({
          goal: 'Ask',
          steps: [],
          found: [],
          asks: [
            {
              question: 'Which colour?',
              options: [
                { label: 'Red', changes: [] },
                { label: 'Blue', changes: [] },
              ],
            },
            {
              question: 'Which size?',
              options: [
                { label: 'Small', changes: [] },
                { label: 'Large', changes: [] },
              ],
            },
            { question: 'What is it called?', options: [] },
          ],
          next: '',
        }),
    );
  if (readOnly)
    return end(
      'I read the page and the store.' +
        lines(DEV1) +
        report({
          found: ['The total ignores items without a price'],
          asks: [
            {
              question: 'Where should the count go?',
              options: [
                { label: 'Next to the total', changes: ['page.js'] },
                { label: 'In the header', changes: ['index.html'] },
              ],
            },
          ],
          next: 'Build step 1',
        }),
    );
  const ask = q.split('\n').findLast((x) => /^Build step/.test(x)) || q.split('\n').pop();
  const n = +(/Build step (\d+)/.exec(ask) || [0, 1])[1];
  fs.appendFileSync('page.js', '// edited\n');
  fs.writeFileSync('extra.js', 'const extra = 1;\n');
  tool('Edit', { file_path: process.cwd() + '/page.js' });
  await wait(/take long/.test(ask) ? 1500 : 120);
  if (/then break/.test(ask)) process.exit(3);
  /* Asks the hook PL0T gave it, as the real one does before every command */
  const wants = /joined/.test(q) ? 'which psql node; ls 2>/dev/null | tail -1' : 'npm install left-pad';
  const hook =
    has('--settings') && JSON.parse(fs.readFileSync(val('--settings'), 'utf8')).hooks.PreToolUse[0].hooks[0];
  const yes =
    hook &&
    require('child_process').spawnSync(hook.command, hook.args, {
      input: JSON.stringify({ tool_name: 'Bash', tool_input: { command: wants } }),
      encoding: 'utf8',
    }).stdout;
  const allowed =
    (yes && JSON.parse(yes).hookSpecificOutput.permissionDecision === 'allow') ||
    (/Build step/.test(ask) && !/blocked/.test(ask)) ||
    /quietly/.test(ask);
  end(
    'Done, the count is shown.' +
      report({
        did: ['The page now shows the count'],
        found: [],
        decided: [{ chose: 'A plain number', instead: 'A badge', why: 'It matches the total' }],
        asks: /tricky/.test(ask)
          ? [{ question: 'Which way?', options: [{ label: 'Left', changes: [] }] }]
          : [],
        finished: /unsure/.test(ask) ? [] : [/This step:\nstep (\w+)/.exec(q)?.[1] || n],
        next: 'Check it in the browser',
      }),
    { permission_denials: allowed ? [] : [{ tool_name: 'Bash', tool_input: { command: wants } }] },
  );
})();
