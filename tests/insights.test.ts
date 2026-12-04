import { test } from "node:test";
import assert from "node:assert/strict";
import { achievements, batchStats, foodHistory, prepState, report, streak, weightStats } from "../lib/core/insights.ts";
import { buildBatch, estimateMaintenance, addDays, resolveAmount, foodFromLabel } from "../lib/core/nutrition.ts";
import { emptyData, mergeData, normalizeData } from "../lib/core/merge.ts";
import type { Food, LogEntry, Macros } from "../lib/core/types.ts";

const near = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);
const M = (kcal: number, p = 0, c = 0, f = 0): Macros => ({ kcal, protein: p, carbs: c, fat: f, fiber: 0, sugar: 0, sodium: 0 });
const S = { kcal: 2450, protein: 210, fat: 70, carbs: null };

function entry(id: string, date: string, food: Food, macros: Macros, extra: Partial<LogEntry> = {}): LogEntry {
  return { id, date, meal: "lunch", food, amount: { mode: "serving", qty: 1 }, macros, createdAt: 1000, ...extra };
}

// chicken 800 g raw @ 106 kcal/100g, rice 370 g dry @ 359, potatoes 425 g @ 79
const chicken: Food = { id: "usda:c", source: "usda", name: "Chicken, breast, boneless, skinless, raw", per100g: { ...M(106, 22.5, 0, 1.9) }, portions: [] };
const rice: Food = { id: "usda:r", source: "usda", name: "Rice, white, long-grain, raw", per100g: { ...M(359, 7, 80, 1) }, portions: [] };
const potato: Food = { id: "usda:p", source: "usda", name: "Potatoes, russet, flesh and skin, raw", per100g: { ...M(79, 2.1, 18, 0.1) }, portions: [] };

function ing(food: Food, g: number) {
  const r = resolveAmount(food, { mode: "g", qty: g });
  if (!r.ok) throw new Error("bad");
  return { food, amount: { mode: "g" as const, qty: g }, grams: g, macros: r.macros };
}

const batch = { ...buildBatch("Lunch prep", [ing(chicken, 800), ing(rice, 370), ing(potato, 425)], 5, 2600, "batch:1"), madeAt: 5000 };

test("batch: totals, per container, per gram — exact", () => {
  const s = batchStats(batch, []);
  const totalKcal = 848 + 1328.3 + 335.75; // 8×106, 3.7×359, 4.25×79
  near(s.totalMacros.kcal, totalKcal, 1e-6);
  near(s.perContainer.kcal, totalKcal / 5, 1e-6);
  near(s.containerGrams!, 520);
  near(s.perGram!.kcal, totalKcal / 2600, 1e-9);
  near(s.per100g!.protein, ((8 * 22.5 + 3.7 * 7 + 4.25 * 2.1) / 2600) * 100, 1e-9);
  near(s.rawGrams, 1595);
  near(s.remainingContainers, 5);
  near(s.remainingGrams!, 2600);
});

test("batch: weighing a portion logs exact grams × per-gram macros", () => {
  const r = resolveAmount(batch, { mode: "g", qty: 431.5 });
  assert.ok(r.ok);
  if (r.ok) near(r.macros.kcal, (431.5 / 2600) * batch.perServing!.kcal * 5, 1e-6);
});

test("batch: remaining after weighed + serving portions; ignores portions before madeAt", () => {
  const es = [
    entry("old", "2026-11-28", batch, M(0), { createdAt: 1000, grams: 520 }), // before madeAt → ignored
    entry("a", "2026-12-01", batch, M(0), { createdAt: 6000, amount: { mode: "g", qty: 431.5 }, grams: 431.5 }),
    entry("b", "2026-12-02", batch, M(0), { createdAt: 7000, amount: { mode: "serving", qty: 1 }, grams: 520 }),
  ];
  const s = batchStats(batch, es);
  near(s.eatenGrams, 951.5);
  near(s.remainingGrams!, 1648.5);
  near(s.remainingContainers, 5 - 951.5 / 520, 1e-9);
  near(s.remainingMacros.kcal, s.totalMacros.kcal * (1648.5 / 2600), 1e-6);
  assert.equal(s.entriesSinceMade, 2);
});

test("batch without cooked weight: remaining counts servings", () => {
  const b = { ...buildBatch("R", [ing(chicken, 500)], 4, undefined, "batch:2"), madeAt: 0 };
  const s = batchStats(b, [entry("x", "2026-12-01", b, M(0), { amount: { mode: "serving", qty: 1.5 } })]);
  near(s.remainingContainers, 2.5);
  assert.equal(s.remainingGrams, undefined);
  near(s.remainingMacros.kcal, s.totalMacros.kcal * (2.5 / 4), 1e-9);
});

test("batch never goes negative when over-logged", () => {
  const b = { ...buildBatch("R", [ing(chicken, 100)], 1, 100, "batch:3"), madeAt: 0 };
  const s = batchStats(b, [entry("x", "2026-12-01", b, M(0), { grams: 150, amount: { mode: "g", qty: 150 } })]);
  near(s.remainingGrams!, 0);
  near(s.remainingMacros.kcal, 0);
});

test("decimal grams are exact (no early rounding)", () => {
  const r = resolveAmount(chicken, { mode: "g", qty: 147.5 });
  assert.ok(r.ok);
  if (r.ok) near(r.macros.kcal, 156.35, 1e-9);
});

test("raw vs cooked detection", () => {
  assert.equal(prepState("Chicken, breast, boneless, skinless, raw"), "raw");
  assert.equal(prepState("Chicken breast, baked, broiled, or roasted, skin not eaten, from raw"), "cooked");
  assert.equal(prepState("Rice, white, long-grain, regular, enriched, cooked"), "cooked");
  assert.equal(prepState("Oikos Pro Plain Yogurt"), null);
});

test("report averages only logged days; on-target ±10%", () => {
  const f = foodFromLabel({ name: "x", servingLabel: "s", protein: 0, carbs: 0, fat: 0, kcal: 1 }, "custom:x");
  const es = [
    entry("1", "2026-12-01", f, M(2400, 200, 220, 70)),
    entry("2", "2026-12-02", f, M(3000, 180, 300, 100)),
  ];
  const r = report(es, [{ date: "2026-12-02", oz: 80 }], "2026-12-07", 7, S);
  assert.equal(r.loggedDays, 2);
  near(r.avg.kcal, 2700);
  near(r.avg.protein, 190);
  assert.equal(r.daysOnTarget, 1);
  near(r.avgWater, 80);
  assert.equal(r.days.length, 7);
  assert.equal(r.from, "2026-12-01");
});

test("streak: current counts back from today or yesterday; best is longest run", () => {
  const f = chicken;
  const dates = ["2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23", "2026-12-01", "2026-12-02", "2026-12-03"];
  const es = dates.map((d, i) => entry(String(i), d, f, M(1)));
  assert.deepEqual(streak(es, "2026-12-03"), { current: 3, best: 4 });
  assert.deepEqual(streak(es, "2026-12-04"), { current: 3, best: 4 }); // today not logged yet
  assert.deepEqual(streak(es, "2026-12-05"), { current: 0, best: 4 });
});

test("weight stats: start/current/goal/progress/trend", () => {
  const ws = [];
  for (let i = 0; i < 21; i++) ws.push({ date: addDays("2026-11-10", i), lb: 220 - i * 0.2 });
  const s = weightStats(ws, { ...S, goalWeight: 200 });
  near(s.start!, 220);
  near(s.current!, 220 - (14 + 15 + 16 + 17 + 18 + 19 + 20) / 7 * 0.2, 1e-9);
  near(s.change!, s.current! - 220, 1e-12);
  near(s.progress!, (220 - s.current!) / 20, 1e-12);
  near(s.weeklyRate!, -1.4, 1e-9);
  assert.equal(s.trend, "down");
  const gain = weightStats(ws.slice(0, 1), { ...S, goalWeight: 230, startWeight: 210 });
  near(gain.progress!, 0.5); // gaining: 210 → 220 of 230 = halfway
});

test("maintenance refuses thin data and labels confidence", () => {
  const today = "2026-12-29";
  const es: LogEntry[] = [];
  const ws = [];
  for (let i = 1; i <= 28; i++) {
    const d = addDays(today, -i);
    es.push(entry("m" + i, d, chicken, M(3000)));
    ws.push({ date: d, lb: 215 + i / 7 });
  }
  const full = estimateMaintenance(es, ws, today);
  assert.ok(full.ok);
  if (full.ok) {
    near(full.tdee, 3500, 1e-6);
    assert.equal(full.confidence, "solid");
  }
  const twoWeeks = estimateMaintenance(es.slice(0, 15), ws.slice(0, 15), today);
  assert.ok(twoWeeks.ok);
  if (twoWeeks.ok) assert.equal(twoWeeks.confidence, "preliminary");
  const thin = estimateMaintenance(es.slice(0, 10), ws, today);
  assert.equal(thin.ok, false);
});

test("achievements and history", () => {
  const es = [entry("1", "2026-12-01", chicken, M(1), { createdAt: 1 }), entry("2", "2026-12-02", chicken, M(1), { createdAt: 2 }), entry("3", "2026-12-02", rice, M(1), { createdAt: 3 })];
  const a = achievements(es, [], "2026-12-02", S);
  assert.equal(a.find((x) => x.id === "first")!.done, true);
  assert.equal(a.find((x) => x.id === "streak7")!.done, false);
  const h = foodHistory(es);
  assert.deepEqual(h.map((x) => [x.food.id, x.count]), [["usda:r", 1], ["usda:c", 2]]);
});

test("favorites and water merge across devices; old data upgrades cleanly", () => {
  const T = Date.now();
  const a = { ...emptyData(), favorites: [{ id: "usda:c", food: chicken, amount: { mode: "g" as const, qty: 200 }, updatedAt: T }] };
  const b = { ...emptyData(), water: [{ date: "2026-12-04", oz: 64, updatedAt: T }] };
  const m = mergeData(a, b);
  assert.equal(m.favorites.length, 1);
  assert.equal(m.water[0].oz, 64);
  const unfav = { ...emptyData(), deleted: { "fav:usda:c": T + 1 } };
  assert.equal(mergeData(m, unfav).favorites.length, 0);
  const legacy = normalizeData({ entries: [], customFoods: [], weights: [], settings: { kcal: 2400 } })!;
  assert.deepEqual(legacy.favorites, []);
  assert.deepEqual(legacy.water, []);
  assert.equal(legacy.settings.fiber, 35);
  assert.equal(legacy.settings.kcal, 2400);
});

test("past meals: distinct versions, most recent first, repeats counted", async () => {
  const { pastMeals } = await import("../lib/core/insights.ts");
  const a = (id: string, date: string, food: Food, qty: number, meal: LogEntry["meal"] = "breakfast") =>
    entry(id, date, food, M(100), { meal, amount: { mode: "g", qty }, createdAt: Number(id) });
  const es = [
    a("1", "2026-11-30", chicken, 150), a("2", "2026-11-30", rice, 60),
    a("3", "2026-12-01", chicken, 150), a("4", "2026-12-01", rice, 60), // same as 11-30
    a("5", "2026-12-02", chicken, 200),
    a("6", "2026-12-03", rice, 60, "lunch"),
    a("7", "2026-12-04", potato, 100), // today — excluded
  ];
  const pm = pastMeals(es, "breakfast", "2026-12-04");
  assert.deepEqual(pm.map((m) => [m.date, m.entries.length, m.times]), [["2026-12-02", 1, 1], ["2026-12-01", 2, 2]]);
  assert.equal(pm[1].macros.kcal, 200);
});

test("week over week: deltas, consistency, weight change", async () => {
  const { compareWeeks, weeklySeries } = await import("../lib/core/insights.ts");
  const es: LogEntry[] = [];
  const ws = [];
  for (let i = 0; i < 14; i++) {
    const d = addDays("2026-12-07", -i);
    const thisWeek = i < 7;
    es.push(entry("w" + i, d, chicken, M(thisWeek ? 2400 : 2800, thisWeek ? 200 : 170, 250, 80)));
    ws.push({ date: d, lb: thisWeek ? 214 : 215.5 });
  }
  const c = compareWeeks(es, [], ws, "2026-12-07", S);
  near(c.cur.avg.kcal, 2400);
  near(c.prev.avg.kcal, 2800);
  near(c.delta!.kcal, -400);
  near(c.delta!.protein, 30);
  near(c.consistency.cur, 1); // 2400 within ±10% of 2450 all 7 days
  near(c.consistency.prev, 0); // 2800 is outside
  near(c.weight.delta!, -1.5);
  const none = compareWeeks(es.slice(0, 7), [], [], "2026-12-07", S);
  assert.equal(none.delta, null);
  const series = weeklySeries(es, ws, "2026-12-07", 4, S);
  assert.equal(series.length, 4);
  assert.deepEqual(series.map((w) => w.loggedDays), [0, 0, 7, 7]);
  near(series[3].weightDelta!, -1.5);
  assert.equal(series[3].to, "2026-12-07");
  assert.equal(series[3].from, "2026-12-01");
});

test("report leaves today's half-logged day out of averages", () => {
  const es = [
    entry("a", "2026-12-02", chicken, M(2400, 200)),
    entry("b", "2026-12-03", chicken, M(2500, 210)),
    entry("c", "2026-12-04", chicken, M(300, 40)), // today, breakfast only so far
  ];
  const withToday = report(es, [], "2026-12-04", 7, S, "2026-12-04");
  near(withToday.avg.kcal, 2450);
  assert.equal(withToday.loggedDays, 2);
  assert.equal(withToday.countedDays, 6);
  assert.equal(withToday.daysOnTarget, 2);
  assert.equal(withToday.days[6].inProgress, true);
  // looking at a past week: every day counts
  const past = report(es, [], "2026-12-04", 7, S, "2026-12-09");
  near(past.avg.kcal, (2400 + 2500 + 300) / 3);
  assert.equal(past.countedDays, 7);
});
