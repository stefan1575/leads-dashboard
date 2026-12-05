import { defineConfig, devices } from "@playwright/test";
import { compatibilityDate } from "workerd";

const port = process.env["APP_PORT"];
if (!port)
  throw new Error(
    "APP_PORT is not set: run browser tests through node scripts/check.ts or node scripts/test-file.ts",
  );
const url = `http://127.0.0.1:${port}`;

// The build runs in Cloudflare's own runtime, as it does live. Nitro dates the build the day it runs, so
// the runtime here is told its own newest date instead of a day it may not know yet.
const vars = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"].flatMap((name) => {
  const value = process.env[name];
  return value ? [`--var ${name}:${value}`] : [];
});

export default defineConfig({
  testDir: "tests/browser",
  workers: 1,
  forbidOnly: true,
  reporter: [["list"]],
  use: { baseURL: url },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: [
      "bun x wrangler dev",
      `--ip 127.0.0.1 --port ${port}`,
      `--compatibility-date ${compatibilityDate}`,
      ...vars,
    ].join(" "),
    env: { WRANGLER_SEND_METRICS: "false" },
    url,
    reuseExistingServer: false,
  },
});
