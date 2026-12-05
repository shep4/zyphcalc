// Image library: food pictures appear only on foods they depict, the Foods header uses the 02_FOODS set,
// the Log background keeps the built-in bowl while 01_TODAY is empty, and a missing file falls back cleanly.
import { chromium } from "playwright-core";
import fs from "node:fs/promises";

const APP = "http://127.0.0.1:3311/";
const SHOTS = process.env.SHOTS || "/home/claude/e2e/shots/art";
await fs.mkdir(SHOTS, { recursive: true });
const lib = JSON.parse(await fs.readFile(new URL("../../lib/data/art.json", import.meta.url), "utf8"));
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const res = [];
const errs = [];
const check = (n, ok, i = "") => res.push(`${ok ? "PASS" : "FAIL"}  ${n}${i ? "  — " + i : ""}`);
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

const seed = () => {
  const pad = (n) => String(n).padStart(2, "0");
  const dt = new Date();
  const today = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  const z = { fiber: 0, sugar: 0, sodium: 0 };
  const salmon = { id: "custom:salmon", source: "custom", name: "Salmon fillet, baked", per100g: { kcal: 206, protein: 22, carbs: 0, fat: 12, ...z }, portions: [] };
  const quinoa = { id: "custom:quinoa", source: "custom", name: "Quinoa, cooked", per100g: { kcal: 120, protein: 4.4, carbs: 21, fat: 1.9, ...z }, portions: [] };
  const steak = { id: "custom:steak", source: "custom", name: "Beef tenderloin, raw", per100g: { kcal: 143, protein: 22, carbs: 0, fat: 6, ...z }, portions: [] };
  const d = { version: 2, profile: { name: "Zyph", weightUnit: "lb", waterUnit: "oz", onboarded: true, updatedAt: 5 }, entries: [], customFoods: [salmon, quinoa, steak], weights: [], favorites: [{ id: salmon.id, food: salmon, amount: { mode: "g", qty: 150 }, updatedAt: 3 }], water: [], deleted: {}, settings: { kcal: 2450, protein: 210, fat: 70, carbs: null, fiber: 35, water: 100, goalWeight: 200, startWeight: null, updatedAt: 5 } };
  d.entries.push({ id: "e1", date: today, meal: "dinner", food: salmon, amount: { mode: "g", qty: 150 }, grams: 150, macros: { kcal: 309, protein: 33, carbs: 0, fat: 18, ...z }, createdAt: Date.now() - 5000 });
  d.entries.push({ id: "e2", date: today, meal: "dinner", food: steak, amount: { mode: "g", qty: 200 }, grams: 200, macros: { kcal: 286, protein: 44, carbs: 0, fat: 12, ...z }, createdAt: Date.now() - 4000 });
  localStorage.setItem("zyphcalc:v1", JSON.stringify(d));
};

const ctx = await b.newContext(phone);
const p = await ctx.newPage();
p.on("pageerror", (e) => errs.push(String(e)));
const nav = (name) => p.locator("nav").getByRole("button", { name, exact: true }).click();
const loaded = (loc) => loc.evaluate((img) => img.complete && img.naturalWidth > 0);

await p.goto(APP);
await p.evaluate(seed);
await p.reload();
await p.waitForSelector(".hero-ring");

const foods = lib.filter((a) => a.section === "foods");
const todays = lib.filter((a) => a.section === "today");
check("library index lists this batch", foods.some((a) => a.id === "FOODS_0001"), `${todays.length} today, ${foods.length} foods`);

// ---- Log: background ----
const dash = p.locator(".dash-art");
const dashBg = await dash.evaluate((el) => getComputedStyle(el).backgroundImage);
if (todays.length === 0) {
  check("Log keeps the built-in bowl while 01_TODAY is empty", /\/art\/bowl\.webp/.test(dashBg) && !(await dash.getAttribute("class")).includes("lib"), dashBg);
} else {
  await p.waitForFunction(() => /\/art\/lib\//.test(getComputedStyle(document.querySelector(".dash-art")).backgroundImage));
  const bg = await dash.evaluate((el) => getComputedStyle(el).backgroundImage);
  check("Log shows a 01_TODAY picture", todays.some((a) => bg.includes(a.image)), bg);
  await p.reload();
  await p.waitForFunction(() => /\/art\/lib\//.test(getComputedStyle(document.querySelector(".dash-art")).backgroundImage));
  check("the same picture after a reload", (await dash.evaluate((el) => getComputedStyle(el).backgroundImage)) === bg);
}
await p.screenshot({ path: `${SHOTS}/log.png` });

// ---- Foods tab ----
await nav("Foods");
await p.waitForSelector(".food-search");
// the header takes turns: each 02_FOODS picture gets a day, then the built-in strawberries get one
const headerOn = async (page) => {
  const iso = await page.evaluate(() => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()]; });
  const turn = Math.round(Date.UTC(iso[0], iso[1] - 1, iso[2]) / 86400000) % (foods.length + 1);
  const want = turn === foods.length ? "/art/berries.webp" : [...foods].sort((x, y) => x.id.localeCompare(y.id))[turn].image;
  await page.waitForFunction((w) => getComputedStyle(document.querySelector(".page-art.foods")).backgroundImage.includes(w), want);
  return want;
};
const headToday = await headerOn(p);
check("Foods header shows today's picture in the rotation", true, headToday);
const row = (name) => p.locator(".food-row", { hasText: name }).first();
await row("Salmon fillet").locator(".food-thumb img").waitFor();
await p.waitForFunction(() => [...document.querySelectorAll(".food-thumb img")].every((i) => i.complete && i.naturalWidth > 0));
check("salmon shows the salmon picture", (await row("Salmon fillet").locator(".food-thumb img").getAttribute("src")) === "/art/lib/FOODS_0001-t.webp" && (await loaded(row("Salmon fillet").locator(".food-thumb img"))));
check("the picture has a description for screen readers", /salmon/i.test(await row("Salmon fillet").locator(".food-thumb img").getAttribute("alt")));
check("plain quinoa does not get the salmon bowl", (await row("Quinoa, cooked").locator(".food-thumb").count()) === 0 && (await row("Quinoa, cooked").locator(".icon-tile").count()) === 1);
check("beef keeps its icon", (await row("Beef tenderloin").locator(".food-thumb").count()) === 0 && (await row("Beef tenderloin").locator(".icon-tile").count()) === 1);
const thumbBox = await row("Salmon fillet").locator(".food-thumb").boundingBox();
const iconBox = await row("Quinoa, cooked").locator(".icon-tile").boundingBox();
check("pictures and icons line up", Math.abs(thumbBox.x - iconBox.x) < 1.5 && thumbBox.width === thumbBox.height, `thumb ${thumbBox.width}px, icon ${iconBox.width}px`);
check("no sideways scroll", await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
await p.screenshot({ path: `${SHOTS}/foods.png` });
await p.screenshot({ path: `${SHOTS}/foods-full.png`, fullPage: true });

// ---- search results ----
await nav("Log");
await p.locator(".card", { hasText: "Lunch" }).getByRole("button", { name: "Add food" }).click();
await p.getByPlaceholder(/Search foods/).fill("salmon");
await p.waitForSelector("text=Fish, salmon, Atlantic");
const hit = (name) => p.locator(".food-row", { hasText: name }).locator("visible=true").first();
check("search: the salmon result has the picture", (await hit("Fish, salmon").locator(".food-thumb img").count()) === 1);
check("search: chicken has none", (await hit("Chicken, broilers").locator(".food-thumb").count()) === 0);
await p.waitForTimeout(400);
await p.screenshot({ path: `${SHOTS}/search.png` });
await hit("Fish, salmon").click();
await p.waitForSelector("text=Add to Lunch");
check("picking a pictured result still opens the amount screen", true);
await p.keyboard.press("Escape");

// ---- a picture that fails to load falls back to the icon ----
const ctx2 = await b.newContext({ ...phone, serviceWorkers: "block" }); // so the blocked requests are not answered by the offline cache
const q = await ctx2.newPage();
q.on("pageerror", (e) => errs.push(String(e)));
await q.route("**/art/lib/**", (r) => r.abort());
await q.goto(APP);
await q.evaluate(seed);
await q.reload();
await q.waitForSelector(".hero-ring");
await q.locator("nav").getByRole("button", { name: "Foods", exact: true }).click();
await q.waitForSelector(".food-search");
const qrow = q.locator(".food-row", { hasText: "Salmon fillet" }).first();
await q.waitForFunction(() => !document.querySelector(".food-thumb"));
check("missing picture: the row falls back to its icon", (await qrow.locator(".icon-tile").count()) === 1);
check("missing picture: the Foods header keeps the built-in art", /\/art\/berries\.webp/.test(await q.locator(".page-art.foods").evaluate((el) => getComputedStyle(el).backgroundImage)));
await q.locator("nav").getByRole("button", { name: "Log", exact: true }).click();
check("missing picture: the Log background keeps the built-in bowl", /\/art\/bowl\.webp/.test(await q.locator(".dash-art").evaluate((el) => getComputedStyle(el).backgroundImage)));

// ---- the next day shows the other header picture ----
const ctx4 = await b.newContext(phone);
const n = await ctx4.newPage();
await n.clock.install({ time: new Date(Date.now() + 86400000) });
await n.goto(APP);
await n.evaluate(seed);
await n.reload();
await n.waitForSelector(".hero-ring");
await n.locator("nav").getByRole("button", { name: "Foods", exact: true }).click();
await n.waitForSelector(".food-search");
const headTomorrow = await headerOn(n);
check("tomorrow the header switches to the other picture", headTomorrow !== headToday, `${headToday} → ${headTomorrow}`);
await n.waitForTimeout(700);
await n.screenshot({ path: `${SHOTS}/foods-next-day.png` });

// ---- desktop ----
const ctx3 = await b.newContext({ viewport: { width: 1280, height: 860 } });
const d = await ctx3.newPage();
await d.goto(APP);
await d.evaluate(seed);
await d.reload();
await d.waitForSelector(".hero-ring");
await d.locator("nav").getByRole("button", { name: "Foods", exact: true }).click();
await headerOn(d);
await d.waitForTimeout(700);
await d.screenshot({ path: `${SHOTS}/foods-desktop.png` });

check("no page errors", errs.length === 0, errs.join(" | "));
console.log(res.join("\n"));
console.log(`\n${res.filter((r) => r.startsWith("PASS")).length}/${res.length} passed`);
await b.close();
process.exit(res.some((r) => r.startsWith("FAIL")) ? 1 : 0);
