import { chromium } from "@playwright/test";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const appUrl = process.env.APP_URL || "http://127.0.0.1:3000";
const logs = [];
page.on("console", (msg) => logs.push(`${msg.type()}: ${msg.text()}`));
page.on("pageerror", (err) => logs.push(`pageerror: ${err.message}`));

await page.goto(appUrl, { waitUntil: "networkidle" });

await page.getByRole("button", { name: "Preview" }).click();
await page.locator(".dash-root").waitFor({ timeout: 15000 });
await page.getByRole("button", { name: "Close" }).click();

await page.getByRole("button", { name: "New chat" }).click();
await page.getByRole("heading", { name: /New chat/ }).waitFor({ timeout: 5000 });

await page.getByRole("button", { name: "+" }).click();
await page.getByRole("heading", { name: "Skill" }).waitFor({ timeout: 5000 });
await page.getByRole("button", { name: "Cancel" }).click();

await page.getByPlaceholder(/Message the playground/).fill("@d");
await page.locator(".dash-popover").getByRole("button", { name: /US Map Template/ }).waitFor({ timeout: 5000 });

const hmrLogs = logs.filter((line) => line.includes("_next/webpack-hmr") || line.toLowerCase().includes("websocket"));
console.log(JSON.stringify({ ok: true, hmrLogs, logs }, null, 2));
await browser.close();
