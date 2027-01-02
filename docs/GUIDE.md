# Using PL0T

Every part of the app, and every key. To install it, see the [README](../README.md).

## The panels in Dev

| In Dev | What it's for | What Claude can change |
|---|---|---|
| Map | Files, folders and the lines between them. Lights up what changed | |
| Blueprint | The plan as blocks and wires: what happens, in what order, and why. You can change it there | |
| Chat, set to Plan | Claude reads the project and writes steps, each with the files it will touch | Nothing |
| Chat, set to Design | Claude draws a screen as a mockup before it is built | Nothing |
| Chat, set to Code | Claude edits files, ticks off steps and flags files outside the plan | Files. Tests and builds run; any other command waits for you |
| Inquiries | Questions as posts with branching replies. They run beside the chat | Nothing |
| Preview | Your page as it runs. Point at a part to ask for a change. Apps with a window of their own are built and run from here | |
| Design | The mockups, with every version | |
| Git, Diff | Commit by plan step, push and pull, branches, history, conflicts, pull requests, issues | Nothing. Only you press these buttons |
| Details, files, Code | What a file uses, its variables, functions and loops, and the code itself | |

## Prep

Think an idea through before you build it. Claude looks things up on the web, but can't see or change any files on your computer, except to read the ones you add.

You ask on an open space. Double-click an empty spot, type, and the answer hangs under your question on a line. Press `Enter` on an answer to go on from it, or drag from its edge to choose where. You can go on in as many directions as you like: each branch knows what is above it, and nothing of the others.

**The mouse.** The left button picks and moves. A click picks a box. Dragging on open ground draws a frame, and everything it touches is picked. Drag one of the picked boxes and all of them move, also when you are zoomed out. A box that isn't picked takes along what was asked from it. To walk around, use the wheel or a trackpad, drag with the right button, or hold `Space` and drag.

**The right button** opens a ring of what you can do at that spot. On open ground: a new question, memo, file or region, right there. On an answer, an idea, a memo, a file, a region or several picked boxes: what fits them. Every action always has the same direction, so after a while you don't have to look. The letter under a word is its key, in the ring and without it.

**Ideas in an answer.** One question gives one answer box: a few sentences that say what it comes down to, and under them a closed list of its ideas. Click a title to open that idea where it is. The word at the end of the row says what kind it is: point, reason, option, worry, to do, question or example. In an open idea, **ask** goes on from just that one, and the line to your question starts at its row. **decide** and **drop** say what you think of it: every later question on that line hears it, and so does the region. Drag an idea out of the answer to make it a box of its own; its menu puts it back. `...` on the answer shows it as one text.

**Closing boxes.** The `v` in the corner closes any box to just its title, and a double-click on the title opens it again. **Close all** does that to everything, which shows the whole project at a glance.

**Several at once.** Drag a frame around them, or `Shift`-click boxes and the titles of ideas, also from different lines. `Ctrl A` picks all. Then move them, ask about them together, make one plan from them, put a region around them, close, copy or remove them.

**Every box has the shape of what is in it.** A short question is a small box, a long answer a broad one, and a picture keeps its proportions.

**Memos** are notes for yourself. Nothing you write in one is ever sent to Claude or Codex. The memo's menu can turn it into a question when you want an answer after all.

**Files.** Drop one on the open space, or press **+ File**, and it becomes a box. Ask from it as often as you like: only the lines that start there, and the questions you attach it to, know the file. [More about files](#adding-files).

**Regions.** A region is a box around lines that belong together. They stay separate conversations, but know each other's notes, never the talk. Press **+ Region** and drag a box around them. Dragging from an answer onto another line makes that line know the answer.

**Plans.** A line starts without a plan. Pick an answer and press **+ Plan**: the plan is made from that line up to there, and only what you ask from there on knows it. Other lines never hear of it. With a region picked, the plan is made from what all its lines decided, and all of them know it. A project can hold as many plans as you like; the name above the plan switches between them. Every change is a version that you can open and go back to. The menu of a question can let its line know the plan you are looking at, or forget the one it has.

**Finding your way.** `Ctrl F` finds a question, an answer, an idea, a memo or a step. The small overview in the corner shows where you are; click in it to go there. `F` folds away what comes after a box, and `C` closes the box itself.

**Building it.** Open a project in Dev, set the chat to Plan and choose **Import from Prep**, for a whole plan or some of its parts. If the plan changes in Prep later, Dev offers to take the changes and keeps the steps that are done.

**On another computer.** `...` beside the project's name, **Export**, saves the whole project as one file that ends in `.pl0t`: questions, answers, plans with every version, notes, regions, added files, and where everything is. Your memos stay out unless you tick them. Whoever gets the file can read all of it.

To open one, choose **Open a file** under Prep on the first page, or drop the file there or on the open space. It becomes a new project, and the original knows nothing of it: changes don't travel between the two. You can go on from any answer with your own Claude or Codex, which is told what was said on that line. Both sides need PL0T 1.15 or newer.

## Writing and reading

Everything is formatted, your own messages too: headings, lists, ticks, tables, quotes, links and code in colour. In a message, `Shift Enter` starts a new line and goes on with a list, `Ctrl B` and `Ctrl I` make words bold and slanted, `@` lists files to attach, and the up arrow brings back what you sent before.

You can read an answer while it is being written. Codex hands over whole messages, so there it comes in larger pieces.

What you send while Claude is working waits in line and goes by itself. When an answer asks you something, was blocked or went wrong, the rest waits until you have looked. **Settings, General** can give you a notice from your computer when an answer is ready.

## Adding files

Drag a picture, a PDF or a text file onto Chat, an inquiry or Prep, paste a screenshot, or press **+ File**. It hangs on the message you are writing until you send it, and `x` takes it off. Click it to look at it. A file without any words is fine too.

- **What can be read:** pictures (PNG, JPEG, GIF, WebP), PDFs, and anything that is text, such as CSV, Markdown or code. Save a Word, Excel, PowerPoint or 한글 file as a PDF first.
- **How much:** 10 files and 20 MB on one message. Big pictures are made smaller, to 2000 pixels, because more costs tokens and shows nothing extra. Of a long text, the first 100,000 characters are sent.
- **Codex** gets pictures and texts, but can't open PDFs. PL0T says so before it sends one.
- **Where they go:** a copy is kept in PL0T's own folder, never in your project. When you send the message, the file goes to Claude or Codex with it. A copy that no message or box uses is thrown away after a week.

To point at a file of the project itself, use `@` or its menu on the map. Then nothing is copied: the agent reads the file where it is.

## The parts of Dev

**Preview.** Shows your page inside PL0T and reloads it when a file is saved. For plain HTML files it works at once. When the project has a command that runs it, such as `npm run dev`, PL0T shows the command and waits for you to press Start, because that runs the project's own code. You can also type another command, or the address of something you already run. **Point** lets you click a part of the page; the part goes to the chat, where you say what should change. Errors on the page are listed under it.

**Preview, for an app with its own window.** For a project with a `CMakeLists.txt`, `Cargo.toml` or a `Makefile` with C or C++, Preview offers **Build and run**. The app opens in its own window; the panel shows whether it runs, what it prints, and what went wrong in a build. Click an error to open that line. When you save, PL0T builds again. If that fails, the running app is left alone. While Claude or Codex writes code, PL0T waits until they are done. Your own build and run commands go under **Something else**.

**Claude and Codex can see your app.** Once you pressed **Build and run** yourself, they can do it too: in Code they build your app with their changes, put the new code in, and get a picture of its window with what it printed. In Plan and Inquiries they can look, but not build. Only the window of your app is in the picture, never the rest of the screen, and it goes to Claude or Codex like a file you add. They can't click or type in it. On a Mac, turn on **Screen Recording** in System Settings, Privacy & Security, for what starts PL0T. A minimised window can't be seen.

**Hot reload in C++.** Normally a change starts the app again. With hot reload the new code goes into the running app: the window stays open and the game goes on where it was. The project has to be made for it, so **Set up hot reload** writes the request and adds the file `pl0t_hot.h`; Claude plans it and you press Build. After that the app is a small program that owns the window and the state, and a library with the code you work on. Changing the library swaps it. Changing the main program or what the state consists of starts the app again, because the old state no longer fits. Variables inside the library start over with each swap. It works without PL0T too: teammates who build in another editor get the same.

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

The kinds are `new`, `fn`, `edit`, `del`, `test`, `pick` (a decision), `get` (a package) and `ask` (something for you). Actions run from top to bottom; `wire a1 > a3` says otherwise, and `pass a2.number > a5.count` says what one hands to another. PL0T checks the plan by these rules, without asking Claude, and marks what is wrong. You can edit the file anywhere. When you and Claude change it at the same time, both changes are kept. When git reports a conflict in it, settle that in Git first. The whole format is described at the top of `shared/plan/format.js`.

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

## Opening, closing and updating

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
| Add a file from your computer | Drop it on the message, or **+ File** | `Ctrl V` or `⌘ V` |
| Attach a file of the project to the prompt, or ask about it | Right-click | `Space`, `?` |
| Show or leave Preview or Design | Its name at the top | `Alt` `V`, `Alt` `Shift` `D` |
| Show or leave Blueprint | Its name at the top | `Alt` `B` |
| In Blueprint: move, change, add after, remove, take back | Click, Edit, + Action after this, Remove, Undo | Arrow keys, `Enter`, `N`, `Delete`, `Ctrl Z` or `⌘ Z` |
| Set the chat to Design | Design, by the prompt | `Alt` `D` |
| Open a panel in a new window | `[->]` in its title | `Alt` `W` |
| Plan steps | Press a dot on the left | `Alt` + `S`, then arrows and `Enter` |
| Where building stops | Drag the stop mark | `S` on a step |
| Prep: what you can do here | Right-click | `Shift F10` |
| Prep: ask something new | Double-click an empty spot | `N` |
| Prep: go on from an answer | Right-click, **Go on**, or drag from its edge | Arrows to it, then `Enter` |
| Prep: walk around | Wheel, drag with the right button, or `Space` and drag | |
| Prep: open or close an idea | Click its title | `1` to `9` |
| Prep: an idea as a box of its own | Drag its title out of the answer | |
| Prep: close a box to its title, or open it | `v` in its corner | `C` |
| Prep: close or open all boxes | **Close all** | `Shift` `C` |
| Prep: decide on an idea, or drop it | **decide**, **drop** | `D`, `X` |
| Prep: a memo | **+ Memo** | `M` |
| Prep: add a file | Drop it, or **+ File** | `A` |
| Prep: save the project for another computer | `...` beside its name, **Export** | |
| Prep: make a plan from here | **+ Plan** | `P` |
| Prep: pick several boxes | Drag a frame around them, or `Shift` click | `S` on each, `Ctrl A` or `⌘ A` for all |
| Prep: find | **Find** | `Ctrl F` or `⌘ F` |
| Prep: fold what comes after | `...` on the box | `F` |
| Prep: ask about some words | Select them, then **Ask about this**, or drag them out | |
| Prep: move a box and what follows it, or all you picked | Drag its title, with `Shift` only that box | `Shift` + arrows |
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

The line above the map says what is lit up and why. Lines in the accent colour go to what a file uses. Lines in the theme's second colour, blue in Terminal, come from what uses it. Dashed lines are page links and mentions.

Each open file gets its own pane, with its code one button away. Following a link inside a file stays in that pane; `Ctrl` or `⌘` click opens another. Code follows the file you're in, and Pin keeps it so two files can be compared.

## What it can read

- **Fully:** JavaScript, TypeScript, JSX
- **Outline:** HTML, CSS, SQL, Python
- **Text only:** everything else, still placed on the map

Links it can't see: names built while the program runs, and code loaded from other websites.
