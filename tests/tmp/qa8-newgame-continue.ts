import { chromium } from "@playwright/test";
import * as fs from "fs";

const APP_URL = "https://kysio0780.github.io/Karty1000/";
const ART = "artifacts";
fs.mkdirSync(ART, { recursive: true });

const INIT = `
window.__errors = [];
window.addEventListener('pageerror', (e) => window.__errors.push('pageerror: ' + e.message));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('rejection: ' + String(e.reason).slice(0, 200)));
`;

async function autoAct(page: any): Promise<string | null> {
  const bid = page.getByRole("button", { name: /^Licytuj/ });
  if ((await bid.count()) > 0 && (await bid.first().isEnabled().catch(() => false))) { await bid.first().click({ timeout: 1500 }).catch(() => {}); return "bid"; }
  const pass = page.getByRole("button", { name: "Pas", exact: true });
  if ((await pass.count()) > 0 && (await pass.first().isEnabled().catch(() => false))) { await pass.first().click({ timeout: 1500 }).catch(() => {}); return "pass"; }
  if (await page.locator('button:has-text("Zabierz musik")').first().isEnabled().catch(() => false)) { await page.locator('button:has-text("Zabierz musik")').first().click({ timeout: 1500 }).catch(() => {}); return "talon"; }
  const give = page.locator('button:has-text("Przekaż karty")');
  if ((await give.count()) > 0) {
    if (await give.first().isEnabled().catch(() => false)) { await give.first().click({ timeout: 1500 }).catch(() => {}); return "exchange-confirm"; }
    const sel = page.locator('button:has(img[src*="cards"]):not([disabled])');
    const nSel = Math.min(await sel.count(), 3);
    if (nSel >= 2) { for (let i = 0; i < nSel; i++) { await sel.nth(i).click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(150); } return "exchange-select"; }
  }
  const card = page.locator('button:has(img[src*="cards"]):not([disabled])');
  if ((await card.count()) > 0) { await card.first().click({ timeout: 1500 }).catch(() => {}); return "play-card"; }
  return null;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext();
  await ctx.addInitScript(INIT);
  const p = await ctx.newPage();
  await p.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await p.waitForTimeout(1500);
  await p.locator('button[aria-label="Nowa partia: Tysiąc"]').first().click({ timeout: 8000 }).catch(() => {});
  await p.waitForSelector("#player-name", { state: "visible", timeout: 10000 });
  await p.fill("#player-name", "TestQA");
  await p.locator('form button[type="submit"]').first().click();
  await p.waitForTimeout(1000);

  for (let i = 0; i < 6; i++) { await autoAct(p); await p.waitForTimeout(1200); }

  const before = await p.evaluate(() => { try { const s = JSON.parse(localStorage.getItem("tysiac.table.v1") ?? "null"); return { phase: s?.phase, bid: s?.bid ?? null, round: s?.round ?? null }; } catch { return null; } });
  console.log("before:", JSON.stringify(before));

  await p.locator('button:has-text("Nowa gra")').first().click({ timeout: 4000 }).catch(() => {});
  await p.waitForTimeout(600);
  await p.fill("#player-name", "TestQA");
  await p.locator('form button[type="submit"]').first().click();
  await p.waitForTimeout(1500);

  const after = await p.evaluate(() => { const t = document.body.innerText; const s = JSON.parse(localStorage.getItem("tysiac.table.v1") ?? "null"); return { rozdanie01: t.includes("Rozdanie 01") || t.includes("ROZDANIE 01"), scores: (t.match(/0\s*pkt/g) ?? []).length, phase: s?.phase ?? null }; });
  console.log("after:", JSON.stringify(after));
  await p.screenshot({ path: ART + "/qa8-newgame.png" });

  await p.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
  await p.waitForTimeout(2000);
  const cont = await p.evaluate(() => document.body.innerText.includes("Kontynuuj"));
  console.log("continue visible:", cont);
  if (cont) {
    await p.locator('button:has-text("Kontynuuj")').first().click({ timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(2000);
  }

  const restored = await p.evaluate(() => { const t = document.body.innerText; const s = JSON.parse(localStorage.getItem("tysiac.table.v1") ?? "null"); return { phase: s?.phase ?? null, bid: s?.bid ?? null, inGame: t.includes("Rozdanie") || t.includes("Licytuj") }; });
  console.log("restored:", JSON.stringify(restored));
  await p.screenshot({ path: ART + "/qa8-continue.png" });

  const errors = await p.evaluate(() => (window as any).__errors);
  console.log("errors:", errors);

  await browser.close();
}
main().catch(e => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });