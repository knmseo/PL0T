'use strict';

/* The rules for all code in PL0T. How it looks is up to Prettier (.prettierrc.json); this is about mistakes and habits.
   `npm run style` checks both, `npm run style:fix` puts right what a program can. */
const globals = {
  node: 'require module exports process __dirname __filename Buffer console fetch URL URLSearchParams AbortController structuredClone setTimeout clearTimeout setInterval clearInterval setImmediate performance TextDecoder AbortSignal',
  page: 'window document location history addEventListener removeEventListener EventSource CSS getComputedStyle innerWidth innerHeight scrollX scrollY parent top MutationObserver Element Node Event',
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

module.exports = [
  { ignores: ['vendor/**', 'node_modules/**', 'test/sample/**', 'test/fixtures/**'] },
  {
    files: ['**/*.js'],
    languageOptions: { sourceType: 'commonjs', ecmaVersion: 2024 },
    rules: habits,
  },
  {
    files: ['core/**/*.js', 'desktop/**/*.js'],
    languageOptions: { globals: known(globals.node) },
    rules: { 'no-undef': 'error' },
  },
  {
    files: ['core/inside.js'], // sent along with previewed pages, so it runs in the page
    languageOptions: { globals: known(globals.page) },
  },
  {
    // The page's scripts still share one set of names, so ESLint can't tell what is used or changed by another file. test/names.js looks for clashes.
    files: ['ui/**/*.js'],
    languageOptions: { sourceType: 'script' },
    rules: { 'no-unused-vars': 'off', 'prefer-const': 'off' },
  },
];
