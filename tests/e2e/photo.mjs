import { chromium } from "playwright-core";
const URL = "http://127.0.0.1:3311/";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const res = [];
const check = (n, ok, i = "") => res.push(`${ok ? "PASS" : "FAIL"}  ${n}${i ? "  — " + i : ""}`);
const errs = [];
const mk = async () => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const p = await c.newPage(); p.on("pageerror", e => errs.push(String(e))); return { c, p }; };
const R = (cmd) => fetch("http://127.0.0.1:4020", { method: "POST", headers: { authorization: "Bearer testtoken" }, body: JSON.stringify(cmd) }).then(r => r.json()).then(j => j.result);
await R(["FLUSH"]);

const { c, p } = await mk();
await p.goto(URL);
await p.getByRole("button", { name: /Set up a new profile/ }).click();
await p.getByPlaceholder("Name").fill("Zyph Test");
await p.getByRole("button", { name: /Next/ }).click();
await p.getByRole("button", { name: /Start logging/ }).click();
await p.waitForSelector(".hero-ring");
check("header shows initials before photo", (await p.locator("header .avatar-in").innerText()) === "ZT");

// photo before sync → local only
await p.locator("header .avatar-btn").click();
await p.locator('input[type=file][accept="image/*"]').setInputFiles("/home/claude/e2e/face.jpg");
await p.waitForSelector("text=Turn on sync to keep it in the cloud");
const local = await p.evaluate(() => JSON.parse(localStorage.getItem("zyphcalc:avatar")));
const dims = await p.evaluate((src) => new Promise(r => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = src; }), local.dataUrl);
check("photo cropped square + resized to 512", dims[0] === 512 && dims[1] === 512, JSON.stringify(dims));
check("photo size small", local.dataUrl.length < 200000, `${Math.round(local.dataUrl.length / 1024)} KB base64`);
check("pending until sync", local.pending === true);
const bigSize = await p.locator(".card .avatar").first().evaluate(e => e.getBoundingClientRect().width);
check("profile photo shown large (112px)", Math.round(bigSize) === 112, String(bigSize));
check("header shows photo", (await p.locator("header .avatar-in img").count()) === 1);

// turn on sync → uploads
await p.getByRole("button", { name: "Turn on sync" }).click();
await p.waitForSelector("text=Photo saved to your profile in the cloud", { timeout: 10000 });
await p.getByRole("button", { name: "Show sync code" }).click();
const code = (await p.locator("code").innerText()).trim();
const keys1 = await R(["KEYS", "zyphcalc:avatar:*"]);
check("server stored one photo", keys1.length === 1, JSON.stringify(keys1));
await p.waitForTimeout(2500); // let profile.avatarId sync

// second device sees it from the server
const d2 = await mk();
await d2.p.goto(URL);
await d2.p.getByRole("button", { name: /enter sync code/ }).click();
await d2.p.getByPlaceholder("zc-…").fill(code);
await d2.p.getByRole("button", { name: "Restore" }).click();
await d2.p.waitForSelector(".hero-ring", { timeout: 10000 });
const src2 = await d2.p.locator("header .avatar-in img").getAttribute("src");
check("2nd device loads photo from server URL", /\/api\/avatar\/[a-f0-9]{32}$/.test(src2 || ""), src2);
const ok2 = await d2.p.evaluate(async (s) => { const r = await fetch(s); return [r.status, r.headers.get("content-type"), r.headers.get("cache-control")]; }, src2);
check("avatar endpoint serves jpeg with long cache", ok2[0] === 200 && ok2[1] === "image/jpeg" && /immutable/.test(ok2[2]), JSON.stringify(ok2));
const loaded = await d2.p.locator("header .avatar-in img").evaluate(i => i.complete && i.naturalWidth);
check("photo actually renders on device 2", loaded === 512, String(loaded));

// change photo on device 2 → old one deleted, device 1 follows
await d2.p.locator("header .avatar-btn").click();
await d2.p.locator('input[type=file][accept="image/*"]').setInputFiles("/home/claude/e2e/face2.png");
await d2.p.waitForSelector("text=Photo saved to your profile in the cloud", { timeout: 10000 });
// the old photo is removed right after the new one is stored — allow that second step a moment
let keys2 = [];
for (let i = 0; i < 25; i++) {
  keys2 = await R(["KEYS", "zyphcalc:avatar:*"]);
  if (keys2.length === 1 && keys2[0] !== keys1[0]) break;
  await d2.p.waitForTimeout(200);
}
check("changing photo replaces old one on server", keys2.length === 1 && keys2[0] !== keys1[0]);
await d2.p.waitForTimeout(2500);
await p.getByRole("button", { name: "Sync now" }).click();
await p.waitForTimeout(1200);
const src1 = await p.locator("header .avatar-in img").getAttribute("src");
check("device 1 switches to the new photo", src1 && src1.endsWith(keys2[0].split(":").pop()), src1);

// remove
await d2.p.getByRole("button", { name: "Remove", exact: true }).click();
await d2.p.waitForTimeout(500);
check("remove deletes server photo", (await R(["KEYS", "zyphcalc:avatar:*"])).length === 0);
check("initials back after remove", (await d2.p.locator("header .avatar-in").innerText()) === "ZT");

// delete all data also removes a photo
await d2.p.locator('input[type=file][accept="image/*"]').setInputFiles("/home/claude/e2e/face.jpg");
await d2.p.waitForSelector("text=Photo saved to your profile in the cloud", { timeout: 10000 });
await d2.p.getByRole("button", { name: /Delete all my data/ }).click();
await d2.p.locator(".sheet input").fill("DELETE");
await d2.p.getByRole("button", { name: /Permanently delete everything/ }).click();
await d2.p.waitForSelector("text=Welcome to");
check("delete-all removes photo from server", (await R(["KEYS", "zyphcalc:avatar:*"])).length === 0 && (await R(["KEYS", "zyphcalc:*"])).filter((k) => !k.startsWith("zyphcalc:rl:")).length === 0);

// bad uploads rejected
const bad = await fetch(URL + "api/avatar", { method: "POST", headers: { "content-type": "application/json", "x-zyphcalc-schema": "2" }, body: JSON.stringify({ code, image: "data:text/html;base64,PHNjcmlwdD4=" }) }).then(r => r.status);
check("non-image upload rejected", bad === 400, String(bad));
const nf = await fetch(URL + "api/avatar/../../sync").then(r => r.status);
check("avatar route rejects bad ids", nf === 404 || nf === 405, String(nf));

console.log(res.join("\n")); console.log(`${res.filter(r => r.startsWith("PASS")).length}/${res.length} passed`); console.log("errors:", errs);
await p.screenshot({ path: "/home/claude/e2e/shots/v3/photo-targets.png" });
await b.close();
