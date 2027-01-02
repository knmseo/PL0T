/* The tool Claude and Codex use to see your app. They start this file and talk to it line by line (MCP); it passes the question on to PL0T, where core/preview/look.js does the work. */
import http from 'http';
import readline from 'readline';

const at = process.env.PL0T_LOOK || '';
const builds = at.endsWith('/build');
const TOOL = {
  name: 'see_app',
  description: builds
    ? "Builds the user's app with your changes, puts them into the running app or starts it, and returns a picture of its window, the errors of the build and what the app printed. Use it after a change to what the app shows or does, instead of building or starting it yourself or asking for a screenshot."
    : "Returns a picture of the window of the user's running app, and what it printed. Use it instead of asking for a screenshot.",
  inputSchema: {
    type: 'object',
    properties: {
      seconds: {
        type: 'number',
        description: 'How long the app runs before the picture, 0.5 to 20. Default 1.',
      },
    },
  },
  annotations: { readOnlyHint: !builds, destructiveHint: false, openWorldHint: false },
};

const ask = (seconds) =>
  new Promise((ok, no) => {
    http
      .request(`${at}?seconds=${Number(seconds) || 1}`, { method: 'POST' }, (r) => {
        let text = '';
        r.setEncoding('utf8').on('data', (d) => (text += d));
        r.on('end', () => {
          try {
            ok(JSON.parse(text));
          } catch {
            no(Error('PL0T did not answer'));
          }
        });
      })
      .on('error', no)
      .end();
  });

const DO = {
  initialize: ({ protocolVersion }) => ({
    protocolVersion: protocolVersion || '2025-06-18',
    capabilities: { tools: {} },
    serverInfo: { name: 'pl0t', version: '1' },
  }),
  ping: () => ({}),
  'tools/list': () => ({ tools: [TOOL] }),
  async 'tools/call'({ name, arguments: given }) {
    if (name !== TOOL.name) throw Error('No such tool');
    try {
      const { text, png } = await ask(given?.seconds);
      const picture = png ? [{ type: 'image', data: png, mimeType: 'image/png' }] : [];
      return { content: [{ type: 'text', text }, ...picture] };
    } catch (e) {
      return { content: [{ type: 'text', text: e.message }], isError: true };
    }
  },
};

const say = (x) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...x }) + '\n');
readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return;
  }
  if (m.id === undefined) return; // only news, such as "initialized"
  if (!Object.hasOwn(DO, m.method)) return say({ id: m.id, error: { code: -32601, message: 'Unknown' } });
  try {
    say({ id: m.id, result: await DO[m.method](m.params || {}) });
  } catch (e) {
    say({ id: m.id, error: { code: -32602, message: e.message } });
  }
});
