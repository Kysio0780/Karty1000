import { chromium } from "@playwright/test";
const APP_URL = "https://kysio0780.github.io/Karty1000/";
async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(1500);
  const btns = await page.evaluate(() => Array.from(document.querySelectorAll("button")).map((b) => b.getAttribute("aria-label") || b.textContent?.trim().slice(0, 40)));
  console.log("TILES>>> " + JSON.stringify(btns.slice(0, 10)));
  await browser.close();
}
main().catch((e) => { console.error("FATAL", String(e)); process.exit(1); });
