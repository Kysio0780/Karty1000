import { chromium } from "@playwright/test";
const INIT = `window.__errors=[];`;
async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await page.addInitScript(INIT);
  await page.goto("https://kysio0780.github.io/Karty1000/", { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(2500);
  console.log("URL:", page.url());
  console.log("BODY:", (await page.evaluate(() => document.body.innerText.slice(0, 800))));
  const tiles = await page.evaluate(() => Array.from(document.querySelectorAll("button")).map(b => ({ label: b.getAttribute("aria-label"), title: b.getAttribute("title"), text: b.textContent?.trim().slice(0, 40), visible: !!(b as HTMLElement).offsetParent })));
  console.log("TILES:", JSON.stringify(tiles.filter(t => t.visible), null, 0).slice(0, 1500));
  await browser.close();
}
main().catch(e => { console.error("FATAL", String(e).slice(0, 200)); process.exit(1); });
