// Screenshots of every screen for visual review.
//   SEED=full (default) | few (3 days of use) | empty (just onboarded)     ONLY=log,foods,weight,targets,sheets
import { chromium } from "playwright-core";
const OUT = process.env.SHOTS || "/home/claude/e2e/shots/v4";
const SEED = process.env.SEED || "full";
const ONLY = (process.env.ONLY || "log,foods,weight,targets,sheets").split(",");
const DEVICES = (process.env.DEVICES || "phone,desktop").split(",");
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
async function seed(p, kind) {
  await p.evaluate((kind) => {
    const pad = (n) => String(n).padStart(2, "0");
    const ds = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
    const d = { version: 2, profile: { name: "Zyph", weightUnit: "lb", waterUnit: "oz", onboarded: true, updatedAt: 5 }, entries: [], customFoods: [], weights: [], favorites: [], water: [], deleted: {}, settings: { kcal: 2450, protein: 210, fat: 70, carbs: null, fiber: 35, water: 100, goalWeight: 200, startWeight: null, updatedAt: 5 } };
    if (kind !== "empty") {
      d.water.push({ date: ds(new Date()), oz: 48 });
      const oikos = { id: "custom:oikos", source: "custom", name: "Oikos Pro Vanilla", brand: "Oikos", perServing: { kcal: 140, protein: 23, carbs: 9, fat: 2, fiber: 0, sugar: 6, sodium: 60 }, servingLabel: "3/4 cup", servingGrams: 170, per100g: { kcal: 82.35, protein: 13.53, carbs: 5.29, fat: 1.18, fiber: 0, sugar: 3.5, sodium: 35 }, portions: [] };
      const chick = { id: "usda:2646170", source: "usda", dataType: "Foundation", name: "Chicken, breast, boneless, skinless, raw", per100g: { kcal: 106, protein: 22.5, carbs: 0, fat: 1.9, fiber: 0, sugar: 0, sodium: 66 }, portions: [] };
      const rice = { id: "usda:168878", source: "usda", dataType: "SR Legacy", name: "Rice, white, long-grain, regular, cooked", per100g: { kcal: 130, protein: 2.7, carbs: 28.2, fat: 0.3, fiber: 0.4, sugar: 0.1, sodium: 1 }, portions: [{ label: "1 cup", grams: 158 }] };
      d.customFoods.push(oikos);
      const today = ds(new Date());
      let n = 0;
      const add = (date, meal, food, amount, grams, m) => d.entries.push({ id: "e" + n++, date, meal, food, amount, grams, macros: m, createdAt: Date.now() - 100000 + n });
      add(today, "breakfast", oikos, { mode: "g", qty: 181 }, 181, { kcal: 149, protein: 24.5, carbs: 9.6, fat: 2.1, fiber: 0, sugar: 6.3, sodium: 63 });
      add(today, "lunch", chick, { mode: "g", qty: 320 }, 320, { kcal: 339, protein: 72, carbs: 0, fat: 6.1, fiber: 0, sugar: 0, sodium: 211 });
      add(today, "lunch", rice, { mode: "g", qty: 250 }, 250, { kcal: 325, protein: 6.8, carbs: 70.5, fat: 0.8, fiber: 1, sugar: 0.3, sodium: 3 });
      d.favorites.push({ id: oikos.id, food: oikos, amount: { mode: "g", qty: 181 }, updatedAt: 3 });
      const days = kind === "few" ? 3 : 62;
      const noise = [0.4, -0.3, 0.7, -0.6, 0.1, 0.9, -0.8, 0.3, -0.1, 0.6, -0.5, 0.2, 1.1, -0.9];
      for (let i = 1; i <= days; i++) {
        const dt = new Date(); dt.setDate(dt.getDate() - i);
        const k = i <= 7 ? 2380 + ((i * 61) % 240) : 2650 + ((i * 97) % 500);
        add(ds(dt), "dinner", { id: "usda:dinner", source: "usda", name: "Chicken tacos", portions: [] }, { mode: "serving", qty: 1 }, undefined, { kcal: k, protein: i <= 7 ? 198 : 172, carbs: 270, fat: 78, fiber: 24, sugar: 40, sodium: 2400 });
        add(ds(dt), "breakfast", oikos, { mode: "g", qty: 181 }, 181, { kcal: 0.001, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0 });
        if (i % 6 !== 0) d.weights.push({ date: ds(dt), lb: Math.round((213.9 + i * 0.105 + noise[i % noise.length]) * 10) / 10 });
      }
      if (kind === "full") {
        // a meal-prep batch with two containers eaten
        const made = Date.now() - 3 * 86400000;
        const batch = { id: "batch:lunch", source: "batch", kind: "prep", name: "Lunch prep — chicken, rice & veg", containers: 5, cookedWeight: 2450, madeAt: made, portions: [],
          ingredients: [{ id: "i1", food: chick, amount: { mode: "g", qty: 1400 }, grams: 1400, macros: { kcal: 1484, protein: 315, carbs: 0, fat: 26.6, fiber: 0, sugar: 0, sodium: 924 } }, { id: "i2", food: rice, amount: { mode: "g", qty: 900 }, grams: 900, macros: { kcal: 1170, protein: 24.3, carbs: 253.8, fat: 2.7, fiber: 3.6, sugar: 0.9, sodium: 9 } }],
          perServing: { kcal: 530.8, protein: 67.9, carbs: 50.8, fat: 5.9, fiber: 0.7, sugar: 0.2, sodium: 186.6 }, servingLabel: "1 container", servingGrams: 490, per100g: { kcal: 108.3, protein: 13.85, carbs: 10.36, fat: 1.2, fiber: 0.15, sugar: 0.04, sodium: 38.1 } };
        d.customFoods.unshift(batch);
        for (const off of [2, 1]) { const dt = new Date(); dt.setDate(dt.getDate() - off); d.entries.push({ id: "b" + off, date: ds(dt), meal: "lunch", food: batch, amount: { mode: "serving", qty: 1 }, grams: 490, macros: batch.perServing, createdAt: made + (4 - off) * 86400000 }); }
        d.favorites.push({ id: chick.id, food: chick, amount: { mode: "g", qty: 300 }, updatedAt: 4 });
      }
    }
    localStorage.setItem("zyphcalc:v1", JSON.stringify(d));
  }, kind);
}
const DEV = { phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, small: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, desktop: { viewport: { width: 1280, height: 900 } } };
for (const name of DEVICES) {
  const p = await (await b.newContext(DEV[name])).newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const tag = `${name}${SEED === "full" ? "" : "-" + SEED}`;
  const full = name !== "desktop";
  // full-page shots: let the floating nav scroll away so it doesn't cover content mid-page
  const shot = async (file) => { if (full) await p.addStyleTag({ content: ".nav,.nav-scrim{display:none!important}" }); await p.screenshot({ path: `${OUT}/${file}.png`, fullPage: full }); };
  const nav = (t) => p.locator("nav").getByRole("button", { name: t, exact: true }).click();
  await p.goto("http://127.0.0.1:3311/"); await seed(p, SEED); await p.reload();
  await p.waitForSelector(".hero-ring"); await p.waitForTimeout(1500);
  if (ONLY.includes("log")) { await p.screenshot({ path: `${OUT}/${tag}-log-fold.png` }); await shot(`${tag}-log`); await p.reload(); await p.waitForSelector(".hero-ring"); await p.waitForTimeout(1300); }
  for (const tab of ["Foods", "Weight", "Targets"]) {
    if (!ONLY.includes(tab.toLowerCase())) continue;
    await nav(tab); await p.waitForTimeout(1300);
    await p.screenshot({ path: `${OUT}/${tag}-${tab.toLowerCase()}-fold.png` });
    await shot(`${tag}-${tab.toLowerCase()}`);
    await p.reload(); await p.waitForSelector(".hero-ring"); await p.waitForTimeout(400);
  }
  if (name === "phone" && SEED === "full" && ONLY.includes("sheets")) {
    await p.locator("button.card", { hasText: "This week" }).click(); await p.waitForTimeout(700);
    await p.screenshot({ path: `${OUT}/phone-report.png` });
    await p.getByRole("button", { name: "Close" }).click();
    await p.locator(".card", { has: p.locator("h3", { hasText: "Dinner" }) }).getByRole("button", { name: "Add food" }).click(); await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/phone-add.png` });
    await p.getByPlaceholder(/Search foods/).fill("chicken"); await p.waitForTimeout(1200);
    await p.screenshot({ path: `${OUT}/phone-search.png` });
    await p.locator(".food-row", { hasText: "broilers" }).first().click(); await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/phone-amount.png` });
  }
  if (errs.length) console.log(tag, "page errors:", errs);
}
await b.close();
console.log("shots →", OUT, SEED);
