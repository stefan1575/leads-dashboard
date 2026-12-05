// A test's own fake call tracker: a fake started for the one test, its own account, and a webhook
// receiver that keeps what it was sent. Everything here is closed when the test ends.

import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { onTestFinished } from "vitest";
import { startFake } from "@/fakes/call-tracker/server";

/** The moment every test's made-up history ends: tests pass the time in rather than read a clock. */
export const asOf = new Date("2026-12-01T12:00:00Z");

export interface FakeAccount {
  url: string;
  apiKey: string;
  webhookSecret: string;
  /** GET a path of the fake's API as this account. */
  get(path: string): Promise<Response>;
  /** GET a path of the fake's API as this account, and read its JSON. */
  read<T>(path: string): Promise<T>;
  /** POST or PATCH one of the fake's controls for this account, and read its JSON. */
  control<T>(path: string, body: object, method?: "POST" | "PATCH"): Promise<T>;
}

/** Starts a fake call tracker for this test alone. */
export async function ownFake(): Promise<{ url: string }> {
  const fake = await startFake();
  onTestFinished(() => fake.close());
  return { url: fake.url };
}

export async function fakeAccount(
  url: string,
  options: { seed?: number; webhookUrl?: string } = {},
): Promise<FakeAccount> {
  const apiKey = `key-${randomUUID()}`;
  const webhookSecret = `secret-${randomUUID()}`;
  const response = await fetch(`${url}/_fake/accounts`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      apiKey,
      webhookSecret,
      seed: options.seed ?? 7,
      asOf: asOf.toISOString(),
      ...(options.webhookUrl ? { webhookUrl: options.webhookUrl } : {}),
    }),
  });
  if (response.status !== 201) throw new Error(await response.text());
  const get = (path: string) =>
    fetch(`${url}${path}`, { headers: { authorization: `Bearer ${apiKey}` } });
  return {
    url,
    apiKey,
    webhookSecret,
    get,
    async read<T>(path: string) {
      const answer = await get(path);
      if (!answer.ok) throw new Error(`${path} answered ${String(answer.status)}`);
      return (await answer.json()) as T;
    },
    async control<T>(path: string, body: object, method: "POST" | "PATCH" = "POST") {
      const answer = await fetch(`${url}/_fake/accounts/${encodeURIComponent(apiKey)}${path}`, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!answer.ok) throw new Error(`${path} answered ${String(answer.status)}`);
      return (await answer.json()) as T;
    },
  };
}

export interface Delivery {
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** An address that keeps every request sent to it, for this test alone. */
export async function webhookReceiver(): Promise<{ url: string; received: Delivery[] }> {
  const received: Delivery[] = [];
  const server = createServer((incoming, outgoing) => {
    const chunks: Buffer[] = [];
    incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
    incoming.on("end", () => {
      received.push({ headers: incoming.headers, body: Buffer.concat(chunks).toString("utf8") });
      outgoing.statusCode = 204;
      outgoing.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  onTestFinished(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  );
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${String(port)}/webhook`, received };
}
