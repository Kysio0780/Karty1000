/**
 * QA probe (99de0d0): gdzie ginie player-assign? Log typow wiadomosci
 * DataChannel wysylanych i odbieranych na obu stronach.
 */
import { chromium, type Page } from "@playwright/test";

const APP_URL = "https://kysio0780.github.io/Karty1000/";

const INIT = `
window.__send = [];
window.__recv = [];
const _send = RTCDataChannel.prototype.send;
RTCDataChannel.prototype.send = function (data) {
  try { window.__send.push(String(data).slice(0, 60)); } catch {}
  return _send.call(this, data);
};
const omDesc = Object.getOwnPropertyDescriptor(RTCDataChannel.prototype, 'onmessage');
Object.defineProperty(RTCDataChannel.prototype, 'onmessage', {
  set(fn) {
    this._om = fn;
    this.addEventListener('message', (e) => { try { window.__recv.push(String(e.data).slice(0, 60)); } catch {} });
    if (omDesc && omDesc.set) omDesc.set.call(this, fn);
  },
  get() { return this._om; },
  configurable: true,
});
`;

async function startOffline(page: Page) {
  if (!(await page.locator("#player-name").isVisible().catch(() => false))) {
    await page.locator('button[title="Nowa gra"]').first().click();
    await page.waitForTimeout(400);
  }
  await page.fill("#player-name", "TestQA");
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(800);
}

async function tryClick(page: Page, text: string, timeout = 8000): Promise<boolean> {
  try {
    await page.locator(`button[title="${text}"], button:has-text("${text}")`).first().click({ timeout });
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext();
  await ctx.addInitScript(INIT);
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
  const answerTa = client.locator('textarea[aria-label="Kod odpowiedzi do skopiowania"]');
  await answerTa.waitFor({ state: "visible", timeout: 30000 });
  await client.waitForFunction(
    () => (document.querySelector('textarea[aria-label="Kod odpowiedzi do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0,
    undefined, { timeout: 20000 }
  );
  const answer = await answerTa.inputValue();
  const answerInput = host.locator('textarea[placeholder="WKLEJ KOD ODPOWIEDZI TUTAJ"]');
  await answerInput.waitFor({ state: "visible", timeout: 10000 });
  await answerInput.fill(answer);
  await tryClick(host, "Przetwórz odpowiedź");

  await host.waitForTimeout(12000);
  const out = {
    hostSent: (await host.evaluate(() => (window as any).__send)).filter((s: string) => !s.startsWith('{"type":"ice-candidate"')),
    hostRecv: await host.evaluate(() => (window as any).__recv),
    clientSent: (await client.evaluate(() => (window as any).__send)).filter((s: string) => !s.startsWith('{"type":"ice-candidate"')),
    clientRecv: (await client.evaluate(() => (window as any).__recv)).filter((s: string) => !s.includes('"ice-candidate"')),
  };
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
