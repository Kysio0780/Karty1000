import { chromium } from "@playwright/test";

const APP_URL = "https://kysio0780.github.io/Karty1000/";

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.locator('button[aria-label="Nowa partia: Tysiąc"]').first().click({ timeout: 8000 }).catch(() => {});
  await page.waitForSelector("#player-name", { state: "visible", timeout: 10000 });
  await page.fill("#player-name", "TestQA");
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(1000);
  
  // Play a few moves
  for (let i = 0; i < 3; i++) {
    const bid = page.getByRole("button", { name: /^Licytuj/ });
    if ((await bid.count()) > 0 && (await bid.first().isEnabled().catch(() => false))) { await bid.first().click({ timeout: 1500 }).catch(() => {}); }
    const pass = page.getByRole("button", { name: "Pas", exact: true });
    if ((await pass.count()) > 0 && (await pass.first().isEnabled().catch(() => false))) { await pass.first().click({ timeout: 1500 }).catch(() => {}); }
    if (await page.locator('button:has-text("Zabierz musik")').first().isEnabled().catch(() => false)) { await page.locator('button:has-text("Zabierz musik")').first().click({ timeout: 1500 }).catch(() => {}); }
    const give = page.locator('button:has-text("Przekaż karty")');
    if ((await give.count()) > 0) { if (await give.first().isEnabled().catch(() => false)) { await give.first().click({ timeout: 1500 }).catch(() => {}); } else { const sel = page.locator('button:has(img[src*="cards"]):not([disabled])'); const nSel = Math.min(await sel.count(), 3); if (nSel >= 2) { for (let j = 0; j < nSel; j++) { await sel.nth(j).click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(150); } } }
    const card = page.locator('button:has(img[src*="cards"]):not([disabled])');
    if ((await card.count()) > 0) { await card.first().click({ timeout: 1500 }).catch(() => {}); }
    await page.waitForTimeout(1200);
  }
  
  const body = await page.evaluate(() => document.body.innerText);
  console.log("BODY:", body.slice(0, 2000));
  
  const buttons = await page.evaluate(() => Array.from(document.querySelectorAll("button")).map(b => ({ text: b.textContent?.trim().slice(0, 50), title: b.title, ariaLabel: b.getAttribute("aria-label"), class: b.className })));
  console.log("BUTTONS:", JSON.stringify(buttons, null, 2));
  
  await browser.close();
}
main().catch(e => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });