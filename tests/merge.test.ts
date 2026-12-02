import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyData, mergeData, normalizeData, sameData, stripFood } from "../lib/merge.ts";
import type { AppData, LogEntry } from "../lib/types.ts";

const M = { kcal: 100, protein: 10, carbs: 5, fat: 2, fiber: 0, sugar: 0, sodium: 0 };
function entry(id: string, t: number, extra: Partial<LogEntry> = {}): LogEntry {
  return {
    id,
    date: "2026-12-01",
    meal: "breakfast",
    food: { id: "custom:y", source: "custom", name: "Yogurt", portions: [] },
    amount: { mode: "g", qty: 170 },
    macros: M,
    createdAt: t,
    updatedAt: t,
    ...extra,
  };
}
const withEntries = (...e: LogEntry[]): AppData => ({ ...emptyData(), entries: e });

test("stale tab can't erase an entry added elsewhere", () => {
  const stale = withEntries(entry("a", 1));
  const fresh = withEntries(entry("a", 1), entry("yogurt", 2));
  const m = mergeData(stale, fresh);
  assert.deepEqual(m.entries.map((e) => e.id), ["a", "yogurt"]);
});

test("newer edit wins regardless of side", () => {
  const a = withEntries(entry("x", 1, { updatedAt: 5, amount: { mode: "g", qty: 200 } }));
  const b = withEntries(entry("x", 1, { updatedAt: 3, amount: { mode: "g", qty: 100 } }));
  assert.equal(mergeData(a, b).entries[0].amount.qty, 200);
  assert.equal(mergeData(b, a).entries[0].amount.qty, 200);
});

test("deletes stick: tombstone beats older copies from another device", () => {
  const T = Date.now();
  const deleter: AppData = { ...emptyData(), deleted: { "e:x": T } };
  const other = withEntries(entry("x", T - 5000, { updatedAt: T - 1000 }));
  assert.equal(mergeData(deleter, other).entries.length, 0);
  assert.equal(mergeData(other, deleter).entries.length, 0);
});

test("re-adding a deleted weigh-in after the delete keeps it", () => {
  const T = Date.now();
  const a: AppData = { ...emptyData(), deleted: { "w:2026-12-01": T - 1000 }, weights: [] };
  const b: AppData = { ...emptyData(), weights: [{ date: "2026-12-01", lb: 214.2, updatedAt: T }] };
  assert.equal(mergeData(a, b).weights.length, 1);
});

test("settings: newest wins", () => {
  const a: AppData = { ...emptyData(), settings: { kcal: 2450, protein: 210, fat: 70, carbs: null, updatedAt: 1 } };
  const b: AppData = { ...emptyData(), settings: { kcal: 2300, protein: 210, fat: 70, carbs: null, updatedAt: 9 } };
  assert.equal(mergeData(a, b).settings.kcal, 2300);
  assert.equal(mergeData(b, a).settings.kcal, 2300);
});

test("merge is idempotent and order-independent (no sync loops)", () => {
  const a = withEntries(entry("a", 1), entry("b", 3));
  const b: AppData = { ...withEntries(entry("c", 2)), deleted: { "e:zz": Date.now() } };
  const ab = mergeData(a, b);
  const ba = mergeData(b, a);
  assert.ok(sameData(ab, ba));
  assert.ok(sameData(mergeData(ab, ab), ab));
  assert.ok(sameData(mergeData(ab, b), ab));
});

test("old v1 data (no timestamps, no tombstones) loads and strips batch ingredients", () => {
  const legacy = {
    version: 1,
    entries: [
      {
        id: "old",
        date: "2026-12-01",
        meal: "lunch",
        food: { id: "batch:1", source: "batch", name: "Prep", portions: [], ingredients: [{ big: "x".repeat(5000) }] },
        amount: { mode: "serving", qty: 1 },
        macros: M,
        createdAt: 5,
      },
      { garbage: true },
    ],
    customFoods: [{ id: "custom:1", name: "Oikos", source: "custom", portions: [] }],
    weights: [{ date: "2026-12-01", lb: 215 }, { date: "bad" }],
    settings: { kcal: 2400 },
  };
  const d = normalizeData(legacy)!;
  assert.equal(d.entries.length, 1);
  assert.equal(d.entries[0].food.ingredients, undefined);
  assert.equal(d.customFoods.length, 1);
  assert.equal(d.weights.length, 1);
  assert.equal(d.settings.kcal, 2400);
  assert.equal(d.settings.protein, 210);
  assert.deepEqual(d.deleted, {});
});

test("unreadable data is rejected, not silently treated as empty", () => {
  assert.equal(normalizeData(null), null);
  assert.equal(normalizeData({ entries: "nope" }), null);
  assert.equal(normalizeData([]), null);
});

test("stripFood leaves normal foods untouched", () => {
  const f = { id: "usda:1", source: "usda" as const, name: "x", portions: [] };
  assert.equal(stripFood(f), f);
});
