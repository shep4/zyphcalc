// "Say it or snap it" + the AI assistant settings, against stand-ins for USDA (4010) and the Claude API (4030).
// The real Claude API is never called here — see the notes in HANDOFF.md.
import { chromium } from "playwright-core";
import fs from "node:fs/promises";

const URL = "http://127.0.0.1:3311/";
const AI = "http://127.0.0.1:4030";
const GOOD = "sk-ant-test-0000000000000000000000";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const res = [];
const errs = [];
const check = (n, ok, i = "") => res.push(`${ok ? "PASS" : "FAIL"}  ${n}${ok || !i ? "" : "  — " + i}`);
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
const p = await ctx.newPage();
p.on("pageerror", (e) => errs.push(String(e)));
const reqs = [];
p.on("request", (r) => reqs.push({ url: r.url(), body: r.postData() || "", headers: r.headers() }));
const nav = (name) => p.locator("nav").getByRole("button", { name, exact: true }).click();
const flat = async (loc) => (await loc.innerText()).replace(/\s+/g, " ");
const store = () => p.evaluate(() => JSON.parse(localStorage.getItem("zyphcalc:v1")));
const sheet = p.locator(".sheet");
const seen = async () => (await fetch(AI + "/__seen")).json();
const openQuick = async () => { await nav("Log"); await p.locator(".qa.ai").click(); await sheet.waitFor(); };
const weight = (name) => sheet.getByLabel(`Weight of ${name} in grams`);

await p.goto(URL);
await p.getByRole("button", { name: /Set up a new profile/ }).click();
await p.getByPlaceholder("Name").fill("Zyph");
await p.getByRole("button", { name: /Next/ }).click();
await p.getByRole("button", { name: /Start logging/ }).click();
await p.waitForSelector(".hero-ring");

// ---------- 1. no key: dictated words with weights, split in two ----------
await openQuick();
check("the weigh-it-first notice is on the photo step", (await flat(sheet)).includes("Weigh the food before you send it"));
await sheet.getByLabel("What are you eating").fill("Hey, I got 498 grams of beef tenderloin, 200 grams of jasmine rice. But we're going to divide that by 2 because I'm having it with my girlfriend");
await sheet.getByRole("button", { name: "Find the foods" }).click();
await sheet.locator(".ql-row").first().waitFor();
await p.waitForFunction(() => document.querySelectorAll(".sheet .ql-row .ql-out b").length === 2);
check("words → 2 foods with the weights that were said", (await sheet.locator(".ql-row").count()) === 2 && (await weight("Beef tenderloin").inputValue()) === "498" && (await weight("Jasmine rice").inputValue()) === "200");
check("the split was understood (½ selected)", (await sheet.getByRole("button", { name: "One of 2 equal shares" }).getAttribute("class")) === "on");
// stand-in USDA answers every whole-food search with raw chicken, 120 kcal / 100 g → 249 g = 299 kcal, 100 g = 120 kcal
let t = await flat(sheet.locator(".ql-row").first());
check("498 g ÷ 2 = 249 g, priced from the database (299 kcal)", t.includes("your 249 g") && t.includes("299 kcal"), t);
check("total for your half: 419 kcal", (await flat(sheet.locator(".ql-total"))).includes("419 kcal"), await flat(sheet.locator(".ql-total")));
check("nothing is logged before confirming", (await store()).entries.length === 0);
check("no key → nothing was sent to Claude", !reqs.some((r) => r.url.startsWith(AI)));
await sheet.getByRole("button", { name: "All of it" }).click();
check("changing the share re-prices it (498 g = 598 kcal)", (await flat(sheet.locator(".ql-row").first())).includes("598 kcal"));
await sheet.getByRole("button", { name: "One of 2 equal shares" }).click();
await sheet.getByRole("button", { name: /Confirm and log 2 foods/ }).click();
await p.waitForTimeout(300);
let d = await store();
check("confirm logs both foods at your share (249 g and 100 g)", d.entries.length === 2 && d.entries.map((e) => e.grams).sort((a, c) => a - c).join() === "100,249", JSON.stringify(d.entries.map((e) => e.grams)));
await p.locator(".toast").getByRole("button", { name: "Undo" }).click();
await p.waitForTimeout(300);
check("undo removes everything that was just logged", (await store()).entries.length === 0);

// a food with no weight can't be confirmed until the weight is typed
await openQuick();
await sheet.getByLabel("What are you eating").fill("200 g rice, a banana");
await sheet.getByRole("button", { name: "Find the foods" }).click();
await p.waitForFunction(() => document.querySelectorAll(".sheet .ql-row").length === 2);
await p.waitForTimeout(500);
check("a missing weight blocks confirming", await sheet.locator(".sheet-foot .btn.primary").isDisabled());
await weight("Banana").fill("118");
check("typing the weight unblocks it", !(await sheet.locator(".sheet-foot .btn.primary").isDisabled()));
await sheet.getByRole("button", { name: "Close" }).click();

// photo without a key → explained, not sent anywhere
await openQuick();
await sheet.getByLabel("Choose a photo").setInputFiles("/tmp/meal-photo.jpg");
await sheet.locator(".thumb img").waitFor();
await sheet.getByRole("button", { name: "Find the foods" }).click();
check("photo without a key: says a key is needed", (await flat(sheet)).includes("needs your Claude API key"));
await sheet.getByRole("button", { name: "Close" }).click();

// ---------- 2. the key: saved on this device only ----------
await nav("Targets");
const card = p.locator(".card", { has: p.locator("h3", { hasText: "AI assistant" }) });
await card.getByLabel("Claude API key").fill("my-api-key");
check("a mistyped key is caught before saving", (await flat(card)).includes("start with sk-ant-") && (await card.getByRole("button", { name: "Save key on this device" }).isDisabled()));
await card.getByLabel("Claude API key").fill("sk-ant-wrong-000000000000000000000");
await card.getByRole("button", { name: "Save key on this device" }).click();
await card.locator(".note.danger").waitFor();
check("a key Claude rejects is reported", (await flat(card)).includes("rejected this API key"));
await card.getByRole("button", { name: /Remove key/ }).click();
check("remove key clears it from the device", (await p.evaluate(() => localStorage.getItem("zyphcalc:ai"))) === null);
await card.getByLabel("Claude API key").fill(GOOD);
await card.getByRole("button", { name: "Save key on this device" }).click();
await card.locator(".note.ok-note").waitFor();
check("a working key: test request succeeds", (await flat(card)).includes("Key works"));
check("the key is shown masked, never in full", !(await flat(card)).includes(GOOD) && (await flat(card)).includes("…0000"));
check("the key is not in the log data that syncs", !JSON.stringify(await store()).includes("sk-ant-"));
const [dl] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: /Backup \(JSON\)/ }).click()]);
await dl.saveAs("/tmp/zyph-ai-backup.json");
check("the key is not in the backup file", !(await fs.readFile("/tmp/zyph-ai-backup.json", "utf8")).includes("sk-ant-"));

// ---------- 3. words through Claude ----------
await openQuick();
await sheet.getByLabel("What are you eating").fill("498 grams of beef tenderloin with a little olive oil, splitting it with my girlfriend");
await sheet.getByRole("button", { name: "Work it out" }).click();
await p.waitForFunction(() => document.querySelectorAll(".sheet .ql-row .ql-out b").length === 2);
let s = await seen();
check("Claude got the words, the chosen model and no image", s.at(-1).text.includes("498 grams of beef tenderloin") && s.at(-1).model === "claude-sonnet-5-5" && !s.at(-1).hasImage);
t = await flat(sheet);
check("review shows Claude's items, split in two", (await weight("Beef tenderloin").inputValue()) === "498" && t.includes("your 249 g") && (await sheet.getByRole("button", { name: "One of 2 equal shares" }).getAttribute("class")) === "on", t);
check("no database match → Claude's own numbers are labelled an AI estimate", (await flat(sheet.locator(".ql-row").nth(1))).includes("AI estimate"));
await sheet.locator(".ql-row").first().locator(".ql-match").click();
check("the match can be changed (alternatives listed)", (await sheet.locator(".ql-row").first().locator(".lookup-row").count()) >= 1);
await sheet.locator(".ql-row").first().locator(".lookup-row").first().click();
await weight("Beef tenderloin").fill("500");
await p.waitForFunction(() => document.querySelector(".sheet .ql-row .ql-out")?.textContent.includes("300 kcal"));
check("correcting the weight re-prices it (250 g = 300 kcal)", true);
await sheet.getByRole("button", { name: /Confirm and log 2 foods/ }).click();
await p.waitForTimeout(300);
d = await store();
check("confirmed entries are saved; the AI-estimated one is marked", d.entries.length === 2 && d.entries.some((e) => /AI estimate/.test(e.est || "")) && d.entries.some((e) => e.grams === 250));

// ---------- 4. a photo through Claude ----------
await openQuick();
await sheet.getByLabel("Choose a photo").setInputFiles("/tmp/meal-photo.jpg");
await sheet.locator(".thumb img").waitFor();
await sheet.getByRole("button", { name: "Work it out" }).click();
await p.waitForFunction(() => document.querySelectorAll(".sheet .ql-row .ql-out b").length === 2);
s = await seen();
check("photo is shrunk before sending (JPEG, under 600 KB, from a 3000 px original)", s.at(-1).hasImage && s.at(-1).mediaType === "image/jpeg" && s.at(-1).imageBytes < 600000, `${s.at(-1).imageBytes} bytes`);
t = await flat(sheet);
check("a weight read from the scale is labelled as such", (await flat(sheet.locator(".ql-row").first())).includes("read from the scale"));
check("a weight judged by eye is flagged for correction", (await sheet.locator(".ql-row.warn").count()) === 1 && (await flat(sheet.locator(".ql-row.warn"))).includes("estimated by eye"));
check("Claude's note is shown", t.includes("The salad's weight is a guess."));
await sheet.getByRole("button", { name: /Remove Side salad/ }).click();
await sheet.getByRole("button", { name: /Confirm and log 1 food/ }).click();
await p.waitForTimeout(300);
d = await store();
check("removing an item before confirming leaves it out", d.entries.length === 3 && d.entries.some((e) => e.grams === 312));

// ---------- 5. when Claude can't be used, your words still work ----------
await p.evaluate(() => localStorage.setItem("zyphcalc:ai", JSON.stringify({ provider: "anthropic", key: "sk-ant-wrong-000000000000000000000", model: "claude-haiku-5-5" })));
await p.reload();
await p.waitForSelector(".hero-ring");
await openQuick();
await sheet.getByLabel("What are you eating").fill("150 g cooked white rice");
await sheet.getByRole("button", { name: "Work it out" }).click();
await sheet.locator(".ql-row").first().waitFor();
t = await flat(sheet);
check("rejected key → falls back to your words and says why", t.includes("rejected this API key") && t.includes("Used your words only") && (await weight("Cooked white rice").inputValue()) === "150", t);
await sheet.getByRole("button", { name: "Close" }).click();

// ---------- 6. where things went ----------
const hosts = [...new Set(reqs.map((r) => new globalThis.URL(r.url).origin))].filter((o) => !o.startsWith("data") && o !== "null");
check("only two destinations: the app itself and the Claude API", hosts.every((h) => h === "http://127.0.0.1:3311" || h === AI), hosts.join(", "));
const leaked = reqs.filter((r) => r.url.startsWith(URL) && (r.url.includes("sk-ant-") || r.body.includes("sk-ant-") || JSON.stringify(r.headers).includes("sk-ant-")));
check("the key was never sent to the zyphcalc server", leaked.length === 0, leaked.map((r) => r.url).join(", "));
check("no page errors", errs.length === 0, errs.join(" | "));

await b.close();
console.log(res.join("\n"));
console.log(`${res.filter((r) => r.startsWith("PASS")).length}/${res.length} passed`);
