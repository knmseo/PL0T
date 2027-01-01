# What PL0T keeps

Everything is a file you can open. Nothing goes to a server of PL0T; there is none.

## In your home folder, `.pl0t`

Another place: set `PL0T_HOME`.

| File | What is in it |
|---|---|
| `settings.json` | Settings, and how you left things: `REMEMBERED` in `ui/config.js` is the list |
| `projects.json` | The projects on the first page |
| `<project>-<mark>/talk.json` | Chats and inquiries of one project |
| `<project>-<mark>/screens.json`, and the pages beside it | Mockups made in Design |
| `<project>-<mark>/preview.json` | How that project is shown in Preview |
| `<project>-<mark>/system-*.txt`, `allow*.json` | What Claude Code was last started with |
| `prep-<mark>/prep.json` | Everything in Prep: questions, answers, notes, memos, regions, and every version of every plan |
| `<project>-<mark>/files/`, `prep-<mark>/files/` | Copies of the files you added. One that nothing uses goes after a week |
| `prep-<mark>/prep-before-1.12.json` | How Prep was before several plans, in case you go back to an older PL0T |
| `prep-plans/*.md` | Each plan in Prep, to read or change in another program |
| `prep-regions/*.md` | What the lines of each region know |
| `running.json`, `log.txt`, `log-before.txt` | The program behind the icon |
| `window/` | The browser profile of PL0T's own window |

The page never keeps anything itself. Sign-ins belong to Claude Code, Codex and gh; PL0T never sees them.

## A project in one file, `.pl0t`

What **Export** in Prep makes, as JSON: `{ "pl0t": "prep", "version": 2, "project": …, "files": … }`. The project is as in `prep.json`, with each plan as text, and without anything that belongs to this computer, such as conversations with Claude or Codex. Files you added are in it as base64. What is read from it, and how it is checked, is in `core/prep/share.js`. Version 1, from before 1.16, still opens.

## In your project

Only `.pl0t/plans/*.md`, one file for each plan, so your team gets them with git. Undo uses snapshots in git's own storage, without touching your history or staged files.

## A plan

One thing on each line, so git can merge it and an agent can change one line without writing the rest again.

```
pl0t 1 | Show how many items are in the cart
step s1 | Count the items
check | two items give 2
new a1 lib/count.js | holds the counting | the page and the header both need it
fn a2 lib/count.js#countItems(cart) > number | adds up quantities | one row can hold several
test a3 npm test | proves the count | a mistake is easier to find here
```

`shared/plan/format.js` describes every line at its top. Whoever changes the file by hand can leave the ids out; PL0T gives new ones.

## A region

```
pl0t region 1 | Selling tickets

decided 3f2a | Tickets are sold on the site
line 9c1b2d3e | How do others sell tickets?
rejected a01b | A separate ticket service, it takes 10 percent
```

Lines before the first `line` belong to the region itself. The rest is what each line of questions noted.

## A project in Prep, in `prep.json`

| | |
|---|---|
| `turns` | Questions with their answers. `from` is the answer it was asked from, `idea` the part of it, `about` what you picked. `split` shows its ideas as a list, `out` has the ideas you made boxes of their own, and `ipos` where those are |
| `notes` | What is known. `line` or `region` says by whom; without either, by every question. With `idea` it is something you decided about an idea |
| `memos` | Yours alone. Never sent |
| `rows` | Since 1.14: ideas are rows in their answer. Without it, the project comes from a time when each was a box |
| `edges` | Since 1.16: a place beside a box counts from its right edge, as boxes have different widths. Such a place is `[x, y, 1]`, any other `[x, y]` from the corner |
| `files` | Files on the open space: which copy, and where the box is. A question that hangs on one has its mark in `on` |
| `plans` | Each with its versions in `log`. Which line knows which plan is `plan` on a question, from there on, or on a region |
| `regions`, `links` | Boxes around lines, and answers that another line knows |
