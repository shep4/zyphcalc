// 2.1 checks: volume foods, one-tap logging, repeat meals, offline, update banner, backup round trip.
import { chromium } from "playwright-core";
import fs from "node:fs/promises";

const URL = "http://127.0.0.1:3311/";
const SHOTS = process.env.SHOTS || "/home/claude/e2e/shots/v3";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const res = [];
const errs = [];
const check = (n, ok, i = "") => res.push(`${ok ? "PASS" : "FAIL"}  ${n}${i ? "  — " + i : ""}`);
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true };
const ctx = await b.newContext(phone);
const p = await ctx.newPage();
p.on("pageerror", (e) => errs.push(String(e)));
const nav = (name) => p.locator("nav").getByRole("button", { name, exact: true }).click();
const mealCard = (name) => p.locator(".card", { has: p.locator("h3", { hasText: name }) });
const flat = async (loc) => (await loc.innerText()).replace(/\s+/g, " ");

await p.goto(URL);
await p.getByRole("button", { name: /Set up a new profile/ }).click();
await p.getByPlaceholder("Name").fill("Zyph");
await p.getByRole("button", { name: /Next/ }).click();
await p.getByRole("button", { name: /Start logging/ }).click();
await p.waitForSelector(".hero-ring");

// ---- volume-labelled food (olive oil, 1 Tbsp = 15 ml, 120 kcal) ----
await p.locator(".card", { hasText: "Dinner" }).getByRole("button", { name: "Add food" }).click();
await p.getByPlaceholder(/Search foods/).fill("olive oil");
await p.waitForSelector("text=Extra Virgin Olive Oil");
check("search shows kcal per 100 ml for volume foods", /800\s*kcal \/ 100 ml/.test(await flat(p.locator(".food-row", { hasText: "Olive Oil" }).first())));
await p.locator(".food-row", { hasText: "Olive Oil" }).first().click();
await p.waitForSelector("text=How much?");
let card = await flat(p.locator(".sheet .subcard").first());
check("1 Tbsp of oil = 120 kcal, 14 g fat (matches label), shown as 15 ml", card.startsWith("120 kcal") && card.includes("14 fat g") && card.includes("15 ml"), card);
check("volume food is marked 'by volume' and offers ml / fl oz", (await p.locator(".sheet .tag", { hasText: "by volume" }).count()) === 1 && (await flat(p.locator(".unit-chips"))).includes("ml") && (await flat(p.locator(".unit-chips"))).includes("fl oz"));
await p.locator(".unit-chips").getByRole("radio", { name: "≈ g" }).click();
await p.getByLabel("Amount").fill("14");
card = await flat(p.locator(".sheet .subcard").first());
check("14 g of oil is NOT treated as 14 ml: ≈122 kcal via 0.92 g/ml", card.startsWith("122 kcal"), card);
check("estimate is spelled out to the user", /Estimate: label is per ml; grams converted at ~0\.92 g\/ml/.test(await flat(p.locator(".sheet .note.est"))));
await p.screenshot({ path: `${SHOTS}/p1-volume-estimate.png` });
await p.getByRole("button", { name: "Add to Dinner" }).click();
check("logged entry is flagged as an estimate", /≈ 14 g · 15 ml · estimate/.test(await flat(p.locator(".entry", { hasText: "Olive Oil" }))));
// exact path
await p.locator(".entry", { hasText: "Olive Oil" }).click();
await p.locator(".unit-chips").getByRole("radio", { name: "ml", exact: true }).click();
await p.getByLabel("Amount").fill("7.5");
await p.getByRole("button", { name: "Save" }).click();
const e2 = await flat(p.locator(".entry", { hasText: "Olive Oil" }));
check("7.5 ml logs exactly 60 kcal with no estimate flag", e2.includes("7.5 ml") && /\b60\b/.test(e2) && !e2.includes("estimate"), e2);

// ---- custom label food by volume ----
await p.locator(".card", { hasText: "Dinner" }).getByRole("button", { name: "Add food" }).click();
await p.getByRole("button", { name: "Custom", exact: true }).click();
await p.getByPlaceholder("Oikos Pro yogurt").fill("Avocado oil");
await p.getByRole("button", { name: "millilitres" }).click();
await p.getByPlaceholder("15", { exact: true }).fill("15");
await p.getByPlaceholder("1 tbsp").fill("1 tbsp");
const g4 = p.locator(".grid4 input");
await g4.nth(0).fill("120"); await g4.nth(3).fill("14");
await p.getByRole("button", { name: "Next: enter amount eaten" }).click();
await p.getByLabel("Amount").fill("5");
card = await flat(p.locator(".sheet .subcard").first());
check("custom volume food: 5 ml of a 15 ml / 120 kcal serving = 40 kcal", card.startsWith("40 kcal") && card.includes("5 ml"), card);
await p.getByRole("button", { name: "Add to Dinner" }).click();

// ---- chicken, then: your foods first + one-tap add ----
await p.locator(".card", { hasText: "Lunch" }).getByRole("button", { name: "Add food" }).click();
await p.getByPlaceholder(/Search foods/).fill("chicken");
await p.getByText("Chicken, broilers or fryers").first().click();
await p.getByLabel("Amount").fill("160");
await p.getByRole("button", { name: "Add to Lunch" }).click();

await p.locator(".card", { hasText: "Snacks" }).getByRole("button", { name: "Add food" }).click();
check("add sheet opens on your recent foods with one-tap +", (await p.locator(".sheet .food-row .plus-btn").count()) >= 2);
await p.getByPlaceholder(/Search foods/).fill("chick");
await p.waitForSelector("text=Your foods");
const mineRow = p.locator(".sheet .food-row", { has: p.locator(".plus-btn") }).first();
check("typing shows your own matching food above USDA results", (await flat(mineRow)).includes("160 g"));
await mineRow.locator(".plus-btn").click();
await p.waitForTimeout(250);
check("one tap logs it and keeps the sheet open", (await p.locator(".sheet").count()) === 1);
// raw / cooked filter
await p.getByRole("button", { name: "Cooked", exact: true }).click();
check("cooked filter hides raw-only results", (await p.locator(".sheet .food-row", { hasText: "broilers or fryers" }).filter({ hasNot: p.locator(".plus-btn") }).count()) === 0);
await p.screenshot({ path: `${SHOTS}/p2-search.png` });
await p.getByRole("button", { name: "Close" }).click();
check("snack was logged by one tap", (await flat(mealCard("Snacks"))).includes("160 g"));

// ---- repeat a past meal ----
await p.evaluate(() => {
  const d = JSON.parse(localStorage.getItem("zyphcalc:v1"));
  const today = d.entries.find((e) => e.meal === "lunch");
  const dt = new Date(); dt.setDate(dt.getDate() - 3);
  const ds = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  d.entries.push({ ...today, id: "past1", date: ds, meal: "breakfast", createdAt: 5 }, { ...today, id: "past2", date: ds, meal: "breakfast", createdAt: 6, amount: { mode: "g", qty: 50 }, grams: 50, macros: { ...today.macros, kcal: 60 } });
  localStorage.setItem("zyphcalc:v1", JSON.stringify(d));
});
await p.reload();
await p.waitForSelector(".hero-ring");
await p.locator(".card", { hasText: "Breakfast" }).getByRole("button", { name: /Repeat a meal/ }).click();
await p.locator(".sheet .food-row").locator("visible=true").first().click();
check("repeat a meal copies all its items into today", (await mealCard("Breakfast").locator(".entry").count()) === 2);
await p.screenshot({ path: `${SHOTS}/p3-log.png`, fullPage: true });

// ---- offline ----
const swReady = await p.evaluate(async () => {
  if (!("serviceWorker" in navigator)) return "unsupported";
  const reg = await navigator.serviceWorker.ready;
  for (let i = 0; i < 40 && !(await caches.match("/")); i++) await new Promise((r) => setTimeout(r, 250));
  await new Promise((r) => setTimeout(r, 1500));
  return reg.active ? "active" : "none";
});
check("service worker installed", swReady === "active", swReady);
const before = await p.locator(".entry").count();
await ctx.setOffline(true);
await p.reload();
let offlineLoaded = true;
try { await p.waitForSelector(".hero-ring", { timeout: 10000 }); } catch { offlineLoaded = false; }
check("app opens with no connection", offlineLoaded);
if (offlineLoaded) {
  check("offline: entries are all still there", (await p.locator(".entry").count()) === before, `${before}`);
  check("offline notice shown", (await p.locator("text=Offline — logging still works").count()) === 1);
  await p.locator(".qa", { hasText: "Chicken" }).first().click();
  await p.waitForTimeout(300);
  check("offline: can still log from quick add", (await p.locator(".entry").count()) === before + 1);
  await p.locator(".card", { hasText: "Lunch" }).getByRole("button", { name: "Add food" }).click();
  await p.getByPlaceholder(/Search foods/).fill("rice");
  await p.waitForTimeout(900);
  check("offline: search explains itself instead of failing silently", /offline/i.test(await flat(p.locator(".sheet-body"))));
  await p.getByRole("button", { name: "Close" }).click();
}
await ctx.setOffline(false);
await p.reload();
await p.waitForSelector(".hero-ring");
check("back online: offline entry persisted", (await p.locator(".entry").count()) === before + 1);

// ---- backup round trip: export → delete everything → import ----
await nav("Targets");
const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: /Backup \(JSON\)/ }).click()]);
const file = "/tmp/zyph-backup.json";
await dl.saveAs(file);
const bak = JSON.parse(await fs.readFile(file, "utf8"));
const stored = await p.evaluate(() => JSON.parse(localStorage.getItem("zyphcalc:v1")).entries.length);
check("backup file has everything", bak.version === 2 && bak.entries.length === stored && bak.customFoods.length === 1 && bak.profile.name === "Zyph", `entries ${bak.entries.length}`);
await p.getByRole("button", { name: /Delete all my data/ }).click();
await p.locator(".sheet input").fill("DELETE");
await p.getByRole("button", { name: /Permanently delete everything/ }).click();
await p.waitForSelector("text=Welcome to");
await p.locator('input[type=file][accept*="json"]').setInputFiles(file);
await p.waitForSelector("nav");
await p.waitForSelector(".hero-ring");
check("restore from backup on the welcome screen brings back today's entries", (await p.locator(".entry").count()) === before + 1, String(await p.locator(".entry").count()));
const back = await p.evaluate(() => JSON.parse(localStorage.getItem("zyphcalc:v1")));
check("restore brings back all entries, saved foods and the profile", back.entries.length === stored && back.customFoods.length === 1 && back.profile.name === "Zyph", `${back.entries.length} entries, ${back.profile.name}`);
// importing the same file again must not duplicate anything
await nav("Targets");
await p.locator('input[type=file][accept*="json"]').setInputFiles(file);
await p.waitForTimeout(500);
check("importing the same backup twice doesn't duplicate", (await p.evaluate(() => JSON.parse(localStorage.getItem("zyphcalc:v1")).entries.length)) === stored);

// ---- update banner: the server reports a newer build than the one this page was loaded from ----
// (start the server with VERCEL_GIT_COMMIT_SHA=something and EXPECT_BANNER=1 to exercise the banner)
const banners = await p.locator(".banner", { hasText: "new version" }).count();
if (process.env.EXPECT_BANNER) check("new-version banner appears when a newer build is live", banners === 1);
else check("no update banner when the build is current", banners === 0);

console.log(res.join("\n"));
console.log(`${res.filter((r) => r.startsWith("PASS")).length}/${res.length} passed`);
console.log("page errors:", errs);
await b.close();
