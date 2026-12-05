import { expect, test } from "vitest";
import { formatDay, formatMoment, lastDays, within } from "@/lib/time";

const now = new Date("2026-12-02T03:30:00Z");

test("the last 30 days end at the moment given and hold both ends", () => {
  const period = lastDays(now, 30);
  expect(period.start.toISOString()).toBe("2026-11-02T03:30:00.000Z");
  expect(within(period, period.start)).toBe(true);
  expect(within(period, now)).toBe(true);
  expect(within(period, new Date("2026-11-02T03:29:59.999Z"))).toBe(false);
  expect(() => lastDays(now, 0)).toThrow("whole days");
});

test("a moment reads the same whatever zone and language the machine has", () => {
  const before = process.env["TZ"];
  const readings = ["UTC", "Pacific/Honolulu", "Asia/Manila"].map((zone) => {
    process.env["TZ"] = zone;
    return [formatMoment(now, "America/Chicago"), formatDay(now, "America/Chicago")];
  });
  if (before === undefined) delete process.env["TZ"];
  else process.env["TZ"] = before;
  expect(new Set(readings.map((reading) => reading.join("|"))).size).toBe(1);
  expect(readings[0]).toEqual(["Dec 1, 2026, 9:30 PM CST", "Dec 1, 2026"]);
});
