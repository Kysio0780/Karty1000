/** QA a1f5c1c — błędy kodów: zły format, nieistniejący pokój, 60 s bez gościa (Tysiąc PeerJS). */
import { chromium, type Page } from "@playwright/test";
import * as fs from "fs";

const APP_URL = "https://kysio0780.github.io/Karty1000/";
const ART = "artifacts";
fs.mkdirSync(ART, { recursive: true });

const results: Record<string, unknown> = { url: APP_URL, sha: "a1f5c1c", game: "tysiac-errs", steps: [] };
function step(name: string, data: unknown) {
  (results.steps as unknown[]).push({ name, data });
  console.log(`[step] ${name}: ${JSON.stringify(data).slice(0, 900)}`);
}

async function startOffline(page: Page, name: string) {
  await page.waitForTimeout(1200);
  const tileBtn = page.locator('button[aria-label="Nowa partia: Tysiąc"]').first();
  if ((await tileBtn.count()) > 0) { await tileBtn.click({ timeout: 8000 }).catch(() => {}); }
  await page.waitForSelector("#player-name", { state: "visible", timeout: 10000 });
  await page.fill("#player-name", name);
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(1000);
  const wifi = page.locator('button:has-text("Gra przez WiFi")').first();
  if ((await wifi.count()) > 0) { await wifi.click({ timeout: 5000 }).catch(() => {}); }
  await page.waitForTimeout(800);
}

async function main() {
  const browser = await chromium.launch({ headless: true });

  // ===== E1: zły format kodu (ABC0EF -> 5 znaków po usunięciu 0) =====
  {
    const page = await browser.newPage();
    await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startOffline(page, "Gosc2");
    await page.locator('button:has-text("Mam kod — dołączam")').first().click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);
    await page.fill("#mp-peer-join-name", "Gosc2");
    await page.fill("#mp-peer-code", "ABC0EF");
    await page.waitForTimeout(500);
    const val = await page.inputValue("#mp-peer-code");
    const disabled = await page.locator('button:has-text("Dołącz")').first().isDisabled().catch(() => null);
    step("e1-invalid-code", { inputValue: val, joinDisabled: disabled });
    await page.close();
  }

  // ===== E2: nieistniejący pokój (ZZZZZZ) =====
  {
    const page = await browser.newPage();
    await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startOffline(page, "Gosc3");
    await page.locator('button:has-text("Mam kod — dołączam")').first().click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);
    await page.fill("#mp-peer-join-name", "Gosc3");
    await page.fill("#mp-peer-code", "ZZZZZZ");
    await page.locator('button:has-text("Dołącz")').first().click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(6000);
    const errEl = await page.evaluate(() => document.querySelector(".mp-error")?.textContent?.trim() ?? null);
    const toast = await page.evaluate(() => document.querySelector(".mp-disconnect-toast")?.textContent?.trim() ?? null);
    const bodySnippet = await page.evaluate(() => document.body.innerText.slice(0, 400));
    step("e2-nonexistent-room", { mpError: errEl, toast, bodySnippet: bodySnippet.replace(/\n/g, " | ") });
    await page.close();
  }

  // ===== E3: 60 s bez gościa po utworzonym pokoju (host) =====
  {
    const page = await browser.newPage();
    await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startOffline(page, "HostQA");
    await page.locator('button:has-text("Gra przez WiFi")').first().click({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(800);
    await page.fill("#mp-peer-name", "HostQA");
    await page.locator('button:has-text("Utwórz pokój")').first().click({ timeout: 5000 }).catch(() => {});
    await page.waitForFunction(() => /^[A-Z2-9]{6}$/.test(((document.querySelector('.mp-room-code[aria-label="Kod pokoju"]') as HTMLElement)?.textContent || "").trim()), undefined, { timeout: 20000 });
    // czekamy 65 s, śledzimy zmiany tekstu
    let last = "";
    const seen: string[] = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 65000) {
      await page.waitForTimeout(5000);
      const txt = await page.evaluate(() => document.body.innerText);
      if (txt !== last) { seen.push(txt.replace(/\n/g, " | ").slice(0, 500)); last = txt; }
    }
    step("e3-60s-no-guest", { changes: seen.slice(-6) });
    await page.close();
  }

  fs.writeFileSync(`${ART}/qa8-errs.json`, JSON.stringify(results, null, 2));
  console.log("[done]");
  await browser.close();
}
main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
