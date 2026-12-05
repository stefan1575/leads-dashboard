// Makes up an account's companies, numbers, people and their history from a seed: the same seed and the
// same `asOf` give the same history. Every event happens before `asOf`.

import {
  businessName,
  inboundTexts,
  numberPool,
  outboundTexts,
  personName,
  sources,
} from "./made-up.ts";
import type { NumberPool } from "./made-up.ts";
import type { Call, Company, History, Text, TrackingNumber } from "./model.ts";
import { seeded } from "./random.ts";
import type { Random } from "./random.ts";

type Step = "in-answered" | "in-missed" | "out-answered" | "out-missed" | "text-in" | "text-out";

/**
 * Who a person turns out to be, as the steps of their history. Each company's first people walk these
 * in order, so every company has people never reached, reached, and waiting on a follow-up.
 */
const stories: readonly (readonly Step[])[] = [
  // Never reached: they reached out, nobody answered and nobody replied.
  ["in-missed"],
  ["in-missed", "in-missed", "text-in"],
  ["text-in"],
  // Reached: there was contact and nothing from them is waiting.
  ["in-answered"],
  ["in-missed", "out-answered"],
  ["text-in", "text-out"],
  ["in-answered", "in-answered"],
  ["in-missed", "out-missed", "text-out"],
  // Needs follow-up: there was contact, then they reached out again without an answer.
  ["in-answered", "in-missed"],
  ["text-in", "text-out", "text-in"],
  ["in-missed", "out-answered", "in-missed", "in-missed"],
];

const minute = 60 * 1000;
const day = 24 * 60 * minute;
/** How far back an account's history reaches. */
const historyDays = 60;

export interface Generated extends History {
  /** The account's own source of numbers for people and calls added later. */
  pool: NumberPool;
  random: Random;
}

interface Person {
  number: string;
  name: string;
}

export function generate(seed: number, asOf: Date): Generated {
  const random = seeded(seed);
  const pool = numberPool(random);
  const companies: Company[] = [];
  const numbers: TrackingNumber[] = [];
  const calls: Omit<Call, "id">[] = [];
  const texts: Omit<Text, "id">[] = [];
  const names = new Set<string>();

  const companyCount = random.int(3, 4);
  for (let c = 0; c < companyCount; c++) {
    let name = businessName(random);
    while (names.has(name)) name = businessName(random);
    names.add(name);
    const company: Company = { id: `CO${String(c + 1).padStart(3, "0")}`, name };
    companies.push(company);

    const forwardsTo = pool.take();
    const own = random.shuffle(sources).slice(0, random.int(2, 3));
    const lines = own.map((source): TrackingNumber => {
      const line: TrackingNumber = {
        id: `TN${String(numbers.length + 1).padStart(3, "0")}`,
        companyId: company.id,
        number: pool.take(),
        source,
        forwardsTo,
      };
      numbers.push(line);
      return line;
    });

    const peopleCount = stories.length + random.int(4, 9);
    for (let p = 0; p < peopleCount; p++) {
      const person: Person = { number: pool.take(), name: personName(random) };
      const story = stories[p] ?? random.pick(stories);
      const line = random.pick(lines);
      const gaps = story.map((_, i) => (i === 0 ? 0 : random.int(10 * minute, 3 * day)));
      const span = gaps.reduce((sum, gap) => sum + gap, 0);
      const earliest = asOf.getTime() - historyDays * day;
      const latest = asOf.getTime() - span - minute;
      let at = earliest + Math.floor(random.next() * (latest - earliest));
      story.forEach((step, i) => {
        at += gaps[i] ?? 0;
        const when = new Date(Math.floor(at / 1000) * 1000).toISOString();
        const base = {
          companyId: company.id,
          trackingNumberId: line.id,
          trackingNumber: line.number,
          source: line.source,
          customerNumber: person.number,
        };
        if (step === "text-in" || step === "text-out") {
          const inbound = step === "text-in";
          texts.push({
            ...base,
            direction: inbound ? "inbound" : "outbound",
            body: random.pick(inbound ? inboundTexts : outboundTexts),
            sentAt: when,
          });
        } else {
          const answered = step.endsWith("answered");
          calls.push({
            ...base,
            customerName: person.name,
            direction: step.startsWith("in") ? "inbound" : "outbound",
            status: answered ? "answered" : "missed",
            startedAt: when,
            durationSeconds: answered ? random.int(45, 900) : random.int(5, 40),
            hasRecording: answered,
          });
        }
      });
    }
  }

  return {
    companies,
    numbers,
    calls: numbered(calls, "startedAt", "CA"),
    texts: numbered(texts, "sentAt", "SM"),
    pool,
    random,
  };
}

/** Orders a history by when it happened and gives each its id in that order. */
function numbered<T extends Record<K, string>, K extends string>(
  items: T[],
  at: K,
  prefix: string,
): (T & { id: string })[] {
  return [...items]
    .sort((a, b) => a[at].localeCompare(b[at]))
    .map((item, i) => ({ id: `${prefix}${String(i + 1).padStart(6, "0")}`, ...item }));
}
