//  @ts-check

import { tanstackConfig } from '@tanstack/eslint-config'
import tseslint from 'typescript-eslint'

export default [
  ...tanstackConfig,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { project: true, tsconfigRootDir: import.meta.dirname },
    },
    // A comment that switches a rule off does nothing, and is reported.
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'error',
    },
    rules: {
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-expect-error': true,
          'ts-ignore': true,
          'ts-nocheck': true,
          'ts-check': false,
        },
      ],
      'pnpm/json-enforce-catalog': 'off',
    },
  },
  {
    // The app talks to the fake call tracker only over HTTP, never by import.
    files: ['src/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/fake/**', 'fake/**'],
              message: 'The app reaches the fake only over HTTP.',
            },
          ],
        },
      ],
    },
  },
  {
    ignores: [
      'dist',
      '.output',
      'src/routeTree.gen.ts',
      'test-results',
      'playwright-report',
    ],
  },
]
