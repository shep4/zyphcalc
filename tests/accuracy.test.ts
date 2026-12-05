import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeFood, searchHit } from "../lib/core/fdc.ts";
import { defaultAmount, densityFor, describeAmount, energyCheck, foodBasis, foodFromLabel, modeOptions, resolveAmount, ML_PER_FLOZ } from "../lib/core/nutrition.ts";
import { prepState } from "../lib/core/insights.ts";
import type { Food } from "../lib/core/types.ts";

const near = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);
const n = (id: number, value: number, unit = "G") => ({ nutrientId: id, unitName: unit, value });

// shaped like live FDC data (verified against the API on 2026-12-04)
const oliveOil = normalizeFood({
  fdcId: 2151571, dataType: "Branded", description: "EXTRA VIRGIN OLIVE OIL, EXTRA VIRGIN",
  servingSize: 15, servingSizeUnit: "ml", householdServingFullText: "1 Tbsp",
  foodNutrients: [n(1008, 800, "KCAL"), n(1004, 93.33), n(1003, 0), n(1005, 0)],
  labelNutrients: { calories: { value: 120 }, fat: { value: 14 }, protein: { value: 0 }, carbohydrates: { value: 0 } },
})!;
const milk = normalizeFood({
  fdcId: 2102008, dataType: "Branded", description: "WHOLE MILK",
  servingSize: 240, servingSizeUnit: "MLT", householdServingFullText: "1 cup",
  foodNutrients: [n(1008, 62, "KCAL"), n(1003, 3.33), n(1004, 3.33), n(1005, 5)],
})!;
const yogurt = normalizeFood({
  fdcId: 2769968, dataType: "Branded", description: "Oikos Pro Plain Yogurt",
  servingSize: 170, servingSizeUnit: "GRM", householdServingFullText: "3/4 cup (170g)",
  foodNutrients: [n(1008, 94, "KCAL"), n(1003, 14.71), n(1005, 3.53), n(1004, 2.06), n(1093, 35, "MG")],
  labelNutrients: { calories: { value: 160 }, protein: { value: 25 }, carbohydrates: { value: 6 }, fat: { value: 3.5 }, sodium: { value: 59.5 }, sugars: { value: 4 }, fiber: { value: 0 } },
})!;

test("volume-labelled foods are recognised as per-ml, not per-gram", () => {
  assert.equal(oliveOil.basis, "ml");
  assert.equal(milk.basis, "ml");
  assert.equal(yogurt.basis, undefined);
  assert.equal(foodBasis(yogurt), "g");
  assert.equal(searchHit({ fdcId: 1, dataType: "Branded", description: "MILK", servingSize: 240, servingSizeUnit: "ml", foodNutrients: [n(1008, 62, "KCAL")] })!.per, "ml");
});

test("volume foods: serving, ml and fl oz are exact", () => {
  const tbsp = resolveAmount(oliveOil, { mode: "serving", qty: 1 });
  assert.ok(tbsp.ok && tbsp.macros.kcal === 120 && tbsp.macros.fat === 14 && tbsp.ml === 15 && !tbsp.estimated);
  const ml = resolveAmount(oliveOil, { mode: "ml", qty: 7.5 });
  assert.ok(ml.ok && !ml.estimated);
  if (ml.ok) near(ml.macros.kcal, 60);
  const cup = resolveAmount(milk, { mode: "floz", qty: 8 });
  assert.ok(cup.ok && !cup.estimated);
  if (cup.ok) {
    near(cup.ml!, 8 * ML_PER_FLOZ);
    near(cup.macros.kcal, (8 * ML_PER_FLOZ * 62) / 100);
  }
});

test("grams of a volume food are never treated as ml — density is applied and flagged", () => {
  // 14 g of olive oil ≈ 15.2 ml ≈ 122 kcal (NOT 14 ml = 112 kcal)
  const g = resolveAmount(oliveOil, { mode: "g", qty: 14 });
  assert.ok(g.ok);
  if (g.ok) {
    near(g.ml!, 14 / 0.92);
    near(g.macros.kcal, (14 / 0.92) * 8);
    assert.equal(g.grams, 14);
    assert.match(g.estimated!, /0\.92 g\/ml/);
  }
  // 250 g of milk ≈ 242.7 ml
  const m = resolveAmount(milk, { mode: "g", qty: 250 });
  assert.ok(m.ok && /1\.03 g\/ml/.test(m.estimated!));
  if (m.ok) near(m.macros.kcal, (250 / 1.03) * 0.62);
  // unknown density is still flagged, and says what it assumed
  const mystery: Food = { id: "custom:x", source: "custom", name: "Zblorg elixir", basis: "ml", per100g: { kcal: 50, protein: 0, carbs: 12, fat: 0, fiber: 0, sugar: 0, sodium: 0 }, portions: [] };
  const u = resolveAmount(mystery, { mode: "g", qty: 100 });
  assert.ok(u.ok && /Rough estimate/.test(u.estimated!) && /1 g = 1 ml/.test(u.estimated!));
  assert.equal(describeAmount(mystery, { mode: "g", qty: 100 }), "≈ 100 g");
});

test("unit choices: volume foods offer serving/ml/fl oz first and mark grams as an estimate", () => {
  const o = modeOptions(oliveOil);
  assert.deepEqual(o.map((x) => x.mode), ["serving", "ml", "floz", "g"]);
  assert.equal(o[0].label, "1 Tbsp (15 ml)");
  assert.equal(o[3].estimated, true);
  assert.deepEqual(defaultAmount(oliveOil), { mode: "serving", qty: 1 });
  // weight foods can't be logged in ml (no silent conversion that way either)
  assert.equal(resolveAmount(yogurt, { mode: "ml", qty: 100 }).ok, false);
  assert.deepEqual(modeOptions(yogurt).map((x) => x.mode), ["g", "oz", "serving"]);
});

test("legacy saved volume foods (before `basis`) are inferred from their serving label", () => {
  const legacy: Food = { id: "usda:1", source: "usda", dataType: "Branded", name: "Whole Milk", servingLabel: "1 cup (240 ml)", servingGrams: 240, per100g: { kcal: 62, protein: 3.3, carbs: 5, fat: 3.3, fiber: 0, sugar: 5, sodium: 40 }, portions: [] };
  assert.equal(foodBasis(legacy), "ml");
  const r = resolveAmount(legacy, { mode: "g", qty: 103 });
  assert.ok(r.ok && r.estimated);
  if (r.ok) near(r.macros.kcal, 62);
});

test("branded foods: one serving equals the package label; grams agree with it", () => {
  const s = resolveAmount(yogurt, { mode: "serving", qty: 1 });
  assert.ok(s.ok && s.macros.kcal === 160 && s.macros.protein === 25 && s.macros.carbs === 6 && s.macros.fat === 3.5 && s.grams === 170);
  const g = resolveAmount(yogurt, { mode: "g", qty: 170 });
  assert.ok(g.ok);
  if (g.ok) {
    near(g.macros.kcal, 160);
    near(g.macros.protein, 25);
  }
  const part = resolveAmount(yogurt, { mode: "g", qty: 136.5 });
  if (part.ok) near(part.macros.kcal, (160 * 136.5) / 170);
  // no label panel → falls back to FDC per-100 values
  const s2 = resolveAmount(milk, { mode: "serving", qty: 1 });
  if (s2.ok) near(s2.macros.kcal, 148.8);
});

test("custom label food by volume (1 tbsp = 15 ml)", () => {
  const f = foodFromLabel({ name: "Avocado oil", servingLabel: "1 tbsp", servingGrams: 15, servingUnit: "ml", kcal: 120, protein: 0, carbs: 0, fat: 14 }, "custom:oil");
  assert.equal(f.basis, "ml");
  const tsp = resolveAmount(f, { mode: "ml", qty: 5 });
  if (tsp.ok) near(tsp.macros.kcal, 40);
  const g = resolveAmount(f, { mode: "g", qty: 9.2 });
  assert.ok(g.ok && g.estimated);
  if (g.ok) near(g.macros.kcal, 80); // 9.2 g ÷ 0.92 = 10 ml
});

test("density lookup is food-specific", () => {
  assert.equal(densityFor("Extra Virgin Olive Oil").gPerMl, 0.92);
  assert.equal(densityFor("Honey, raw").gPerMl, 1.42);
  assert.equal(densityFor("Coconut milk beverage").gPerMl, 1.03);
  assert.equal(densityFor("Soy sauce, less sodium").gPerMl, 1.18);
  assert.equal(densityFor("Mystery").known, false);
});

test("stated calories vs calories from macros", () => {
  // beer: alcohol calories aren't in the macros
  const beer = energyCheck({ kcal: 153, protein: 1.6, carbs: 12.6, fat: 0, fiber: 0, sugar: 0, sodium: 14 });
  assert.equal(beer.notable, true);
  near(beer.fromMacros, 56.8);
  const chicken = energyCheck({ kcal: 106, protein: 22.5, carbs: 0, fat: 1.9, fiber: 0, sugar: 0, sodium: 66 });
  assert.equal(chicken.notable, false);
});

test("rounding: totals come from full-precision values, not rounded pieces", () => {
  const f: Food = { id: "usda:r", source: "usda", name: "x", per100g: { kcal: 33.3333, protein: 3.3333, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0 }, portions: [] };
  let total = 0;
  for (let i = 0; i < 3; i++) {
    const r = resolveAmount(f, { mode: "g", qty: 33.4 });
    if (r.ok) total += r.macros.kcal;
  }
  near(total, 33.3333 * 0.334 * 3, 1e-9);
  assert.equal(Math.round(total), 33); // each piece rounds to 11 → 33 either way, but from the exact sum
  const tiny = resolveAmount(f, { mode: "g", qty: 0.5 });
  if (tiny.ok) near(tiny.macros.kcal, 0.1666665);
});

test("raw / cooked wording", () => {
  assert.equal(prepState("Macaroni, dry, unprepared"), "raw");
  assert.equal(prepState("Peanuts, dry roasted, salted"), "cooked");
  assert.equal(prepState("Rice, white, long-grain, regular, raw, unenriched"), "raw");
  assert.equal(prepState("Beef, ground, 90% lean, patty, pan-fried"), "cooked");
  assert.equal(prepState("Mustard, prepared, yellow"), null);
  assert.equal(prepState("Bananas, raw"), "raw");
});

// ---------- search ranking (names and order as returned by the live USDA API on Dec 4, 2026) ----------
import { rankHits, type SearchHit } from "../lib/core/fdc.ts";

const H = (name: string, dataType = "Survey (FNDDS)"): SearchHit => ({ fdcId: Math.abs(name.split("").reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)), name, dataType, kcal100: 100, protein100: 1, carbs100: 1, fat100: 1, per: "g" });
const top = (q: string, list: SearchHit[], n = 1) => rankHits(q, list).slice(0, n).map((h) => h.name);

test("ranking: the plain food leads, not a derived product", () => {
  assert.deepEqual(top("oats", [H("Oat milk"), H("Oats, puffed", "Foundation"), H("Oats, raw"), H("Oil, oat", "SR Legacy"), H("Cereal, oat bunches")]), ["Oats, raw"]);
  const potato = top("potato", [H("Potato patty"), H("Soup, potato"), H("Potato pancake"), H("Stewed potatoes"), H("Potato, NFS"), H("Bread, potato", "SR Legacy"), H("Flour, potato", "Foundation")]);
  assert.deepEqual(potato, ["Potato, NFS"]);
  const almond = top("almonds", [H("Almond butter"), H("Almond chicken"), H("Almond oil"), H("Almond paste"), H("Almonds, flavored"), H("Almonds, NFS"), H("Almonds, unroasted")], 3);
  assert.ok(almond.every((n) => n.startsWith("Almonds,")), almond.join(" | "));
});

test("ranking: multi-word queries and USDA's inverted names", () => {
  const sweet = top(
    "sweet potato raw",
    [H("Sweet potato leaves, raw", "SR Legacy"), H("Sweet potatoes, orange flesh, without skin, raw", "Foundation"), H("Cherries, sweet, raw", "SR Legacy"), H("Onions, sweet, raw", "SR Legacy"), H("Potatoes, raw, skin", "SR Legacy"), H("Sweet potato tots"), H("Sweet potato, raw, unprepared (Includes foods for USDA's Food Distribution Program)", "SR Legacy")],
    2,
  );
  assert.ok(!sweet.includes("Sweet potato leaves, raw") && sweet.every((n) => /^Sweet potato/.test(n)), sweet.join(" | "));
  const thigh = top("chicken thigh", [H("Chicken thigh, rotisserie, skin eaten"), H("Chicken thigh, sauteed, skin eaten"), H("Chicken, skin (drumsticks and thighs), raw", "SR Legacy"), H("Chicken, thigh, boneless, skinless, raw", "Foundation"), H("Chicken, thighs, frozen, breaded, reheated", "SR Legacy")]);
  assert.deepEqual(thigh, ["Chicken, thigh, boneless, skinless, raw"]); // nothing typed about cooking → the raw, lab-analysed entry
  // a typed preparation is respected: "cooked" must not be pushed below a raw entry
  const rice = top("white rice cooked", [H("Rice, white, cooked, glutinous"), H("Rice, white, raw", "SR Legacy"), H("Rice noodles, cooked")]);
  assert.deepEqual(rice, ["Rice, white, cooked, glutinous"]);
});

test("ranking: never drops or duplicates results, and keeps USDA's order on ties", () => {
  const list = [H("Banana, raw"), H("Banana, ripe"), H("Banana chips"), H("Bread, banana")];
  const out = rankHits("banana", list);
  assert.equal(out.length, list.length);
  assert.equal(new Set(out.map((h) => h.fdcId)).size, list.length);
  assert.deepEqual(rankHits("", list), list);
  assert.deepEqual(rankHits("zzz", [H("A"), H("B")]).map((h) => h.name), ["A", "B"]);
});

// ---------- serving text from manufacturers ----------
import { cleanServingText } from "../lib/core/fdc.ts";

test("serving text: USDA unit codes and capitals are made readable, wording is kept", () => {
  assert.equal(cleanServingText("4 ONZ"), "4 oz");
  assert.equal(cleanServingText("25 GRM"), "25 g");
  assert.equal(cleanServingText("2 TORTILLAS"), "2 tortillas");
  assert.equal(cleanServingText("1 TBSP"), "1 tbsp");
  assert.equal(cleanServingText("8 FL OZ"), "8 fl oz");
  assert.equal(cleanServingText("240 MLT"), "240 ml");
  assert.equal(cleanServingText("3/4 cup"), "3/4 cup"); // already fine
  assert.equal(cleanServingText("1 Tbsp"), "1 Tbsp");
  assert.equal(cleanServingText("7 Tortilla"), "7 Tortilla");
  assert.equal(cleanServingText("  "), "");
});
