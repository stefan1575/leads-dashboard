//  @ts-check

import { tanstackConfig } from '@tanstack/eslint-config'
import tseslint from 'typescript-eslint'

// Folders are boundaries. Each part of the app lists what it may not import.
const fake = {
  group: ['**/fake/**', 'fake/**'],
  message: 'The app reaches the fake only over HTTP.',
}
const serverOrUi = {
  group: [
    '#/server',
    '#/server/**',
    '#/ui/**',
    '#/routes/**',
    '**/server/**',
    '**/ui/**',
    '**/routes/**',
  ],
  message:
    'The domain is plain TypeScript: it imports from neither the server nor the UI.',
}
const domainIo = {
  group: ['react', 'react-dom', 'react/**', 'node:*', '@tanstack/*'],
  message: 'The domain has no I/O and no React.',
}
const database = {
  group: [
    '#/server/db',
    '#/server/db/**',
    '**/server/db/**',
    'drizzle-orm',
    'drizzle-orm/**',
    '@electric-sql/**',
  ],
  message:
    'Screens reach data only through server functions, never the database.',
}
const http = {
  group: ['node:http', 'node:https', 'http', 'https', 'undici', 'axios'],
  message: 'Only src/server/call-tracker/ talks to the call tracker over HTTP.',
}
const callTrackerModule = 'src/server/call-tracker/**'

/** @param {Array<{ group: string[], message: string }>} patterns */
const restrictImports = (patterns) => ({
  'no-restricted-imports': ['error', { patterns }],
})

const noFetch = {
  'no-restricted-globals': [
    'error',
    {
      name: 'fetch',
      message:
        'Only src/server/call-tracker/ talks to the call tracker over HTTP.',
    },
    {
      name: 'XMLHttpRequest',
      message:
        'Only src/server/call-tracker/ talks to the call tracker over HTTP.',
    },
    {
      name: 'WebSocket',
      message:
        'Only src/server/call-tracker/ talks to the call tracker over HTTP.',
    },
  ],
  'no-restricted-properties': [
    'error',
    ...['globalThis', 'window', 'self', 'global'].map((object) => ({
      object,
      property: 'fetch',
      message:
        'Only src/server/call-tracker/ talks to the call tracker over HTTP.',
    })),
  ],
}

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
    files: ['src/**'],
    ignores: [callTrackerModule],
    rules: { ...restrictImports([fake, http]), ...noFetch },
  },
  {
    files: ['src/domain/**'],
    rules: restrictImports([fake, http, serverOrUi, domainIo]),
  },
  {
    files: ['src/routes/**', 'src/ui/**'],
    rules: restrictImports([fake, http, database]),
  },
  {
    // The call tracker module only reads: every request it makes is a GET.
    files: [callTrackerModule],
    rules: {
      ...restrictImports([fake]),
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "Property[key.name='method']:not([value.type='Literal'][value.value='GET'])",
          message: 'The app only reads from the call tracker: GET only.',
        },
        {
          selector:
            "CallExpression[callee.name='fetch']:not(:has(Property[key.name='method']))",
          message:
            "Say `method: 'GET'` on every request, so it's plain that it only reads.",
        },
        {
          selector: "NewExpression[callee.name='Request']",
          message: "Pass the request to fetch directly, with `method: 'GET'`.",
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
      'drizzle',
    ],
  },
]
