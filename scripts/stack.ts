// This checkout's own local Supabase stack and ports, shared by the check, single test runs and serving the app.
import { spawnSync } from "node:child_process";
import { createServer } from "node:net";

const services = "realtime,storage,functions,studio,mail,analytics,pooler";

export interface Stack {
  url: string;
  publishableKey: string;
  secretKey: string;
  /** The stack's anon key, a token it signed: tests check their own tokens are signed the same way. */
  anonKey: string;
}

/** Runs a command line through the system shell, printing its output. */
export function run(command: string, env: NodeJS.ProcessEnv = process.env): boolean {
  console.log(`> ${command}`);
  return spawnSync(command, { shell: true, stdio: "inherit", env }).status === 0;
}

/** Runs a command line and returns what it printed to stdout; its stderr is shown as it runs. */
export function output(command: string): string {
  const result = spawnSync(command, {
    shell: true,
    stdio: ["ignore", "pipe", "inherit"],
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(`${command} failed`);
  return result.stdout;
}

/** Deletes this checkout's stack and its data, if it has one. */
export function destroyStack(): void {
  spawnSync("bun x supabase stack destroy --yes", { shell: true, stdio: "ignore" });
}

/** A new stack for this checkout, its database built from supabase/migrations. Any older one is deleted first. */
export function freshStack(): Stack {
  destroyStack();
  const started: unknown = JSON.parse(
    output(`bun x supabase start -x ${services} --eager --output-format json`),
  );
  const env = (started as { env?: Record<string, string | undefined> }).env ?? {};
  const { API_URL, PUBLISHABLE_KEY, SECRET_KEY, ANON_KEY } = env;
  if (!API_URL || !PUBLISHABLE_KEY || !SECRET_KEY || !ANON_KEY)
    throw new Error("supabase start printed no API_URL, PUBLISHABLE_KEY, SECRET_KEY or ANON_KEY");
  return {
    url: API_URL,
    publishableKey: PUBLISHABLE_KEY,
    secretKey: SECRET_KEY,
    anonKey: ANON_KEY,
  };
}

/** The environment the app and the tests read the stack from. */
export function stackEnv(stack: Stack, appPort?: number): NodeJS.ProcessEnv {
  return {
    ...process.env,
    SUPABASE_URL: stack.url,
    SUPABASE_PUBLISHABLE_KEY: stack.publishableKey,
    SUPABASE_SECRET_KEY: stack.secretKey,
    SUPABASE_ANON_KEY: stack.anonKey,
    VITE_SUPABASE_URL: stack.url,
    VITE_SUPABASE_PUBLISHABLE_KEY: stack.publishableKey,
    ...(appPort === undefined ? {} : { APP_PORT: String(appPort) }),
  };
}

/** A port nothing on this machine is listening on now. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") resolve(address.port);
        else reject(new Error("no free port"));
      });
    });
  });
}
