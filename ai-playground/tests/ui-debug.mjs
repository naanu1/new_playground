import { chromium } from "@playwright/test";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const appUrl = process.env.APP_URL || "http://127.0.0.1:3000";
const logs = [];
const failed = [];
const badResponses = [];
page.on("console", (msg) => logs.push(`${msg.type()}: ${msg.text()}`));
page.on("pageerror", (err) => logs.push(`pageerror: ${err.message}`));
page.on("requestfailed", (req) => failed.push(`${req.method()} ${req.url()} ${req.failure()?.errorText}`));
page.on("response", (res) => {
  if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`);
});

await page.goto(appUrl, { waitUntil: "networkidle" });
console.log("preview count", await page.locator('[data-action="preview-dashboard"]').count());
console.log("dash count before", await page.locator(".dash-root").count());
await page.locator('[data-action="preview-dashboard"]').click({ force: true });
await page.waitForTimeout(1000);
console.log("dash count after click", await page.locator(".dash-root").count());
console.log("overlay count", await page.locator(".preview-overlay").count());
await page.getByPlaceholder(/Message the playground/).fill("@d");
await page.waitForTimeout(500);
console.log("popover count after @d", await page.locator(".dash-popover").count());
await page.locator('[data-action="new-chat"]').click({ force: true });
await page.waitForTimeout(500);
console.log("heading after new chat", await page.locator(".chat-head h2").innerText());
await page.locator('[data-action="new-skill"]').click({ force: true });
await page.waitForTimeout(500);
console.log("skill modal count", await page.locator(".skill-modal").count());
console.log("body excerpt", (await page.locator("body").innerHTML()).slice(0, 2000));
console.log("logs", logs);
console.log("failed", failed);
console.log("badResponses", badResponses);
await page.screenshot({ path: "tests/ui-debug.png", fullPage: true });
await browser.close();
