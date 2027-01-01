# What PL0T tells Claude and Codex

Every word that is sent is in `core/agent/rules.js`, `core/agent/messages.js`, `core/agent/brief.js`, `core/prep/tell.js` and `shared/plan/how.js`. What that comes to, in every situation, is in [`test/prompts/`](../test/prompts): open one to read exactly what an agent gets.

## The modes

| Mode | May do | File of the rules |
|---|---|---|
| Plan | Read | `SYSTEM.plan` |
| Code | Read, change files, run tests and builds. Another command waits for you | `SYSTEM.code` |
| Design | Read, and answer with a page | `SYSTEM.design` |
| Inquiry | Read | `SYSTEM.ask` |
| Prep | Search the web. No files | `SYSTEM.prep` |

What Claude Code may use in each is in `toolsFor()` in `core/agent/claude.js`; Codex works in a sandbox instead. The commands that never run (`git push`, `git merge`, `gh pr merge`) and the ones that run without asking are lists in `core/config.js`.

## The shape of an answer

First the words for you. In Prep these are written as ideas: a few sentences, then at most five headings such as `## option: Sell on your own page`. PL0T makes a closed list of them. Nothing is sent twice for that.

Then, when the plan changes, a block of plan lines. Only the lines that differ, so a small change to a long plan stays small:

````
```plan
change
step s4 | Undo the last change
check | Undo works
```
````

And at the end a report, as JSON, with what doesn't belong in the words: what was done, what was decided, questions with options, notes to keep. `core/agent/reply.js` takes the answer apart.

## What it knows

An agent is only told what it hasn't heard yet, because everything sent is paid for.

- **Chat** is one conversation. The plan goes along when it changed since the agent last saw it, and in full every 12 messages.
- **An inquiry** starts with a few lines about where the plan stands.
- **A question in Prep** knows what is above it on its own line, the notes of its line and region, the plan of its line or region, and what you linked or picked. It never knows memos, or what was said on other lines.
- **A file you add** goes in once, with the message it hangs on. Texts stand in front of your words, between `<file>` marks. Claude gets pictures and PDFs inside the message, Codex gets pictures. Neither is given a tool or a path to open files with for this, so Prep stays closed off.
- **Claude and Codex** each remember their own part. The one that joins later is told what was said.

## Changing a prompt

1. Change the text.
2. `npm run test:prompts -- --update` writes the new copies.
3. `git diff test/prompts` shows what every agent will read differently. Commit that too.

Shorter is better: these words are sent with every message.
