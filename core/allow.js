'use strict';

/* Claude Code runs this before each command, when you pressed Allow. It says yes to exactly the commands you saw, letter by letter, and nothing about any other: those go the usual way.
   A list of allowed commands can't do this: Claude Code splits a joined command (a; b | c) and wants each piece allowed. What is never allowed, such as git push, stays refused whatever this says. */
let said = '';
process.stdin
  .on('data', (d) => {
    said += d;
  })
  .on('end', () => {
    try {
      const x = JSON.parse(said);
      const ok = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
      if (ok.some((y) => y.tool === x.tool_name && y.command === x.tool_input?.command))
        console.log(
          JSON.stringify({
            hookSpecificOutput: {
              hookEventName: 'PreToolUse',
              permissionDecision: 'allow',
              permissionDecisionReason: 'The user allowed exactly this command.',
            },
          }),
        );
    } catch {
      /* no answer means the usual rules */
    }
  });
