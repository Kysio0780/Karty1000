/** Probe: host tworzy pokój, nie ma gościa — co po ~65 s? */
import { chromium } from "@playwright/test";
const APP_URL = "https://kysio0780.github.io/Karty1000/";

async function startOffline(page: any) {
  await page.waitForTimeout(1200);
  const tile = page.locator('button[aria-label="Nowa partia: Tysiąc"]').first();
  if ((await tile.count()) > 0) { await tile.click({ timeout: 8000 }).catch(() => {}); }
  else { await page.locator('button[title="Nowa gra"]').first().click({ timeout: 5000 }).catch(() => {}); }
  await page.waitForSelector("#player-name", { state: "visible", timeout: 10000 });
  await page.fill("#player-name", "HostQA");
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(1000);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(1500);
  await startOffline(page);
  await page.locator('button:has-text("Gra przez WiFi")').first().click({ timeout: 5000 });
  await page.waitForTimeout(800);
  await page.fill("#mp-peer-name", "HostQA");
  await page.locator('button:has-text("Utwórz pokój")').first().click({ timeout: 5000 });
  await page.waitForFunction(() => (document.querySelector('.mp-room-code[aria-label="Kod pokoju"]') as HTMLElement)?.textContent?.trim()?.length > 0, undefined, { timeout: 20000 });
  console.log("room created");
  for (let i = 0; i < 14; i++) {
    await page.waitForTimeout(5000);
    const txt = await page.evaluate(() => document.body.innerText.slice(0, 1500));
    console.log("T+" + (i + 1) + "5s>>> " + txt.replace(/\n/g, " | ").slice(0, 600));
  }
  await browser.close();
}
main().catch((e) => { console.error("FATAL", String(e)); process.exit(1); });
