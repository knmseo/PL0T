#!/usr/bin/env node
/* A stand-in for Claude Code with one longer story: a page for booking lessons. */
const fs = require('fs'),
  path = require('path'),
  a = process.argv.slice(2),
  has = (x) => a.includes(x),
  val = (x) => a[a.indexOf(x) + 1];
let sid =
  has('--resume') && !has('--fork-session')
    ? val('--resume')
    : 'm-' + Math.random().toString(36).slice(2, 10);
const say = (o) => console.log(JSON.stringify({ session_id: sid, ...o }));
if (a[0] === '--version') {
  console.log('2.1.330 (Claude Code)');
  process.exit(0);
}
if (a[0] === 'auth') {
  console.log(JSON.stringify({ loggedIn: true, email: 'me@example.com', subscriptionType: 'pro' }));
  process.exit(0);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  tool = (name, input) =>
    say({
      type: 'assistant',
      parent_tool_use_id: null,
      message: { content: [{ type: 'tool_use', id: 't' + Math.random(), name, input }] },
    });
const end = (r, x) =>
  say({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: r,
    total_cost_usd: 0.01,
    usage: {
      input_tokens: 40,
      cache_creation_input_tokens: 5160,
      cache_read_input_tokens: 38200,
      output_tokens: 900,
    },
    permission_denials: [],
    ...x,
  });
const report = (o) => '\n```report\n' + JSON.stringify(o) + '\n```\n',
  plan = (n) =>
    '\n```plan\n' +
    fs.readFileSync(path.join(process.env.FIXTURES, `lesson-${n}`), 'utf8').trim() +
    '\n```\n';
(async () => {
  const q = fs.readFileSync(0, 'utf8'),
    sys = fs.readFileSync(val('--append-system-prompt-file'), 'utf8'),
    last = q.trim().split('\n').pop();
  say({
    type: 'system',
    subtype: 'init',
    tools: (val('--tools') || '').split(','),
    permissionMode: val('--permission-mode'),
  });
  await wait(80);
  if (/PREP mode/.test(sys)) {
    if (/계획을 세워/.test(q))
      return end(
        '두 부분으로 나눴습니다. **첫 부분**이 끝나면 예약이 실제로 저장되고, **두 번째 부분**에서 손님이 보는 화면을 만듭니다.\n\n문자 알림은 돈이 드는 일이라 마지막에 정하도록 남겨 두었습니다.' +
          plan('prep.md') +
          report({
            title: 'Plan',
            gist: 'Two parts: data first, then the page.',
            notes: [],
            change: 'First plan, in two parts',
            asks: [],
          }),
      );
    if (/문자/.test(last))
      return end(
        '문자는 건마다 비용이 들고, 카카오 알림톡은 사업자 등록과 채널이 필요합니다.\n\n선생님이 직접 전화하신다면 **처음에는 없어도 됩니다.**' +
          report({
            title: '문자 알림',
            gist: 'Text messages cost money for each one; not needed at first.',
            notes: [{ text: 'Text messages cost money each', kind: 'fact' }],
            asks: [],
          }),
      );
    return end(
      '작은 학원의 예약은 보통 두 가지 중 하나로 만듭니다.\n\n- **시간표에서 고르기**: 빈 시간만 보여 주고 누르면 끝납니다.\n- **신청서 받기**: 원하는 시간을 적으면 선생님이 답합니다.\n\n빈 시간이 정해져 있다면 첫 번째가 전화를 훨씬 많이 줄입니다. 이때 가장 조심할 것은 **두 사람이 같은 시간을 동시에 누르는 경우**입니다.' +
        report({
          title: '예약 방식',
          gist: 'Pick from open hours beats a request form. Watch out for double bookings.',
          notes: [
            { text: 'People pick from the open hours', kind: 'decision' },
            { text: 'Double booking is the main risk', kind: 'fact' },
          ],
          asks: [],
        }),
    );
  }
  if (/DESIGN mode/.test(sys))
    return end(
      '빈 시간을 큰 버튼으로 두고, 전화번호를 바로 아래에서 받습니다.\n\n```html\n' +
        fs.readFileSync(path.join(process.env.FIXTURES, 'lesson-mock.html'), 'utf8') +
        '\n```\n' +
        report({
          title: '예약 화면',
          did: ['시간을 고르면 전화번호 칸이 바로 이어집니다'],
          found: [],
          asks: [],
          next: '',
        }),
    );
  if (/forum thread/.test(sys)) {
    tool('Read', { file_path: process.cwd() + '/lib/hours.js' });
    await wait(60);
    if (/두 명/.test(last))
      return end(
        '지금은 막지 못합니다. `openHours`는 빈 시간을 **보여 주기만** 하고, 자리를 잡는 코드가 아직 없습니다.\n\n계획의 2단계 `reserve`가 그 일을 합니다. 확인과 저장을 한 번에 해서, 늦게 누른 사람에게는 “이미 찼습니다”가 나갑니다.',
      );
    return end(
      '`lib/store.js`의 `store.hours`에 있습니다. `openHours`가 그중 `taken`이 아닌 것만 골라 화면으로 보냅니다.\n\n학원 시간을 바꾸려면 `store.hours`를 고치면 됩니다.',
    );
  }
  if (val('--tools') === 'Read,Grep,Glob') {
    for (const f of ['lib/hours.js', 'server.js', 'index.html'])
      tool('Read', { file_path: process.cwd() + '/' + f });
    await wait(100);
    return end(
      '지금 코드에는 빈 시간을 **보여 주는** 부분만 있어서, 자리를 잡는 부분부터 넣었습니다.' +
        plan('plan.md') +
        report({ found: ['server.js가 아직 저장을 하지 않습니다'], asks: [], next: 'Build step 2' }),
    );
  }
  /* Code: step 2 */
  const put = (f, s) => fs.writeFileSync(f, s),
    get = (f) => fs.readFileSync(f, 'utf8');
  tool('Edit', { file_path: process.cwd() + '/lib/hours.js' });
  put(
    'lib/hours.js',
    get('lib/hours.js')
      .replace(
        'function countOpen',
        "// Takes the hour and saves the booking in one go\nfunction reserve(id, phone) {\n  const hour = store.hours.find((one) => one.id === id);\n  if (!hour || hour.taken) return null;\n  hour.taken = true;\n  return save('bookings', { hour: id, phone });\n}\n\nfunction countOpen",
      )
      .replace('{ openHours, countOpen }', '{ openHours, countOpen, reserve }'),
  );
  put(
    'server.js',
    get('server.js')
      .replace('{ openHours }', '{ openHours, reserve }')
      .replace(
        "'/api/hours': () => openHours(),",
        "'/api/hours': () => openHours(),\n  '/api/reserve': (body) => reserve(body.id, body.phone),",
      ),
  );
  put(
    'test/reserve.js',
    "const { reserve } = require('../lib/hours.js');\nconst first = reserve(1, '010-0000-0000');\nconst second = reserve(1, '010-1111-1111');\nif (!first || second) throw new Error('One hour, two bookings');\nconsole.log('ok');\n",
  );
  put('lib/store.js', get('lib/store.js').replace('bookings: [],', 'bookings: [], // { hour, phone }'));
  tool('Bash', { command: 'node test/reserve.js' });
  await wait(150);
  end(
    '자리 잡기를 넣었습니다. 두 요청을 동시에 보내면 하나만 예약됩니다.' +
      report({
        did: [
          '같은 시간을 두 번 눌러도 예약은 하나만 생깁니다',
          '두 번 누르는 경우를 확인하는 테스트를 넣었습니다',
        ],
        found: [],
        decided: [{ chose: '전화번호로 예약', instead: '회원 가입', why: '선생님이 어차피 전화하십니다' }],
        asks: [],
        finished: [/This step:\nstep (\w+)/.exec(q)?.[1] || 2],
        next: '빈 시간을 화면에 버튼으로 보여 주기',
      }),
  );
})();
