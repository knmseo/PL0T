# PL0T

See your project while Claude Code or Codex works on it. PL0T draws a code project as a live map, plans with you before anything is built, and keeps every change easy to follow and to take back. It runs on your own computer, on Mac, Windows and Linux.

It has two sides:

- **Prep** is for thinking. Ask on an open space, go on in any direction, decide, and turn a line of thought into a plan. It needs no code.
- **Dev** is for building. The plan becomes a line of steps beside a map of your files. Claude builds up to where you say, one step at a time.

## Start

You need [Node.js](https://nodejs.org) 20 or newer, and [Claude Code](https://code.claude.com/docs/en/setup) or [Codex](https://github.com/openai/codex#readme). Git adds history and undo; [gh](https://cli.github.com) adds pull requests.

```
git clone https://github.com/knmseo/PL0T
```

Open the PL0T folder and double-click **Add to desktop** (`.cmd` on Windows, `.command` on Mac). It puts PL0T on your desktop and opens it. There is nothing to install or build. Sign in to Claude Code or Codex from **Settings, Accounts**.

From a terminal, in your normal browser: `node core/server.js`, or `node core/server.js /path/to/project`.

PL0T tells you when there is a new version, and installs it when you press the button.

## Good to know

- **Nothing is changed behind your back.** Planning, design and inquiries only read. In Code, tests and builds run by themselves; any other command waits for you. Every turn can be undone. Pushing and merging are yours alone.
- **Your data stays here.** Chats and Prep are in `.pl0t` in your home folder. Only plans are added to a project, in `.pl0t/plans`, so your team gets them with git.
- **Only open projects you trust.** Claude Code and Codex run with the hooks and settings of the project you open.
- **Tokens** are shown beside every answer.

## More

| | |
|---|---|
| [Using PL0T](docs/GUIDE.md) | Every panel and every key |
| [How it is built](docs/ARCHITECTURE.md) | The folders, and what happens when you send a message |
| [What it keeps](docs/DATA.md) | Every file PL0T writes, and the plan format |
| [What it tells Claude and Codex](docs/PROMPTS.md) | Every word that is sent, and how to change it |
| [Tests](docs/TESTING.md) | Running them, and adding one |
| [Changing PL0T](CONTRIBUTING.md) | Start here if you, or your agent, want to change something |
| [What's new](CHANGELOG.md) | Every version |

## Not tested yet

With the real Claude Code: how well it follows the plan format, Design and Prep. Anything with the real Codex. Preview with large frameworks such as Next.js. Changing things on the real GitHub from inside the app. The tests use stand-ins for these.

## License

MIT: see [LICENSE](LICENSE). Use it, change it, share it, and keep the notice. What comes from others is in [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md).
