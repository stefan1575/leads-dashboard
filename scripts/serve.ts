// Runs the app against this checkout's own fresh local stack until stopped: node scripts/serve.ts
// It prints one JSON line with the app's URL and the stack's URL and keys, then serves until stopped.
import { spawn } from "node:child_process";
import { destroyStack, freePort, freshStack, stackEnv } from "./stack.ts";

const stack = freshStack();
const port = await freePort();
const env = stackEnv(stack, port);
const appUrl = `http://127.0.0.1:${String(port)}`;

const app = spawn(`bun x vite dev --host 127.0.0.1 --port ${String(port)} --strictPort`, {
  shell: true,
  stdio: "inherit",
  env,
});
console.log(
  JSON.stringify({
    app: appUrl,
    supabase: stack.url,
    publishableKey: stack.publishableKey,
    secretKey: stack.secretKey,
  }),
);

const stop = () => {
  app.kill();
  destroyStack();
  process.exit();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
app.on("exit", () => {
  destroyStack();
  process.exit();
});
