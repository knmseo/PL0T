/* Every number, name and place you may want to change, in one file. What belongs to the screen is in ui/config.js.
   The limits of a plan are in shared/plan/format.js, because the page uses that file too. */
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

/* The folder PL0T itself is in */
export const ROOT = fileURLToPath(new URL('..', import.meta.url));

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const WINDOWS = process.platform === 'win32';
export const MAC = process.platform === 'darwin';

/* Only this computer can reach PL0T. Changing this would open your projects to your whole network. */
export const HOST = '127.0.0.1';

/* Environment variables. The first two are for you; the others are how the desktop icon talks to the program it starts. */
export const ENV = {
  home: 'PL0T_HOME', // a different folder for PL0T's own files
  browser: 'PL0T_BROWSER', // the browser to show the window with
  run: 'PL0T_RUN', // this is the program in the background, not the icon
  again: 'PL0T_AGAIN', // it was restarted for an update: use the same address
  reuse: 'PL0T_REUSE', // it stopped unexpectedly: use the same address if it is free
  say: 'PL0T_SAY', // the text of a message box on Windows
};

/* Places. These are functions because the environment can be set after this file was read. */
export const home = () => process.env[ENV.home] || path.join(os.homedir(), '.pl0t');
export const codexHome = () => process.env.CODEX_HOME || path.join(os.homedir(), '.codex');

/* How long to wait for something, in milliseconds */
export const WAIT = {
  // after the last change, before acting on it
  save: 200,
  settings: 250,
  files: 250, // project files changed: tell the page
  plans: 200, // a plan file changed: read it again
  git: 300, // something in .git changed: read the state again

  // between two updates on screen
  progress: 150, // while an agent works
  download: 200, // while a project is downloaded

  // for another program to finish
  program: 20 * SECOND, // a short question to git, gh or an agent
  kill: 3 * SECOND, // before ending it the hard way
  gitNear: MINUTE, // everything that stays on this computer
  gitFar: 5 * MINUTE, // pulling, pushing, rebasing
  gitCommit: 10 * MINUTE, // a project's own checks may run first
  snapshot: MINUTE,
  github: 45 * SECOND,
  githubAgain: 1.5 * SECOND, // when GitHub is still working something out
  update: 90 * SECOND,
  signIn: 10 * MINUTE,

  // before PL0T ends itself because its window is gone
  firstPage: 2 * MINUTE,
  nextPage: MINUTE, // the page is loading again
  closed: 6 * SECOND, // the window said goodbye
  lost: 20 * SECOND, // it didn't, but the browser has ended

  sweep: 7 * 24 * 60 * MINUTE, // before a file that no message holds is thrown away

  // in the preview
  previewTry: 300, // between two looks whether the project's own server answers
  previewReload: { files: 150, server: 700 }, // its own server needs a moment first
  previewKill: 2.5 * SECOND,
  app: 400, // after a save, before building your app again
  appAgent: SECOND, // an agent is still writing code: look again
  picture: 30 * SECOND, // for Windows or macOS to take a picture of a window
  window: 6 * SECOND, // for the window of an app to appear
  appSwap: 4 * SECOND, // for your app to say it took the new code
};

/* How much of something is kept or sent. Texts are in characters, files in bytes. */
export const MOST = {
  message: 20_000, // what you type
  quoted: 4_000, // the words of an answer you reply to
  plan: 400_000,
  notes: 12_000, // decisions that go along to a new conversation
  otherNotes: 7_000, // what other lines of a region know, for one question
  notesPerLine: 12,
  notesPerAnswer: 8,
  versions: 300, // of a plan in Prep
  memos: 500, // in one project
  picked: 12, // answers and ideas you can ask about at once

  upload: 2e7, // one file you add, and all of them in one message
  image: 4.5e6, // the page makes a bigger picture smaller first
  uploadText: 100_000, // of a text file, for one message
  refs: 40, // on one message
  share: 1e8, // all files in one project you export
  turns: 5_000, // questions in a project you open from a file
  files: 200, // boxes of files in one project in Prep

  request: 2e6, // from the page to the server
  output: 3e7, // from another program
  errors: 4_000, // the end of what a program said when it failed
  readFile: 1.5e6, // a bigger file is on the map, but isn't read
  showFile: 4e5,
  diffFile: 2e6,
  diffText: 1e6,
  gitFiles: 3_000,
  previewLines: 500,
  previewPages: 400,
  appErrors: 50,
  pictureWide: 1400, // pixels of the longer side. An agent sees no more than that

  conversations: 300, // Codex conversations it remembers the rules and cost of
};

/* An agent hears its rules, and the whole plan, again after this many messages: a long conversation gets shortened, and they may be lost */
export const REMIND_EVERY = 12;

/* What Claude Code may use. Codex works in a sandbox instead (codex.js). */
export const TOOLS = {
  read: 'Read,Grep,Glob',
  write: 'Read,Grep,Glob,Edit,Write,NotebookEdit,Bash,PowerShell,Task,TodoWrite,WebSearch,WebFetch',
  web: 'WebSearch,WebFetch',
  // PL0T shows questions and plans itself
  off: ['AskUserQuestion', 'EnterPlanMode', 'ExitPlanMode'],
};

/* Commands that never run, whatever you allowed: whoever owns the repository pushes and merges */
export const NEVER = ['git push', 'git merge', 'gh pr merge'];

/* Commands that run without asking: they check or look, and change nothing */
export const FREE = [
  'npm test',
  'npm run test',
  'npm run build',
  'npm run lint',
  'pnpm test',
  'yarn test',
  'pytest',
  'python -m pytest',
  'node tests',
  'node test',
  'node --test',
  'node --check',
  'npx tsc --noEmit',
  'cmake -S',
  'cmake --build',
  'ctest',
  'cargo build',
  'cargo test',
  'cargo check',
  'go test',
  'git status',
  'git diff',
  'git log',
];
