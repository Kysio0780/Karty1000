/**
 * QA probe 2 (produkcja 65d8c3b): os czasu zycia polaczenia — poll co 500 ms
 * stanow PC i toastow na obu stronach, od connectu, przez ture klienta, do 15 s po.
 */
import { chromium, type Page } from "@playwright/test";

const APP_URL = "https://kysio0780.github.io/Karty1000/";

const INIT = `
window.__pcs = [];
const Orig = window.RTCPeerConnection;
window.RTCPeerConnection = function (...args) {
  const pc = new Orig(...args);
  window.__pcs.push(pc);
  return pc;
};
window.RTCPeerConnection.prototype = Orig.prototype;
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

function snap(page: Page) {
  return page.evaluate(() => ({
    pcs: (window as any).__pcs.map((p: RTCPeerConnection) => p.connectionState).join("+"),
    toast: document.querySelector(".mp-disconnect-toast")?.textContent?.slice(0, 60) ?? null,
    phase: (() => { const m = document.body.innerText.match(/LICYTACJ|ROZDANIE|MUSIK|WYMIANA|GRA W TOKU/); return m ? m[0] : null; })(),
  }));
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

  // Poll co 500 ms przez 45 s; kliknij BID po stronie klienta gdy widoczny.
  const log: string[] = [];
  let bidClicked = false;
  let bidAt = -1;
  for (let i = 0; i < 90; i++) {
    if (!bidClicked) {
      const bidBtn = client.getByRole("button", { name: /^Licytuj/ });
      if ((await bidBtn.count()) > 0 && (await bidBtn.first().isVisible().catch(() => false))) {
        await bidBtn.first().click().catch(() => {});
        bidClicked = true;
        bidAt = i;
        log.push(`t=${(i * 0.5).toFixed(1)}s CLIENT CLICKED BID`);
      }
    }
    const [h, c] = await Promise.all([snap(host), snap(client)]);
    const line = `t=${(i * 0.5).toFixed(1)}s H[pcs=${h.pcs} toast=${h.toast === null ? "-" : "TOAST:" + h.toast} ph=${h.phase}] C[pcs=${c.pcs} toast=${c.toast === null ? "-" : "TOAST:" + c.toast} ph=${c.phase}]`;
    if (i % 4 === 0 || line.includes("TOAST") || line.includes("closed") || line.includes("connecting") || line.includes("CLICKED")) log.push(line);
    await host.waitForTimeout(500);
  }
  console.log(log.join("\n"));
  console.log("bidClicked:", bidClicked, "bidAt t=", bidAt < 0 ? "-" : (bidAt * 0.5).toFixed(1) + "s");
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
