# What's new

Each version starts with its number and date, then one line for each change. PL0T shows these in the app.

## 1.17.1, 2 January 2027
- **Claude and Codex can see your app.** They build it with their changes, put the new code into the running app, and look at a picture of its window, instead of asking you for a screenshot. Press Build and run in Preview once first. On a Mac it needs Screen Recording.
- Building with CMake or Cargo no longer waits for your OK, as with other builds.

## 1.17.0, 2 January 2027
- **Preview builds and runs apps with their own window**, such as a game in C++. It finds CMake, Cargo and Make projects, shows whether the app runs and what it prints, and lists the errors of a build. Click one to open that line.
- **Saving a file builds again.** When the build fails, the running app is left alone. While Claude or Codex writes code it waits.
- **Hot reload for C++.** New code goes into the running app, without closing it or losing its state. **Set up hot reload** asks Claude to prepare your project for it.
- It says what is missing when there is no CMake or compiler, and how to get it.

## 1.16.0, 2 January 2027
- **In Prep the mouse now picks.** Drag a frame around boxes, or Shift-click them, and move them all together. It works the same when you are zoomed out.
- **The right button opens a ring** of what you can do at that spot: a new question, memo, file or region right there, and on a box what fits that box. Every action has its own direction and shows its key.
- **Boxes have the shape of what is in them.** A short question is small, a long answer broad instead of tall, and pictures keep their proportions. Zoomed out you still see the pictures.
- New for several boxes at once: a region around them, close, open and remove. Ctrl A picks all.
- **What changed for your hands:** a click no longer starts a question. Double-click an empty spot, or press Enter on an answer. To walk around, use the wheel or a trackpad, drag with the right button, or hold Space and drag.
- In a narrow window the space no longer jumps a little when the tools at the bottom change.
- Exported Prep projects from now on need this version to open. Older ones still open here.

## 1.15.1, 1 January 2027
- **Big Prep projects are quick again.** Opening an idea, asking, dragging and walking around no longer slow down as the space fills up.

## 1.15.0, 1 January 2027
- **Take a Prep project to another computer.** Press ... beside the project's name, then Export. It saves one file with the questions, answers, plans, notes and added files, and where everything is.
- **Open a file,** under Prep on the first page, opens one. Dropping the file works too. It becomes a project of its own, and you can go on from any answer with your own Claude or Codex.
- Your memos stay out of the file unless you tick them.
- Both computers need this version.

## 1.14.0, 1 January 2027
- **Prep is calmer: one question, one answer box.** An answer no longer breaks into a box for every idea. It shows what it comes down to, with its ideas as a closed list under it. Click a title, or press 1 to 9, to open one.
- In an open idea: ask, decide or drop. The line to your next question starts at that idea, and the question says which one it is about.
- Want an idea as a box of its own? Drag it out of the answer. Its menu puts it back.
- **Every box can be closed to just its title,** with the v in its corner or C. Close all does that to everything at once.
- Answers give at most five ideas, and small questions none.
- Codex: a conversation it no longer has is now always started again by itself. Now and then PL0T asked you to sign in instead.
- Your projects open in the new look. Every question, answer and decision is still there; what hung on an idea is beside its answer now.

## 1.13.0, 31 December 2026
- **Add files** in Chat, Inquiries and Prep: drag them in, paste a screenshot, or press + File. Pictures, PDFs and text files, up to 10 on one message. Click one to see it large.
- **Files in Prep** can be a box of their own on the open space. Ask from it as often as you like. Only those lines know the file, and Prep still can't open anything else on your computer.
- Your project stays as it is: files are kept in PL0T's own folder. They go to Claude or Codex when you send the message.
- Codex can't open PDFs, so PL0T tells you before it sends one. Save Word, Excel and 한글 files as PDF first.

## 1.12.2, 31 December 2026
- **Eight new themes:** Minimal, Dracula, Blue Topaz, GitHub, Cupertino, Kanagawa, PLN and Composer.
- **Every theme now follows its original.** The colours are read from each author's own files. Typewriter, Transparent, Gruvbox, Solarized, Tokyo Night and Claude Warm changed the most.
- **Light mode** is redone for all of them. Buttons keep the author's bright accent, and only small text is darker, so that it can be read.
- Warnings and errors take the colour of the theme too.

## 1.12.1, 31 December 2026
- In Prep, zoomed out: an answer shows its own words, in your language, instead of an English summary. Memos and search results no longer show formatting signs. Notices don't either.

## 1.12.0, 31 December 2026
- **Answers in pieces.** In Prep, an answer comes as a small map: what it comes down to, and a box for each idea. Go on from one idea, decide on it, or drop it. Later questions on that line know what you decided.
- **A plan for each line.** Pick an answer and press + Plan. Only what you ask from there on knows that plan. With a region picked, the plan belongs to the region. New lines start without one. Plans you already had stay, and the lines you had go on knowing them.
- **Memos.** Notes on the open space that are only yours. Claude never reads them.
- **Several at once.** Shift-click answers and ideas, then ask about them together or make one plan from them.
- **Find** in Prep with Ctrl F, a small overview in the corner, and folding away what comes after a box.
- **Formatted text everywhere,** also in your own messages: lists in lists, ticks, tables, quotes, and code in colour.
- **Read along** while an answer is being written.
- **Messages wait in line.** What you send while Claude is working goes by itself when it's done.
- While you type: @ lists files, Shift Enter goes on with a list, Ctrl B makes words bold, and the up arrow brings back what you sent before.
- A notice from your computer when an answer is ready, if you want: Settings, General.
- In Korean, and in narrow panels, short labels no longer break over two lines.
- For whoever changes PL0T: guides for people and for agents, starting at `CONTRIBUTING.md`. The long functions are split, and a check keeps new ones short.

## 1.11.5, 31 December 2026
- Try again works in Prep. Once a plan or a note had been saved, pressing it did nothing until PL0T was opened again.
- For whoever changes PL0T: the code is in folders by what it does, no file is longer than 400 lines except one, and every file says at the top what it uses from the others. The README has the map.

## 1.11.4, 30 December 2026
- PL0T now has a license, MIT: use it, change it and share it.
- An answer in Prep says how many notes it left again. It had stopped since 1.11.0.
- Stop works from the first moment. Pressed right after sending, it was ignored and the answer ran on.
- Two fingers move the map and the blueprint while they zoom, as they already did in Prep.
- For whoever changes PL0T: limits, waiting times, allowed commands, models and settings are now in `core/config.js` and `ui/config.js`, and what was written two or three times is written once.

## 1.11.3, 30 December 2026
- Nothing changes in the app. All its code is now laid out the same way, one thing per line, so you and your agent can read and change it.
- A check on GitHub keeps it that way: `npm run style`.

## 1.11.2, 30 December 2026
- “Commit these” now always shows under an answer that changed files. On a slow computer it could stay away.
- Closing PL0T ends it, also when a panel in its own window had crashed.
- PL0T is now tested on Windows, Mac and Linux with every change.
- Gone: the switch that gave new inquiries a map of the project. It was off, and cost more tokens than it saved.
- Gone: code for a web page that showed PL0T without installing it, texts and styles nothing used, and the steps that moved data from before 1.9.

## 1.11.1, 30 December 2026
- **Press a function or a line** in the details panel and the code goes there again. It had stopped since 1.10.0. The line you went to now stays marked.
- The start of a big cleanup of the code. The next few updates change how PL0T is built, not what it does.

## 1.11.0, 30 December 2026
- Regions in Prep: press + Region and drag a box around lines that belong together. They stay separate conversations, but know each other’s notes: what was decided, rejected, found, and what is still open.
- Each region is one file, in prep-regions in PL0T’s folder. Change it there or under Notes, and every line in the region hears about it once.
- Drag a line into a region or out of it, and its notes come or go with it. A line in no region starts blank: it only knows the plan and the notes you added for every question.
- Drag from an answer onto another line to link them. From there on, that line knows that answer.
- Prep projects from before 1.9 have all their old chats in one region, so they go on knowing what they knew.

## 1.10.0, 30 December 2026
- The plan is always in view in Dev: a line down the left edge, with a dot for each step, whichever panels are open. Press a dot to see what is in that step, change it, or ask about it.
- Choose where building stops on that line: drag the stop mark, or press Stop here on a step. You can move it while it builds.
- Press Plan at the top of the line to switch plans. The old plan box, step list and list of plans in the chat are gone.
- Every panel with text has a copy button, and so does every answer, command and code block.
- Every question from the agent has a box to type your own answer. What you type also goes along when you pick a choice.

## 1.9.1, 30 December 2026
- Chat answers explain themselves. When nothing was changed, the agent’s own explanation comes first instead of hiding behind “full answer”.
- Every file an answer names is a link that opens it, at the right line. Below, “Files it mentions” says what each one is.
- What to do next always shows. The choices under a question say what happens when you pick them.
- The agent is told to say what a file or service is the first time it names it, and where to go when you have to do something.
- Fixed: Allow and continue didn’t work for commands joined with ; | or &&. It now allows exactly the command you saw, once.

## 1.9.0, 30 December 2026
- Prep is now an open space instead of chats side by side. Click an empty spot and a blank box appears to ask in. The answer hangs under it on a line.
- Click an answer to go on from it, or drag from its edge to choose where. Do that twice from one answer and you have two branches.
- Select words in an answer to ask about just those.
- A question that hangs on nothing starts fresh: it knows the plan and the notes, but not what was said on the other lines.
- Drag a title to move a box with everything after it. Zoomed out, each answer shows its title and a short summary.
- Your Prep chats are still here: each became a line of boxes. PL0T keeps a copy of how they were.
- Fixed: the menu to rename or delete a plan in Prep didn’t open.

## 1.8.2, 30 December 2026
- The project map for inquiries is now off by default. In two comparisons it used about 5,000 tokens more, not fewer. You can turn it on in Settings, Coding agent.
- Inquiries always know the current plan step, with or without the map.

## 1.8.1, 30 December 2026
- **Pick the exact model**, such as Opus 5.5 or Opus 5.6, in Settings, Coding agent. "Newest" still moves on by itself, and you can type the name of a model that isn't in the list.
- With Codex, the list shows the models your own account has.
- Click the tokens on an answer to see which model really answered.

## 1.8.0, 30 December 2026
- A new inquiry starts with a short map of the project and the current plan step, so it can go straight to the right files. PL0T makes the map itself, about 1,000 tokens at most. Replies only hear when the plan has moved on.
- **Every answer shows its tokens**, in Chat, Inquiries and Prep. Click the number to see what was new, what was read again and what was written.
- Settings, Coding agent has a switch for the map, so you can compare inquiries with and without it.
- The buttons at the top no longer cover each other in a narrower window. The panel names get a line of their own when they don't fit.

## 1.7.0, 30 December 2026
- Problems in a blueprint open as a list: what is wrong, where, and what to do about it. Click one to see its block, Edit it right there, or press **Ask Claude to fix them**.
- Claude and Codex now know that you see the plan as a blueprint, and hear which problems PL0T found in it.
- Blocks say in words what they give and get, and **What the lines mean** explains every line and sign.
- The details of a block show what comes next.

## 1.6.2, 30 December 2026
- What you send no longer stays behind in the message box. The box is empty the moment you press Enter, so you can type the next message right away.
- If a message can't be sent, your text comes back.

## 1.6.1, 30 December 2026
- Closing Settings in Prep no longer brings up the main page underneath, for example after changing the language.
- A chat named after a message with several lines stays on one line.

## 1.6.0, 29 December 2026
- **Blueprint** is a new panel (Alt B, and a tab in Prep). It draws a plan as blocks and wires: every file, function, check and decision, with its role and why, in the order it happens. Coloured wires show what one hands to another.
- Click a block for its details. Edit, add, remove and rewire blocks with the mouse or the keyboard, and undo it. This changes the plan itself and uses no tokens.
- Drag blocks to arrange a step your way, or into another step to move them there. Where blocks sit stays on your computer.
- Every answer keeps its own blueprint. **See blueprint** under an answer opens it, and the newest one marks what changed.
- A Design window of its own now knows which chat it belongs to, so Use this offers that plan's steps.

## 1.5.0, 29 December 2026
- Plans are files now, in `.pl0t/plans` in your project. Commit them and your team sees the same plans. Your existing plans have moved there; nothing about them changed.
- Every step lists its **actions**: which files and functions get made or changed, what each one is for, and why.
- PL0T checks plans by itself and marks problems, such as a missing reason or a change to a file that doesn't exist.
- Changing a plan is quicker and uses fewer tokens: only the lines that change are written, and Claude and Codex no longer get the plan with every message.
- You can edit a plan file in any editor. PL0T picks it up, also while Claude is working.
- Prep plans are files too, with their notes, in PL0T's own folder.

## 1.4.1, 29 December 2026
- Codex uses fewer tokens in longer chats: it gets PL0T's rules once, instead of with every message.

## 1.4.0, 29 December 2026
- **Codex** can do everything Claude Code does here: plan, design, code, inquiries and Prep. Choose by the prompt, or in Settings, Coding agent. Sign in under Settings, Accounts.
- Switch between Claude and Codex at any time, also in the middle of a chat. The one that joins is told what was said.
- Codex works in a sandbox without internet. When it needs to install something, the chat shows the command, and you can allow internet for one message.
- In Prep, every chat and the plan can open in a new window too.
- What you typed in a separate window is kept when the main window reloads.

## 1.3.0, 29 December 2026
- **Preview** shows your page as it runs, at phone, tablet or desktop size, and reloads it when a file is saved. It works with plain HTML files, with a command such as npm run dev, and with something you already run.
- Click **Point**, then a part of the page, to ask for a change to exactly that part. Errors on the page are listed, and can go to the chat.
- **Design** is a new mode in the chat, between Plan and Code. Claude draws a screen as a mockup in your project's own look. Ask for changes, compare versions, then choose Use this to build it.
- Every panel can open in a new window: the arrow in its title, or Alt W. Closing that window brings the panel back.

## 1.2.0, 28 December 2026
- PL0T tells you when a new version is out. The button at the top shows what changed and installs it.
- Prep has projects of its own, apart from the code projects in Dev. The main page lists them on the right.
- To build from a Prep plan, open Plan in the Dev chat and choose **Import from Prep**. That is now the only link between the two.
- Prep plans you already had have moved to the new list.
- On the map, folders open and close where they are. Only what a folder would cover makes room, and it goes back when you close it.

## 1.1.2, 28 December 2026
- A new icon.

## 1.1.1, 28 December 2026
- New logos: a large one on the main page and a small one everywhere else.

## 1.1.0, 28 December 2026
- A new main page, with Dev on the left and Prep on the right.
- Prep: ask, compare and plan before you build. Several chats share one plan, and every change to the plan is kept.
- A clearer chat in Dev, with a list of all your plans and the step to stop after.
- New project makes an empty folder to start in.

## 1.0.3, 28 December 2026
- PL0T no longer stops while its window is open, and finds its way back after a gap.

## 1.0.2, 28 December 2026
- The chat stays at its newest message, unless you scroll up.

## 1.0.1, 28 December 2026
- When Claude asks several questions, answer all of them and then send them together.

## 1.0.0, 28 December 2026
- The first version with a desktop icon, a window of its own and updates from Settings.
