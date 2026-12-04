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

/**
 * @param {[string, string][][]} groups
 * @returns {import('eslint').Linter.RuleEntry}
 */
const banned = (...groups) => [
  'error',
  ...groups.flat().map(([selector, message]) => ({ selector, message })),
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
    plugins: { local: { rules: { 'no-suppressions': noSuppressions } } },
    rules: { 'local/no-suppressions': 'error' },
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
    ignores: ['src/lib/clock.ts', 'src/fakes/**'],
    rules: { 'no-restricted-syntax': banned(clockReads) },
  },
  {
    files: ['src/**'],
    ignores: ['src/fakes/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(^|/)fakes(/|$)',
              message:
                'The app never imports a fake: it talks to it over HTTP, at the URL its connection names.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/fakes/**'],
    rules: { 'no-restricted-syntax': banned(fakeTimers, clockReads) },
  },
  {
    files: ['tests/**'],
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
