import { chromium } from "/workspace/GIO-LONGTAIL-V2/flowmap/node_modules/playwright/index.mjs";
const B = process.env.BASE ?? "http://localhost:3417";
const OUT = process.env.OUT ?? "/workspace/GIO-LONGTAIL-V2/edgelab-assets/screenshots";
import { mkdirSync } from "node:fs"; mkdirSync(OUT, { recursive: true });
const pages = [["01-overview","/"],["02-autopsies","/autopsy"],["03-autopsy-detail","/autopsy/GUWFT7bbLphGrcpAPnnEnBbe1uErv9e6LLC2qPx2wZy1/momentum"],["04-survivorship","/survivorship"],["05-paper","/paper"],["06-reports","/reports"],["08-method","/method"]];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const p = await ctx.newPage();
for (const [n, path] of pages) { await p.goto(B + path, { waitUntil: "networkidle" }); await p.screenshot({ path: OUT + "/" + n + ".png", fullPage: true }); console.log("ok", n); }
await p.goto(B + "/lab", { waitUntil: "networkidle" });
await p.selectOption("select >> nth=0", { index: 0 });
await p.click("text=Run walk-forward + autopsy"); await p.waitForSelector("text=Autopsy findings", { timeout: 30000 });
await p.screenshot({ path: OUT + "/07-lab.png", fullPage: true }); console.log("ok lab");
const rid = await p.evaluate(async () => (await (await fetch("/api/health")).json()));
await p.goto(B + "/reports", { waitUntil: "networkidle" }); const a = await p.$("table a"); if (a) { await a.click(); await p.waitForLoadState("networkidle"); await p.click("text=Verify against Solana devnet").catch(() => {}); await p.waitForSelector("text=/Verified|Not verified/", { timeout: 20000 }).catch(() => {}); await p.screenshot({ path: OUT + "/09-report-verified.png", fullPage: true }); console.log("ok report"); }
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
const mp = await m.newPage(); await mp.goto(B + "/", { waitUntil: "networkidle" }); await mp.screenshot({ path: OUT + "/10-mobile-overview.png" });
await browser.close();
