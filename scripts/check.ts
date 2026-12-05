// The one check: node scripts/check.ts. Runs every step in order and stops at the first failure, naming it.
// It imports only Node's built-ins and this folder, because it runs before the install.
import { readFileSync } from "node:fs";
import { committedTypes, generatedTypes, typesFile } from "./db-types.ts";
import { destroyStack, freePort, freshStack, run, stackEnv } from "./stack.ts";
import type { Stack } from "./stack.ts";

type Step = [name: string, ok: (stack: Stack) => boolean | Promise<boolean>];

/** The one Node version the repo runs on, from package.json's devEngines: CI installs the same one. */
function wantedNode(): string {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    devEngines?: { runtime?: { name?: string; version?: string } };
  };
  const runtime = pkg.devEngines?.runtime;
  if (runtime?.name !== "node" || !runtime.version)
    throw new Error("package.json has no devEngines.runtime for node");
  return runtime.version;
}

const steps: Step[] = [
  ["format", () => run("bun x prettier --check .")],
  [
    "database types",
    async () => {
      if ((await generatedTypes()) === committedTypes()) return true;
      console.error(
        `${typesFile} is out of date with supabase/migrations: run node scripts/db-types.ts`,
      );
      return false;
    },
  ],
  ["database tests", () => run("bun x supabase test db")],
  ["types", () => run("bun x tsc --noEmit -p tsconfig.json")],
  ["lint", () => run("bun x eslint --max-warnings 0 .")],
  ["unit tests", (stack) => run("bun x vitest run", stackEnv(stack))],
  ["build", (stack) => run("bun x vite build", stackEnv(stack))],
  [
    "browser tests",
    async (stack) => run("bun x playwright test", stackEnv(stack, await freePort())),
  ],
];

async function check(): Promise<string | undefined> {
  const node = wantedNode();
  if (process.versions.node !== node) {
    console.error(
      `the check runs on Node ${process.versions.node}, but the repo runs on Node ${node}`,
    );
    return "node";
  }
  if (!run("bun install --frozen-lockfile")) return "install";
  if (!run("bun x playwright install chromium")) return "install";
  try {
    let stack: Stack;
    try {
      stack = freshStack();
    } catch (error) {
      console.error(error);
      return "database";
    }
    for (const [name, ok] of steps) {
      console.log(`\ncheck: ${name}`);
      if (!(await ok(stack))) return name;
    }
    return undefined;
  } finally {
    destroyStack();
  }
}

const failed = await check();
if (failed) {
  console.error(`\ncheck failed at: ${failed}`);
  process.exitCode = 1;
} else {
  console.log("\ncheck passed");
}
