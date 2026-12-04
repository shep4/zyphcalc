import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeFood, per100gFromNutrients, searchHit } from "../lib/core/fdc.ts";
import {
  addDays,
  buildBatch,
  estimateMaintenance,
  foodFromLabel,
  localDateStr,
  modeOptions,
  resolveAmount,
  resolveTargets,
} from "../lib/core/nutrition.ts";

const near = (a: number, b: number, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

// ---- FDC fixtures shaped like real API responses ----

const srChicken = {
  fdcId: 171077,
  dataType: "SR Legacy",
  description: "Chicken, broilers or fryers, breast, meat only, raw",
  foodNutrients: [
    { nutrient: { id: 1003, number: "203", unitName: "g" }, amount: 22.5 },
    { nutrient: { id: 1004, number: "204", unitName: "g" }, amount: 2.62 },
    { nutrient: { id: 1005, number: "205", unitName: "g" }, amount: 0 },
    { nutrient: { id: 1008, number: "208", unitName: "kcal" }, amount: 120 },
    { nutrient: { id: 1062, number: "268", unitName: "kJ" }, amount: 502 },
    { nutrient: { id: 1093, number: "307", unitName: "mg" }, amount: 45 },
  ],
  foodPortions: [
    { amount: 1, modifier: "unit (yield from 1 lb ready-to-cook chicken)", gramWeight: 118, measureUnit: { name: "undetermined" }, sequenceNumber: 1 },
    { amount: 0.5, modifier: "breast, bone and skin removed", gramWeight: 174, measureUnit: { name: "undetermined" }, sequenceNumber: 2 },
  ],
};

const foundationRice = {
  fdcId: 2512381,
  dataType: "Foundation",
  description: "Rice, white, long grain, unenriched, raw",
  foodNutrients: [
    { nutrient: { id: 1003, number: "203", unitName: "g" }, amount: 7.04 },
    { nutrient: { id: 1004, number: "204", unitName: "g" }, amount: 1.03 },
    { nutrient: { id: 1050, number: "205.2", unitName: "g" }, amount: 80.3 },
    { nutrient: { id: 2047, number: "957", unitName: "kcal" }, amount: 359 },
    { nutrient: { id: 1062, number: "268", unitName: "kJ" }, amount: 1500 },
  ],
  foodPortions: [{ amount: 1, modifier: "", gramWeight: 185, measureUnit: { name: "cup", abbreviation: "cup" }, sequenceNumber: 1 }],
};

const brandedSearchHit = {
  fdcId: 2345678,
  dataType: "Branded",
  description: "PRO YOGURT, VANILLA",
  brandOwner: "Danone US, LLC",
  brandName: "OIKOS",
  servingSize: 170,
  servingSizeUnit: "GRM",
  householdServingFullText: "3/4 cup",
  foodNutrients: [
    { nutrientId: 1003, nutrientNumber: "203", unitName: "G", value: 11.8 },
    { nutrientId: 1004, nutrientNumber: "204", unitName: "G", value: 1.18 },
    { nutrientId: 1005, nutrientNumber: "205", unitName: "G", value: 5.29 },
    { nutrientId: 1008, nutrientNumber: "208", unitName: "KCAL", value: 82 },
    { nutrientId: 2000, nutrientNumber: "269", unitName: "G", value: 2.94 },
  ],
};

const fnddsDetail = {
  fdcId: 2343999,
  dataType: "Survey (FNDDS)",
  description: "Yogurt, Greek, plain, nonfat",
  foodNutrients: [
    { nutrient: { id: 1003, number: "203", unitName: "g" }, amount: 10.2 },
    { nutrient: { id: 1004, number: "204", unitName: "g" }, amount: 0.39 },
    { nutrient: { id: 1005, number: "205", unitName: "g" }, amount: 3.6 },
    { nutrient: { id: 1008, number: "208", unitName: "kcal" }, amount: 59 },
  ],
  foodPortions: [
    { portionDescription: "1 cup", gramWeight: 245, sequenceNumber: 1, measureUnit: { name: "undetermined" } },
    { portionDescription: "Quantity not specified", gramWeight: 170, sequenceNumber: 2, measureUnit: { name: "undetermined" } },
  ],
};

test("SR Legacy: kcal from 1008, portions labeled from modifier", () => {
  const f = normalizeFood(srChicken)!;
  assert.equal(f.id, "usda:171077");
  near(f.per100g!.kcal, 120);
  near(f.per100g!.protein, 22.5);
  assert.deepEqual(f.portions.map((p) => p.label), ["1 unit (yield from 1 lb ready-to-cook chicken)", "0.5 breast, bone and skin removed"]);
});

test("Foundation: falls back to Atwater kcal (2047) and carbs by summation (1050), never kJ", () => {
  const f = normalizeFood(foundationRice)!;
  near(f.per100g!.kcal, 359);
  near(f.per100g!.carbs, 80.3);
  assert.equal(f.portions[0].label, "1 cup");
  assert.equal(f.portions[0].grams, 185);
});

test("kJ-only food converts to kcal", () => {
  const m = per100gFromNutrients([{ nutrientId: 1062, unitName: "KJ", value: 418.4 }, { nutrientId: 1003, unitName: "G", value: 5 }])!;
  near(m.kcal, 100);
});

test("Branded search hit: per-100g values, serving from label, caps cleaned", () => {
  const f = normalizeFood(brandedSearchHit)!;
  assert.equal(f.name, "Pro Yogurt, Vanilla");
  assert.equal(f.brand, "Oikos");
  assert.equal(f.servingGrams, 170);
  assert.equal(f.servingLabel, "3/4 cup");
  const r = resolveAmount(f, { mode: "serving", qty: 1 });
  assert.ok(r.ok);
  if (r.ok) {
    near(r.macros.kcal, 139.4); // 82 × 1.7
    near(r.macros.protein, 20.06);
    near(r.grams!, 170);
  }
  const h = searchHit(brandedSearchHit)!;
  assert.equal(h.kcal100, 82);
});

test("FNDDS: portionDescription used, 'Quantity not specified' dropped", () => {
  const f = normalizeFood(fnddsDetail)!;
  assert.deepEqual(f.portions, [{ label: "1 cup", grams: 245 }]);
});

test("food with no nutrients is rejected", () => {
  assert.equal(normalizeFood({ fdcId: 1, description: "x", foodNutrients: [] }), null);
});

// ---- calorie math ----

test("grams, ounces and portions all scale from per-100g", () => {
  const f = normalizeFood(srChicken)!;
  const g = resolveAmount(f, { mode: "g", qty: 200 });
  assert.ok(g.ok && Math.abs(g.macros.kcal - 240) < 1e-9 && Math.abs(g.macros.protein - 45) < 1e-9);
  const oz = resolveAmount(f, { mode: "oz", qty: 4 });
  assert.ok(oz.ok);
  if (oz.ok) near(oz.macros.kcal, 136.08, 0.01); // 113.398 g × 1.2
  const p = resolveAmount(f, { mode: "portion", qty: 2, portionLabel: "1 unit (yield from 1 lb ready-to-cook chicken)" });
  assert.ok(p.ok);
  if (p.ok) near(p.macros.kcal, 283.2); // 236 g × 1.2
});

test("label food without grams: servings only; with grams: weighing works", () => {
  const noG = foodFromLabel({ name: "Bar", servingLabel: "1 bar", protein: 20, carbs: 25, fat: 8 }, "custom:a");
  near(noG.perServing!.kcal, 252); // 4/4/9 fallback
  assert.deepEqual(modeOptions(noG).map((o) => o.mode), ["serving"]);
  const r = resolveAmount(noG, { mode: "g", qty: 50 });
  assert.equal(r.ok, false);

  const withG = foodFromLabel({ name: "Oikos", servingLabel: "3/4 cup", servingGrams: 170, kcal: 140, protein: 23, carbs: 9, fat: 2 }, "custom:b");
  const half = resolveAmount(withG, { mode: "g", qty: 85 });
  assert.ok(half.ok);
  if (half.ok) {
    near(half.macros.kcal, 70);
    near(half.macros.protein, 11.5);
  }
  const s = resolveAmount(withG, { mode: "serving", qty: 2 });
  assert.ok(s.ok && s.macros.kcal === 280 && s.grams === 340);
});

test("meal-prep batch splits totals across containers and supports weighed portions", () => {
  const chicken = normalizeFood(srChicken)!;
  const rice = normalizeFood(foundationRice)!;
  const c = resolveAmount(chicken, { mode: "g", qty: 1800 });
  const r = resolveAmount(rice, { mode: "g", qty: 500 });
  assert.ok(c.ok && r.ok);
  if (!c.ok || !r.ok) return;
  const b = buildBatch("Prep", [
    { food: chicken, amount: { mode: "g", qty: 1800 }, grams: 1800, macros: c.macros },
    { food: rice, amount: { mode: "g", qty: 500 }, grams: 500, macros: r.macros },
  ], 5, 3000, "batch:x");
  // total = 2160 + 1795 = 3955 kcal → 791 per container
  near(b.perServing!.kcal, 791);
  near(b.perServing!.protein, (405 + 35.2) / 5);
  assert.equal(b.servingGrams, 600);
  const weighed = resolveAmount(b, { mode: "g", qty: 300 });
  assert.ok(weighed.ok);
  if (weighed.ok) near(weighed.macros.kcal, 395.5);
});

test("auto carbs fill remaining calories", () => {
  const t = resolveTargets({ kcal: 2450, protein: 210, fat: 70, carbs: null });
  near(t.carbs, 245);
});

test("maintenance: 3,000 kcal/day while losing 1 lb/week → ~3,500", () => {
  const today = "2026-12-28";
  const entries = [];
  const weights = [];
  for (let i = 1; i <= 21; i++) {
    const d = addDays(today, -i);
    entries.push({
      id: String(i), date: d, meal: "lunch" as const, createdAt: i,
      food: { id: "q", source: "custom" as const, name: "x", portions: [] },
      amount: { mode: "serving" as const, qty: 1 },
      macros: { kcal: 3000, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0 },
    });
    weights.push({ date: d, lb: 215 + (i * 1) / 7 }); // older = heavier
  }
  const m = estimateMaintenance(entries, weights, today);
  assert.ok(m.ok);
  if (m.ok) {
    near(m.lbPerWeek, -1, 1e-6);
    near(m.tdee, 3500, 1e-6);
  }
  const few = estimateMaintenance(entries.slice(0, 5), weights, today);
  assert.equal(few.ok, false);
});

test("local dates never jump to UTC tomorrow", () => {
  const evening = new Date(2026, 11, 1, 23, 30); // 11:30pm local
  assert.equal(localDateStr(evening), "2026-12-01");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("live-data quirks: negative carbs clamp, RACC renamed, label grams not doubled", () => {
  const f = normalizeFood({
    fdcId: 9, dataType: "Foundation", description: "Chicken, breast, meat and skin, raw",
    foodNutrients: [
      { nutrient: { id: 1003, number: "203", unitName: "g" }, amount: 21.4 },
      { nutrient: { id: 1005, number: "205", unitName: "g" }, amount: -0.4 },
      { nutrient: { id: 2047, number: "957", unitName: "kcal" }, amount: 127 },
    ],
    foodPortions: [{ amount: 1, gramWeight: 114, measureUnit: { name: "RACC" }, modifier: "" }],
  })!;
  assert.equal(f.per100g!.carbs, 0);
  assert.equal(f.portions[0].label, "1 standard serving (RACC)");
  const b = normalizeFood({ ...brandedSearchHit, householdServingFullText: "3/4 cup (170g)" })!;
  const serving = modeOptions(b).find((o) => o.mode === "serving")!;
  assert.equal(serving.label, "3/4 cup (170g)");
});
