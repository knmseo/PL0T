# PL0T

See your project while Claude Code works on it. PL0T draws a code project as a live map (every file, what uses what, and what is inside each file) with Claude Code running in the background.

PL0T has two sides, each with projects of its own. **Prep** is for thinking an idea through: ask, compare and plan. It needs no folder or code. **Dev** is for building: its projects are folders on your computer. A plan gets from Prep to Dev only when you import it.

| In Dev | What it's for | What Claude can change |
|---|---|---|
| Map | Files, folders and the lines between them. Lights up what changed | |
| Blueprint | The plan as blocks and wires: what happens, in what order, and why. You can change it there | |
| Chat, set to Plan | Claude reads the project and writes steps, each with the files it will touch | Nothing |
| Chat, set to Design | Claude draws a screen as a mockup before it is built | Nothing |
| Chat, set to Code | Claude edits files, ticks off steps and flags files outside the plan | Files. Tests and builds run; any other command waits for you |
| Inquiries | Questions as posts with branching replies. They run beside the chat | Nothing |
| Preview | Your page as it runs. Point at a part to ask for a change | |
| Design | The mockups, with every version | |
| Git, Diff | Commit by plan step, push and pull, branches, history, conflicts, pull requests, issues | Nothing. Only you press these buttons |
| Details, files, Code | What a file uses, its variables, functions and loops, and the code itself | |

**Prep.** Ask anything, such as "How are game files usually structured?". Claude answers and looks things up on the web. It can't see or change any files on your computer. You ask on an open space: click an empty spot, type, and the answer hangs under your question on a line. Click an answer to go on from it, or drag from its edge to choose where. From one answer you can go on in as many directions as you like: each branch knows what is above it, and nothing of the others. Select words in an answer to ask about just those. A question that hangs on nothing starts fresh, with only the plan and the notes you added for every question. A **region** is a box around lines that belong together: they stay separate conversations, but know each other's notes, which are kept in one short file per region (`.pl0t/prep-regions` in your home folder). Press **+ Region** and drag a box around them. Drag from an answer onto another line to make that line know the answer. The plan stays on the left like a git history. Every change to it is a version that you can open and go back to. To build from it, open a project in Dev, set the chat to Plan and choose **Import from Prep**, for the whole plan or just some of its parts. If the plan changes in Prep later, Dev offers to take the changes and keeps the steps that are done.

**Preview.** Shows your page inside PL0T and reloads it when a file is saved. For plain HTML files it works at once. When the project has a command that runs it, such as `npm run dev`, PL0T shows the command and waits for you to press Start, because that runs the project's own code. You can also type another command, or the address of something you already run. **Point** lets you click a part of the page; the part goes to the chat, where you say what should change. Errors on the page are listed under it.

**Design.** Set the chat to Design and describe a screen. Claude reads the project for its colours, fonts and parts, and draws the screen as a real page. Each change is a version (A1, A2). Another version starts a new letter (B1). **Use this** gives the mockup to a step of your plan, and Code builds from it. Mockups are kept in PL0T's folder, so nothing is added to the project. They are shown sealed: they can use the project's styles, pictures and fonts, but not the internet, so fonts from Google Fonts look different in a mockup.

**Windows.** Every panel has `[->]` in its title, which moves it to a window of its own, for a second screen. In Prep, the questions and the plan have it too. What you pick, open and type stays connected. Close that window and the panel goes back to where it was.

**Plan files.** Each plan in Dev is a file in `.pl0t/plans` in your project, so it travels with git: commit it and your teammates have it in their list. A step holds its actions in order, each with its role and why:

```
pl0t 1 | Show how many items are in the cart
step s1 | Count the items
check | two items give 2
new a1 lib/count.js | holds the counting | the page and the header both need it
fn a2 lib/count.js#countItems(cart) > number | adds up quantities | one row can hold several
test a3 npm test | proves the count | a mistake is easier to find here
```

The kinds are `new`, `fn`, `edit`, `del`, `test`, `pick` (a decision), `get` (a package) and `ask` (something for you). Actions run from top to bottom; `wire a1 > a3` says otherwise, and `pass a2.number > a5.count` says what one hands to another. PL0T checks the plan by these rules, without asking Claude, and marks what is wrong. You can edit the file anywhere. When you and Claude change it at the same time, both changes are kept. When git reports a conflict in it, settle that in Git first. The whole format is described at the top of `core/plan.js`.

Only the plan is shared. Chats, mockups and the step to stop after stay on your computer. Prep plans are files as well, in `.pl0t/prep-plans` in your home folder. A plan file you put there becomes a Prep project.

**Blueprint.** A plan drawn as blocks and wires. Each step is a frame and each action in it a block, with its role and its why. Grey wires show the order, coloured wires what one action hands to another. Click a block to see and change everything about it. Drag from the square on its right side to say what comes next, or from the round dot to say what uses its result. Drag a block to arrange the step your way, or into another step to move it there. Tidy puts everything back. **Problems** opens a list of what doesn't add up, with a button to ask Claude to fix it, and **What the lines mean** explains the lines and signs. Your changes go into the plan file as single lines, use no tokens, and are told to Claude with your next message. Every answer that made a plan keeps its own blueprint; you can look at an old one, but only the newest is the plan. In Prep it's a tab beside the plan.

**What an inquiry knows.** It has a conversation of its own and never sees the Chat, or the other inquiries. It starts with a few lines about where the plan stands, and reads the files it needs.

**Model.** Settings, Coding agent has the exact versions as well as *newest*, which follows Claude Code. Any other name can be typed. For Codex the list is the one Codex itself keeps for your account. Which model really answered is shown with the tokens, since a plan or a team can have its own limits.

**Tokens.** Beside each answer is how many tokens it used: what was read for the first time plus what was written. Click it for all three numbers. *Read again* comes from the provider's memory and counts for much less.

**Claude or Codex.** Either can do the work. When Codex is installed, the prompt has a button that switches between them, and you can do that in the middle of a chat: the one that joins is told what was said and which files changed. This file says Claude for whichever you chose. They keep to the same limits in different ways:

| | Claude Code | Codex |
|---|---|---|
| Plan, Design, Inquiries | Can only read files | Works in a sandbox that can't change files |
| Code | Edits files, runs tests and builds. Any other command waits for you | Works in a sandbox: it can change files in this project and run any command there, also one that deletes files. Undo brings back what git tracks |
| Installing packages | Waits for you | Has no internet, so it fails, and the chat shows the command. You can allow internet for one message |
| Push and merge | Never | Has no internet. While you allow it for a message, only its instructions stop it |

Codex also uses your own Codex settings, such as its extra tools (MCP servers).

**Plans in Dev.** Each chat can hold a plan, and you can keep as many as you like. The plan of the chat you're in is always at the left edge, as a line with a dot for each step: green is done, the ring is next. Press a dot to see what the step does, change it, tick it or ask about it. Drag the **stop** mark to choose how far to build, also while it's building. **Plan** at the top of the line switches plans. Build then runs one step at a time up to that step, so each can be checked and undone. It pauses early if something fails, needs your OK, or Claude has a question.

Claude never pushes or merges. Without Claude Code, the map still works.

## Start

You need [Node.js](https://nodejs.org) 20 or newer. For Chat, Inquiries and Prep, also [Claude Code](https://code.claude.com/docs/en/setup) or [Codex](https://github.com/openai/codex#readme), or both, signed in from Settings, Accounts. Git adds history and undo.

```
git clone https://github.com/knmseo/PL0T
```

Then open the PL0T folder and double-click **Add to desktop** (`.cmd` on Windows, `.command` on Mac). It puts PL0T on your desktop, and in the Start menu on Windows, and opens it. From then on, use the icon. There is nothing to install or build.

- **The window** is Chrome, Edge or Brave showing only PL0T, with a profile of its own. Without one of those, it opens as a tab in your normal browser. On a Mac, the Dock shows the browser's icon while it's open.
- **Closing it** ends PL0T. If Claude is still working, it finishes first; double-click the icon to get back to it.
- **To update:** PL0T looks for a new version when it opens and every six hours. When there is one, a button at the top shows what changed and installs it. Settings, General has the same, the notes of earlier versions, and a switch to turn the notice off.
- **To change PL0T itself,** clone it again into a second folder and work there. The one you run then updates like everyone else's. Changes made in the folder it runs from go live right away, also half-finished ones, and a mistake there can keep it from opening. To try a change, run `node core/server.js` in the second folder.
- **Moved the PL0T folder, or Node.js?** Run Add to desktop again.
- **On the taskbar or Dock,** pin the desktop icon, not the open window.
- **If it doesn't open,** look in `.pl0t/log.txt` in your home folder. `log-before.txt` beside it is from the time before.

It opens on a list of your projects, code projects under Dev and plans under Prep. In Dev, open a folder, get one from GitHub, or start a new project, which makes an empty folder. In Prep, a new project only needs a name. It runs on this computer only, and updates whenever a file is saved, so you can keep it beside Claude Code or Codex.

To run it from a terminal instead, in your normal browser: `node core/server.js`, or `node core/server.js /path/to/project`.

## Use

| To do this | Mouse | Keyboard |
|---|---|---|
| Move around | Drag, wheel to zoom | Arrow keys, `+` `-` `0` |
| See what a file uses and what uses it | Click it | Arrow keys |
| Look inside a file | Double-click | `Enter` |
| Open or close a folder. It stays where it is; only what it would cover makes room | Click its `[-]` or `[+]` | `Enter` |
| Find a file, function or variable | Find | `Ctrl K` or `⌘ K` |
| See every use of a variable | Click it inside a file | |
| Copy a reference to paste into a prompt | Right-click | `C` |
| Attach a file to the prompt, or ask about it | Right-click | `Space`, `?` |
| Show or leave Preview or Design | Its name at the top | `Alt` `V`, `Alt` `Shift` `D` |
| Show or leave Blueprint | Its name at the top | `Alt` `B` |
| In Blueprint: move, change, add after, remove, take back | Click, Edit, + Action after this, Remove, Undo | Arrow keys, `Enter`, `N`, `Delete`, `Ctrl Z` or `⌘ Z` |
| Set the chat to Design | Design, by the prompt | `Alt` `D` |
| Open a panel in a new window | `[->]` in its title | `Alt` `W` |
| Plan steps | Press a dot on the left | `Alt` + `S`, then arrows and `Enter` |
| Where building stops | Drag the stop mark | `S` on a step |
| Prep: ask something new | Click an empty spot | `N` |
| Prep: go on from an answer | Click it, or drag from its edge | Arrows to it, then `Enter` |
| Prep: ask about some words | Select them, then **Ask about this**, or drag them out | |
| Prep: move a box and what follows it | Drag its title, with `Shift` only that box | `Shift` + arrows |
| Prep: a region | **+ Region**, then drag a box | `G` around the line you're at |
| Prep: link two lines | Drag from an answer onto the other line | |
| Prep: undo a move | | `Ctrl` + `Z` |
| Prep: all of a long answer | **Show all** | `Space` |
| Prep: remove | `...` on the box, or right-click | `Delete` |
| Prep: see everything | **Fit** | `0` |
| Prep: between the plan and the questions | Click | `Alt` + arrows |
| Switch Chat between Plan and Code | Plan, Code, beside the prompt | `Alt` `P`, `Alt` `C` |
| Go to Inquiries | Inquiries, at the top | `Alt` `I` |
| Go to Git, or straight to the commit message | Git, at the top | `Alt` `G`, `Alt` `Shift` `G` |
| Switch project | The project's name, top left | `Alt` `O` |
| Switch, save or close a layout | Layout | `Alt` `L` |
| Show more or less on screen | Layout, or Settings, Appearance | `Alt` `]`, `Alt` `[` |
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

### GitHub

Needs [gh](https://cli.github.com), GitHub's own program, signed in from Settings, Accounts. PL0T never sees your sign-in.

| To do this | How |
|---|---|
| Download a project | Get from GitHub, on the start page |
| Put a project on GitHub | Git, GitHub. Private unless you tick otherwise |
| Open a pull request | Commit on a branch, then New pull request. The plan's goal and steps fill in the text |
| Review one | Open it, then Files. Click a line number to comment. Approve or ask for changes under Talk |
| Try one on your computer | Try it here |
| Merge | Only for the owner or maintainers of the main repository |
| Turn an issue into work | Plan this puts it in the prompt for you to read and send. The pull request then closes it |
| Work on someone else's project | Fork it. Pushes go to your copy, pull requests to the original |

Text from issues and comments is written by other people, so it never goes to Claude by itself.

Not in the panel: blame, submodules, worktrees, commit signing setup, merge queues, GitHub Actions logs and notifications.

### Panes

A project opens without any panels. **Start where you left off** brings back the last arrangement with its files. Beside it is a small copy of the screen to arrange yourself: click a name to add or remove a panel, drag tiles to move them, drag borders to resize, then open it or save it as a layout. File and Code mark where files will open. The panel shortcuts work there too, and numbers open saved layouts. Layout > Arrange panels comes back to this page. Settings can skip it. Switching layouts closes open files.

The screen is tiled, like a tiling window manager: panes always fill it and never overlap.

Three levels set how much is on screen. **Relaxed** is the default. **Dense** has tighter spacing, more open folders and every part of each answer. **Minimal** keeps folders closed and shows only what was done.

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

Each open file gets its own pane, with its code one button away. Following a link inside a file stays in that pane; `Ctrl` or `⌘` click opens another. Code follows the file you're in, and Pin keeps it so two files can be compared.

## Your data

Chats, Prep plans, inquiries, mockups, settings, layouts and the project list are kept in `.pl0t` in your home folder. The only thing added to the project is its plans, in `.pl0t/plans`. Before each Code turn the app stores a snapshot in git's own storage, without touching your history or staged files, so the turn can be undone.

Claude Code and Codex run with the hooks and settings of the project you open, so only open projects you trust. Preview runs a project's command only when you press Start. The page it shows has an address of its own and can't reach PL0T. To make pointing and reloading work, PL0T adds a small script to the page as it passes through and leaves out the page's security headers. Your files stay as they are, and Open in your browser shows the page without any of that.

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
- `core/desk.js` keeps settings and the project list, and browses folders
- `core/watch.js` notices saves
- `core/git.js` is everything the Git panel can do
- `core/github.js` is pull requests, issues, forks and downloads, through gh
- `core/plan.js` is the plan format: reading, writing, changing, checking and merging. `core/plan-files.js` keeps plans as files
- `core/allow.js` lets Claude Code run exactly the commands you allowed
- `core/regions.js` writes and reads the file of each region in Prep
- `core/prep.js` keeps Prep: its questions and answers with what each one knows, the plan with every version, and the notes
- `core/preview.js` shows the project's page; `core/inside.js` is the script added to it; `core/design.js` keeps the mockups
- `core/brief.js` is what an inquiry is told first: where the plan stands
- `core/codex.js` runs Codex, in the same modes
- `core/config.js` holds every limit, waiting time, place and allowed command; `ui/config.js` what the page remembers and the models it offers. Change things there first
- `core/agent.js` is what Claude and Codex are asked to do in each mode, and what comes of it. `core/claude.js` runs Claude Code; `core/run-agent.js` is what running either has in common
- `core/shared/` has small helpers: `values.js` for ids and texts, `disk.js` for PL0T's own files
- `core/snapshots.js` is undo; `core/programs.js` finds claude, git and gh
- `ui/` is everything on screen: `words.js` menu text, `themes.js` colours, `commands.js` shortcuts, `tiles.js` panes, `talk.js` Chat and Inquiries, `space.js` moving and zooming in the map, blueprint and Prep, `parts.js` what several panels share, `layout.js` where things go on the map, `planline.js` the plan line on the left, `blueprint.js` the Blueprint and `blueprint-layout.js` where its blocks and wires go, `prep.js` the Prep page and `plane.js` its open space, which knows nothing about PL0T and can be used elsewhere, `news.js` new versions and what changed, `frame.js` Preview and Design, `windows.js` panels in windows of their own, `git.js` Git and Diff, `hub.js` GitHub, `settings.js` settings, `home.js` the main page, `arrange.js` arranging panels and layouts
- `core/update.js` updates PL0T itself. The version number is the one in `package.json`. To release one, raise that number, add its notes to the top of `CHANGELOG.md` in the same shape as the others, and push. Everyone's PL0T then offers it
- `desktop/open.js` is what the icon runs, `browser.js` its window, `shortcut.js` makes the icon
- `test/` holds the tests. `npm test` needs nothing installed. `npm run test:screens` presses every button in a real browser and needs `npm install` once. `npm run style` checks how the code is laid out, and `npm run style:fix` puts it right. `test/prompts/` holds every text PL0T sends to Claude or Codex, so a change there never happens by accident.

## License

MIT: see [LICENSE](LICENSE). Use it, change it, share it, and keep the notice.

`vendor/typescript.js` isn't part of that. It is Microsoft's TypeScript, used as the parser, under the Apache 2.0 license in `vendor/typescript-LICENSE.txt`.

Themes use the colours of Catppuccin (AnuPpuccin), Typewriter, Things, Tokyo Night, Transparent, Gruvbox, Claude Warm and Solarized. No code from those themes is included.

## Not tested yet

How well the real Claude Code and Codex follow the plan format, Preview with large frameworks such as Next.js, Design with the real Claude Code, anything with the real Codex, Prep with the real Claude Code (the tests use a stand-in), and changing things on the real GitHub from inside the app (the tests use a stand-in).
