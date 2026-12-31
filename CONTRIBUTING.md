# Changing PL0T

You are welcome to change anything, with or without an agent. Agents read [AGENTS.md](AGENTS.md), which says the same in fewer words.

## Set up

Work in a second copy, not the one you use every day: a mistake there can keep PL0T from opening.

```
git clone https://github.com/knmseo/PL0T PL0T-dev
cd PL0T-dev
node core/server.js
```

There is nothing to build. After a change, reload the page; for a change in `core/`, start it again. `PL0T_HOME=/some/folder` keeps your try-out apart from your real chats and plans.

`npm install` is only for the style check and the screen tests.

## Before you send it

```
npm run style:fix
npm test
npm run test:screens
```

Then open a pull request. Say what changes for whoever uses PL0T, and add a picture when it shows. The owner of the repository merges.

## Where to change what

| To change | Go to |
|---|---|
| A text on screen | `ui/words/`, in both languages |
| A colour or a theme | `ui/shell/palettes.js` |
| A key, or a new command | `ui/shell/commands.js`; keys on the open space are in `ui/prep/box-menu.js` |
| Something PL0T remembers | Add its name to `REMEMBERED` in `ui/config.js`, then `store.get` and `store.set` |
| The list of models | `CLAUDE_MODELS` in `ui/config.js` |
| A limit, a waiting time, an allowed command | `core/config.js` |
| What Claude or Codex is told | See [docs/PROMPTS.md](docs/PROMPTS.md) |
| Something new the page can ask the app to do | A name in `core/server/actions.js`, called with `api('name', …)` |
| A button | A `data-` name in the html, and that name in the table of buttons (`BUTTONS`) of the panel |
| A new panel | A file in `ui/panels/`, its place in `ui/shell/panes.js` and `ui/index.html`, its name in `ui/words/`, and `test/screens/wrapping.js` |
| Reading another programming language | `core/project/other-readers.js` |

## How the code is written

Prettier lays it out, ESLint looks for mistakes; both run with `npm run style`. Beyond that:

- **Names say what a thing is**, in whole words. A comment says why.
- **One function does one thing.** Instead of a long row of `if`, use a table: a name, and what to do.
- **No packages** that the app needs to run. That is why there is nothing to install.
- **Works on Windows and Mac.** Paths with `path.join`, no shell tricks.
- **Words on screen are short and plain.** They say what will happen.
- **Nothing on screen moves** unless you opened, closed or moved something.
- **Every change to a file can be undone.**

## A new version

Raise the number in `package.json`, add its notes at the top of `CHANGELOG.md` in the same shape as the others, and push. Everyone's PL0T then offers it.
