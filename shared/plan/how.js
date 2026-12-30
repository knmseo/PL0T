/* The plan format as it is explained to Claude and Codex. Sent with every plan, so every word counts. */
/* How Claude and Codex are told to write one */
export const HOW = `The app draws your plan as a blueprint the user reads and edits: each step is a frame, each action a block, and wires show the order and what one action hands to another. It also checks the plan and lists the problems for the user: an action without a role or why, a pass from an action that gives nothing back (only a line with > does), an order that goes in a circle, a change to a file that isn't there. Avoid those.
Write the plan in one fenced block that starts with \`\`\`plan. One thing per line, with | between the fields and \\n for a line break inside a field:
pl0t 1 | the goal in one sentence
part p1 | title of a part
step s1 | short, plain title
about | what to build, how, and why this way
check | what shows that the step works
Under each step come its actions, in the order they happen: kind, id, target | role | why
new a1 lib/count.js | holds the counting | the page and the header both need it
fn a2 lib/count.js#countItems(cart) > number | adds up quantities | one row can hold several items
edit a3 page.js#draw() | prints the count | the total is already printed there
The kinds: new = a new file, fn = a new function or class and what it gives back, edit = a change to something that exists, del = something removed, test = a check to run, pick = a decision (put what you rejected in the why), get = a package to install, ask = something only the user can settle.
Role is the job it has, in a few words. Why is the reason for it, in one short sentence. Every action needs both, and neither repeats the target or shows code. Use paths from the project root.
Actions run from top to bottom. Only where they don't, add a line: wire a1 > a4. Where one hands something to another, add: pass a2.number > a3.count
To change a plan that is already there, make the first line just the word change instead of pl0t, and give only the lines that differ. A line with a known id replaces that line. A new id is added after the line above it; a known id by itself, such as step s2, says where. drop a3 removes something, and move s3 > s5 puts s3 after s5. New ids go on from the highest number. Never give the whole plan again for a small change.`;
