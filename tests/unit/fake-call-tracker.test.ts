import { createHmac } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import type { ApiCall } from "@/fakes/call-tracker/fake";
import { firstNames, isMadeUpNumber, lastNames } from "@/fakes/call-tracker/made-up";
import type { Company, Text, TrackingNumber } from "@/fakes/call-tracker/model";
import { fakeAccount, ownFake, webhookReceiver } from "../support/fake-call-tracker";
import type { FakeAccount } from "../support/fake-call-tracker";

interface Page {
  page: number;
  totalPages: number;
}

async function everyCall(account: FakeAccount): Promise<ApiCall[]> {
  const calls: ApiCall[] = [];
  for (let page = 1; ; page++) {
    const answer = await account.read<Page & { calls: ApiCall[] }>(
      `/v1/calls?page=${String(page)}`,
    );
    calls.push(...answer.calls);
    if (page >= answer.totalPages) return calls;
  }
}

async function everyText(account: FakeAccount): Promise<Text[]> {
  const texts: Text[] = [];
  for (let page = 1; ; page++) {
    const answer = await account.read<Page & { texts: Text[] }>(`/v1/texts?page=${String(page)}`);
    texts.push(...answer.texts);
    if (page >= answer.totalPages) return texts;
  }
}

async function everything(account: FakeAccount) {
  const { companies } = await account.read<{ companies: Company[] }>("/v1/companies");
  const { numbers } = await account.read<{ numbers: TrackingNumber[] }>("/v1/numbers");
  return { companies, numbers, calls: await everyCall(account), texts: await everyText(account) };
}

/** Without the ids, which say only where in the account something sits. */
function people(history: Awaited<ReturnType<typeof everything>>) {
  return [
    ...history.calls.map(({ customerNumber, customerName, direction, status, startedAt }) => ({
      customerNumber,
      customerName,
      direction,
      status,
      startedAt,
    })),
    ...history.texts.map(({ customerNumber, direction, body, sentAt }) => ({
      customerNumber,
      direction,
      body,
      sentAt,
    })),
  ];
}

const verifies = (body: string, secret: string, signature: unknown) =>
  signature === `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

async function firstLine(account: FakeAccount): Promise<string> {
  const { numbers } = await account.read<{ numbers: TrackingNumber[] }>("/v1/numbers");
  const line = numbers[0];
  if (!line) throw new Error("the account has no numbers");
  return line.number;
}

const finishedCall = (trackingNumber: string) => ({
  trackingNumber,
  customerNumber: "+13035550142",
  status: "answered",
  at: "2026-12-01T12:30:00Z",
});

test("its API lists an account's made-up companies, numbers, calls and texts", async () => {
  const fake = await ownFake();
  const account = await fakeAccount(fake.url);
  const history = await everything(account);

  expect(history.companies.length).toBeGreaterThanOrEqual(3);
  for (const company of history.companies) {
    const lines = history.numbers.filter((line) => line.companyId === company.id);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.every((line) => line.source.length > 0)).toBe(true);
  }
  expect(history.calls.length).toBeGreaterThan(100);
  expect(history.texts.length).toBeGreaterThan(20);
  expect(new Set(history.calls.map((call) => call.id)).size).toBe(history.calls.length);
  const kinds = new Set(history.calls.map((call) => `${call.direction} ${call.status}`));
  expect(kinds).toEqual(
    new Set(["inbound answered", "inbound missed", "outbound answered", "outbound missed"]),
  );
  expect(new Set(history.texts.map((text) => text.direction))).toEqual(
    new Set(["inbound", "outbound"]),
  );
  expect(history.calls.every((call) => call.durationSeconds > 0)).toBe(true);

  const answered = history.calls.find((call) => call.status === "answered");
  const missed = history.calls.find((call) => call.status === "missed");
  expect(missed?.recordingUrl).toBeNull();
  const recording = await account.get(new URL(answered?.recordingUrl ?? "").pathname);
  expect(recording.headers.get("content-type")).toBe("audio/wav");
  const audio = Buffer.from(await recording.arrayBuffer());
  expect(audio.subarray(0, 4).toString("ascii")).toBe("RIFF");
  expect(audio.length).toBeGreaterThan(10_000);
});

test("the same seed makes the same companies, numbers, people and history", async () => {
  const fake = await ownFake();
  const first = await everything(await fakeAccount(fake.url, { seed: 41 }));
  const again = await everything(await fakeAccount(fake.url, { seed: 41 }));
  const other = await everything(await fakeAccount(fake.url, { seed: 42 }));

  expect(again).toEqual(first);
  expect(people(other)).not.toEqual(people(first));
  expect(other.numbers.map((line) => line.number)).not.toEqual(
    first.numbers.map((line) => line.number),
  );
});

type State = "never reached" | "needs follow-up" | "reached";

test("every company has people never reached, reached and needing a follow-up, and repeat callers", async () => {
  const fake = await ownFake();
  const history = await everything(await fakeAccount(fake.url));

  for (const company of history.companies) {
    const events = new Map<string, { at: string; contact: boolean }[]>();
    const add = (number: string, at: string, contact: boolean) => {
      events.set(number, [...(events.get(number) ?? []), { at, contact }]);
    };
    for (const call of history.calls.filter((one) => one.companyId === company.id))
      add(
        call.customerNumber,
        call.startedAt,
        call.status === "answered" || call.direction === "outbound",
      );
    for (const text of history.texts.filter((one) => one.companyId === company.id))
      add(text.customerNumber, text.sentAt, text.direction === "outbound");

    const states = new Set<State>();
    for (const list of events.values()) {
      const ordered = [...list].sort((a, b) => a.at.localeCompare(b.at));
      const contacts = ordered.map((event) => event.contact);
      const lastContact = contacts.lastIndexOf(true);
      states.add(
        lastContact === -1
          ? "never reached"
          : lastContact === ordered.length - 1
            ? "reached"
            : "needs follow-up",
      );
    }
    expect(states).toEqual(new Set<State>(["never reached", "needs follow-up", "reached"]));

    const inbound = history.calls.filter(
      (call) => call.companyId === company.id && call.direction === "inbound",
    );
    const callers = inbound.map((call) => call.customerNumber);
    expect(new Set(callers).size).toBeLessThan(callers.length);
  }
});

test("nothing changes unless asked: two reads list the same calls and texts", async () => {
  const fake = await ownFake();
  const account = await fakeAccount(fake.url);
  const first = await everything(account);
  expect(await everything(account)).toEqual(first);
});

test("a finished call a test adds reaches the account's webhook once, signed", async () => {
  const fake = await ownFake();
  const receiver = await webhookReceiver();
  const account = await fakeAccount(fake.url, { webhookUrl: receiver.url });
  const line = await firstLine(account);

  const added = await account.control<{ call: ApiCall }>("/calls", finishedCall(line));

  expect(receiver.received).toHaveLength(1);
  const [delivery] = receiver.received;
  expect(
    verifies(delivery?.body ?? "", account.webhookSecret, delivery?.headers["x-signature"]),
  ).toBe(true);
  expect(JSON.parse(delivery?.body ?? "")).toEqual({ event: "call.completed", call: added.call });
  expect(await everyCall(account)).toContainEqual(added.call);
});

test("a person adds a call and a text with a bun run fake command", async () => {
  const fake = await ownFake();
  const account = await fakeAccount(fake.url);
  const line = await firstLine(account);
  const fakeCommand = async (...args: string[]) =>
    promisify(execFile)("bun", [
      "run",
      "fake",
      ...args,
      "--url",
      fake.url,
      "--key",
      account.apiKey,
    ]);

  await fakeCommand("add-call", "--number", line, "--caller", "+14045550111", "--status", "missed");
  await fakeCommand("add-text", "--number", line, "--caller", "+14045550111", "--body", "Hello?");

  const calls = await everyCall(account);
  const texts = await everyText(account);
  expect(calls.filter((call) => call.customerNumber === "+14045550111")).toMatchObject([
    { trackingNumber: line, status: "missed", direction: "inbound" },
  ]);
  expect(texts.filter((text) => text.customerNumber === "+14045550111")).toMatchObject([
    { trackingNumber: line, body: "Hello?", direction: "inbound" },
  ]);
});

/** Two accounts on one fake, each with its own webhook address, and `part` broken on the first. */
async function brokenAndWhole(part: string) {
  const fake = await ownFake();
  const brokenHook = await webhookReceiver();
  const wholeHook = await webhookReceiver();
  const broken = await fakeAccount(fake.url, { webhookUrl: brokenHook.url });
  const whole = await fakeAccount(fake.url, { webhookUrl: wholeHook.url });
  await broken.control("/breaks", { [part]: true }, "PATCH");
  return { broken, whole, brokenHook, wholeHook };
}

test("a wrong signing secret breaks one account's webhook signatures", async () => {
  const { broken, whole, brokenHook, wholeHook } = await brokenAndWhole("wrongSecret");
  await broken.control("/calls", finishedCall(await firstLine(broken)));
  await whole.control("/calls", finishedCall(await firstLine(whole)));

  const [bad] = brokenHook.received;
  const [good] = wholeHook.received;
  expect(verifies(bad?.body ?? "", broken.webhookSecret, bad?.headers["x-signature"])).toBe(false);
  expect(verifies(good?.body ?? "", whole.webhookSecret, good?.headers["x-signature"])).toBe(true);
});

test("a refused API key breaks one account's API", async () => {
  const { broken, whole } = await brokenAndWhole("refusedKey");
  expect((await broken.get("/v1/calls")).status).toBe(401);
  expect((await whole.get("/v1/calls")).status).toBe(200);
});

test("a rate limit breaks one account's API", async () => {
  const { broken, whole } = await brokenAndWhole("rateLimited");
  const limited = await broken.get("/v1/texts");
  expect(limited.status).toBe(429);
  expect(limited.headers.get("retry-after")).toBe("60");
  expect((await whole.get("/v1/texts")).status).toBe(200);
});

test("a recording that is gone breaks one account's recordings", async () => {
  const { broken, whole } = await brokenAndWhole("recordingGone");
  const recordingOf = async (account: FakeAccount) => {
    const call = (await everyCall(account)).find((one) => one.recordingUrl !== null);
    return account.get(new URL(call?.recordingUrl ?? "").pathname);
  };
  expect((await recordingOf(broken)).status).toBe(404);
  expect((await recordingOf(whole)).status).toBe(200);
  expect((await broken.get("/v1/calls")).status).toBe(200);
});

test("no webhooks breaks one account's webhooks and nothing else", async () => {
  const { broken, whole, brokenHook, wholeHook } = await brokenAndWhole("noWebhooks");
  const added = await broken.control<{ call: ApiCall }>(
    "/calls",
    finishedCall(await firstLine(broken)),
  );
  await whole.control("/calls", finishedCall(await firstLine(whole)));

  expect(brokenHook.received).toHaveLength(0);
  expect(wholeHook.received).toHaveLength(1);
  expect(await everyCall(broken)).toContainEqual(added.call);
});

test("two accounts share nothing: a call or text added to one does not show in the other", async () => {
  const fake = await ownFake();
  const one = await fakeAccount(fake.url, { seed: 5 });
  const other = await fakeAccount(fake.url, { seed: 5 });
  const before = await everything(other);
  const line = await firstLine(one);

  await one.control("/calls", finishedCall(line));
  await one.control("/texts", { trackingNumber: line, at: "2026-12-01T12:40:00Z" });

  expect((await everything(one)).calls).toHaveLength(before.calls.length + 1);
  expect(await everything(other)).toEqual(before);
});

test("every name, number and business is made up", async () => {
  const fake = await ownFake();
  const history = await everything(await fakeAccount(fake.url, { seed: 99 }));
  const numbers = [
    ...history.numbers.flatMap((line) => [line.number, line.forwardsTo]),
    ...history.calls.flatMap((call) => [call.trackingNumber, call.customerNumber]),
    ...history.texts.flatMap((text) => [text.trackingNumber, text.customerNumber]),
  ];
  expect(numbers.filter((number) => !isMadeUpNumber(number))).toEqual([]);
  for (const call of history.calls) {
    const [first, last] = call.customerName.split(" ");
    expect(firstNames).toContain(first);
    expect(lastNames).toContain(last);
  }
});
