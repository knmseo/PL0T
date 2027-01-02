# How PL0T is built

Plain JavaScript, no framework, nothing to build. The files you see are the files that run: change one, open PL0T again, and that is the change. Node runs the app, a browser window shows it, and they talk over `127.0.0.1` only.

```
 desktop/            the icon: starts the app, opens a window
     |
 core/server.js      answers the page, tells it the news
     |  api/...  api/do/...  api/events
 ui/main.js          everything on screen
     |
 shared/             used by both: the plan format, and answers as ideas
```

## The folders

**`core/`, the app.** `server.js` starts it. `config.js` has every limit, waiting time, place and allowed command.

| Folder | What it does |
|---|---|
| `server/` | What the page can ask (`questions.js`) and do (`actions.js`), the open project, settings, noticing saves, updating PL0T |
| `agent/` | Claude and Codex. `rules.js` has what they are told, `claude.js` and `codex.js` start them, `reply.js` takes an answer apart. `chat.js` is one message, `building.js` a plan step by step, `inquiries.js` the threads, `attach.js` the files you add |
| `prep/` | Prep. `answers.js` is one question, `tell.js` what it is told, `plans.js` whose plan is whose, `regions.js` what lines share, `memos.js` what is only yours, `share.js` a project as one file |
| `project/` | Reads your code: which files there are (`files.js`), what is in them (`js/`, `other-readers.js`), and what uses what (`links.js`) |
| `git/` | Git, GitHub through `gh`, downloads, and the snapshots behind Undo |
| `preview/` | Runs and serves the project's page, and the mockups of Design. `app.js` builds and runs programs with a window of their own, and `hot/pl0t_hot.h` goes into such a project for hot reload. `look.js` and `picture.js` let an agent see that window, through `agent/look-tool.js` |
| `shared/` | Small helpers: files, ids, texts, starting programs |

**`shared/`** can't use anything outside itself, because the page and the app both load it. `plan/` reads, writes, changes, checks and merges plans. `ideas.js` finds the ideas in an answer.

**`ui/`, the page.** `main.js` starts it. `config.js` has what the page remembers, and the models it offers.

| Folder | What it does |
|---|---|
| `shell/` | Panes, keys, commands, the finder, settings, themes, the first page, windows of their own |
| `panels/` | One folder or file for each panel in Dev |
| `prep/` | The page of Prep: boxes, the ideas in an answer, menus, memos, files, plans, finding. `ring.js` is what the right button offers, `shape.js` how wide a box gets for what is in it |
| `space/` | The open space Prep is drawn on. It uses nothing else of PL0T, so it can become an app of its own. `hand.js` is what a press means, `drag.js` what a drag does, `keys.js` the keyboard |
| `shared/` | Formatted text, typing, copying, menus, the ring on the right button, small windows |
| `words/` | Every text on screen, English and Korean side by side |
| `styles/` | One stylesheet for each part |

## What happens when you send a message

1. `ui/panels/chat/chat.js` calls `api('say', …)`.
2. `core/server/actions.js` finds the function for that name. It answers at once that the work has started.
3. `core/agent/chat.js` adds what the agent doesn't know yet (`messages.js`, `plan-store.js`), and in Code takes a snapshot first.
4. `claude.js` or `codex.js` starts the program and turns its events into small updates. The page gets those as `doing` news, with the words so far.
5. `reply.js` splits the answer into words, plan and report. Nothing in it is trusted before it is checked there.
6. The chat is saved and sent to the page as `chat` news, and `ui/panels/chat/hear.js` draws it.

Prep goes the same way, through `core/prep/answers.js`.

## Rules the code keeps

These are checked by `npm test` and `npm run style`, so you don't have to remember them.

- No file is longer than 400 lines, no function longer than 100 lines or with more than 25 branches.
- `ui/space/` uses nothing outside itself, and neither does `shared/`. The page never loads files of the app.
- Every text on screen exists in English and Korean.
- Every word that is sent to an agent is compared with a copy in `test/prompts/`.

And two that no program can check:

- Text from files, agents or other people goes on screen as text. `md()` in `ui/shared/markdown.js` is the only way to formatted text, and it can only make a few harmless tags.
- A file starts with what it is for. Comments say why, not what.
