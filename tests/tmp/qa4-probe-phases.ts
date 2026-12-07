/**
 * QA probe (produkcja 9b913df): czy fazy contract/talon/exchange wystepuja
 * w przebiegu 2-ludzkim (próbkowanie stanu hosta co 100 ms) + kto wygrywa licytację.
 */
import { chromium, type Page } from "@playwright/test";
import * as fs from "fs";

const APP_URL = "https://kysio0780.github.io/Karty1000/";
const ART = "artifacts";
fs.mkdirSync(ART, { recursive: true });

async function startOffline(page: Page) {
  if (!(await page.locator("#player-name").isVisible().catch(() => false))) {
    await page.locator('button[title="Nowa gra"]').first().click();
    await page.waitForTimeout(400);
  }
  await page.fill("#player-name", "TestQA");
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(800);
}
async function tryClick(page: Page, text: string, timeout = 6000): Promise<boolean> {
  try {
    await page.locator(`button[title="${text}"], button:has-text("${text}")`).first().click({ timeout });
    return true;
  } catch {
    return false;
  }
}
async function autoAct(page: Page): Promise<string | null> {
  const bid = page.getByRole("button", { name: /^Licytuj/ });
  if ((await bid.count()) > 0 && (await bid.first().isEnabled().catch(() => false))) { await bid.first().click({ timeout: 1500 }).catch(() => {}); return "bid"; }
  const pass = page.getByRole("button", { name: "Pas", exact: true });
  if ((await pass.count()) > 0 && (await pass.first().isEnabled().catch(() => false))) { await pass.first().click({ timeout: 1500 }).catch(() => {}); return "pass"; }
  if (await page.locator('button:has-text("Zabierz musik")').first().isEnabled().catch(() => false)) { await page.locator('button:has-text("Zabierz musik")').first().click({ timeout: 1500 }).catch(() => {}); return "talon"; }
  const give = page.locator('button:has-text("Przekaż karty")');
  if ((await give.count()) > 0) {
    if (await give.first().isEnabled().catch(() => false)) { await give.first().click({ timeout: 1500 }).catch(() => {}); return "exchange-confirm"; }
    const sel = page.locator('button:has(img[src*="cards"]):not([disabled])');
    if ((await sel.count()) >= 2) { await sel.nth(0).click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(150); await sel.nth(1).click({ timeout: 1500 }).catch(() => {}); return "exchange-select"; }
  }
  if (await page.locator('button:has-text("Gram za")').first().isEnabled().catch(() => false)) { await page.locator('button:has-text("Gram za")').first().click({ timeout: 1500 }).catch(() => {}); return "declare"; }
  const card = page.locator('button:has(img[src*="cards"]):not([disabled])');
  if ((await card.count()) > 0) { await card.first().click({ timeout: 1500 }).catch(() => {}); return "play-card"; }
  return null;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext();
  await ctx.setDefaultTimeout(4000);
  const host = await ctx.newPage();
  const client = await ctx.newPage();

  await host.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await host.waitForTimeout(1200);
  await startOffline(host);
  await tryClick(host, "Gra przez WiFi");
  await host.fill("#mp-host-name", "Gospodarz");
  await tryClick(host, "Utwórz salonik");
  await host.waitForFunction(
    () => (document.querySelector('textarea[aria-label="Kod salonika do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0,
    undefined, { timeout: 20000 }
  );
  const offer = await (host.locator('textarea[aria-label="Kod salonika do skopiowania"]') as any).inputValue();

  await client.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await client.waitForTimeout(1200);
  await startOffline(client);
  await tryClick(client, "Gra przez WiFi");
  await tryClick(client, "Chcę dołączyć do salonika");
  await client.fill("#mp-join-name", "Gosc");
  await client.fill("#mp-join-code", offer);
  await tryClick(client, "Dołącz do salonika");
  await client.waitForFunction(
    () => (document.querySelector('textarea[aria-label="Kod odpowiedzi do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0,
    undefined, { timeout: 25000 }
  );
  const answer = await (client.locator('textarea[aria-label="Kod odpowiedzi do skopiowania"]') as any).inputValue();
  const answerInput = host.locator('textarea[placeholder="WKLEJ KOD ODPOWIEDZI TUTAJ"]');
  await answerInput.waitFor({ state: "visible", timeout: 10000 });
  await answerInput.fill(answer);
  await tryClick(host, "Przetwórz odpowiedź");
  await host.waitForFunction(() => (window as any).__pcs === undefined || true, undefined, { timeout: 100 }).catch(() => {});
  await host.waitForTimeout(6000);

  // Próbkowanie stanu hosta co 100 ms do momentu phase=playing + 2 lewy
  const phaseLog: { t: number; phase: string; bid: number | null; dealer: number | null; turn: number | null }[] = [];
  const t0 = Date.now();
  let lastPhase = "";
  let tricks = 0;
  while (Date.now() - t0 < 120000) {
    const raw = await host.evaluate(() => localStorage.getItem("tysiac.table.v1"));
    if (raw) {
      try {
        const s = JSON.parse(raw);
        const key = `${s.phase}|${s.bid}|${s.turn}`;
        if (s.phase !== lastPhase || phaseLog.length === 0) {
          phaseLog.push({ t: (Date.now() - t0) / 1000, phase: s.phase, bid: s.bid ?? null, dealer: s.dealer ?? null, turn: s.turn ?? null });
          lastPhase = s.phase;
        }
        tricks = (s.tricksWon ?? []).reduce((a: number, b: number) => a + b, 0);
      } catch {}
    }
    await autoAct(host);
    await autoAct(client);
    if (tricks >= 2 && lastPhase === "playing") break;
    await host.waitForTimeout(100);
  }
  const summary = { phasesSeen: phaseLog, finalTricks: tricks, elapsedS: ((Date.now() - t0) / 1000).toFixed(1) };
  console.log(JSON.stringify(summary, null, 1));
  fs.writeFileSync(`${ART}/qa4-probe-phases-9b913df.json`, JSON.stringify(summary, null, 2));
  await host.screenshot({ path: `${ART}/qa4-probe-host-end.png` });
  await client.screenshot({ path: `${ART}/qa4-probe-client-end.png` });
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
