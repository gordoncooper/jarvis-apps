import { describe, expect, it, beforeEach } from "vitest";
import { applyRetention, msUntil } from "../src/storage/retention.js";
import { DAY, HOUR } from "../src/storage/sqliteStore.js";
import { emptyStore, fill } from "./helpers.js";

const NOW = Date.parse("2026-03-10T03:40:00Z");
const OPTIONS = { raw_days: 90, hourly_days: 730, daily_days: 0, run_at: "03:40", protect_channels: [] as string[] };

describe("applyRetention", () => {
  let store: ReturnType<typeof emptyStore>;
  beforeEach(() => (store = emptyStore()));

  it("leaves samples alone that are 89 days old", async () => {
    fill(store, "level", NOW - 89 * DAY, 60, (i) => i);
    await applyRetention(store, OPTIONS, NOW);
    expect(store.count("samples")).toBe(60);
    expect(store.count("hourly")).toBe(0);
  });

  it("keeps the highest water of an hour, which an average would lose", async () => {
    fill(store, "level", NOW - 100 * DAY, 60, (i) => (i === 17 ? 5.31 : 2));
    await applyRetention(store, OPTIONS, NOW);
    expect(store.rows("hourly")[0]).toMatchObject({ max: 5.31, min: 2, count: 60 });
  });

  it("does not count an hour twice if it is run twice", async () => {
    fill(store, "level", NOW - 100 * DAY, 60, () => 1);
    await applyRetention(store, OPTIONS, NOW);
    await applyRetention(store, OPTIONS, NOW);
    expect(store.rows("hourly")).toHaveLength(1);
    expect(store.rows("hourly")[0]!.count).toBe(60);
  });

  it("combines means by their counts", async () => {
    fill(store, "level", NOW - 800 * DAY, 10, () => 1);
    fill(store, "level", NOW - 800 * DAY + HOUR, 30, () => 5);
    await applyRetention(store, OPTIONS, NOW);
    expect(store.rows("daily")[0]).toMatchObject({ mean: 4, count: 40 });
  });

  it("never touches a protected channel", async () => {
    fill(store, "flood_mark", NOW - 400 * DAY, 60, (i) => i);
    await applyRetention(store, { ...OPTIONS, protect_channels: ["flood_mark"] }, NOW);
    expect(store.count("samples")).toBe(60);
  });

  it("keeps everything when raw_days is 0, unlike version 2", async () => {
    fill(store, "level", NOW - 5000 * DAY, 60, (i) => i);
    await applyRetention(store, { ...OPTIONS, raw_days: 0 }, NOW);
    expect(store.count("samples")).toBe(60);
  });
});

describe("msUntil", () => {
  it("waits for tomorrow if the time has gone by today", () => {
    expect(msUntil("03:40", new Date(2026, 2, 10, 3, 41))).toBe(23 * HOUR + 59 * 60_000);
  });
  it("complains about 25:00", () => {
    expect(() => msUntil("25:00", new Date())).toThrow(/not a time/);
  });
});
