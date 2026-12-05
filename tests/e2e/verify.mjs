// 2.2 functional + privacy verification with numbers worked out by hand:
// meal-prep maths, editing/deleting entries, weight history, device persistence, backups, recovery, and what leaves the device.
import { chromium } from "playwright-core";
import fs from "node:fs/promises";

const URL = "http://127.0.0.1:3311/";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const res = [];
const errs = [];
const check = (n, ok, i = "") => res.push(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !i ? "" : "  — " + i}`);
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
const p = await ctx.newPage();
p.on("pageerror", (e) => errs.push(String(e)));
const reqs = [];
p.on("request", (r) => reqs.push({ url: r.url(), method: r.method(), body: r.postData() || "" }));
const nav = (name) => p.locator("nav").getByRole("button", { name, exact: true }).click();
const flat = async (loc) => (await loc.innerText()).replace(/\s+/g, " ");
const store = () => p.evaluate(() => JSON.parse(localStorage.getItem("zyphcalc:v1")));
const sheet = p.locator(".sheet");

await p.goto(URL);
await p.getByRole("button", { name: /Set up a new profile/ }).click();
await p.getByPlaceholder("Name").fill("Zyph");
await p.getByRole("button", { name: /Next/ }).click();
await p.getByRole("button", { name: /Start logging/ }).click();
await p.waitForSelector(".hero-ring");

// ---------- 1. meal prep: 1,000 g raw chicken (120 kcal, 22.5 P, 2.62 F per 100 g) + 2 Tbsp olive oil (120 kcal, 14 F each) ----------
// by hand: batch 1,440 kcal · 225 P · 0 C · 54.2 F; 4 containers → 360 kcal · 56.3 P · 13.6 F each; cooked 1,500 g → 96 kcal / 100 g
await nav("Foods");
check("Foods (empty): getting-started guide shown", (await p.locator(".guide").count()) === 1);
await p.getByRole("button", { name: "New meal-prep batch" }).click();
await p.getByPlaceholder("Chicken, rice, potatoes & veg").fill("Verify prep");
await p.locator("label", { hasText: "Containers" }).locator("input").fill("4");
await p.locator("label", { hasText: "Cooked total weight" }).locator("input").fill("1500");
await p.getByRole("button", { name: "Add ingredient" }).click();
await p.getByPlaceholder(/Search foods/).fill("chicken");
await sheet.locator(".food-row", { hasText: "Chicken, broilers" }).first().click();
await p.getByLabel("Amount").fill("1000");
await p.getByRole("button", { name: "Add to batch" }).click();
await p.getByRole("button", { name: "Add ingredient" }).click();
await p.getByPlaceholder(/Search foods/).fill("olive oil");
await sheet.locator(".food-row", { hasText: "Olive Oil" }).first().click();
await p.getByLabel("Amount").fill("2");
await p.getByRole("button", { name: "Add to batch" }).click();
const per = await flat(p.locator(".preview").first());
check("batch: per container = 360 kcal, 56.3 P, 0 C, 13.6 F", per.startsWith("360 ") && per.includes("56.3") && per.includes("13.6"), per);
const whole = await flat(p.locator(".subcard", { hasText: "Whole batch" }));
check("batch: whole batch = 1,440 kcal", whole.includes("1,440 kcal"), whole);
const p100 = await flat(p.locator(".subcard", { hasText: "Per 100 g cooked" }));
check("batch: 96 kcal per 100 g cooked (1,440 ÷ 1,500 g)", p100.includes("96 kcal") && p100.includes("0.96 kcal / g"), p100);
await p.getByRole("button", { name: /Save batch/ }).click();
check("Foods: batch listed with 4 of 4 left", (await flat(p.locator(".food-row.prep", { hasText: "Verify prep" }))).includes("4 of 4 left"));

// log one container straight from the Foods tab
await p.locator(".food-row.prep", { hasText: "Verify prep" }).locator(".plus-btn").click();
let card = await flat(sheet.locator(".subcard").first());
check("log a container from Foods: 360 kcal", card.startsWith("360 kcal"), card);
await sheet.getByRole("button", { name: /Add to today's/ }).click();
const row = await flat(p.locator(".food-row.prep", { hasText: "Verify prep" }));
check("after 1 container: 3 of 4 left · 1,125 g", row.includes("3 of 4 left") && row.includes("1,125 g"), row);

// weigh a 250 g portion: 250 × 0.96 = 240 kcal; left = 1,500 − 375 − 250 = 875 g = 840 kcal
await p.locator(".food-row.prep", { hasText: "Verify prep" }).click();
await p.getByPlaceholder("grams on the scale").fill("250");
const pp = await flat(p.locator(".subcard", { hasText: "Weigh a portion" }).locator(".preview"));
check("weighed portion: 250 g = 240 kcal", pp.startsWith("240 "), pp);
await p.locator(".subcard", { hasText: "Weigh a portion" }).getByRole("button", { name: "Log it" }).click();
await p.waitForTimeout(300);
const rem = await flat(p.locator(".subcard", { hasText: "Remaining" }));
check("remaining after container + 250 g: 875 g, 840 kcal", rem.includes("875") && rem.includes("840"), rem);
await p.getByRole("button", { name: "Close" }).click();

// ---------- 2. edit and delete entries ----------
await nav("Log");
await p.waitForSelector(".hero-ring");
await p.waitForTimeout(1100);
check("Log: both portions counted (360 + 240 = 600 kcal eaten)", (await flat(p.locator(".dial-centre"))).includes("600 of"), await flat(p.locator(".dial-centre")));
const n0 = await p.locator(".entry").count();
await p.locator(".entry", { hasText: "1 × 1 container" }).first().click().catch(() => {});
if (!(await sheet.count())) await p.locator(".entry").first().click();
await p.getByLabel("Amount").fill("2");
await sheet.getByRole("button", { name: "Save", exact: true }).click();
await p.waitForTimeout(1200);
check("edit entry: 2 containers → day total 960 kcal", (await flat(p.locator(".dial-centre"))).includes("960 of"), await flat(p.locator(".dial-centre")));
let d = await store();
check("edit is saved to the device", d.entries.some((e) => Math.round(e.macros.kcal) === 720));
await p.locator(".entry", { hasText: "720" }).first().click();
await sheet.getByRole("button", { name: "Delete" }).click();
await p.waitForTimeout(300);
check("delete entry: removed from the day", (await p.locator(".entry").count()) === n0 - 1);
await p.locator(".toast").getByRole("button", { name: "Undo" }).click();
await p.waitForTimeout(300);
check("undo delete: entry is back", (await p.locator(".entry").count()) === n0);
await p.locator(".entry", { hasText: "720" }).first().click();
await sheet.getByRole("button", { name: "Delete" }).click();
await p.waitForTimeout(4500); // let the undo toast expire
d = await store();
check("deleted entry stays deleted on the device (tombstone kept for sync)", !d.entries.some((e) => Math.round(e.macros.kcal) === 720) && Object.keys(d.deleted).some((k) => k.startsWith("e:")));

// ---------- 3. weight history ----------
await nav("Weight");
check("Weight (empty): chart frame + prompt, no crash", (await p.locator("svg.chart").count()) === 1 && /first weigh-in/.test(await p.locator("svg.chart").textContent()));
const wInput = p.locator("label", { hasText: "Weight" }).locator("input");
await wInput.fill("215.4");
await p.getByRole("button", { name: "Save weight" }).click();
const yest = await p.evaluate(() => { const t = new Date(); t.setDate(t.getDate() - 1); const z = (n) => String(n).padStart(2, "0"); return `${t.getFullYear()}-${z(t.getMonth() + 1)}-${z(t.getDate())}`; });
await p.locator('input[type="date"]').fill(yest);
await wInput.fill("216.4");
await p.getByRole("button", { name: "Save weight" }).click();
await p.waitForTimeout(900);
check("two weigh-ins: 7-day average 215.9", (await flat(p.locator(".card.hero"))).includes("215.9"), await flat(p.locator(".card.hero")));
check("chart draws both weigh-ins and the trend line", (await p.locator("svg.chart circle").count()) >= 3 && (await p.locator("svg.chart path").count()) >= 2);
check("history: 2 rows with change vs previous weigh-in", (await p.locator(".wrow").count()) === 2 && /▼ 1/.test(await flat(p.locator(".wrow").first())), await flat(p.locator(".wrow").first()));
const today = await p.evaluate(() => { const t = new Date(); const z = (n) => String(n).padStart(2, "0"); return `${t.getFullYear()}-${z(t.getMonth() + 1)}-${z(t.getDate())}`; });
await p.locator('input[type="date"]').fill(today);
await wInput.fill("214.4");
await p.getByRole("button", { name: "Update weight" }).click();
await p.waitForTimeout(900);
check("update today's weigh-in: average 215.4, still 2 rows", (await flat(p.locator(".card.hero"))).includes("215.4") && (await p.locator(".wrow").count()) === 2);
await p.locator(".wrow").nth(1).getByRole("button", { name: "Delete weigh-in" }).click();
await p.waitForTimeout(300);
check("delete a weigh-in", (await p.locator(".wrow").count()) === 1);
await p.locator(".toast").getByRole("button", { name: "Undo" }).click();
await p.waitForTimeout(300);
check("undo brings the weigh-in back", (await p.locator(".wrow").count()) === 2);

// ---------- 4. device persistence ----------
const before = await store();
await p.reload();
await p.waitForSelector(".hero-ring");
const after = await store();
check("reload: entries, foods and weigh-ins all still on the device", after.entries.length === before.entries.length && after.customFoods.length === 1 && after.weights.length === 2, `${after.entries.length} entries, ${after.weights.length} weigh-ins`);
const keys = await p.evaluate(() => Object.keys(localStorage));
check("device storage: only zyphcalc keys", keys.every((k) => k.startsWith("zyphcalc:")), keys.join(", "));

// ---------- 5. what leaves the device with sync off ----------
const foreign = reqs.filter((r) => !r.url.startsWith(URL) && !r.url.startsWith("data:") && !r.url.startsWith("blob:"));
check("no requests to any third-party host", foreign.length === 0, foreign.map((r) => r.url).slice(0, 3).join(", "));
const api = reqs.filter((r) => r.url.includes("/api/"));
check("sync off: nothing sent to cloud storage", !api.some((r) => /\/api\/(sync|avatar)/.test(r.url)), api.map((r) => r.url).join(", "));
const leaks = api.filter((r) => /Zyph|Verify prep|215\.4|216\.4/.test(decodeURIComponent(r.url) + r.body));
check("food searches carry only the search text (no name, log or weight)", leaks.length === 0 && api.some((r) => /\/api\/search\?/.test(r.url)), leaks.map((r) => r.url).join(", "));

// ---------- 6. backup file ----------
await nav("Targets");
const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: /Backup \(JSON\)/ }).click()]);
const file = "/tmp/zyph-verify-backup.json";
await dl.saveAs(file);
const text = await fs.readFile(file, "utf8");
const bak = JSON.parse(text);
check("backup holds every entry, food, weigh-in and setting", bak.entries.length === after.entries.length && bak.customFoods.length === 1 && bak.weights.length === 2 && bak.settings.kcal > 0 && bak.profile.name === "Zyph");
check("backup contains no sync code and no photo", !/zc-[a-z0-9]{20}/.test(text) && !/data:image/.test(text));

// ---------- 7. recovery when the main copy is unreadable ----------
// (the app takes one safety copy per day, before that day's first change — simulate "the next morning" by making the
//  current state that copy, then break the main one)
await p.evaluate(() => {
  const raw = localStorage.getItem("zyphcalc:v1");
  for (const k of Object.keys(localStorage)) if (k.startsWith("zyphcalc:snapshot:")) localStorage.removeItem(k);
  const t = new Date();
  const z = (n) => String(n).padStart(2, "0");
  localStorage.setItem(`zyphcalc:snapshot:${t.getFullYear()}-${z(t.getMonth() + 1)}-${z(t.getDate())}`, raw);
  localStorage.setItem("zyphcalc:v1", raw.slice(0, 200)); // truncated = unreadable
});
await p.reload();
await p.waitForSelector("text=Welcome to");
const parked = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.includes(":unreadable:")).length);
check("unreadable data is set aside, never overwritten", parked === 1);
check("welcome screen offers the on-device safety copy", (await p.getByRole("button", { name: /Recover it/ }).count()) === 1);
await p.getByRole("button", { name: /Recover it/ }).click();
await p.waitForSelector(".hero-ring");
const rec = await store();
check("recovery restores entries, foods, weigh-ins and profile", rec.entries.length === after.entries.length && rec.customFoods.length === 1 && rec.weights.length === 2 && rec.profile.name === "Zyph", `${rec.entries.length}/${after.entries.length} entries, ${rec.customFoods.length} foods, ${rec.weights.length} weigh-ins, name ${rec.profile.name}`);

// restore from the backup file onto a wiped device
await nav("Targets");
await p.getByRole("button", { name: /Delete all my data/ }).click();
await sheet.locator("input").fill("DELETE");
await sheet.getByRole("button", { name: /Permanently delete everything/ }).click();
await p.waitForSelector("text=Welcome to");
check("delete everything: device storage is empty", (await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("zyphcalc:")).length)) === 0);
check("after a deliberate delete, no safety copy is offered", (await p.getByRole("button", { name: /Recover it/ }).count()) === 0);
const [chooser] = await Promise.all([p.waitForEvent("filechooser"), p.getByRole("button", { name: /Restore from a backup file/ }).click()]);
await chooser.setFiles(file);
await p.waitForSelector(".hero-ring");
const back = await store();
check("backup file restores everything on a clean device", back.entries.length === after.entries.length && back.customFoods.length === 1 && back.weights.length === 2 && back.settings.kcal === bak.settings.kcal);

// ---------- 8. custom food when only the weight is known: look the macros up ----------
await nav("Log");
await p.locator(".card", { has: p.locator("h3", { hasText: "Dinner" }) }).getByRole("button", { name: "Add food" }).click();
await p.getByRole("button", { name: "Custom", exact: true }).click();
check("lookup is offered, and asks for a name first", await sheet.locator(".lookup-cta").isDisabled());
await p.getByPlaceholder("Oikos Pro yogurt").fill("Steak tenderloin");
await sheet.locator(".lookup-cta").click();
await sheet.locator(".lookup-row").first().waitFor();
check("lookup searches USDA whole foods for the typed name", reqs.some((r) => /\/api\/search\?q=Steak%20tenderloin&type=generic/.test(r.url)));
await sheet.locator(".lookup-row").first().click();
// mock USDA answers with raw chicken: 120 kcal, 22.5 P, 0 C, 2.6 F per 100 g
const kcalField = sheet.locator("label", { hasText: "kcal" }).locator("input");
check("lookup fills the macros per 100 g", (await kcalField.inputValue()) === "120" && (await sheet.locator("label", { hasText: "Protein" }).locator("input").inputValue()) === "22.5" && (await flat(sheet)).includes("Macros filled in from USDA"), await kcalField.inputValue());
await sheet.getByRole("button", { name: /Next: enter amount eaten/ }).click();
await p.getByLabel("Amount").fill("227"); // an 8 oz steak
card = await flat(sheet.locator(".subcard").first());
check("then only the weight is needed: 227 g = 272 kcal, 51.1 g protein", card.startsWith("272 kcal") && card.includes("51.1"), card);
await sheet.getByRole("button", { name: /Add to Dinner/ }).click();
await p.waitForTimeout(400);
check("logged under the name you typed", (await p.locator(".entry", { hasText: "Steak tenderloin" }).count()) === 1);

// ---------- 9. search: sections, stepping back keeps the search, and the "can't find it" exits ----------
await p.locator(".card", { has: p.locator("h3", { hasText: "Lunch" }) }).getByRole("button", { name: "Add food" }).click();
await p.getByPlaceholder(/Search foods/).fill("chicken");
await sheet.locator(".food-row", { hasText: "Chicken, broilers" }).first().waitFor();
const labels = await sheet.locator(".group-label .eyebrow").allInnerTexts();
check("results are split into whole foods and branded products", labels.some((l) => /whole foods/i.test(l)) && labels.some((l) => /branded products/i.test(l)), labels.join(" | "));
check("branded rows show the calories in one labelled serving", /= \d+ kcal/.test(await flat(sheet.locator(".food-row", { hasText: "Yogurt" }).first())), await flat(sheet.locator(".food-row", { hasText: "Yogurt" }).first()));
await sheet.locator(".food-row", { hasText: "Chicken, broilers" }).first().click();
await p.getByLabel("Amount").waitFor();
await sheet.getByRole("button", { name: "Back to results" }).click(); // the X, top right
await p.waitForTimeout(250);
check("X on the amount step goes back to the results, not out of the flow", (await sheet.count()) === 1 && (await p.getByPlaceholder(/Search foods/).inputValue()) === "chicken" && (await sheet.locator(".food-row", { hasText: "Chicken, broilers" }).first().isVisible()));
await sheet.locator(".food-row", { hasText: "Chicken, broilers" }).first().click();
await p.getByLabel("Amount").waitFor();
await sheet.getByRole("button", { name: "Back", exact: true }).click(); // the arrow, top left
check("the back arrow does the same", (await p.getByPlaceholder(/Search foods/).inputValue()) === "chicken" && (await sheet.locator(".food-row", { hasText: "Chicken, broilers" }).first().isVisible()));
check("a 'can't find the exact one?' card offers barcode and label entry", (await flat(sheet.locator(".cant-find"))).includes("Scan barcode") && (await flat(sheet.locator(".cant-find"))).includes("Enter label"));
await sheet.locator(".cant-find").getByRole("button", { name: /Enter label/ }).click();
check("'Enter the label' opens the custom form with the name already typed", (await p.getByPlaceholder("Oikos Pro yogurt").inputValue()) === "Chicken");
await sheet.getByRole("button", { name: "Search", exact: true }).click();
check("coming back to Search, the typed search is still there", (await p.getByPlaceholder(/Search foods/).inputValue()) === "chicken" && (await sheet.locator(".food-row", { hasText: "Chicken, broilers" }).first().isVisible()));
await sheet.getByRole("button", { name: "Close" }).click();
await p.waitForTimeout(250);
check("X on the results closes the flow", (await sheet.count()) === 0);

check("no page errors", errs.length === 0, errs.join(" | "));
await b.close();
console.log(res.join("\n"));
console.log(`${res.filter((r) => r.startsWith("PASS")).length}/${res.length} passed`);
