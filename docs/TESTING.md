# Tests

| Command | What it does | Needs |
|---|---|---|
| `npm test` | The app without a screen | Node |
| `npm run test:screens` | Presses the buttons in a real browser, in about five minutes | `npm install`, then `npx playwright install chromium` |
| `npm run test:screens -- ideas git` | Only those | |
| `npm run test:prompts` | What is sent to Claude and Codex, compared with `test/prompts/` | Node |
| `npm run style` | Layout and habits. `npm run style:fix` puts most of it right | `npm install` |

GitHub runs all of them for every push and pull request, `npm test` on Windows, Mac and Linux.

None of them needs an account or costs anything: `test/fakes/` holds stand-ins for `claude`, `codex` and `gh`. They read the same input and print the same kind of output as the real ones.

## Adding one

A test should fail without your change. Put the change back for a moment to see that it does.

**Without a screen:** add a function to the list in the file for that part of the app, for example `test/unit/prep.js`. Its name says what is true, not what is called.

**With a screen:** copy a short file from `test/screens/`, such as `details.js`. What it needs is in `lib.js`:

- `fake('claude', dir)` puts the stand-in where the app looks for it.
- `startServer([project], env)` starts PL0T without opening a window.
- `check('what is true', passed)` counts one check.
- `shotPath('test', 'name')` is where a picture goes. Look at it: a picture shows what no check asks.

In a screen test every name that a file of the page exports can be used directly, as in `evaluate(() => chatNow().plan)`.

**A new kind of answer:** add it to `test/fakes/claude.cjs`, on a word in the question that nothing else uses.

`wrapping.js` walks through every panel in both languages and looks for labels that break or lie over each other. A new panel belongs in its list.
