import { chromium } from "@playwright/test";
const APP_URL = "https://kysio0780.github.io/Karty1000/";
async function startOffline(page: any, tile: string, name: string) {
  await page.waitForTimeout(1200);
  const tileBtn = page.locator(`button[aria-label="Nowa partia: ${tile}"]`).first();
  if ((await tileBtn.count()) > 0) { await tileBtn.click({ timeout: 8000 }).catch(() => {}); }
  await page.waitForSelector("#player-name", { state: "visible", timeout: 10000 });
  await page.fill("#player-name", name);
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(1000);
}
async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(1500);
  await startOffline(page, "Pan", "HostQA");
  await page.waitForTimeout(500);
  const btns = await page.evaluate(() => Array.from(document.querySelectorAll("button")).map((b) => ({ t: b.textContent?.trim().slice(0, 40), title: b.getAttribute("title") })));
  console.log("BUTTONS>>> " + JSON.stringify(btns.slice(0, 40)));
  try { await page.locator('button:has-text("Gra przez WiFi")').first().click({ timeout: 5000 }); } catch (e) { console.log("wifi click err " + String(e).slice(0, 120)); }
  await page.waitForTimeout(1000);
  const txt = await page.evaluate(() => document.body.innerText.slice(0, 700));
  console.log("BODY>>> " + txt.replace(/\n/g, " | "));
  const ids = await page.evaluate(() => Array.from(document.querySelectorAll("input")).map((i) => i.id));
  console.log("INPUTS>>> " + JSON.stringify(ids));
  await browser.close();
}
main().catch((e) => { console.error("FATAL", String(e)); process.exit(1); });
