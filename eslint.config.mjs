import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      curly: 'error',
      eqeqeq: 'error',
      'no-shadow': 'error',
      'no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }],
      'no-var': 'error',
      'object-shorthand': 'error',
      'prefer-const': 'error',
      // Text is always set as text: alerts and addresses are written elsewhere.
      'no-restricted-properties': ['error', { property: 'innerHTML' }, { property: 'outerHTML' }, { property: 'insertAdjacentHTML' }],
    },
  },
  { files: ['site/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['site/first-frame.js'], languageOptions: { sourceType: 'script' } },
  // The collector runs these in Node as well, so they only use what both have.
  { files: ['site/alerts/**/*.js', 'site/lib/dates.js'], languageOptions: { globals: globals['shared-node-browser'] } },
  { files: ['**/*.mjs'], languageOptions: { globals: globals.node } },
  { files: ['test/e2e/**/*.mjs'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
