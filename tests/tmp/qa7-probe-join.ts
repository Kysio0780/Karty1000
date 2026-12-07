import { chromium } from "@playwright/test";
const INIT = `window.__pcs=[];const O=window.RTCPeerConnection;window.RTCPeerConnection=function(...a){const p=new O(...a);window.__pcs.push(p);return p;};window.RTCPeerConnection.prototype=O.prototype;`;
async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await (await browser.newContext()).newPage();
  await page.addInitScript(INIT);
  await page.goto("https://kysio0780.github.io/Karty1000/", { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(1500);
  const tile = page.locator('button[aria-label="Nowa partia: Tysiąc"]').first();
  console.log("tile count:", await tile.count());
  await tile.click({ timeout: 8000 });
  console.log("clicked");
  await page.waitForTimeout(1500);
  console.log("player-name visible:", await page.locator("#player-name").isVisible().catch(() => false));
  console.log("BODY:", (await page.evaluate(() => document.body.innerText.slice(0, 500))));
  await page.fill("#player-name", "GoscQA");
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(1000);
  console.log("after start BODY:", (await page.evaluate(() => document.body.innerText.slice(0, 300))));
  // wifi
  await page.locator('button:has-text("Gra przez WiFi")').first().click({ timeout: 6000 });
  await page.waitForTimeout(700);
  console.log("wifi BODY:", (await page.evaluate(() => document.body.innerText.slice(0, 600))));
  await browser.close();
}
main().catch(e => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
