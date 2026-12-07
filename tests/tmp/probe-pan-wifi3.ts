import { chromium } from "@playwright/test";

const APP_URL = "https://kysio0780.github.io/Karty1000/";

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.locator('button[aria-label="Nowa partia: Pan"]').first().click();
  await page.waitForTimeout(500);
  await page.locator('.new-game-modes button:has-text("Przez Wi-Fi")').first().click();
  await page.waitForTimeout(800);
  await page.locator('button:has-text("Przejdź do Wi-Fi")').first().click();
  await page.waitForTimeout(800);
  await page.locator('button:has-text("Ręczne połączenie (zaawansowane)")').first().click();
  await page.waitForTimeout(800);
  const body = await page.evaluate(() => document.body.innerText);
  console.log(body.slice(0, 5000));
  // Also check for inputs
  const inputs = await page.evaluate(() => Array.from(document.querySelectorAll("input, textarea")).map(el => ({ id: el.id, placeholder: el.placeholder, ariaLabel: el.getAttribute("aria-label"), type: el.type, class: el.className })));
  console.log("INPUTS:", JSON.stringify(inputs, null, 2));
  await browser.close();
}
main().catch(e => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });