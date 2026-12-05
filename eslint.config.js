// @ts-check
import js from '@eslint/js'
import router from '@tanstack/eslint-plugin-router'
import reactHooks from 'eslint-plugin-react-hooks'
import { defineConfig } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

/** Each entry is [selector, message]. */
const timers = '/^(setTimeout|setInterval|setImmediate)$/'
const globalObject = '/^(globalThis|window|global)$/'

/** @type {[string, string][]} */
const sleeps = [
  [
    `CallExpression[callee.name=${timers}]`,
    'Tests do not sleep. Wait on the state you expect, such as expect(locator).toBeVisible().',
  ],
  [
    `CallExpression[callee.object.name=${globalObject}][callee.property.name=${timers}]`,
    'Tests do not sleep. Wait on the state you expect, such as expect(locator).toBeVisible().',
  ],
  [
    `CallExpression[callee.property.name='waitForTimeout']`,
    'Tests do not sleep. Wait on the state you expect, such as expect(locator).toBeVisible().',
  ],
  [
    `ImportDeclaration[source.value=/^(node:)?timers(\\/promises)?$/]`,
    'Tests do not sleep. Wait on the state you expect, such as expect(locator).toBeVisible().',
  ],
]
/** @type {[string, string][]} */
const timeouts = [
  [
    `CallExpression[callee.property.name=/^(slow|setTimeout)$/]:not([callee.object.name=${globalObject}])`,
    'A test does not set its own timeout. Find what it waits on that it does not own, and make it own it.',
  ],
  [
    `CallExpression[callee.property.name=/^(configure|setConfig)$/]`,
    'A test does not change the runner config. Find what it waits on that it does not own, and make it own it.',
  ],
  [
    `Property[key.name=/[tT]imeout$/]`,
    'A test does not set its own timeout. Find what it waits on that it does not own, and make it own it.',
  ],
  [
    `CallExpression[callee.name=/^(it|test)$/][arguments.2.type='Literal']`,
    'A test does not set its own timeout. Find what it waits on that it does not own, and make it own it.',
  ],
]
/** @type {[string, string][]} */
const retries = [
  [
    `CallExpression[callee.property.name='toPass']`,
    'A test is not retried until it passes. Assert on the state it made, once.',
  ],
  [
    `MemberExpression[object.name='expect'][property.name='poll']`,
    'A test is not retried until it passes. Assert on the state it made, once.',
  ],
  [
    `MemberExpression[object.name='vi'][property.name=/^(waitFor|waitUntil)$/]`,
    'A test is not retried until it passes. Assert on the state it made, once.',
  ],
  [
    `Property[key.name=/^(retries|retry|repeats)$/]`,
    'A test is not retried until it passes. Find what it depends on that it does not own.',
  ],
]
/** @type {[string, string][]} */
const sharedState = [
  [
    `CallExpression[callee.name=/^(beforeAll|afterAll)$/]`,
    'Tests share no state. Each test makes its own user, rows and fakes.',
  ],
  [
    `CallExpression[callee.property.name=/^(beforeAll|afterAll)$/]`,
    'Tests share no state. Each test makes its own user, rows and fakes.',
  ],
  [
    `Program > VariableDeclaration[kind=/^(let|var)$/]`,
    'Tests share no state. Keep variables inside the test that uses them.',
  ],
  [
    `Program > ExportNamedDeclaration > VariableDeclaration[kind=/^(let|var)$/]`,
    'Tests share no state. Keep variables inside the test that uses them.',
  ],
  [
    `CallExpression:matches([callee.name='describe'], [callee.object.name='describe'], [callee.property.name='describe'], [callee.object.property.name='describe']) > :function > BlockStatement > VariableDeclaration[kind=/^(let|var)$/]`,
    'Tests share no state. Keep variables inside the test that uses them.',
  ],
  [
    `MemberExpression[property.name=/^(serial|sequential)$/]`,
    'Tests run shuffled and in parallel. Make the test own its state instead of its order.',
  ],
]
/** @type {[string, string][]} */
const ownerSql = [
  [
    `:matches(Literal[value=/(docker|psql|pg_dump|pg_restore)/], TemplateElement[value.raw=/(docker|psql|pg_dump|pg_restore)/])`,
    'Tests share one database, and owner SQL there locks tables the other tests use. Run it in a database of the test’s own: databaseBefore in tests/support/database.ts.',
  ],
]
/** @type {[string, string][]} */
const clockReads = [
  [
    `CallExpression[callee.object.name=/^(Date|performance)$/][callee.property.name='now']`,
    'Only src/lib/clock.ts reads the time. Take a Clock or a Date as an argument.',
  ],
  [
    `CallExpression[callee.object.property.name=/^(Date|performance)$/][callee.property.name='now']`,
    'Only src/lib/clock.ts reads the time. Take a Clock or a Date as an argument.',
  ],
  [
    `NewExpression[callee.name='Date'][arguments.length=0]`,
    'Only src/lib/clock.ts reads the time. Take a Clock or a Date as an argument.',
  ],
  [
    `CallExpression[callee.name='Date']`,
    'Only src/lib/clock.ts reads the time. Take a Clock or a Date as an argument.',
  ],
  [
    `MemberExpression[object.name='Temporal'][property.name='Now']`,
    'Only src/lib/clock.ts reads the time. Take a Clock or a Date as an argument.',
  ],
]
/** @type {[string, string][]} */
const fakeTimers = [
  [
    `CallExpression[callee.name=${timers}]`,
    'A fake changes only when the app or a test calls it, never on a timer.',
  ],
  [
    `CallExpression[callee.object.name=${globalObject}][callee.property.name=${timers}]`,
    'A fake changes only when the app or a test calls it, never on a timer.',
  ],
  [
    `ImportDeclaration[source.value=/^(node:)?timers(\\/promises)?$/]`,
    'A fake changes only when the app or a test calls it, never on a timer.',
  ],
]
/** @type {[string, string][]} */
const configKeys = [
  [
    `Property[key.name=/[tT]imeout$/]`,
    'The runners keep their default timeouts. Find what a slow test waits on that it does not own.',
  ],
  [
    `Property[key.name=/^(retries|retry|repeats)$/]`,
    'The runners never retry. Find what a failing test depends on that it does not own.',
  ],
]

/** The one file whose server functions are outside the staff guard: signing in and signing out. */
const sessionFunctions = 'src/server/functions/session.ts'
const unguarded =
  'Every server function goes through the staff guard: createServerFn(...).middleware([staffOnly, ...]). Only signing in and out, in src/server/functions/session.ts, are outside it.'
/** @type {[string, string][]} */
const serverFunctions = [
  [
    `CallExpression[callee.name='createServerFn']:not(MemberExpression[property.name='middleware'] > CallExpression.object)`,
    unguarded,
  ],
  [
    `CallExpression[callee.property.name='middleware'][callee.object.callee.name='createServerFn']:not([arguments.0.elements.0.name='staffOnly'])`,
    unguarded,
  ],
  [
    `Identifier[name='createServerFn']:not(CallExpression > Identifier.callee, ImportSpecifier > Identifier)`,
    'Call createServerFn by its name, so lint can see each server function goes through the staff guard.',
  ],
  [
    `ImportSpecifier[imported.name='createServerFn'][local.name!='createServerFn'], MemberExpression[property.name='createServerFn']`,
    'Call createServerFn by its name, so lint can see each server function goes through the staff guard.',
  ],
]

/** The one server route outside the staff guard: the webhook, which checks the call tracker's signature instead. */
const webhookRoute = 'src/routes/api/webhooks/**'
const serverRouteUnguarded =
  'Every server route goes through the staff guard: server: { middleware: [staffRequest, ...] }. Only the webhook, in src/routes/api/webhooks/, is outside it.'
/** @type {[string, string][]} */
const staffRoutes = [
  [
    `CallExpression[callee.callee.name='createFileRoute'] > ObjectExpression > Property[key.name='server'] > ObjectExpression:not(:has(> Property[key.name='middleware'][value.elements.0.name='staffRequest']))`,
    serverRouteUnguarded,
  ],
  [
    `CallExpression[callee.callee.name='createFileRoute'] > ObjectExpression > Property[key.name='server'][value.type!='ObjectExpression']`,
    serverRouteUnguarded,
  ],
]

/** The one module that talks to the call tracker. */
const callTracker = 'src/server/call-tracker/**'
const outsideCallTracker =
  'Only src/server/call-tracker/ talks to the call tracker, or anything else over the network.'

/** @type {[string, string][]} */
const unansweredRequests = [
  [
    `UnaryExpression[operator='void'][argument.type=/^(CallExpression|AwaitExpression)$/]`,
    'A control runs its request through useAction (src/ui/action.ts), so a request that fails gives the control back with an error instead of leaving it waiting.',
  ],
]
/** @type {[string, string][]} */
const network = [
  [
    `MemberExpression[property.name=/^(fetch|sendBeacon)$/]`,
    outsideCallTracker,
  ],
  [
    `NewExpression[callee.name=/^(Request|XMLHttpRequest|WebSocket|EventSource)$/]`,
    outsideCallTracker,
  ],
  [
    `ImportExpression`,
    'Import modules by name, so lint can check where they come from.',
  ],
]
const networkGlobals = [
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
].map((name) => ({ name, message: outsideCallTracker }))
/** @type {{ regex: string, message: string }[]} */
const networkModules = [
  {
    regex:
      '^(node:)?(http|https|http2|net|tls|dgram|undici)(/|$)|^(axios|got|ky|node-fetch|cross-fetch)$',
    message: outsideCallTracker,
  },
]
/** The call tracker module only reads: no request in it can change anything there. */
/** @type {[string, string][]} */
const writes = [
  [
    // Only plainly named headers and signal are allowed, so no spelling of method or body (quoted,
    // computed, shorthand) gets through.
    `CallExpression[callee.name='fetch'] > ObjectExpression > Property:not([computed=false][key.type='Identifier'][key.name=/^(headers|signal)$/])`,
    'The app only reads from the call tracker: every request is a GET with no body, so its options name only headers and signal.',
  ],
  [
    `CallExpression[callee.name='fetch'] > ObjectExpression > SpreadElement`,
    'Spell out a request’s options, so lint can see it only reads.',
  ],
  [
    `CallExpression[callee.name='fetch'][arguments.length>2], CallExpression[callee.name='fetch'][arguments.1.type!='ObjectExpression']`,
    'Spell out a request’s options, so lint can see it only reads.',
  ],
  [
    `MemberExpression[property.name=/^(fetch|sendBeacon)$/], NewExpression[callee.name=/^(Request|XMLHttpRequest|WebSocket|EventSource)$/], ImportExpression`,
    'Call fetch directly, so lint can see each request only reads.',
  ],
]
/** @type {{ regex: string, message: string }[]} */
const domainImports = [
  {
    regex:
      '(^|/)(server|ui|routes|lib|fakes)(/|$)|^#/(?!domain/)|^(react|react-dom|@tanstack|@supabase)(/|$)|^node:',
    message:
      'The domain is plain TypeScript: it imports only from the domain, with no I/O, React or clock.',
  },
]
/** @type {{ regex: string, message: string }[]} */
const uiImports = [
  {
    regex:
      // `(/\.)*` lets no `./` hide a path: `server/./db` is `server/db`.
      String.raw`(^|/)database\.types(\.ts)?$|(^|/)(lib|server)(/\.)*/db(\.ts)?$|^@supabase(/|$)`,
    message:
      'The UI never reaches the database: it gets data through server functions.',
  },
]
/** The app records who gets a client's messages, and sends nothing to anyone: no email, no text. */
const sendsNothing =
  'The app sends nothing to anyone: no email and no text. Recipients are a record. A sign-in link is made with generateLink and handed over by a person.'
/** @type {{ regex: string, message: string }} */
const messagingImport = {
  regex:
    '^(nodemailer|emailjs|resend|postmark|twilio|plivo|messagebird|telnyx|mailgun[.]js|mailgun-js|smtp-.*|@sendgrid/.*|@mailchimp/.*|@vonage/.*|@aws-sdk/client-(ses|sesv2|sns|pinpoint.*)|@azure/communication-.*|firebase-admin/messaging)$',
  message: sendsNothing,
}
/** Supabase Auth calls that email or text a person. */
/** @type {[string, string][]} */
const messaging = [
  [
    `MemberExpression[property.name=/^(signInWithOtp|signUp|resetPasswordForEmail|inviteUserByEmail|resend|reauthenticate|updateUser)$/]`,
    sendsNothing,
  ],
]
const fakesImport = {
  regex: '(^|/)fakes(/|$)',
  message:
    'The app never imports a fake: it talks to it over HTTP, at the URL its connection names.',
}

/**
 * @param {{ regex: string, message: string }[][]} groups
 * @returns {import('eslint').Linter.RuleEntry}
 */
const restrictedImports = (...groups) => [
  'error',
  { patterns: [fakesImport, messagingImport, ...groups.flat()] },
]

/**
 * @param {[string, string][][]} groups
 * @returns {import('eslint').Linter.RuleEntry}
 */
const banned = (...groups) => [
  'error',
  ...[messaging, ...groups]
    .flat()
    .map(([selector, message]) => ({ selector, message })),
]

/**
 * Fails any comment that switches a check off, for ESLint, TypeScript or Prettier.
 * @type {import('eslint').Rule.RuleModule}
 */
const noSuppressions = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      found:
        'no suppressions: fix what "{{text}}" hides instead of switching the check off.',
    },
  },
  /** @param {import('eslint').Rule.RuleContext} context */
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const match =
            /^\s*(eslint-disable\S*|eslint-enable|eslint|globals?|@ts-ignore|@ts-expect-error|@ts-nocheck|prettier-ignore)\b/.exec(
              comment.value,
            )
          if (match && comment.loc)
            context.report({
              loc: comment.loc,
              messageId: 'found',
              data: { text: match[1]?.trim() ?? '' },
            })
        }
      },
    }
  },
}

/** The query methods after which a read returns at most a few rows. */
const bounded = new Set(['single', 'maybeSingle', 'limit', 'range'])

/**
 * The type information typescript-eslint gives each rule.
 * @param {unknown} services
 */
const typedServices = (services) =>
  /** @type {{ program: import('typescript').Program | null, esTreeNodeToTSNodeMap: { get(node: unknown): import('typescript').Node } }} */ (
    services
  )

/**
 * Fails a read of the data API that may return a list without a bound: the API stops at `max_rows` and
 * says nothing, so the rest of the list is silently missing. Read lists with everyRow (src/server/db.ts),
 * which asks for them page by page.
 * @type {import('eslint').Rule.RuleModule}
 */
export const boundedReads = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      unbounded:
        'This read can return more rows than the data API sends at once, which drops the rest without saying so. Read the list with everyRow (src/server/db.ts), ordered completely, or end the read with .single(), .maybeSingle(), .limit() or .range().',
    },
  },
  /** @param {import('eslint').Rule.RuleContext} context */
  create(context) {
    const services = typedServices(context.sourceCode.parserServices)
    // Without type information, as when lint checks code for a file that doesn't exist, it can't tell.
    if (!services.program) return {}
    const checker = services.program.getTypeChecker()
    /**
     * Whether the query, once sent, answers with a list.
     * @param {unknown} node
     */
    const answersList = (node) => {
      const answer = checker.getAwaitedType(
        checker.getTypeAtLocation(services.esTreeNodeToTSNodeMap.get(node)),
      )
      const data = answer && checker.getPropertyOfType(answer, 'data')
      if (!data) return false
      const type = checker.getNonNullableType(checker.getTypeOfSymbol(data))
      return type.isUnion()
        ? type.types.some((part) => checker.isArrayType(part))
        : checker.isArrayType(type)
    }
    return {
      CallExpression(node) {
        // Only the outermost call of a chain: the query as it is sent.
        if (node.parent.type === 'MemberExpression') return
        /** @type {string[]} */
        const methods = []
        /** @type {typeof node.callee} */
        let at = node
        while (
          at.type === 'CallExpression' &&
          at.callee.type === 'MemberExpression' &&
          at.callee.property.type === 'Identifier'
        ) {
          methods.push(at.callee.property.name)
          at = at.callee.object
        }
        const query = methods.includes('from') || methods.includes('rpc')
        const last = methods[0]
        if (
          query &&
          last !== undefined &&
          !bounded.has(last) &&
          answersList(node)
        )
          context.report({ node, messageId: 'unbounded' })
      },
    }
  },
}

export default defineConfig(
  {
    ignores: [
      'dist',
      '.output',
      '.tanstack',
      'playwright-report',
      'test-results',
      'src/routeTree.gen.ts',
      'src/database.types.ts',
    ],
  },
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'error',
      reportUnusedInlineConfigs: 'error',
    },
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: {
      local: {
        rules: {
          'no-suppressions': noSuppressions,
          'bounded-reads': boundedReads,
        },
      },
    },
    rules: { 'local/no-suppressions': 'error' },
  },
  {
    files: ['src/server/**'],
    rules: { 'local/bounded-reads': 'error' },
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  reactHooks.configs.flat['recommended-latest'],
  router.configs['flat/recommended'],
  {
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
    },
  },
  {
    files: ['src/**'],
    ignores: [
      'src/lib/clock.ts',
      'src/fakes/**',
      callTracker,
      sessionFunctions,
    ],
    rules: {
      'no-restricted-syntax': banned(clockReads, network, serverFunctions),
    },
  },
  {
    files: ['src/routes/**', 'src/ui/**'],
    ignores: ['src/routes/api/**', 'src/ui/action.ts'],
    rules: {
      'no-restricted-syntax': banned(
        clockReads,
        network,
        serverFunctions,
        unansweredRequests,
        staffRoutes,
      ),
    },
  },
  {
    files: ['src/routes/api/**'],
    ignores: [webhookRoute],
    rules: {
      'no-restricted-syntax': banned(
        clockReads,
        network,
        serverFunctions,
        staffRoutes,
      ),
    },
  },
  {
    files: [sessionFunctions],
    rules: { 'no-restricted-syntax': banned(clockReads, network) },
  },
  {
    files: ['src/lib/clock.ts'],
    rules: { 'no-restricted-syntax': banned(network) },
  },
  {
    files: [callTracker],
    rules: { 'no-restricted-syntax': banned(clockReads, writes) },
  },
  {
    files: ['src/**'],
    ignores: ['src/fakes/**', callTracker],
    rules: {
      'no-restricted-globals': ['error', ...networkGlobals],
      'no-restricted-imports': restrictedImports(networkModules),
    },
  },
  {
    files: [callTracker],
    rules: { 'no-restricted-imports': restrictedImports([]) },
  },
  {
    files: ['src/domain/**'],
    rules: {
      'no-restricted-imports': restrictedImports(networkModules, domainImports),
    },
  },
  {
    files: ['src/routes/**', 'src/ui/**'],
    // Server routes such as the webhook answer HTTP, not people, so they are not UI.
    ignores: ['src/routes/api/**'],
    rules: {
      'no-restricted-imports': restrictedImports(networkModules, uiImports),
    },
  },
  {
    files: ['src/fakes/**'],
    rules: {
      'no-restricted-syntax': banned(fakeTimers, clockReads),
      'no-restricted-imports': ['error', { patterns: [messagingImport] }],
    },
  },
  {
    files: ['scripts/**', 'tests/**'],
    rules: {
      'no-restricted-syntax': banned(),
      'no-restricted-imports': ['error', { patterns: [messagingImport] }],
    },
  },
  {
    files: ['tests/**'],
    rules: {
      'no-restricted-syntax': banned(
        sleeps,
        timeouts,
        retries,
        sharedState,
        ownerSql,
        clockReads,
      ),
    },
  },
  {
    // The one place a test reaches the database as its owner, always in a database of the test's own.
    files: ['tests/support/database.ts'],
    rules: {
      'no-restricted-syntax': banned(
        sleeps,
        timeouts,
        retries,
        sharedState,
        clockReads,
      ),
    },
  },
  {
    files: ['playwright.config.ts', 'vitest.config.ts'],
    rules: { 'no-restricted-syntax': banned(configKeys) },
  },
)
