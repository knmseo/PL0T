/* The rules for all code in PL0T. How it looks is up to Prettier (.prettierrc.json); this is about mistakes and habits.
   `npm run style` checks both, `npm run style:fix` puts right what a program can. */
const globals = {
  node: 'process Buffer console fetch URL URLSearchParams AbortController structuredClone setTimeout clearTimeout setInterval clearInterval setImmediate performance TextDecoder AbortSignal',
  page: 'window document location history navigator screen addEventListener removeEventListener EventSource getComputedStyle innerWidth innerHeight scrollX scrollY parent top MutationObserver ResizeObserver IntersectionObserver BroadcastChannel sessionStorage localStorage matchMedia requestAnimationFrame cancelAnimationFrame fetch URL URLSearchParams structuredClone setTimeout clearTimeout setInterval clearInterval performance console CSS Range Highlight FormData Image KeyboardEvent confirm open close focus getSelection opener screenX screenY NodeFilter Blob File HTMLElement createImageBitmap',
};
const known = (names) => Object.fromEntries(names.split(' ').map((name) => [name, 'readonly']));

const habits = {
  'no-unused-vars': [
    'error',
    { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true, varsIgnorePattern: '^_' },
  ],
  'prefer-const': ['error', { destructuring: 'all' }],
  'one-var': ['error', 'never'],
  'no-var': 'error',
  'no-redeclare': 'error',
  'no-dupe-keys': 'error',
  'no-dupe-else-if': 'error',
  'no-unreachable': 'error',
  'no-fallthrough': 'error',
  'no-self-assign': 'error',
  'no-empty': 'error',
  'lines-between-class-members': ['error', 'always', { exceptAfterSingleLine: false }],
  'padding-line-between-statements': [
    'error',
    { blankLine: 'always', prev: '*', next: ['function', 'class'] },
    { blankLine: 'always', prev: ['function', 'class', 'directive'], next: '*' },
  ],
};

/* A function that does too much is hard to follow, for people and for agents. Tests may tell a long story. */
const small = {
  complexity: ['error', 25],
  'max-lines-per-function': ['error', { max: 100, skipBlankLines: true, skipComments: true }],
};

export default [
  { ignores: ['vendor/**', 'node_modules/**', 'test/sample/**', 'test/fixtures/**'] },
  {
    files: ['**/*.js'],
    languageOptions: { sourceType: 'module', ecmaVersion: 2024 },
    rules: habits,
  },
  { files: ['core/**/*.js', 'desktop/**/*.js', 'shared/**/*.js', 'ui/**/*.js'], rules: small },
  {
    files: ['core/**/*.js', 'desktop/**/*.js'],
    languageOptions: { globals: known(globals.node) },
    rules: { 'no-undef': 'error' },
  },
  {
    files: ['ui/**/*.js'],
    languageOptions: { globals: known(globals.page) },
    rules: { 'no-undef': 'error' },
  },
  {
    // the app and the page both use this, so it can count on neither of them
    files: ['shared/**/*.js'],
    languageOptions: { globals: known('structuredClone') },
    rules: { 'no-undef': 'error' },
  },
  {
    // sent along with previewed pages, so it runs in the page, as an ordinary script
    files: ['core/preview/inside.js'],
    languageOptions: { sourceType: 'script', globals: known(globals.page) },
  },
  {
    // stand-ins for other programs: copied to a folder of their own, where only the older style works without more files
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', ecmaVersion: 2024 },
    rules: habits,
  },
];
