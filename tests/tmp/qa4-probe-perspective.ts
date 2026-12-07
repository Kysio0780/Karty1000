/**
 * QA probe perspektywy klienta (produkcja 9b913df):
 * kto jest oznaczony "to Ty" u klienta w trakcie zywej sesji (przed rozlaczeniem),
 * co widzi na dole (wlasny stolik), czy mpPlayerId=1 renderuje sie poprawnie.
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

async function perspective(page: Page) {
  return page.evaluate(() => {
    const txt = document.body.innerText;
    const toTy = (txt.match(/(.{0,40})to Ty/g) ?? []).map((s) => s.trim().slice(0, 50));
    const panel = Array.from(document.querySelectorAll("*"))
      .filter((el) => el.children.length === 0 && /to Ty/.test(el.textContent ?? ""))
      .map((el) => el.parentElement?.textContent?.trim().slice(0, 60) ?? "");
    const bottom = document.querySelector(".human-seat")?.textContent?.trim().slice(0, 80) ?? null;
    return { toTy, panel, bottom, hasDoUgrania: txt.includes("DO UGRANIA") || txt.includes("Do ugrania"), txtSample: txt.slice(0, 400) };
  });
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
  await client.fill("#mp-join-name", "GoscQA");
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
  await host.waitForTimeout(8000);

  const hp = await perspective(host);
  const cp = await perspective(client);
  const out = { host: { toTy: hp.toTy, bottom: hp.bottom }, client: { toTy: cp.toTy, bottom: cp.bottom } };
  console.log(JSON.stringify(out, null, 1));
  fs.writeFileSync(`${ART}/qa4-probe-perspective.json`, JSON.stringify(out, null, 2));
  await client.screenshot({ path: `${ART}/qa4-probe-perspective-client.png` });
  await host.screenshot({ path: `${ART}/qa4-probe-perspective-host.png` });
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
