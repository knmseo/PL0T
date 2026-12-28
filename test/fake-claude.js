#!/usr/bin/env node
/* Stands in for Claude Code in the tests: same input, same output lines, no account needed. */
const fs = require('fs'), a = process.argv.slice(2), has = (x) => a.includes(x), val = (x) => a[a.indexOf(x) + 1];
const say = (o) => console.log(JSON.stringify({ session_id: sid, ...o })), tool = (name, input) => say({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 't', name, input }] } });
let sid = has('--resume') && !has('--fork-session') ? val('--resume') : 'fake-' + Math.random().toString(36).slice(2, 10);
if (a[0] === '--version') { console.log('9.9.9 (Claude Code)'); process.exit(0); }
if (a[0] === 'auth' && a[1] === 'status') { console.log(JSON.stringify({ loggedIn: !fs.existsSync('/tmp/fake-signed-out'), email: 'test@example.com', subscriptionType: 'pro' })); process.exit(0); }
if (a[0] === 'auth') { console.log('Opening browser to sign in…\nIf it did not open, visit: https://claude.ai/oauth/authorize?x=1\nand not https://evil.example/claude.ai/'); setTimeout(() => process.exit(0), 700); return; }
if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ args: a }) + '\n');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), end = (result, extra) => say({ type: 'result', subtype: 'success', is_error: false, result, total_cost_usd: 0.01, permission_denials: [], ...extra }), report = (o) => '\n```report\n' + JSON.stringify(o) + '\n```\n';
(async () => {
  const q = fs.readFileSync(0, 'utf8'), readOnly = val('--tools') === 'Read,Grep,Glob'; if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ prompt: q, resumed: has('--resume') ? val('--resume') : null }) + '\n');
  say({ type: 'system', subtype: 'init', tools: val('--tools').split(','), permissionMode: val('--permission-mode') });
  if (/signed out/.test(q)) { say({ type: 'assistant', error: 'authentication_failed', message: { content: [{ type: 'text', text: 'Please run /login' }] } }); say({ type: 'result', subtype: 'success', is_error: true, result: 'Please run /login', permission_denials: [] }); process.exit(1); }
  if (/crash/.test(q)) { console.error('something broke'); process.exit(3); }
  tool('Read', { file_path: process.cwd() + '/page.js' }); await wait(/slow/.test(q) ? 20000 : 120);
  if (/forum thread/.test(fs.readFileSync(val('--append-system-prompt-file'), 'utf8'))) return end(`The page draws itself in \`page.js\`, using **Store** from \`lib/store.js\`. You asked: ${q.split('\n').pop()}`);
  if (readOnly && /The current plan/.test(q)) return end('Changed.' + report({ goal: 'Show how many items are in the cart', steps: [{ title: 'Count the items', files: ['lib/store.js'] }, { title: 'Style the count', files: ['look.css'] }], found: [], asks: [], next: '' }));
  if (readOnly && /several questions/.test(q) && !/1\. Which/.test(q)) return end('A few things first.' + report({ goal: 'Ask', steps: [], found: [], asks: [{ question: 'Which colour?', options: [{ label: 'Red', changes: [] }, { label: 'Blue', changes: [] }] }, { question: 'Which size?', options: [{ label: 'Small', changes: [] }, { label: 'Large', changes: [] }] }, { question: 'What is it called?', options: [] }], next: '' }));
  if (readOnly) return end('I read the page and the store.' + report({ goal: 'Show how many items are in the cart', steps: [{ title: 'Count the items', files: ['lib/store.js'] }, { title: 'Show the count', files: ['page.js', '+count.js'] }], found: ['The total ignores items without a price'], asks: [{ question: 'Where should the count go?', options: [{ label: 'Next to the total', changes: ['page.js'] }, { label: 'In the header', changes: ['index.html'] }] }], next: 'Build step 1' }));
  const ask = q.split('\n').pop(), n = +(/Build step (\d+)/.exec(ask) || [0, 1])[1];
  fs.appendFileSync('page.js', '// edited\n'); fs.writeFileSync('extra.js', 'const extra = 1;\n'); tool('Edit', { file_path: process.cwd() + '/page.js' }); await wait(120);
  const allowed = a.includes('Bash(npm install left-pad)') || (/Build step/.test(ask) && !/blocked/.test(ask));
  end('Done, the count is shown.' + report({ did: ['The page now shows the count'], found: [], decided: [{ chose: 'A plain number', instead: 'A badge', why: 'It matches the total' }], asks: /tricky/.test(ask) ? [{ question: 'Which way?', options: [{ label: 'Left', changes: [] }] }] : [], finished: /unsure/.test(ask) ? [] : [n], next: 'Check it in the browser' }), { permission_denials: allowed ? [] : [{ tool_name: 'Bash', tool_input: { command: 'npm install left-pad' } }] });
})();
