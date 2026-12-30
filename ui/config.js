/* What you may want to change about the page, in one file: what it remembers, and the models it offers.
   The app's own numbers and names are in core/config.js. The colours are in shell/themes.js, the keys in shell/commands.js. */
/* Everything the page remembers, with what it is before you choose. It is kept in settings.json.
   A name that ends in ':' is kept for each project apart: 'chat:/code/shop'. */
export const REMEMBERED = {
  // Settings
  lang: 'en',
  look: {}, // theme, text size, how much to show: see lookPref in shell/themes.js
  keys: {}, // only the shortcuts you changed
  agent: {}, // engine, model, effort and budget
  openWith: 'choose', // 'last': open a project the way you left it
  wheel: 'auto', // 'zoom' or 'scroll' when it guesses your mouse wrong
  lines: true, // on the map
  updates: true, // say when there is a new version
  notice: false, // a notice from your computer when an answer is ready

  // How you left things
  tokens: false, // the details under an answer
  layouts: [], // the ones you gave a name
  sketch: null, // a layout you are still making
  gitTab: 'changes',
  thenPush: false,
  lineWide: false, // the plan line
  prepWide: 380, // the plan beside Prep
  prepWideB: null, // the same with the blueprint in it. null: half the window
  version: '', // the last one you read the notes of

  // For each project
  'tiles:': null,
  'closed:': null, // folders on the map
  'spots:': {}, // where things are on the map
  'chat:': null,
  'queue:': null, // messages that wait in line
  'preview:': null,
  'design:': null,
  'bp:': {}, // where you put blocks in a blueprint

  // For each project in Prep
  'prep:': {},
  'prepat:': null, // where you were in the open space

  // For each panel that shows a page
  'size:': 'fill',
};

/* The exact Claude models you can pick. "Newest" follows Claude Code, so it moves on by itself, and any other name can be typed.
   Codex keeps its own list. */
export const CLAUDE_MODELS = [
  ['Fable', ['5.2', '5.1', '5']],
  ['Opus', ['5.6', '5.5', '5', '4.8', '4.7', '4.6']],
  ['Sonnet', ['5.6', '5.5', '5', '4.6']],
  ['Haiku', ['5.5', '4.5']],
];
/* Names that aren't simply claude-<name>-<version> */
export const MODEL_IDS = { 'Haiku 4.5': 'claude-haiku-4-5-20251001' };
export const MODEL_EXAMPLE = { claude: 'claude-opus-5-6', codex: 'gpt-…' };
