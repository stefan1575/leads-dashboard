// @ts-check
import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

const timers = "/^(setTimeout|setInterval|setImmediate)$/";
const globalObject = "/^(globalThis|window|global)$/";
const testCall = "/^(it|test)$/";

const noSleep =
  "Tests do not sleep. Wait on the state you expect, such as expect(locator).toBeVisible().";
const ownTimeout =
  "A test sets no time limit of its own. Find what it waits on that it does not own, and make it own it.";
const noRetry = "A test is not retried until it passes. Assert on the state it made, once.";
const noShared = "Tests share no state. Each test makes its own user, rows and fakes.";
const clock = "Only src/lib/clock.ts reads the time. Take a Clock or a Date as an argument.";

/** Each entry is [selector, message]. @type {[string, string][]} */
const sleeps = [
  [`CallExpression[callee.name=${timers}]`, noSleep],
  [`CallExpression[callee.object.name=${globalObject}][callee.property.name=${timers}]`, noSleep],
  [`CallExpression[callee.property.name='waitForTimeout']`, noSleep],
  [`ImportDeclaration[source.value=/^(node:)?timers(.promises)?$/]`, noSleep],
];
/** @type {[string, string][]} */
const timeouts = [
  [
    `CallExpression[callee.property.name=/^(slow|setTimeout)$/]:not([callee.object.name=${globalObject}])`,
    ownTimeout,
  ],
  [`CallExpression[callee.property.name=/^(configure|setConfig)$/]`, ownTimeout],
  [`Property[key.name=/[tT]imeout$/]`, ownTimeout],
  // Any third argument to a test is its time limit, however it is spelled: a literal, a constant or a call.
  [`CallExpression[callee.name=${testCall}][arguments.length>2]`, ownTimeout],
  [`CallExpression[callee.object.name=${testCall}][arguments.length>2]`, ownTimeout],
  [`CallExpression[callee.callee.object.name=${testCall}][arguments.length>2]`, ownTimeout],
];
/** @type {[string, string][]} */
const retries = [
  [`CallExpression[callee.property.name='toPass']`, noRetry],
  [`MemberExpression[object.name='expect'][property.name='poll']`, noRetry],
  [`MemberExpression[object.name='vi'][property.name=/^(waitFor|waitUntil)$/]`, noRetry],
  [`Property[key.name=/^(retries|retry|repeats)$/]`, noRetry],
];
/** @type {[string, string][]} */
const sharedState = [
  [`CallExpression[callee.name=/^(beforeAll|afterAll)$/]`, noShared],
  [`CallExpression[callee.property.name=/^(beforeAll|afterAll)$/]`, noShared],
  [`Program > VariableDeclaration[kind=/^(let|var)$/]`, noShared],
  [`Program > ExportNamedDeclaration > VariableDeclaration[kind=/^(let|var)$/]`, noShared],
  [
    `CallExpression:matches([callee.name='describe'], [callee.object.name='describe'], [callee.property.name='describe'], [callee.object.property.name='describe']) > :function > BlockStatement > VariableDeclaration[kind=/^(let|var)$/]`,
    noShared,
  ],
  [
    `MemberExpression[property.name=/^(serial|sequential)$/]`,
    "A test owns its state instead of its order.",
  ],
];
/** @type {[string, string][]} */
const clockReads = [
  [`CallExpression[callee.object.name=/^(Date|performance)$/][callee.property.name='now']`, clock],
  [
    `CallExpression[callee.object.property.name=/^(Date|performance)$/][callee.property.name='now']`,
    clock,
  ],
  [`NewExpression[callee.name='Date'][arguments.length=0]`, clock],
  [`CallExpression[callee.name='Date']`, clock],
  [`MemberExpression[object.name='Temporal'][property.name='Now']`, clock],
];
/** @type {[string, string][]} */
const fakeTimers = sleeps.map(([selector]) => [
  selector,
  "A fake changes only when the app or a test calls it, never on a timer.",
]);
/** @type {[string, string][]} */
const configKeys = [
  [`Property[key.name=/[tT]imeout$/]`, "The runners keep their default timeouts."],
  [`Property[key.name=/^(retries|retry|repeats)$/]`, "The runners never retry."],
];

/**
 * @param {[string, string][][]} groups
 * @returns {import('eslint').Linter.RuleEntry}
 */
const banned = (...groups) => [
  "error",
  ...groups.flat().map(([selector, message]) => ({ selector, message })),
];

/**
 * Fails any comment that switches a check off, for ESLint, TypeScript or Prettier.
 * @type {import('eslint').Rule.RuleModule}
 */
const noSuppressions = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      found: 'no suppressions: fix what "{{text}}" hides instead of switching the check off.',
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const match =
            /^\s*(eslint-disable\S*|eslint-enable|eslint|globals?|@ts-ignore|@ts-expect-error|@ts-nocheck|prettier-ignore)\b/.exec(
              comment.value,
            );
          if (match && comment.loc)
            context.report({
              loc: comment.loc,
              messageId: "found",
              data: { text: match[1]?.trim() ?? "" },
            });
        }
      },
    };
  },
};

export default defineConfig(
  {
    ignores: [
      "dist",
      ".output",
      ".tanstack",
      ".nitro",
      "playwright-report",
      "test-results",
      "src/routeTree.gen.ts",
      // Lovable's own files: its platform wiring, its generated code and its shadcn components.
      "src/integrations/supabase/types.ts",
      "src/components/ui/**",
      "src/lib/error-capture.ts",
      "src/lib/error-page.ts",
      "src/lib/lovable-error-reporting.ts",
      "src/server.ts",
    ],
  },
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: "error",
      reportUnusedInlineConfigs: "error",
    },
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { local: { rules: { "no-suppressions": noSuppressions } } },
    rules: { "local/no-suppressions": "error" },
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  reactHooks.configs["recommended-latest"],
  {
    files: ["**/*.js"],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    files: ["src/**"],
    ignores: ["src/lib/clock.ts"],
    rules: { "no-restricted-syntax": banned(clockReads) },
  },
  {
    files: ["src/fakes/**"],
    rules: { "no-restricted-syntax": banned(fakeTimers, clockReads) },
  },
  {
    files: ["tests/**"],
    rules: { "no-restricted-syntax": banned(sleeps, timeouts, retries, sharedState, clockReads) },
  },
  {
    files: ["playwright.config.ts", "vitest.config.ts"],
    rules: { "no-restricted-syntax": banned(configKeys) },
  },
);
