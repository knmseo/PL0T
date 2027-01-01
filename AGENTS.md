# PL0T, for coding agents

A local app that shows a code project as a live map while Claude Code or Codex plans and codes in the background. Plain JavaScript (ES modules, Node 20+), no framework, no build step, no runtime packages.

## Commands

- Run it: `PL0T_HOME=/tmp/pl0t-try node core/server.js --no-open [project]`. Always set `PL0T_HOME`, so you never touch the user's own chats and plans
- Test: `npm test`, about two minutes. One part: `node test/unit/prep.js`
- Test the screen: `npm run test:screens -- <name>`, names are the files in `test/screens/`
- Style: `npm run style:fix`, then `npm run style`
- After changing what agents are told: `npm run test:prompts -- --update`, and show the user the difference

## Where things are

- `core/` the app, `ui/` the page, `shared/` used by both, `desktop/` the icon. The map is in `docs/ARCHITECTURE.md`
- Every limit, place and allowed command: `core/config.js`. What the page remembers: `ui/config.js`
- What the page can ask the app to do: `core/server/actions.js`
- What Claude and Codex are told: `core/agent/rules.js`, `core/prep/tell.js`
- Texts on screen: `ui/words/`, always English and Korean

## Rules

- No runtime packages, no build step, nothing outside `127.0.0.1`.
- Works on Windows and Mac: `path.join`, no shell tricks, `.command` files keep LF line endings.
- Text from files, agents or other people goes on screen through `esc()` or `md()`, never as raw HTML.
- An agent never pushes or merges. Never weaken `NEVER` in `core/config.js`.
- Memos in Prep are private: `core/prep/memos.js` and `p.memos` must not reach anything that builds a message.
- A file the user adds is told apart by what is in it, not by its name (`core/agent/attach.js`), and reaches an agent only inside a message.
- A `.pl0t` file can come from anyone. `core/prep/share.js` reads only what it knows and gives everything a new id: a new field of a project goes there too, checked, or it is lost on the way.
- Every change to the user's files can be undone: a snapshot before, one after.
- Drawing again when nothing changed must touch nothing: write to the page only what is different (`test/screens/big.js`). Never set something on `<html>` or `#prep` without checking, as the browser then styles the whole page anew.
- `ui/space/` and `shared/` import nothing from outside themselves.
- Files at most 400 lines, functions at most 100 lines and 25 branches. Prefer a table of names and functions to a long row of `if`.
- A file starts with a comment that says what it is for. Comments say why. Names are whole words.
- A button is a `data-` attribute in the html and an entry in that panel's `BUTTONS`.
- It looks like a terminal: one monospace font, square corners, ASCII signs. Brackets around buttons come from the stylesheet, so labels stay plain words.
- Words on screen are short and plain. Nothing moves unless the user opened, closed or moved something.
- A module that needs a value from another one while it loads can fail, because the page's files use each other in circles. Read it inside a function: `() => gitTitle()`, not `gitTitle`.

## Done means

The tests pass, a new test fails without the change, both languages have the words, and you looked at a picture of what changed (`shotPath` in `test/screens/lib.js`).
