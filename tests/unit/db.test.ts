import { describe, expect, test } from "vitest";
import { everyRow, pageOf } from "@/server/db";
import type { Ask } from "@/server/db";

/** A data API holding `total` rows that sends at most `maxRows` of them per ask, as PostgREST does. */
function api(total: number, maxRows: number): { ask: Ask<number>; asks: number[][] } {
  const asks: number[][] = [];
  const ask: Ask<number> = (from, to) => {
    asks.push([from, to]);
    const end = Math.min(to + 1, total, from + maxRows);
    const data = Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i);
    return Promise.resolve({ data, error: null });
  };
  return { ask, asks };
}

describe("everyRow", () => {
  for (const maxRows of [1, 7, 1000, 5000]) {
    for (const total of [0, 1, maxRows - 1, maxRows, maxRows + 1, 2 * maxRows + 1]) {
      test(`returns all ${String(total)} rows when the API sends at most ${String(maxRows)} an ask`, async () => {
        const { ask } = api(total, maxRows);
        expect(await everyRow(ask)).toEqual(Array.from({ length: total }, (_, i) => i));
      });
    }
  }

  test("passes the API's error on instead of returning part of the list", async () => {
    const ask: Ask<number> = () => Promise.resolve({ data: null, error: { message: "boom" } });
    await expect(everyRow(ask)).rejects.toThrow("boom");
  });
});

describe("pageOf", () => {
  test("a page says where the next one starts, and the last page says there is none", async () => {
    const { ask } = api(201, 1000);
    const first = await pageOf(ask, 0, 200);
    expect([first.rows.length, first.next]).toEqual([200, 200]);
    const last = await pageOf(ask, 200, 200);
    expect([last.rows, last.next]).toEqual([[200], null]);
  });

  test("a page is whole even when the API sends fewer rows an ask than the page holds", async () => {
    const { ask } = api(250, 7);
    const page = await pageOf(ask, 3, 100);
    expect(page.rows).toEqual(Array.from({ length: 100 }, (_, i) => i + 3));
    expect(page.next).toBe(103);
  });

  test("a page past the end is empty and has no next page", async () => {
    const { ask } = api(5, 1000);
    expect(await pageOf(ask, 10, 3)).toEqual({ rows: [], next: null });
  });

  test("a page starts at a row and holds at least one", async () => {
    const { ask } = api(5, 1000);
    await expect(pageOf(ask, -1, 3)).rejects.toThrow("starts at a row");
    await expect(pageOf(ask, 0, 0)).rejects.toThrow("holds rows");
  });
});
