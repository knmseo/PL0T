# PL0T

See your project while Claude Code works on it. PL0T draws a code project as a live map (every file, what uses what, and what is inside each file) with Claude Code running in the background.

| Pane | What it's for | What Claude can change |
|---|---|---|
| Map | Files, folders and the lines between them. Lights up what changed | |
| Chat, set to Plan | Claude reads the project and writes steps, each with the files it will touch | Nothing |
| Chat, set to Code | Claude edits files, ticks off steps and flags files outside the plan | Files. Tests and builds run; any other command waits for you |
| Inquiries | Questions as posts with branching replies. They run beside the chat | Nothing |
| Git, Diff | Commit by plan step, push and pull, branches, history, conflicts | Nothing. Only you press these buttons |
| Details, files, Code | What a file uses, its variables, functions and loops, and the code itself | |

**Plans.** Each chat can hold a plan, and you can keep as many as you like. Open one, edit its steps, and press "Stop here" on the step to stop after. Build then runs one step at a time up to that step, so each can be checked and undone. It pauses early if something fails, needs your OK, or Claude has a question.

Claude never pushes or merges. Without Claude Code, the map still works.

## Start

You need [Node.js](https://nodejs.org) 20 or newer. For Chat and Inquiries, also [Claude Code](https://code.claude.com/docs/en/setup), signed in from Settings, Accounts. Git adds history and undo.

```
git clone https://github.com/knmseo/PL0T
cd PL0T
node core/server.js /path/to/your/project
```

There is nothing to install or build. To update later, run `git pull`.

The map opens in your browser. Leave out the path and it asks for the folder. It runs on this computer only, and updates whenever a file is saved, so you can keep it beside Claude Code or Codex.

To run it as a desktop window instead (downloads Electron once):

```
npm install
npm run desktop
```

## Use

| To do this | Mouse | Keyboard |
|---|---|---|
| Move around | Drag, wheel to zoom | Arrow keys, `+` `-` `0` |
| See what a file uses and what uses it | Click it | Arrow keys |
| Look inside a file | Double-click | `Enter` |
| Open or close a folder | Click its `[-]` or `[+]` | `Enter` |
| Find a file, function or variable | Find | `Ctrl K` or `⌘ K` |
| See every use of a variable | Click it inside a file | |
| Copy a reference to paste into a prompt | Right-click | `C` |
| Attach a file to the prompt, or ask about it | Right-click | `Space`, `?` |
| Switch Chat between Plan and Code | Plan, Code, beside the prompt | `Alt` `P`, `Alt` `C` |
| Go to Inquiries | Inquiries, at the top | `Alt` `I` |
| Go to Git, or straight to the commit message | Git, at the top | `Alt` `G`, `Alt` `Shift` `G` |
| Settings | Settings | `Ctrl ,` or `⌘ ,` |
| Go back | Back | `Backspace` or `Esc` |

Every shortcut can be changed in Settings.

### Git

| To do this | How |
|---|---|
| Commit one plan step | Tick the step in Changes. The message fills in; edit it and press Commit |
| Commit part of a file | Click the file, then Include beside the piece you want |
| Get and send commits | Fetch, Pull, Push. The one you need next is filled in |
| Settle a conflict | Pick a side in each box, save, then Finish merge |
| Go back | Undo last commit, or right-click a commit in History |
| Everything else | The `[...]` menus: merge, rebase, stash, tag, cherry-pick, revert, reset, rename, force push |

A discard or hard reset can be put back, until the next one. Pull, switch and other actions that change files wait while Claude is coding. Your own git runs underneath, with your settings, hooks and sign-in.

Not in the panel: blame, submodules, worktrees, commit signing setup. Pull requests, forks and issues come next.

### Panes

The screen is tiled, like a tiling window manager: panes always fill it and never overlap. Your layout is remembered for each project.

| To do this | Mouse | Keyboard |
|---|---|---|
| Move to another pane | Click it | `Alt` + arrows |
| Move a pane | Drag its title. Drop on an edge to split, in the middle to swap | `Alt` `Shift` + arrows |
| Resize | Drag the border | `Alt` `-` and `Alt` `+` |
| Full screen | Double-click the title | `Alt` `Enter` |
| Close | `[x]`, or its name at the top | `Alt` `Q` |
| Open | Its name at the top | `Alt` `1` to `9` |

On a Mac, `Alt` is `⌥ Option`.

The line above the map says what is lit up and why. Lines in the accent colour go to what a file uses. Blue lines come from what uses it. Dashed lines are page links and mentions.

Each open file gets its own pane. Following a link inside a file stays in that pane; `Ctrl` or `⌘` click opens another. Code follows the file you're in, and Pin keeps it so two files can be compared.

## Your data

Chats and inquiries are kept in `.pl0t` in your home folder. Nothing is added to the project. Before each Code turn the app stores a snapshot in git's own storage, without touching your history or staged files, so the turn can be undone.

Claude Code runs with the hooks and settings of the project you open, so only open projects you trust.

## What it can read

- **Fully:** JavaScript, TypeScript, JSX
- **Outline:** HTML, CSS, SQL, Python
- **Text only:** everything else, still placed on the map

Links it can't see: names built while the program runs, and code loaded from other websites.

## Files

- `core/js-reader.js` reads one JavaScript or TypeScript file
- `core/other-readers.js` reads HTML, CSS, SQL and Python
- `core/project.js` reads the folder and connects the files
- `core/server.js` serves the map on this computer and watches for saves
- `core/watch.js` notices saves
- `core/git.js` is everything the Git panel can do
- `core/agent.js` runs Claude Code; `core/snapshots.js` is undo; `core/programs.js` finds claude, git and gh
- `ui/` is everything on screen: `words.js` menu text, `themes.js` colours, `commands.js` shortcuts, `tiles.js` panes, `talk.js` Chat and Inquiries, `git.js` Git and Diff, `settings.js` settings
- `desktop/main.js` is the desktop window
- `test/run.js` checks the readers, `test/agent.js` checks plans and undo with a stand-in for Claude, `test/git.js` checks Git on real repositories: `npm test`

`vendor/typescript.js` is Microsoft's TypeScript, used as the parser, under the Apache 2.0 license.

Themes use the colours of Catppuccin (AnuPpuccin), Typewriter, Things, Tokyo Night, Transparent, Gruvbox, Claude Warm and Solarized. No code from those themes is included.

## Not tested yet

The desktop window, and macOS.
