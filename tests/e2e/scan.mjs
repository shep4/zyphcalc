import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--use-file-for-fake-video-capture=/home/claude/bc/upc.y4m"] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ["camera"] });
const p = await ctx.newPage();
const reqs = [];
p.on("request", (r) => r.url().includes("/api/search") && reqs.push(decodeURIComponent(r.url().split("?q=")[1] || "")));
p.on("pageerror", (e) => console.log("pageerror", String(e)));
await p.goto("http://127.0.0.1:3311/");
await p.getByRole("button", { name: /Set up a new profile/ }).click();
await p.getByRole("button", { name: /Next/ }).click();
await p.getByRole("button", { name: /Start logging/ }).click();
await p.locator(".qa", { hasText: "Scan barcode" }).click();
await p.waitForSelector("video");
await p.screenshot({ path: "/home/claude/e2e/shots/v2/scan1.png" });
try {
  await p.waitForSelector("text=How much?", { timeout: 15000 });
  console.log("SCANNED → opened food:", (await p.locator(".sheet-body").innerText()).split("\n")[0]);
} catch { console.log("no decode within 15s"); }
console.log("search requests:", reqs);
await p.screenshot({ path: "/home/claude/e2e/shots/v2/scan2.png" });
await b.close();
