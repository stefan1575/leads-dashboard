// bun run fake [serve|add-call|add-text|break] [options]
//
//   serve (the default)  Starts the fake with one made-up account a person can point the app at.
//       --port 4010 --seed 1 --key demo-key --secret demo-secret [--webhook <the app's webhook URL>]
//   add-call             Adds a finished call to an account, which sends its webhook.
//       --key <api key> --number <tracking number> [--caller <E.164>] [--name <caller name>]
//       [--direction inbound|outbound] [--status answered|missed] [--duration <seconds>]
//   add-text             Adds a text to an account.
//       --key <api key> --number <tracking number> [--caller <E.164>] [--direction inbound|outbound]
//       [--body <text>]
//   break                Breaks or mends one part of one account.
//       --key <api key> --part wrongSecret|refusedKey|rateLimited|recordingGone|noWebhooks [--off]
//
// Every command but serve talks to a running fake at --url, http://127.0.0.1:4010 by default.

import { parseArgs } from "node:util";
import { systemClock } from "../../lib/clock.ts";
import { startFake } from "./server.ts";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    url: {
      type: "string",
      default: process.env["FAKE_CALL_TRACKER_URL"] ?? "http://127.0.0.1:4010",
    },
    port: { type: "string", default: "4010" },
    seed: { type: "string", default: "1" },
    key: { type: "string" },
    secret: { type: "string", default: "demo-secret" },
    webhook: { type: "string" },
    number: { type: "string" },
    caller: { type: "string" },
    name: { type: "string" },
    direction: { type: "string" },
    status: { type: "string" },
    duration: { type: "string" },
    body: { type: "string" },
    part: { type: "string" },
    off: { type: "boolean", default: false },
  },
});

function required(name: "key" | "number" | "part"): string {
  const value = values[name];
  if (!value) throw new Error(`--${name} is required`);
  return value;
}

async function post(path: string, method: string, body: object): Promise<void> {
  const response = await fetch(`${values.url}/_fake/accounts/${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const answer = await response.text();
  console.log(answer);
  if (!response.ok) process.exitCode = 1;
}

/** Only the options a person gave, so the fake fills in the rest. */
function given(
  entries: Record<string, string | number | undefined>,
): Record<string, string | number> {
  return Object.fromEntries(
    Object.entries(entries).filter(
      (entry): entry is [string, string | number] => entry[1] !== undefined,
    ),
  );
}

const command = positionals[0] ?? "serve";
const key = values.key;
switch (command) {
  case "serve": {
    const fake = await startFake(Number(values.port));
    const apiKey = key ?? "demo-key";
    const response = await fetch(`${fake.url}/_fake/accounts`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        given({
          apiKey,
          webhookSecret: values.secret,
          webhookUrl: values.webhook,
          seed: Number(values.seed),
          asOf: systemClock.now().toISOString(),
        }),
      ),
    });
    if (!response.ok) throw new Error(await response.text());
    const numbers = (await (
      await fetch(`${fake.url}/v1/numbers`, { headers: { authorization: `Bearer ${apiKey}` } })
    ).json()) as { numbers: { number: string; source: string }[] };
    console.log(`The fake call tracker is at ${fake.url}, with account ${apiKey}.`);
    for (const line of numbers.numbers) console.log(`  ${line.number}  ${line.source}`);
    break;
  }
  case "add-call":
    await post(`${encodeURIComponent(required("key"))}/calls`, "POST", {
      ...given({
        trackingNumber: required("number"),
        customerNumber: values.caller,
        customerName: values.name,
        direction: values.direction,
        status: values.status,
        durationSeconds: values.duration === undefined ? undefined : Number(values.duration),
      }),
      at: systemClock.now().toISOString(),
    });
    break;
  case "add-text":
    await post(`${encodeURIComponent(required("key"))}/texts`, "POST", {
      ...given({
        trackingNumber: required("number"),
        customerNumber: values.caller,
        direction: values.direction,
        body: values.body,
      }),
      at: systemClock.now().toISOString(),
    });
    break;
  case "break":
    await post(`${encodeURIComponent(required("key"))}/breaks`, "PATCH", {
      [required("part")]: !values.off,
    });
    break;
  default:
    throw new Error(`no command ${command}: use serve, add-call, add-text or break`);
}
