//  @ts-check

import path from 'node:path'
import { tanstackConfig } from '@tanstack/eslint-config'
import tseslint from 'typescript-eslint'

// What git ignores, lint ignores too.
import { gitIgnored } from './tools/git-ignored.mjs'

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
 * The app contacts nobody: a client's recipients are a record, and nothing
 * sends them, or anyone, an email or a text. Every way out but the call
 * tracker's HTTP is refused, and so is every library that sends mail or texts.
 */
const sending = {
  group: [
    'node:net',
    'net',
    'node:tls',
    'tls',
    'node:dgram',
    'dgram',
    'node:http2',
    'http2',
    'node:child_process',
    'child_process',
    'nodemailer',
    'nodemailer/**',
    'emailjs',
    'smtp-*',
    '*-smtp',
    'resend',
    'postmark',
    'mailgun.js',
    'mailgun-js',
    '@sendgrid/**',
    '@aws-sdk/client-ses',
    '@aws-sdk/client-sesv2',
    '@aws-sdk/client-sns',
    'twilio',
    'twilio/**',
    'plivo',
    'telnyx',
    'vonage',
    '@vonage/**',
    'messagebird',
  ],
  message:
    'The app contacts nobody: no code sends an email or a text, or opens any way out but the call tracker module.',
}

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
 * Every name an import can be known by: as written, and, for a path, the file
 * it points at from the project's root, e.g. `../server/./db/database` from
 * `src/ui/` is `src/server/db/database`. So a path that takes a detour can't
 * slip past a boundary.
 * @param {string} name
 * @param {string} filename
 */
const namesOf = (name, filename) => {
  const fromRoot = name.startsWith('#/')
    ? path.posix.join('src', name.slice(2))
    : name.startsWith('.')
      ? path
          .relative(
            import.meta.dirname,
            path.resolve(path.dirname(filename), name),
          )
          .split(path.sep)
          .join('/')
      : null
  return fromRoot === null ? [name] : [name, fromRoot]
}

/**
 * `no-restricted-imports` matches an import's name only as written, and sees
 * only `import … from`. This holds the same boundaries for every import,
 * `import()` too, by the file each one points at. A name only known when the
 * code runs can't be checked, so it is refused.
 * @type {import('eslint').Rule.RuleModule}
 */
const importPaths = {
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
    /**
     * @param {import('estree').Node} node
     * @param {string} name
     */
    const check = (node, name) => {
      const names = namesOf(name, context.filename)
      const broken = tests.find(({ matches }) =>
        matches.some((match) => names.some((each) => match.test(each))),
      )
      if (broken !== undefined)
        context.report({ node, message: broken.message })
    }
    /** @param {import('estree').ImportDeclaration | import('estree').ExportAllDeclaration | import('estree').ExportNamedDeclaration} node */
    const fromDeclaration = (node) => {
      if (
        node.source?.type === 'Literal' &&
        typeof node.source.value === 'string'
      )
        check(node, node.source.value)
    }
    return {
      ImportDeclaration: fromDeclaration,
      ExportAllDeclaration: fromDeclaration,
      ExportNamedDeclaration: fromDeclaration,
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
        check(node, name)
      },
    }
  },
}

/** The tables of a client's setup, by their names in the schema and in the database. */
const setupTables = [
  'clients',
  'numberSetup',
  'recipients',
  'globalRecipientsOff',
  'domains',
  'jobsSystems',
  'setupHistory',
]
const setupTableNames = [
  'clients',
  'number_setup',
  'recipients',
  'global_recipients_off',
  'domains',
  'jobs_systems',
  'setup_history',
]
const setupWriter = 'src/server/setup/write.ts'
const setupMessage = `Only writeSetup, in ${setupWriter}, writes a client's setup, so every change is in its history.`
const setupSql = new RegExp(
  String.raw`\b(insert\s+into|update|delete\s+from|truncate(\s+table)?|alter\s+table|drop\s+table)\s+(only\s+)?("?public"?\s*\.\s*)?"?(${setupTableNames.join('|')})\b`,
  'i',
)

/**
 * The names a table given to a write may have: its own, and, followed back
 * through renaming imports, aliases and destructuring, the ones it was given
 * under.
 * @param {import('estree').Node} node
 * @param {import('eslint').Scope.Scope} scope
 * @param {number} depth
 * @returns {string[]}
 */
function tableNames(node, scope, depth) {
  if (node.type === 'MemberExpression')
    return node.property.type === 'Identifier'
      ? [node.property.name]
      : node.property.type === 'Literal' &&
          typeof node.property.value === 'string'
        ? [node.property.value]
        : []
  if (node.type !== 'Identifier') return []
  const names = [node.name]
  if (depth > 8) return names
  /** @type {import('eslint').Scope.Scope | null} */
  let at = scope
  /** @type {import('eslint').Scope.Variable | undefined} */
  let variable
  while (at !== null && variable === undefined) {
    variable = at.set.get(node.name)
    at = at.upper
  }
  for (const def of variable?.defs ?? []) {
    if (
      def.type === 'ImportBinding' &&
      def.node.type === 'ImportSpecifier' &&
      def.node.imported.type === 'Identifier'
    )
      names.push(def.node.imported.name)
    if (def.type !== 'Variable') continue
    const declarator = def.node
    if (declarator.id.type === 'Identifier' && declarator.init)
      names.push(...tableNames(declarator.init, scope, depth + 1))
    if (declarator.id.type === 'ObjectPattern')
      for (const property of declarator.id.properties)
        if (
          property.type === 'Property' &&
          property.value.type === 'Identifier' &&
          property.value.name === node.name &&
          property.key.type === 'Identifier'
        )
          names.push(property.key.name)
  }
  return names
}

/**
 * Every change to a client's setup is in its history: only `writeSetup`
 * writes its tables. This fails any other code that writes them, through
 * Drizzle (`insert`, `update` or `delete` given one of them) or in SQL.
 * @type {import('eslint').Rule.RuleModule}
 */
const setupWrites = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    /** @param {import('estree').Node} node @param {string} text */
    const checkText = (node, text) => {
      if (setupSql.test(text)) context.report({ node, message: setupMessage })
    }
    return {
      CallExpression(node) {
        const callee = node.callee
        const method =
          callee.type === 'MemberExpression' &&
          callee.property.type === 'Identifier'
            ? callee.property.name
            : callee.type === 'Identifier'
              ? callee.name
              : null
        if (method === null || !['insert', 'update', 'delete'].includes(method))
          return
        const [table] = node.arguments
        if (
          table !== undefined &&
          tableNames(table, context.sourceCode.getScope(node), 0).some((name) =>
            setupTables.includes(name),
          )
        )
          context.report({ node, message: setupMessage })
      },
      Literal(node) {
        if (typeof node.value === 'string') checkText(node, node.value)
      },
      TemplateLiteral(node) {
        // A table interpolated into the SQL, such as Drizzle's
        // `${schema.clients}`, is written as its name in the database.
        const scope = context.sourceCode.getScope(node)
        const text = node.quasis
          .map((quasi, i) => {
            const expression = node.expressions[i]
            if (expression === undefined) return quasi.value.cooked ?? ''
            const table = tableNames(expression, scope, 0)
              .map((name) => setupTableNames[setupTables.indexOf(name)])
              .find((name) => name !== undefined)
            return `${quasi.value.cooked ?? ''} ${table ?? ''} `
          })
          .join('')
        checkText(node, text)
      },
    }
  },
}

/** @param {Array<{ group: string[], message: string }>} patterns */
const restrictImports = (patterns) => ({
  'no-restricted-imports': ['error', { patterns }],
  'boundaries/import-paths': [
    'error',
    patterns.map(({ group, message }) => ({
      regexes: group.map(globToRegex),
      message,
    })),
  ],
})

/**
 * Ways to load a module that lint can't follow to the file they load: Vite's
 * `import.meta.glob`, `require`, `createRequire`, a built-in fetched while
 * running, code made from a string, a worker. The app imports only by name,
 * so every import is held to the boundaries above.
 */
const loader = {
  group: [
    'module',
    'node:module',
    'vm',
    'node:vm',
    'worker_threads',
    'node:worker_threads',
  ],
  message: 'Import modules by name only, so lint can check where each one is.',
}
const loaderSyntax = [
  {
    selector: "MetaProperty[meta.name='import']",
    message:
      "No import.meta in the app: Vite's import.meta.glob and the like load modules lint can't check. Read settings from process.env on the server.",
  },
]
/** @param {string} message @param {string[]} names */
const globals = (message, names) => names.map((name) => ({ name, message }))
const loaderGlobals = globals(loader.message, [
  'require',
  'module',
  'eval',
  'Function',
  'Worker',
  'SharedWorker',
  'importScripts',
])
const loaderProperties = [
  ...['process', 'globalThis', 'global'].flatMap((object) =>
    [
      'getBuiltinModule',
      'mainModule',
      'binding',
      'dlopen',
      'require',
      'eval',
      'Function',
    ].map((property) => ({ object, property, message: loader.message })),
  ),
]
const httpMessage =
  'Only src/server/call-tracker/ talks to the call tracker over HTTP.'
const noFetch = {
  'no-restricted-globals': [
    'error',
    ...loaderGlobals,
    ...globals(httpMessage, [
      'fetch',
      'XMLHttpRequest',
      'WebSocket',
      'EventSource',
    ]),
  ],
  'no-restricted-properties': [
    'error',
    ...loaderProperties,
    ...['globalThis', 'window', 'self', 'global'].flatMap((object) =>
      ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'].map(
        (property) => ({ object, property, message: httpMessage }),
      ),
    ),
  ],
  'no-restricted-syntax': ['error', ...loaderSyntax],
}

export default [
  ...tanstackConfig,
  ...tseslint.configs.strictTypeChecked,
  {
    plugins: {
      boundaries: {
        rules: { 'import-paths': importPaths, 'setup-writes': setupWrites },
      },
    },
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
      'boundaries/setup-writes': 'error',
      // TanStack Router sends a request elsewhere by throwing its `redirect()`,
      // and shows a page's not-found screen by throwing its `notFound()`.
      '@typescript-eslint/only-throw-error': [
        'error',
        {
          allow: [
            {
              from: 'package',
              package: '@tanstack/router-core',
              name: ['Redirect', 'NotFoundError'],
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**'],
    ignores: [callTrackerModule],
    rules: { ...restrictImports([fake, http, sending, loader]), ...noFetch },
  },
  {
    files: ['src/domain/**'],
    rules: restrictImports([fake, http, sending, loader, serverOrUi, domainIo]),
  },
  {
    files: ['src/routes/**', 'src/ui/**'],
    rules: restrictImports([fake, http, sending, loader, database]),
  },
  {
    // The call tracker module only reads: every request it makes is a GET.
    files: [callTrackerModule],
    rules: {
      ...restrictImports([fake, sending, loader]),
      'no-restricted-globals': ['error', ...loaderGlobals],
      'no-restricted-properties': ['error', ...loaderProperties],
      'no-restricted-syntax': [
        'error',
        ...loaderSyntax,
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
    // writeSetup itself; the test that shows the database refuses to rewrite
    // a client's history; and lint's own tests, whose code is only text.
    files: [
      setupWriter,
      'test/setup-history-kept.test.ts',
      'test/lint.test.ts',
    ],
    rules: { 'boundaries/setup-writes': 'off' },
  },
  {
    ignores: [...gitIgnored, 'src/routeTree.gen.ts', 'drizzle'],
  },
]
