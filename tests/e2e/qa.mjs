import { chromium } from "playwright-core";

const URL = "http://127.0.0.1:3311/";
const SHOTS = process.env.SHOTS || "/home/claude/e2e/shots/v3";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const results = [];
const errors = [];
const check = (name, ok, info = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${info ? "  — " + info : ""}`);
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const desktop = { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 };

async function page(ctxOpts = phone) {
  const ctx = await browser.newContext(ctxOpts);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  return { ctx, p };
}
const nav = (p, name) => p.locator("nav").getByRole("button", { name, exact: true }).click();
const entryNames = (p) => p.locator(".entry > .grow > .ellipsis").allTextContents();
async function heroText(p) {
  return (await p.locator(".dash").first().innerText()).replace(/\n/g, " | ");
}

// ---------- 1. v1 data migrates, targets preserved, no onboarding ----------
{
  const { ctx, p } = await page();
  await p.goto(URL);
  await p.evaluate(() => {
    const today = new Date();
    const ds = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    localStorage.setItem(
      "zyphcalc:v1",
      JSON.stringify({
        version: 1,
        entries: [
          {
            id: "old1",
            date: ds,
            meal: "breakfast",
            food: { id: "custom:oikos", source: "custom", name: "Oikos Pro Vanilla", perServing: { kcal: 140, protein: 23, carbs: 9, fat: 2, fiber: 0, sugar: 0, sodium: 0 }, servingLabel: "3/4 cup", servingGrams: 170, per100g: { kcal: 82.35, protein: 13.53, carbs: 5.29, fat: 1.18, fiber: 0, sugar: 0, sodium: 0 }, portions: [] },
            amount: { mode: "g", qty: 136 },
            grams: 136,
            macros: { kcal: 112, protein: 18.4, carbs: 7.2, fat: 1.6, fiber: 0, sugar: 0, sodium: 0 },
            createdAt: 1,
          },
        ],
        customFoods: [],
        weights: [],
        settings: { kcal: 2450, protein: 210, fat: 70, carbs: null },
      }),
    );
  });
  await p.reload();
  await p.waitForSelector(".hero-ring");
  const h = await heroText(p);
  check("v1 data: no onboarding, entry kept", (await entryNames(p)).includes("Oikos Pro Vanilla"));
  check("v1 data: targets preserved (2,450 / 210 / 70 / 245)", h.includes("of 2,450 kcal") && h.includes("192 g left") && h.includes("238 g left") && h.includes("68 g left"), h.slice(0, 200));
  const stored = await p.evaluate(() => JSON.parse(localStorage.getItem("zyphcalc:v1")));
  check("v1 data rewritten as schema v2 with frozen targets", stored.version === 2 && stored.settings.kcal === 2450 && stored.settings.protein === 210 && stored.profile.onboarded === true);
  await ctx.close();
}

// ---------- 2. fresh device: onboarding ----------
let main;
{
  const { ctx, p } = await page();
  main = { ctx, p };
  await p.goto(URL);
  await p.waitForSelector("text=Welcome to");
  await p.screenshot({ path: `${SHOTS}/m0-onboarding.png` });
  check("fresh device shows onboarding", true);
  await p.getByRole("button", { name: /Set up a new profile/ }).click();
  await p.getByPlaceholder("Name").fill("Zyph");
  await p.getByRole("button", { name: /Next/ }).click();
  const inputs = p.locator(".grid3 input");
  await inputs.nth(0).fill("2450");
  await inputs.nth(1).fill("210");
  await inputs.nth(2).fill("70");
  await p.locator("label", { hasText: "Goal weight" }).locator("input").fill("200");
  await p.getByRole("button", { name: /Start logging/ }).click();
  await p.waitForSelector(".hero-ring");
  check("onboarding → Log screen with greeting", (await p.locator("header").innerText()).includes("Zyph"));
  check("targets from onboarding applied", (await heroText(p)).includes("2,450"));
}
const p = main.p;

// ---------- 3. search + decimal grams + raw tag ----------
await p.locator(".card", { hasText: "Breakfast" }).getByRole("button", { name: "Add food" }).click();
await p.getByPlaceholder(/Search foods/).fill("chicken");
await p.waitForSelector("text=Chicken, broilers or fryers");
check("search result shows raw tag and kcal per 100 g", /raw/.test(await p.locator(".food-row", { hasText: "Chicken, broilers" }).first().innerText()) && /120\s*kcal \/ 100 g/.test(await p.locator(".food-row", { hasText: "Chicken, broilers" }).first().innerText()));
await p.screenshot({ path: `${SHOTS}/m2-search.png` });
await p.getByText("Chicken, broilers or fryers").first().click();
await p.waitForSelector("text=How much?");
await p.locator("input.input.num").first().fill("147,5");
const prev = (await p.locator(".sheet .subcard").first().innerText()).replace(/\n/g, " ");
check("decimal comma grams: 147,5 g raw chicken = 177 kcal, 33.2 g protein", prev.startsWith("177 ") && prev.includes("33.2"), prev);
await p.screenshot({ path: `${SHOTS}/m3-amount.png` });
// favorite it
await p.getByRole("button", { name: "Add to favorites" }).click();
await p.getByRole("button", { name: "Add to Breakfast" }).click();
await p.waitForTimeout(300);
check("entry added", (await entryNames(p)).some((n) => n.startsWith("Chicken")));

// ---------- 4. quick add favorite + undo ----------
const tiles = p.locator(".qa", { hasText: "Chicken" });
check("favorite appears in Quick add", (await tiles.count()) >= 1);
const before = await p.locator(".entry").count();
await tiles.first().click();
await p.waitForTimeout(200);
const afterAdd = await p.locator(".entry").count();
await p.locator(".toast").getByRole("button", { name: "Undo" }).click();
await p.waitForTimeout(200);
const afterUndo = await p.locator(".entry").count();
check("quick add logs one tap; undo removes it", afterAdd === before + 1 && afterUndo === before, `${before}→${afterAdd}→${afterUndo}`);

// ---------- 5. water ----------
await p.locator(".card", { hasText: "Water" }).getByRole("button", { name: /16 oz/ }).click();
await p.locator(".card", { hasText: "Water" }).getByRole("button", { name: /8 oz/ }).click();
check("water adds up (24 oz)", (await p.locator(".card", { hasText: "Water" }).innerText()).includes("24"));
{
  const wc = p.locator(".card", { hasText: "Water" });
  const total = async () => (await wc.innerText()).replace(/\s+/g, " ");
  await wc.getByRole("button", { name: "+4 oz" }).click();
  check("water: +4 oz step (28 oz)", (await total()).includes("28 /") || (await total()).includes("28 oz"), await total());
  await wc.getByRole("button", { name: "Custom water" }).click();
  await p.getByLabel("Water amount").fill("12");
  await p.locator(".sheet").getByRole("button", { name: /Add 12 oz/ }).click();
  check("water: custom amount adds 12 oz (40 oz)", (await total()).includes("40"), await total());
  await wc.getByRole("button", { name: "Custom water" }).click();
  await p.getByLabel("Water amount").fill("12");
  await p.locator(".sheet").getByRole("button", { name: /Remove this amount/ }).click();
  check("water: custom amount can be removed (28 oz)", (await total()).includes("28"), await total());
  await wc.getByRole("button", { name: "Remove water" }).click();
  check("water: − takes off the smallest step (24 oz)", (await total()).includes("24"), await total());
}

// ---------- 6. custom food by weight ----------
await p.locator(".card", { hasText: "Dinner" }).getByRole("button", { name: "Add food" }).click();
await p.getByRole("button", { name: "Custom", exact: true }).click();
await p.getByPlaceholder("Oikos Pro yogurt").fill("Tortillas");
await p.getByPlaceholder("170").fill("45");
await p.getByPlaceholder("3/4 cup").fill("2 tortillas");
const g4 = p.locator(".grid4 input");
await g4.nth(0).fill("80");
await g4.nth(1).fill("2");
await g4.nth(2).fill("17");
await g4.nth(3).fill("1");
await p.getByRole("button", { name: "Next: enter amount eaten" }).click();
await p.locator("input.input.num").first().fill("22.5");
const tp = (await p.locator(".sheet .subcard").first().innerText()).replace(/\n/g, " ");
check("custom label food by weight: 22.5 g of 45 g serving = 40 kcal", tp.startsWith("40 "), tp);
await p.getByRole("button", { name: "Add to Dinner" }).click();
await p.screenshot({ path: `${SHOTS}/m1-log.png`, fullPage: true });

// ---------- 7. meal prep batch + remaining + portion ----------
await nav(p, "Foods");
await p.getByRole("button", { name: /New meal-prep batch/ }).click();
await p.getByPlaceholder("Chicken, rice, potatoes & veg").fill("Lunch prep");
await p.locator("label", { hasText: "Containers" }).locator("input").fill("5");
await p.locator("label", { hasText: "Cooked total weight" }).locator("input").fill("2500");
await p.getByRole("button", { name: "Add ingredient" }).click();
await p.getByRole("button", { name: "Recent", exact: true }).click();
await p.locator(".sheet").getByText("Chicken, broilers or fryers").locator("visible=true").first().click();
await p.locator("input.input.num").first().fill("1800");
await p.getByRole("button", { name: "Add to batch" }).click();
const per = (await p.locator(".preview").first().innerText()).replace(/\n/g, " ");
check("batch per container = 1800 g × 1.2 ÷ 5 = 432 kcal, 81 g protein", per.startsWith("432 ") && per.includes("81"), per);
const p100 = await p.locator(".subcard", { hasText: "Per 100 g cooked" }).innerText();
check("batch per 100 g cooked = 2160/2500×100 = 86.4 kcal", p100.includes("86.4"), p100.replace(/\n/g, " "));
await p.screenshot({ path: `${SHOTS}/m4-batch.png`, fullPage: true });
await p.getByRole("button", { name: /Save batch/ }).click();
await p.getByText("Lunch prep").click();
await p.getByPlaceholder("grams on the scale").fill("500");
const pp = (await p.locator(".subcard", { hasText: "Weigh a portion" }).locator(".preview").innerText()).replace(/\n/g, " ");
check("portion 500 g of batch = 432 kcal", pp.startsWith("432 "), pp);
await p.locator(".subcard", { hasText: "Weigh a portion" }).getByRole("button", { name: "Log it" }).click();
await p.waitForTimeout(300);
const rem = (await p.locator(".subcard", { hasText: "Remaining" }).innerText()).replace(/\n/g, " ");
check("remaining after 500 g: 4 of 5 containers, 2,000 g, 1,728 kcal", rem.includes("2,000") && rem.includes("1,728") && /\b4\b/.test(rem), rem);
await p.screenshot({ path: `${SHOTS}/m5-batch-remaining.png`, fullPage: true });
await p.getByRole("button", { name: "Close" }).click();
check("Foods list shows remaining", (await p.locator(".food-row.prep", { hasText: "Lunch prep" }).innerText()).includes("4 of 5 left"));

// recipe
await p.locator(".create", { hasText: "Recipe" }).click();
await p.getByPlaceholder("Chicken tacos").fill("Chicken tacos");
await p.getByRole("button", { name: "Add ingredient" }).click();
await p.getByRole("button", { name: "Saved", exact: true }).click();
await p.locator(".sheet .food-row", { hasText: "Tortillas" }).locator("visible=true").first().click();
await p.locator("input.input.num").first().fill("4");
await p.getByRole("button", { name: "Add to batch" }).click();
await p.getByRole("button", { name: /Save recipe/ }).click();
await p.getByRole("button", { name: "Recipes", exact: true }).click();
check("recipe saved and filtered", (await p.locator(".food-row").allTextContents()).some((t) => t.includes("Chicken tacos")));
await p.screenshot({ path: `${SHOTS}/m6-foods.png`, fullPage: true });

// history
await p.getByRole("button", { name: "All", exact: true }).click();
await p.getByRole("button", { name: /Full history/ }).click();
check("food history lists logged foods", (await p.locator(".sheet .food-row").count()) >= 3);
await p.getByRole("button", { name: "Close" }).click();

// ---------- 8. targets ----------
await nav(p, "Targets");
await p.locator("label", { hasText: "Fiber" }).locator("input").fill("38");
await p.locator("label", { hasText: "Water" }).locator("input").fill("120");
await p.getByRole("button", { name: "Save targets" }).click();
await p.screenshot({ path: `${SHOTS}/m7-targets.png`, fullPage: true });
await nav(p, "Log");
check("fiber & water targets show on Log", (await p.locator(".dash").innerText()).includes("/ 38 g") && (await p.locator(".card", { hasText: "Water" }).innerText()).includes("/ 120"));

// ---------- 9. weight ----------
await p.evaluate(() => {
  const d = JSON.parse(localStorage.getItem("zyphcalc:v1"));
  const pad = (n) => String(n).padStart(2, "0");
  const ds = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  for (let i = 1; i <= 24; i++) {
    const dt = new Date();
    dt.setDate(dt.getDate() - i);
    d.entries.push({ id: "s" + i, date: ds(dt), meal: "dinner", createdAt: i, updatedAt: i, food: { id: "quick:s", source: "custom", name: "seed", portions: [] }, amount: { mode: "serving", qty: 1 }, macros: { kcal: 2900 + ((i * 37) % 200), protein: 180, carbs: 300, fat: 90, fiber: 25, sugar: 40, sodium: 2500 } });
    d.weights.push({ date: ds(dt), lb: 214 + i * 0.1 + ((i * 13) % 7) / 6, updatedAt: i });
  }
  localStorage.setItem("zyphcalc:v1", JSON.stringify(d));
});
await p.reload();
await nav(p, "Weight");
await p.waitForSelector("text=Maintenance calories");
const wtext = (await p.locator(".page-title + .cols").innerText()).replace(/\n/g, " | ");
check("weight: goal progress shown", /% to goal/.test(wtext), wtext.slice(0, 200));
check("weight: maintenance estimate labeled", /estimate · (solid|preliminary)/.test(wtext));
const box = await p.locator("svg.chart").boundingBox();
await p.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
check("chart shows value pill for the hovered day", /\d+(\.\d)? lb/.test(await p.locator("svg.chart").textContent()));
check("weight: weekly cards with change vs prior week", (await p.locator(".wk").count()) >= 3 && (await p.locator(".wk .delta").count()) >= 2);
await p.screenshot({ path: `${SHOTS}/m8-weight.png`, fullPage: true });
// streak/report
await nav(p, "Log");
await p.locator("button.card", { hasText: "This week" }).click();
const rep = (await p.locator(".sheet").innerText()).replace(/\n/g, " | ");
check("report: averages, week-over-week and streak", /kcal \/ day/.test(rep) && /vs last week/.test(rep) && /last 4 weeks/i.test(rep) && /day logging streak/.test(rep), rep.slice(0, 200));
await p.screenshot({ path: `${SHOTS}/m9-report.png` });
await p.getByRole("button", { name: "Close" }).click();

// ---------- 10. date navigation & history ----------
await p.getByRole("button", { name: "Previous day", exact: true }).click();
check("previous day shows historical entry", (await entryNames(p)).includes("seed"));
await p.getByRole("button", { name: "Today", exact: true }).click();
check("Today button returns", (await p.locator(".dash").innerText()).length > 0 && !(await entryNames(p)).includes("seed"));

// ---------- 11. sync + second device + restore points ----------
await nav(p, "Targets");
await p.getByRole("button", { name: "Turn on sync" }).click();
await p.waitForSelector("text=Backed up");
check("sync code hidden by default", /•{8}/.test(await p.locator("code").innerText()));
await p.getByRole("button", { name: "Show sync code" }).click();
const code = (await p.locator("code").innerText()).trim();
const d2 = await page();
await d2.p.goto(URL);
await d2.p.getByRole("button", { name: /enter sync code/ }).click();
await d2.p.getByPlaceholder("zc-…").fill(code);
await d2.p.getByRole("button", { name: "Restore" }).click();
await d2.p.waitForSelector(".hero-ring", { timeout: 10000 });
const d2data = await d2.p.evaluate(() => JSON.parse(localStorage.getItem("zyphcalc:v1")));
check(
  "2nd device restores profile, entries, favorites, water, batches",
  d2data.profile.name === "Zyph" && d2data.entries.length >= 27 && d2data.favorites.length === 1 && d2data.water.length === 1 && d2data.customFoods.length >= 3,
  `entries ${d2data.entries.length}, favs ${d2data.favorites.length}, water ${d2data.water.length}, foods ${d2data.customFoods.length}`,
);
check("2nd device skips onboarding", (await d2.p.locator("text=Welcome to").count()) === 0);
// delete an entry on device 2, sync, then restore it from restore point on device 1
await d2.p.locator(".entry", { hasText: "Tortillas" }).click();
await d2.p.getByRole("button", { name: "Delete" }).click();
await d2.p.waitForTimeout(2500);
await p.getByRole("button", { name: "Sync now" }).click();
await p.waitForTimeout(800);
await nav(p, "Log");
check("delete on device 2 reaches device 1", !(await entryNames(p)).includes("Tortillas"));
await nav(p, "Targets");
await p.getByRole("button", { name: /Restore points/ }).click();
await p.waitForSelector(".sheet .list-item");
await p.locator(".sheet .list-item").first().click();
await p.waitForTimeout(400);
await nav(p, "Log");
check("cloud restore point brings deleted entry back", (await entryNames(p)).includes("Tortillas"));

// ---------- 12. export ----------
await nav(p, "Targets");
const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: /Food log \(CSV\)/ }).click()]);
const csvText = await (await import("node:fs/promises")).readFile(await dl.path(), "utf8");
check("CSV export has header + rows", csvText.startsWith("date,meal,food") && csvText.split("\n").length > 20);

// ---------- 13. delete everything ----------
await p.getByRole("button", { name: /Delete all my data/ }).click();
await p.locator(".sheet input").fill("DELETE");
await p.getByRole("button", { name: /Permanently delete everything/ }).click();
await p.waitForSelector("text=Welcome to", { timeout: 5000 });
const left = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("zyphcalc:")));
check("delete wipes device and returns to onboarding", left.length === 0 || (left.length === 1 && left[0] === "zyphcalc:v1"), JSON.stringify(left));
const cloud = await fetch("http://127.0.0.1:3311/api/sync", { method: "POST", headers: { "content-type": "application/json", "x-zyphcalc-schema": "2" }, body: JSON.stringify({ code }) }).then((r) => r.json());
check("delete removed cloud copy", cloud.data == null);
await main.ctx.close();
await d2.ctx.close();

// ---------- 14. desktop layout screenshots ----------
{
  const { ctx, p: dp } = await page(desktop);
  await dp.goto(URL);
  await dp.getByRole("button", { name: /Set up a new profile/ }).click();
  await dp.getByPlaceholder("Name").fill("Zyph");
  await dp.getByRole("button", { name: /Next/ }).click();
  await dp.getByRole("button", { name: /Start logging/ }).click();
  await dp.waitForSelector(".hero-ring");
  const cols = await dp.evaluate(() => getComputedStyle(document.querySelector(".cols")).gridTemplateColumns.split(" ").length);
  check("desktop uses two columns", cols === 2, String(cols));
  await dp.screenshot({ path: `${SHOTS}/d1-log.png` });
  await dp.locator("nav").getByRole("button", { name: "Targets", exact: true }).click();
  await dp.screenshot({ path: `${SHOTS}/d2-targets.png` });
  await dp.locator(".card", { hasText: "Breakfast" }).count();
  await ctx.close();
}

// ---------- 15. no horizontal overflow on small phone ----------
{
  const { ctx, p: sp } = await page({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await sp.goto(URL);
  await sp.getByRole("button", { name: /Set up a new profile/ }).click();
  await sp.getByRole("button", { name: /Next/ }).click();
  await sp.getByRole("button", { name: /Start logging/ }).click();
  for (const tab of ["Log", "Foods", "Weight", "Targets"]) {
    await sp.locator("nav").getByRole("button", { name: tab, exact: true }).click();
    const over = await sp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`360px phone: ${tab} has no sideways scroll`, over <= 0, String(over));
  }
  await ctx.close();
}

console.log(results.join("\n"));
console.log(`\n${results.filter((r) => r.startsWith("PASS")).length}/${results.length} passed`);
console.log("page errors:", errors);
await browser.close();
