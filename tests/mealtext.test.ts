import test from "node:test";
import assert from "node:assert/strict";
import { detectSplit, parseMealText } from "../lib/core/mealtext.ts";

test("dictated meal: weights in grams, one food per clause", () => {
  const r = parseMealText("Hey, I got 498 grams of beef tenderloin, 200 grams of jasmine rice, 100 grams of frozen vegetables");
  assert.deepEqual(r.items.map((i) => [i.name, i.grams, i.source]), [
    ["Beef tenderloin", 498, "stated"],
    ["Jasmine rice", 200, "stated"],
    ["Frozen vegetables", 100, "stated"],
  ]);
  assert.equal(r.split, 1);
});

test("units: oz, lb, kg, compact and trailing forms, decimals", () => {
  const r = parseMealText("8 oz chicken breast and 1.5 lb ground beef, 0.25 kg potatoes; 150g greek yogurt\nsalmon 6.5 ounces");
  const g = Object.fromEntries(r.items.map((i) => [i.name, i.grams]));
  assert.equal(g["Chicken breast"], 226.8);
  assert.equal(g["Ground beef"], 680.4);
  assert.equal(g["Potatoes"], 250);
  assert.equal(g["Greek yogurt"], 150);
  assert.equal(g["Salmon"], 184.3);
});

test("a food without a weight is kept and marked missing, never guessed", () => {
  const r = parseMealText("200 g rice, a banana");
  assert.deepEqual(r.items.map((i) => [i.name, i.grams, i.source]), [["Rice", 200, "stated"], ["Banana", null, "missing"]]);
});

test("'chicken and rice' stays one food; 'and' before a number separates", () => {
  assert.deepEqual(parseMealText("300 g chicken and rice").items.map((i) => i.name), ["Chicken and rice"]);
  assert.deepEqual(parseMealText("300 g chicken and 200 g rice").items.map((i) => i.name), ["Chicken", "Rice"]);
});

test("splitting: the share is detected and the sentence does not become a food", () => {
  const r = parseMealText("498 grams of beef tenderloin. But we're going to divide that by 2 because I'm having it with my girlfriend");
  assert.equal(r.split, 2);
  assert.deepEqual(r.items.map((i) => [i.name, i.grams]), [["Beef tenderloin", 498]]);
  assert.equal(detectSplit("split with my girlfriend"), 2);
  assert.equal(detectSplit("split 3 ways"), 3);
  assert.equal(detectSplit("I'm only having half of it"), 2);
  assert.equal(detectSplit("dinner for two people"), 2);
  assert.equal(detectSplit("200 g rice"), 1);
});

test("raw / cooked words are picked up", () => {
  const r = parseMealText("250 g raw chicken thigh, 180 g cooked white rice");
  assert.deepEqual(r.items.map((i) => i.prep), ["raw", "cooked"]);
});
