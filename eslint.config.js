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
const oneFormat =
  "A time is written by formatMoment or formatDay (src/lib/time.ts), in a time zone given, so the server's page and the browser's agree.";
/** @type {[string, string][]} */
const timeFormats = [
  [`CallExpression[callee.property.name=/^toLocale(String|DateString|TimeString)$/]`, oneFormat],
  [
    `MemberExpression[object.name='Intl'][property.name=/^(DateTimeFormat|RelativeTimeFormat)$/]`,
    oneFormat,
  ],
  [
    `ImportDeclaration[source.value=/^date-fns/] > ImportSpecifier[imported.name=/^(format|formatDistance|formatRelative|lightFormat|intlFormat)/]`,
    oneFormat,
  ],
];
const oneAction =
  "A control runs its request through ActionButton or useAction (src/ui/action.tsx): disabled until the page is ready, and given back with the error when the request fails.";
/** @type {[string, string][]} */
const rawControls = [
  [
    `JSXOpeningElement[name.name=/^(button|form)$/] > JSXAttribute[name.name=/^(onClick|onSubmit)$/]`,
    oneAction,
  ],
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

/**
 * The type information typescript-eslint gives each rule.
 * @param {unknown} services
 */
const typedServices = (services) =>
  /** @type {{ program: import('typescript').Program | null, esTreeNodeToTSNodeMap: { get(node: unknown): import('typescript').Node } }} */ (
    services
  );

const partialRead =
  "A list read returns every row, or a page that says where the next one starts: read it with everyRow or pageOf (src/server/db.ts), ordered completely. The data API cuts a longer answer off at its max_rows without saying so, and a limit of your own does the same.";

/**
 * Fails a read of the data API that can answer with part of a list and say nothing: any query sent for a
 * list (its `data` is an array) unless it asks for one row, and any `.limit()` or `.range()` of its own.
 * Lists come through everyRow and pageOf in src/server/db.ts, the one file this rule leaves out.
 * @type {import('eslint').Rule.RuleModule}
 */
const completeReads = {
  meta: { type: "problem", schema: [], messages: { partial: partialRead } },
  create(context) {
    const services = typedServices(context.sourceCode.parserServices);
    const checker = services.program?.getTypeChecker();
    /** Whether the query, once sent, answers with a list. @param {unknown} node */
    const answersList = (node) => {
      if (!checker) return true;
      const answer = checker.getAwaitedType(
        checker.getTypeAtLocation(services.esTreeNodeToTSNodeMap.get(node)),
      );
      const data = answer && checker.getPropertyOfType(answer, "data");
      if (!data) return false;
      const type = checker.getNonNullableType(checker.getTypeOfSymbol(data));
      return type.isUnion()
        ? type.types.some((part) => checker.isArrayType(part))
        : checker.isArrayType(type);
    };
    return {
      CallExpression(node) {
        if (
          node.callee.type === "MemberExpression" &&
          node.callee.property.type === "Identifier" &&
          ["limit", "range"].includes(node.callee.property.name)
        ) {
          context.report({ node, messageId: "partial" });
          return;
        }
        // Only the outermost call of a chain: the query as it is sent.
        if (node.parent.type === "MemberExpression") return;
        /** @type {string[]} */
        const methods = [];
        /** @type {import('estree').Node} */
        let at = node;
        while (
          at.type === "CallExpression" &&
          at.callee.type === "MemberExpression" &&
          at.callee.property.type === "Identifier"
        ) {
          methods.push(at.callee.property.name);
          at = at.callee.object;
        }
        const query = methods.includes("from") || methods.includes("rpc");
        const one = methods[0] === "single" || methods[0] === "maybeSingle";
        if (query && !one && answersList(node)) context.report({ node, messageId: "partial" });
      },
    };
  },
};

/**
 * Fails a server function that takes data without checking it first: what a browser sends is parsed at
 * the boundary, with `.inputValidator(schema)` on the same chain, so code past it holds a known shape.
 * @type {import('eslint').Rule.RuleModule}
 */
const validatedInput = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      unchecked:
        "A server function that takes data parses it first: add .inputValidator(<zod schema>) before .handler, so the handler holds a checked shape.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (node.callee.type !== "MemberExpression" || node.callee.property.type !== "Identifier")
          return;
        if (node.callee.property.name !== "handler") return;
        const handler = node.arguments[0];
        if (!handler || !("params" in handler) || handler.params.length === 0) return;
        /** @type {string[]} */
        const methods = [];
        /** @type {import('estree').Node} */
        let at = node.callee.object;
        while (
          at.type === "CallExpression" &&
          at.callee.type === "MemberExpression" &&
          at.callee.property.type === "Identifier"
        ) {
          methods.push(at.callee.property.name);
          at = at.callee.object;
        }
        const fromServerFn =
          at.type === "CallExpression" &&
          at.callee.type === "Identifier" &&
          at.callee.name === "createServerFn";
        if (fromServerFn && !methods.includes("inputValidator"))
          context.report({ node, messageId: "unchecked" });
      },
    };
  },
};

/**
 * Fails an update that doesn't check what it changes is still what the editor saw: every `.update()` has
 * `.eq("version", <the version read>)` on its chain, so a save over someone else's newer save is refused,
 * not silently undone.
 * @type {import('eslint').Rule.RuleModule}
 */
const checkedUpdates = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      unchecked:
        'An update says which version it changes: add .eq("version", <the version the editor read>) and bump it in the same update, and send only the fields the editor changed. A save over a newer one is then refused instead of undoing it.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (node.callee.type !== "MemberExpression" || node.callee.property.type !== "Identifier")
          return;
        if (node.callee.property.name !== "update") return;
        /** @type {import('estree').Node} */
        let at = node;
        let checked = false;
        while (
          at.parent?.type === "MemberExpression" &&
          at.parent.parent?.type === "CallExpression"
        ) {
          const call = at.parent.parent;
          const name = at.parent.property.type === "Identifier" ? at.parent.property.name : "";
          const first = call.arguments[0];
          if (name === "eq" && first?.type === "Literal" && first.value === "version")
            checked = true;
          at = call;
        }
        if (!checked) context.report({ node, messageId: "unchecked" });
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
    plugins: {
      local: {
        rules: {
          "no-suppressions": noSuppressions,
          "complete-reads": completeReads,
          "validated-input": validatedInput,
          "checked-updates": checkedUpdates,
        },
      },
    },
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
    ignores: ["src/server/db.ts"],
    rules: {
      "local/complete-reads": "error",
      "local/validated-input": "error",
      "local/checked-updates": "error",
    },
  },
  {
    files: ["src/**"],
    ignores: ["src/lib/clock.ts", "src/lib/time.ts", "src/ui/action.tsx", "src/routes/__root.tsx"],
    rules: { "no-restricted-syntax": banned(clockReads, timeFormats, rawControls) },
  },
  {
    // The error page's own "Try again" runs before anything else can, so it may use a plain button.
    files: ["src/routes/__root.tsx"],
    rules: { "no-restricted-syntax": banned(clockReads, timeFormats) },
  },
  {
    files: ["src/lib/time.ts", "src/ui/action.tsx"],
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
