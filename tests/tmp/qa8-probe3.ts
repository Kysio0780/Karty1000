/** Probe: host tworzy pokój; gość dołącza kodem małymi literami; błędny kod. */
import { chromium } from "@playwright/test";
const APP_URL = "https://kysio0780.github.io/Karty1000/";

async function startOffline(page: any, name: string) {
  await page.waitForTimeout(1200);
  const tile = page.locator('button[aria-label="Nowa partia: Tysiąc"]').first();
  if ((await tile.count()) > 0) { await tile.click({ timeout: 8000 }).catch(() => {}); }
  else { await page.locator('button[title="Nowa gra"]').first().click({ timeout: 5000 }).catch(() => {}); }
  await page.waitForSelector("#player-name", { state: "visible", timeout: 10000 });
  await page.fill("#player-name", name);
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(1000);
}

async function openWifiDialog(page: any) {
  await page.locator('button:has-text("Gra przez WiFi")').first().click({ timeout: 5000 });
  await page.waitForTimeout(800);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const ctxH = await browser.newContext();
  const ctxC = await browser.newContext();
  const host = await ctxH.newPage();
  const guest = await ctxC.newPage();
  await host.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await startOffline(host, "HostQA");
  await openWifiDialog(host);
  await host.fill("#mp-peer-name", "HostQA");
  await host.locator('button:has-text("Utwórz pokój")').first().click({ timeout: 5000 });
  await host.waitForFunction(() => (document.querySelector('.mp-room-code[aria-label="Kod pokoju"]') as HTMLElement)?.textContent?.trim()?.length > 0, undefined, { timeout: 20000 });
  const code = await host.evaluate(() => document.querySelector('.mp-room-code[aria-label="Kod pokoju"]')?.textContent?.trim());
  console.log("HOST CODE>>> " + code);

  // gość
  await guest.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await startOffline(guest, "GoscQA");
  await openWifiDialog(guest);
  await guest.locator('button:has-text("Mam kod — dołączam")').first().click({ timeout: 5000 });
  await guest.waitForTimeout(500);
  await guest.fill("#mp-peer-join-name", "GoscQA");
  await guest.fill("#mp-peer-code", code.toLowerCase());
  const joinDisabled = await guest.locator('button:has-text("Dołącz")').first().isDisabled().catch(() => null);
  console.log("JOIN DISABLED (lowercase, correct): " + joinDisabled);
  await guest.locator('button:has-text("Dołącz")').first().click({ timeout: 5000 });
  await guest.waitForTimeout(3000);
  const txt = await guest.evaluate(() => document.body.innerText.slice(0, 900));
  console.log("GUEST BODY>>> " + txt.replace(/\n/g, " | "));

  // błędny kod: "ABC0EF"
  const g2 = await (await browser.newContext()).newPage();
  await g2.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await startOffline(g2, "Gosc2");
  await openWifiDialog(g2);
  await g2.locator('button:has-text("Mam kod — dołączam")').first().click({ timeout: 5000 });
  await g2.fill("#mp-peer-join-name", "Gosc2");
  await g2.fill("#mp-peer-code", "ABC0EF");
  await g2.waitForTimeout(500);
  const d1 = await g2.inputValue("#mp-peer-code");
  const dis1 = await g2.locator('button:has-text("Dołącz")').first().isDisabled().catch(() => null);
  console.log("INVALID CODE normalized: '" + d1 + "' disabled=" + dis1);
  await g2.fill("#mp-peer-code", "ZZZZZZ");
  await g2.locator('button:has-text("Dołącz")').first().click({ timeout: 5000 }).catch((e) => console.log("join click err " + String(e).slice(0, 80)));
  await g2.waitForTimeout(6000);
  const err = await g2.evaluate(() => document.body.innerText.slice(0, 600));
  console.log("NONEXISTENT BODY>>> " + err.replace(/\n/g, " | "));
  await browser.close();
}
main().catch((e) => { console.error("FATAL", String(e)); process.exit(1); });
