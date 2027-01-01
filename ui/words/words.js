/* All menu text, one file per topic, English and Korean side by side. Anything that comes from the project itself is never translated.
   Where the text says Claude, w() puts in Codex when that is who does the work. */
import blueprint from './blueprint.js';
import chat from './chat.js';
import files from './files.js';
import share from './share.js';
import commands from './commands.js';
import engines from './engines.js';
import git from './git.js';
import gitErrors from './git-errors.js';
import github from './github.js';
import home from './home.js';
import map from './map.js';
import panels from './panels.js';
import plan from './plan.js';
import prep from './prep.js';
import prepSpace from './prep-space.js';
import preview from './preview.js';
import settings from './settings.js';
import update from './update.js';

const topics = [
  blueprint,
  chat,
  commands,
  engines,
  files,
  git,
  gitErrors,
  github,
  home,
  map,
  panels,
  plan,
  prep,
  prepSpace,
  preview,
  settings,
  share,
  update,
];

export const WORDS = {
  en: Object.assign({}, ...topics.map((topic) => topic.en)),
  ko: Object.assign({}, ...topics.map((topic) => topic.ko)),
};
