// The fake call tracker: every account it keeps, its API, and the controls tests and people use to add
// calls and texts and to break one part of one account. It changes only when one of these is called.

import { z } from "zod";
import { generate } from "./generate.ts";
import type { Generated } from "./generate.ts";
import { personName } from "./made-up.ts";
import type { Call, Text, TrackingNumber } from "./model.ts";
import { recordingFor } from "./recording.ts";

/** The parts a test can break, each for one account. */
export interface Breaks {
  /** Webhooks are signed with a secret other than the account's. */
  wrongSecret: boolean;
  /** The API refuses the account's key. */
  refusedKey: boolean;
  /** The API answers every request with 429 Too Many Requests. */
  rateLimited: boolean;
  /** Every recording is gone: asking for one answers 404. */
  recordingGone: boolean;
  /** Finished calls send no webhook. */
  noWebhooks: boolean;
}

const noBreaks: Breaks = {
  wrongSecret: false,
  refusedKey: false,
  rateLimited: false,
  recordingGone: false,
  noWebhooks: false,
};

interface Account {
  apiKey: string;
  webhookSecret: string;
  webhookUrl: string | undefined;
  history: Generated;
  breaks: Breaks;
}

/** How a webhook went: whether it was sent, and what the receiver answered. */
export type WebhookResult =
  | { sent: false; reason: "no webhook address" | "webhooks are switched off" }
  | { sent: true; status: number }
  | { sent: true; error: string };

const e164 = z.string().regex(/^\+[1-9]\d{6,14}$/, "a phone number in E.164, such as +12125550123");
const moment = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const accountInput = z.object({
  apiKey: z.string().min(1),
  webhookSecret: z.string().min(1),
  webhookUrl: z.url().optional(),
  seed: z.int(),
  /** The history ends here: the fake reads no clock of its own. */
  asOf: moment,
});

export const callInput = z.object({
  /** The tracking number the call came in on or went out from. */
  trackingNumber: e164,
  /** The other person. A new made-up person when left out. */
  customerNumber: e164.optional(),
  customerName: z.string().min(1).optional(),
  direction: z.enum(["inbound", "outbound"]).default("inbound"),
  status: z.enum(["answered", "missed"]).default("answered"),
  durationSeconds: z.int().min(0).optional(),
  at: moment,
});

export const textInput = z.object({
  trackingNumber: e164,
  customerNumber: e164.optional(),
  direction: z.enum(["inbound", "outbound"]).default("inbound"),
  body: z.string().min(1).optional(),
  at: moment,
});

const breaksInput = z
  .object({
    wrongSecret: z.boolean(),
    refusedKey: z.boolean(),
    rateLimited: z.boolean(),
    recordingGone: z.boolean(),
    noWebhooks: z.boolean(),
  })
  .partial();

const listQuery = z.object({
  /** Only what happened at or after this moment. */
  since: moment.optional(),
  /** Only what happened before this moment. */
  until: moment.optional(),
  page: z.coerce.number().int().min(1).default(1),
  perPage: z.coerce.number().int().min(1).max(100).default(100),
});

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers });

const problem = (status: number, message: string, headers: Record<string, string> = {}) =>
  json({ error: message }, status, headers);

async function parsed<T extends z.ZodType>(
  schema: T,
  request: Request,
): Promise<z.infer<T> | Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problem(400, "the body is not JSON");
  }
  const result = schema.safeParse(body);
  return result.success ? result.data : problem(400, z.prettifyError(result.error));
}

/** The signature a webhook carries: HMAC-SHA256 of the raw body with the account's secret, in hex. */
export async function signature(body: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body)));
  return `sha256=${Buffer.from(signed).toString("hex")}`;
}

/** Oldest first, and in id order at the same moment, so pages never overlap or skip. */
function byTime<T extends { id: string }>(at: (item: T) => string) {
  return (a: T, b: T) => {
    const time = at(a).localeCompare(at(b));
    return time === 0 ? a.id.localeCompare(b.id) : time;
  };
}

/** A call as the API and webhooks send it: its recording as an address, when it has one. */
export type ApiCall = Omit<Call, "hasRecording"> & { recordingUrl: string | null };

function callJson(call: Call, origin: string): ApiCall {
  const { hasRecording, ...rest } = call;
  return {
    ...rest,
    recordingUrl: hasRecording ? `${origin}/v1/recordings/${encodeURIComponent(call.id)}` : null,
  };
}

export interface Fake {
  handle(request: Request): Promise<Response>;
}

export function createFake(): Fake {
  const accounts = new Map<string, Account>();

  const page = <T>(items: T[], at: (item: T) => string, url: URL, key: string) => {
    const query = listQuery.safeParse(Object.fromEntries(url.searchParams));
    if (!query.success) return problem(400, z.prettifyError(query.error));
    const { since, until, page: number, perPage } = query.data;
    const kept = items.filter((item) => {
      const when = new Date(at(item)).getTime();
      return (!since || when >= since.getTime()) && (!until || when < until.getTime());
    });
    const totalPages = Math.max(1, Math.ceil(kept.length / perPage));
    return json({
      [key]: kept.slice((number - 1) * perPage, number * perPage),
      page: number,
      perPage,
      total: kept.length,
      totalPages,
    });
  };

  const sendWebhook = async (account: Account, call: Call, origin: string) => {
    if (account.breaks.noWebhooks)
      return { sent: false, reason: "webhooks are switched off" } as const;
    if (!account.webhookUrl) return { sent: false, reason: "no webhook address" } as const;
    const body = JSON.stringify({ event: "call.completed", call: callJson(call, origin) });
    const secret = account.breaks.wrongSecret
      ? `not-${account.webhookSecret}`
      : account.webhookSecret;
    try {
      const response = await fetch(account.webhookUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-signature": await signature(body, secret),
          "x-webhook-id": `${call.id}-completed`,
        },
        body,
      });
      await response.body?.cancel();
      return { sent: true, status: response.status } as const;
    } catch (error) {
      return { sent: true, error: String(error) } as const;
    }
  };

  const line = (account: Account, number: string): TrackingNumber | Response =>
    account.history.numbers.find((candidate) => candidate.number === number) ??
    problem(404, `the account has no tracking number ${number}`);

  const nameOf = (account: Account, number: string) =>
    account.history.calls.find((call) => call.customerNumber === number)?.customerName ??
    personName(account.history.random);

  const nextId = (prefix: string, count: number) =>
    `${prefix}${String(count + 1).padStart(6, "0")}`;

  async function control(request: Request, path: string[], origin: string): Promise<Response> {
    if (path.length === 0 && request.method === "POST") {
      const input = await parsed(accountInput, request);
      if (input instanceof Response) return input;
      if (accounts.has(input.apiKey)) return problem(409, "an account with that key exists");
      accounts.set(input.apiKey, {
        apiKey: input.apiKey,
        webhookSecret: input.webhookSecret,
        webhookUrl: input.webhookUrl,
        history: generate(input.seed, input.asOf),
        breaks: { ...noBreaks },
      });
      return json({ apiKey: input.apiKey }, 201);
    }
    const [key, what] = path;
    const account = key === undefined ? undefined : accounts.get(key);
    if (!account) return problem(404, "no such account");

    if (what === "calls" && request.method === "POST") {
      const input = await parsed(callInput, request);
      if (input instanceof Response) return input;
      const tracking = line(account, input.trackingNumber);
      if (tracking instanceof Response) return tracking;
      const customerNumber = input.customerNumber ?? account.history.pool.take();
      const call: Call = {
        id: nextId("CA", account.history.calls.length),
        companyId: tracking.companyId,
        trackingNumberId: tracking.id,
        trackingNumber: tracking.number,
        source: tracking.source,
        customerNumber,
        customerName: input.customerName ?? nameOf(account, customerNumber),
        direction: input.direction,
        status: input.status,
        startedAt: input.at.toISOString(),
        durationSeconds:
          input.durationSeconds ??
          (input.status === "answered"
            ? account.history.random.int(45, 900)
            : account.history.random.int(5, 40)),
        hasRecording: input.status === "answered",
      };
      account.history.calls.push(call);
      const webhook: WebhookResult = await sendWebhook(account, call, origin);
      return json({ call: callJson(call, origin), webhook }, 201);
    }

    if (what === "texts" && request.method === "POST") {
      const input = await parsed(textInput, request);
      if (input instanceof Response) return input;
      const tracking = line(account, input.trackingNumber);
      if (tracking instanceof Response) return tracking;
      const text: Text = {
        id: nextId("SM", account.history.texts.length),
        companyId: tracking.companyId,
        trackingNumberId: tracking.id,
        trackingNumber: tracking.number,
        source: tracking.source,
        customerNumber: input.customerNumber ?? account.history.pool.take(),
        direction: input.direction,
        body: input.body ?? (input.direction === "inbound" ? "Hi, are you open today?" : "Yes!"),
        sentAt: input.at.toISOString(),
      };
      account.history.texts.push(text);
      return json({ text }, 201);
    }

    if (what === "breaks" && request.method === "PATCH") {
      const input = await parsed(breaksInput, request);
      if (input instanceof Response) return input;
      const breaks = { ...account.breaks };
      for (const part of Object.keys(breaks) as (keyof Breaks)[]) {
        const value = input[part];
        if (value !== undefined) breaks[part] = value;
      }
      account.breaks = breaks;
      return json(account.breaks);
    }
    return problem(404, "no such control");
  }

  function api(request: Request, path: string[], url: URL): Response {
    const key = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
    const account = key === undefined ? undefined : accounts.get(key);
    if (!account || account.breaks.refusedKey) return problem(401, "the API key is refused");
    if (account.breaks.rateLimited)
      return problem(429, "too many requests", { "retry-after": "60" });
    if (request.method !== "GET") return problem(405, "the API only reads");

    const { history } = account;
    const [what, id] = path;
    switch (what) {
      case "companies":
        return json({ companies: history.companies });
      case "numbers":
        return json({ numbers: history.numbers });
      case "calls": {
        const calls = [...history.calls]
          .sort(byTime((call) => call.startedAt))
          .map((call) => callJson(call, url.origin));
        return page(calls, (call) => call.startedAt, url, "calls");
      }
      case "texts": {
        const texts = [...history.texts].sort(byTime((text) => text.sentAt));
        return page(texts, (text) => text.sentAt, url, "texts");
      }
      case "recordings": {
        const call = history.calls.find((candidate) => candidate.id === id);
        if (!call?.hasRecording || account.breaks.recordingGone)
          return problem(404, "no such recording");
        return new Response(recordingFor(call.id), {
          headers: { "content-type": "audio/wav" },
        });
      }
      default:
        return problem(404, "no such resource");
    }
  }

  return {
    async handle(request) {
      const url = new URL(request.url);
      const [root, ...path] = url.pathname
        .split("/")
        .filter((part) => part !== "")
        .map((part) => decodeURIComponent(part));
      if (root === "_fake" && path[0] === "accounts")
        return control(request, path.slice(1), url.origin);
      if (root === "v1") return api(request, path, url);
      return problem(404, "not found");
    },
  };
}
