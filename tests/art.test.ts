import test from "node:test";
import assert from "node:assert/strict";
import { foodArtFor, foodsHeaderFor, todayArtFor, type ArtItem } from "../lib/core/art.ts";

const F = (id: string, tags: string): ArtItem => ({ id, section: "foods", alt: id, tags: tags.split(";"), w: 100, h: 100, focus: [50, 50], thumb: `/t/${id}`, image: `/m/${id}` });
const T = (id: string, group?: string): ArtItem => ({ id, section: "today", alt: id, tags: [], w: 100, h: 100, focus: [50, 50], image: `/m/${id}`, group });
const bowl = F("FOODS_0001", "salmon;quinoa;broccoli;avocado;tomato;meal-bowl");

test("food pictures: shown for the main subject, or for two or more tags", () => {
  assert.equal(foodArtFor("Fish, salmon, Atlantic, farmed, raw", [bowl])?.id, "FOODS_0001");
  assert.equal(foodArtFor("Salmon quinoa bowl", [bowl])?.id, "FOODS_0001");
  assert.equal(foodArtFor("Quinoa and broccoli salad", [bowl])?.id, "FOODS_0001"); // two tags
  assert.equal(foodArtFor("Avocados, raw", [bowl]), null); // one secondary tag is not enough
  assert.equal(foodArtFor("Quinoa, cooked", [bowl]), null);
  assert.equal(foodArtFor("Beef, tenderloin steak, raw", [bowl]), null);
  assert.equal(foodArtFor("Chicken, breast, raw", [bowl]), null);
  assert.equal(foodArtFor("", [bowl]), null);
});

test("food pictures: plurals match, the closest picture wins, today pictures are never used for foods", () => {
  const tomato = F("FOODS_0002", "tomato;cherry-tomato");
  assert.equal(foodArtFor("Tomatoes, red, ripe, raw", [bowl, tomato])?.id, "FOODS_0002");
  assert.equal(foodArtFor("Salmon with tomatoes", [bowl, tomato])?.id, "FOODS_0001");
  assert.equal(foodArtFor("Salmon", [T("TODAY_0001")]), null);
  // a multi-word tag needs all of its words
  assert.equal(foodArtFor("Cherry pie", [tomato]), null);
});

test("today background: none without pictures, stable per day, walks the library", () => {
  assert.equal(todayArtFor("2026-12-05", [bowl]), null); // a foods picture is not a background
  const lib = [T("TODAY_0003"), T("TODAY_0001"), T("TODAY_0002")];
  const a = todayArtFor("2026-12-05", lib)!;
  assert.equal(todayArtFor("2026-12-05", lib)!.id, a.id);
  const week = ["2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"].map((d) => todayArtFor(d, lib)!.id);
  for (let i = 1; i < week.length; i++) assert.notEqual(week[i], week[i - 1]);
  assert.equal(new Set(week).size, 3);
  assert.equal(todayArtFor("2026-12-05", [T("ONLY")])!.id, "ONLY");
});

test("today background: never yesterday's picture or its group, even after the library grows", () => {
  const lib = [T("A", "bowls"), T("B", "bowls"), T("C", "grill"), T("D", "fruit")];
  for (const y of ["A", "B", "C", "D"]) {
    for (const d of ["2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08"]) {
      const pick = todayArtFor(d, lib, y)!;
      assert.notEqual(pick.id, y);
      const yg = lib.find((i) => i.id === y)!.group;
      assert.notEqual(pick.group, yg);
    }
  }
  // yesterday's picture was removed from the library: still returns something
  assert.ok(todayArtFor("2026-12-05", lib, "GONE"));
  // nothing shown yesterday (first run)
  assert.ok(todayArtFor("2026-12-05", lib, null));
});

test("foods header: strawberries and library pictures take turns, one per day", () => {
  const days = ["2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"];
  const one = days.map((d) => foodsHeaderFor(d, [bowl])?.id ?? "berries");
  for (let i = 1; i < one.length; i++) assert.notEqual(one[i], one[i - 1]); // strict alternation with one picture
  assert.equal(foodsHeaderFor("2026-12-05", [bowl])?.id ?? "berries", one[0]); // stable within a day
  const three = days.map((d) => foodsHeaderFor(d, [bowl, F("FOODS_0002", "tomato"), T("TODAY_0001")])?.id ?? "berries");
  assert.deepEqual(new Set(three), new Set(["FOODS_0001", "FOODS_0002", "berries"])); // today pictures never used
  for (let i = 1; i < three.length; i++) assert.notEqual(three[i], three[i - 1]);
  assert.equal(foodsHeaderFor("2026-12-05", []), null); // empty library: always strawberries
});
