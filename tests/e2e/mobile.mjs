// Phone-fit checks in emulated iPhone viewports, including simulated notch / home-indicator safe areas.
// (Chrome emulation — this is not Safari. It catches layout, overlap and sizing problems, not WebKit-specific bugs.)
import { chromium } from "playwright-core";
const OUT = process.env.SHOTS || "/home/claude/e2e/shots/v4";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
let pass = 0, fail = 0;
const check = (name, ok, extra = "") => { ok ? pass++ : fail++; console.log(`${ok ? "ok  " : "FAIL"}  ${name}${ok ? "" : "  — " + extra}`); };
const seedData = () => {
  const pad = (n) => String(n).padStart(2, "0");
  const ds = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  const d = { version: 2, profile: { name: "Zyph", weightUnit: "lb", waterUnit: "oz", onboarded: true, updatedAt: 5 }, entries: [], customFoods: [], weights: [], favorites: [], water: [], deleted: {}, settings: { kcal: 2450, protein: 210, fat: 70, carbs: null, fiber: 35, water: 100, goalWeight: 200, startWeight: null, updatedAt: 5 } };
  const food = { id: "custom:long", source: "custom", name: "Chicken, broilers or fryers, breast, skinless, boneless, meat only, cooked, grilled", per100g: { kcal: 151, protein: 30.5, carbs: 0, fat: 3.2, fiber: 0, sugar: 0, sodium: 52 }, portions: [] };
  d.customFoods.push(food);
  d.favorites.push({ id: food.id, food, amount: { mode: "g", qty: 1234.5 }, updatedAt: 3 });
  for (let i = 0; i <= 40; i++) {
    const dt = new Date(); dt.setDate(dt.getDate() - i);
    d.entries.push({ id: "e" + i, date: ds(dt), meal: ["breakfast", "lunch", "dinner", "snacks"][i % 4], food, amount: { mode: "g", qty: 1234.5 }, grams: 1234.5, macros: { kcal: 1864.1, protein: 376.5, carbs: 0, fat: 39.5, fiber: 0, sugar: 0, sodium: 642 }, createdAt: Date.now() - i * 86400000 });
    d.weights.push({ date: ds(dt), lb: 1000 > 0 ? 299.9 - i * 0.1 : 0 });
  }
  localStorage.setItem("zyphcalc:v1", JSON.stringify(d));
};
const SIZES = [["iPhone SE", 320, 568, 0, 0], ["iPhone 13 mini", 375, 812, 50, 34], ["iPhone 15", 393, 852, 59, 34], ["iPhone 16 Pro Max", 440, 956, 62, 34]];
for (const [name, w, h, top, bottom] of SIZES) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  let insetsOk = false;
  try { const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top, bottom, left: 0, right: 0 } }); insetsOk = true; } catch { /* older Chrome */ }
  await p.goto("http://127.0.0.1:3311/"); await p.evaluate(seedData); await p.reload();
  await p.waitForSelector(".hero-ring"); await p.waitForTimeout(1200);
  if (name === "iPhone 15") console.log(`   (safe-area simulation ${insetsOk ? "on: top " + top + "px, bottom " + bottom + "px" : "unavailable in this Chrome"})`);
  for (const tab of ["Log", "Foods", "Weight", "Targets"]) {
    await p.locator("nav").getByRole("button", { name: tab, exact: true }).click(); await p.waitForTimeout(700);
    const m = await p.evaluate(() => {
      const de = document.documentElement;
      const top = document.querySelector(".topbar .logo").getBoundingClientRect().top;
      window.scrollTo(0, de.scrollHeight);
      const nav = document.querySelector("nav").getBoundingClientRect();
      const shell = document.querySelector(".shell");
      const kids = [...shell.querySelectorAll(".card, .food-row, .btn, .empty-card")].filter((e) => e.offsetParent);
      const lastBottom = Math.max(...kids.map((e) => e.getBoundingClientRect().bottom));
      const wide = [...document.querySelectorAll(".shell *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1) && !e.closest(".hscroll, .filter-row, .unit-chips"); }).slice(0, 3).map((e) => e.className || e.tagName);
      const small = [...document.querySelectorAll(".shell button, .shell [role=button], nav button, .shell select, .shell input:not([type=file])")].filter((e) => e.offsetParent && !(e.tagName === "INPUT" && e.style.opacity === "0")).map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.height < 32 || r.width < 32).slice(0, 4).map(([e, r]) => `${e.className || e.tagName}:${Math.round(r.width)}x${Math.round(r.height)}`);
      const tiny = [...document.querySelectorAll(".shell input:not([type=file]), .shell select, .shell textarea")].filter((e) => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.className);
      window.scrollTo(0, 0);
      return { overflow: de.scrollWidth - innerWidth, navTop: nav.top, navBottomGap: innerHeight - nav.bottom, lastBottom, wide, small, tiny, top };
    });
    check(`${name} · ${tab}: no sideways scroll`, m.overflow <= 0 && m.wide.length === 0, `overflow ${m.overflow}px ${m.wide.join(", ")}`);
    check(`${name} · ${tab}: last item clears the bottom nav`, m.lastBottom <= m.navTop - 4, `content ends ${Math.round(m.lastBottom)}, nav starts ${Math.round(m.navTop)}`);
    check(`${name} · ${tab}: tap targets at least 32px`, m.small.length === 0, m.small.join(", "));
    check(`${name} · ${tab}: inputs 16px+ (no zoom on focus)`, m.tiny.length === 0, m.tiny.join(", "));
    if (insetsOk && top) check(`${name} · ${tab}: header below the status bar`, m.top >= top, `logo at ${Math.round(m.top)}px, status bar ${top}px`);
    if (insetsOk && bottom) check(`${name} · ${tab}: nav above the home indicator`, m.navBottomGap >= 20, `gap ${Math.round(m.navBottomGap)}px`);
    if (name === "iPhone 15") { await p.screenshot({ path: `${OUT}/safe-${tab.toLowerCase()}.png` }); await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(200); await p.screenshot({ path: `${OUT}/safe-${tab.toLowerCase()}-end.png` }); await p.evaluate(() => window.scrollTo(0, 0)); }
  }
  // sheets: add flow + amount editor stay inside the screen, primary button visible
  await p.locator("nav").getByRole("button", { name: "Log", exact: true }).click();
  await p.getByRole("button", { name: "Add food" }).first().click(); await p.waitForTimeout(500);
  let s = await p.evaluate(() => { const r = document.querySelector(".sheet").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, w: document.documentElement.scrollWidth - innerWidth, h: innerHeight }; });
  check(`${name} · add sheet fits the screen`, s.top >= 0 && s.bottom <= s.h + 1 && s.w <= 0, JSON.stringify(s));
  await p.locator(".sheet .food-row").locator("visible=true").first().click(); await p.waitForTimeout(500);
  s = await p.evaluate(() => { const btn = [...document.querySelectorAll(".sheet .btn.primary")].pop().getBoundingClientRect(); const sh = document.querySelector(".sheet").getBoundingClientRect(); return { btnBottom: btn.bottom, btnTop: btn.top, h: innerHeight, shTop: sh.top }; });
  check(`${name} · amount sheet: primary button on screen`, s.btnTop > 0 && s.btnBottom <= s.h, JSON.stringify(s));
  if (name === "iPhone 15") await p.screenshot({ path: `${OUT}/safe-amount.png` });
  check(`${name} · no page errors`, errs.length === 0, errs.join(" | "));
  await ctx.close();
}
await b.close();
console.log(`${pass}/${pass + fail} passed`);
