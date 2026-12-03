//  @ts-check

import { readFileSync } from 'node:fs'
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

/**
 * What git ignores, lint ignores too: a name with no slash but at its end
 * matches at any depth, as it does for git.
 */
const gitIgnored = readFileSync(new URL('.gitignore', import.meta.url), 'utf8')
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line !== '' && !line.startsWith('#'))
  .map((line) => {
    const name = line.replace(/\/$/, '')
    return name.startsWith('/')
      ? name.slice(1)
      : name.includes('/')
        ? name
        : `**/${name}`
  })

/**
 * A pattern above as a regular expression on an import's name: `**` is any
 * number of folders and `*` any part of one.
 * @param {string} glob
 */
const globToRegex = (glob) =>
  '^' +
  glob
    .split(/(\*\*\/|\/\*\*|\*)/)
    .map((part) =>
      part === '**/'
        ? '(?:.*/)?'
        : part === '/**'
          ? '(?:/.*)?'
          : part === '*'
            ? '[^/]*'
            : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('') +
  '$'

/**
 * `no-restricted-imports` sees only `import … from`, so this holds the same
 * boundaries for `import()`. A name only known when the code runs can't be
 * checked, so it is refused.
 * @type {import('eslint').Rule.RuleModule}
 */
const importOnDemand = {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            regexes: { type: 'array', items: { type: 'string' } },
            message: { type: 'string' },
          },
          required: ['regexes', 'message'],
          additionalProperties: false,
        },
      },
    ],
  },
  create(context) {
    /** @type {unknown} */
    const option = context.options[0]
    // ESLint has checked the option against `schema` above.
    const patterns =
      /** @type {Array<{ regexes: string[], message: string }>} */ (
        option ?? []
      )
    const tests = patterns.map(({ regexes, message }) => ({
      matches: regexes.map((regex) => new RegExp(regex)),
      message,
    }))
    return {
      ImportExpression(node) {
        const source = node.source
        const name =
          source.type === 'Literal' && typeof source.value === 'string'
            ? source.value
            : source.type === 'TemplateLiteral' &&
                source.expressions.length === 0
              ? (source.quasis[0]?.value.cooked ?? null)
              : null
        if (name === null) {
          context.report({
            node,
            message:
              'Import a module on demand by its name written out, so lint can check where it is.',
          })
          return
        }
        const broken = tests.find(({ matches }) =>
          matches.some((match) => match.test(name)),
        )
        if (broken !== undefined)
          context.report({ node, message: broken.message })
      },
    }
  },
}

/** @param {Array<{ group: string[], message: string }>} patterns */
const restrictImports = (patterns) => ({
  'no-restricted-imports': ['error', { patterns }],
  'boundaries/import-on-demand': [
    'error',
    patterns.map(({ group, message }) => ({
      regexes: group.map(globToRegex),
      message,
    })),
  ],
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
    plugins: { boundaries: { rules: { 'import-on-demand': importOnDemand } } },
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
    ignores: [...gitIgnored, 'src/routeTree.gen.ts', 'drizzle'],
  },
]
