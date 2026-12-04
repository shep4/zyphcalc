// Screenshots of every screen with realistic seeded data (for visual review).
import { chromium } from "playwright-core";
const OUT = process.env.SHOTS || "/home/claude/e2e/shots/v3";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
async function seed(p) {
  await p.evaluate(() => {
    const pad = (n) => String(n).padStart(2, "0");
    const ds = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
    const d = { version: 2, profile: { name: "Zyph", weightUnit: "lb", waterUnit: "oz", onboarded: true, updatedAt: 5 }, entries: [], customFoods: [], weights: [], favorites: [], water: [{ date: ds(new Date()), oz: 48 }], deleted: {}, settings: { kcal: 2450, protein: 210, fat: 70, carbs: null, fiber: 35, water: 100, goalWeight: 200, startWeight: null, updatedAt: 5 } };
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
    for (let i = 1; i <= 34; i++) {
      const dt = new Date(); dt.setDate(dt.getDate() - i);
      const k = i <= 7 ? 2380 + ((i * 61) % 240) : 2650 + ((i * 97) % 500);
      add(ds(dt), "dinner", { id: "usda:dinner", source: "usda", name: "Chicken tacos", portions: [] }, { mode: "serving", qty: 1 }, undefined, { kcal: k, protein: i <= 7 ? 198 : 172, carbs: 270, fat: 78, fiber: 24, sugar: 40, sodium: 2400 });
      add(ds(dt), "breakfast", oikos, { mode: "g", qty: 181 }, 181, { kcal: 0.001, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0 });
      if (i % 6 !== 0) d.weights.push({ date: ds(dt), lb: Math.round((213.6 + i * 0.11 + ((i * 13) % 7) / 5 - 0.6) * 10) / 10 });
    }
    localStorage.setItem("zyphcalc:v1", JSON.stringify(d));
  });
}
for (const [name, opts] of [["phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }], ["desktop", { viewport: { width: 1280, height: 900 } }]]) {
  const p = await (await b.newContext(opts)).newPage();
  const nav = (t) => p.locator("nav").getByRole("button", { name: t, exact: true }).click();
  await p.goto("http://127.0.0.1:3311/"); await seed(p); await p.reload();
  await p.waitForSelector(".hero-ring"); await p.waitForTimeout(1100);
  await p.screenshot({ path: `${OUT}/${name}-1-log.png`, fullPage: name === "phone" });
  for (const tab of ["Foods", "Weight", "Targets"]) {
    await nav(tab); await p.waitForTimeout(900);
    await p.screenshot({ path: `${OUT}/${name}-${tab.toLowerCase()}.png`, fullPage: name === "phone" });
  }
  if (name === "phone") {
    await nav("Log");
    await p.locator("button.card", { hasText: "This week" }).click(); await p.waitForTimeout(700);
    await p.screenshot({ path: `${OUT}/phone-report.png` });
    await p.locator(".sheet-body").evaluate((e) => e.scrollTo(0, 600)); await p.waitForTimeout(300);
    await p.screenshot({ path: `${OUT}/phone-report2.png` });
    await p.getByRole("button", { name: "Close" }).click();
    await p.locator(".card", { has: p.locator("h3", { hasText: "Dinner" }) }).getByRole("button", { name: "Add food" }).click(); await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/phone-add.png` });
    await p.getByPlaceholder(/Search foods/).fill("chicken"); await p.waitForTimeout(1200);
    await p.screenshot({ path: `${OUT}/phone-search.png` });
    await p.locator(".food-row", { hasText: "broilers" }).first().click(); await p.waitForTimeout(500);
    await p.screenshot({ path: `${OUT}/phone-amount.png` });
    await p.getByRole("button", { name: "Close" }).click();
    await nav("Foods");
    await p.getByRole("button", { name: "Custom food" }).click(); await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/phone-custom.png` });
  }
}
await b.close();
