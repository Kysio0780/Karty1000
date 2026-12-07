/** Probe: po starcie offline Tysiąc, opcja „Gra przez WiFi" — co się dzieje. */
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
  page.on("pageerror", (e) => console.log("PAGEERROR: " + String(e)));
  await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(1500);
  await startOffline(page);
  // kliknij „Gra przez WiFi"
  const btns = await page.evaluate(() => Array.from(document.querySelectorAll("button")).map((b) => ({ t: b.textContent?.trim().slice(0, 50), title: b.getAttribute("title"), aria: b.getAttribute("aria-label") })));
  console.log("BUTTONS>>> " + JSON.stringify(btns.slice(0, 50)));
  try {
    await page.locator('button:has-text("Gra przez WiFi")').first().click({ timeout: 5000 });
  } catch (e) { console.log("click wifi err " + String(e).slice(0, 100)); }
  await page.waitForTimeout(1200);
  const txt = await page.evaluate(() => document.body.innerText.slice(0, 1200));
  console.log("BODY>>> " + txt.replace(/\n/g, " | "));
  const inputs = await page.evaluate(() => Array.from(document.querySelectorAll("input,textarea,select")).map((i) => ({ id: i.id, ph: i.placeholder, label: i.getAttribute("aria-label"), type: i.type })));
  console.log("INPUTS>>> " + JSON.stringify(inputs));
  await browser.close();
}
main().catch((e) => { console.error("FATAL", String(e)); process.exit(1); });
