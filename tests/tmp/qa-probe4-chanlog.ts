/**
 * QA probe 4 (99de0d0): log wiadomosci DataChannel na poziomie instancji.
 */
import { chromium } from "@playwright/test";

const APP_URL = "https://kysio0780.github.io/Karty1000/";

const INIT = `
window.__pcs = [];
window.__chanLog = [];
const Orig = window.RTCPeerConnection;
window.RTCPeerConnection = function (...args) {
  const pc = new Orig(...args);
  window.__pcs.push(pc);
  const hook = (ch, tag) => {
    const origSend = ch.send.bind(ch);
    ch.send = (d) => { window.__chanLog.push({ dir: "OUT", tag, t: Date.now(), msg: String(d).slice(0, 80) }); return origSend(d); };
    ch.addEventListener("message", (e) => window.__chanLog.push({ dir: "IN", tag, t: Date.now(), msg: String(e.data).slice(0, 80) }));
  };
  const origCreate = pc.createDataChannel.bind(pc);
  pc.createDataChannel = (...a) => { const ch = origCreate(...a); hook(ch, "host-created"); return ch; };
  let _odc = null;
  Object.defineProperty(pc, "ondatachannel", {
    set(fn) { this._odc = fn; },
    get() {
      const self = this;
      return (event) => { hook(event.channel, "client-received"); if (self._odc) self._odc(event); };
    },
    configurable: true,
  });
  return pc;
};
window.RTCPeerConnection.prototype = Orig.prototype;
`;

async function startOffline(page: any) {
  if (!(await page.locator("#player-name").isVisible().catch(() => false))) {
    await page.locator('button[title="Nowa gra"]').first().click();
    await page.waitForTimeout(400);
  }
  await page.fill("#player-name", "TestQA");
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(800);
}

async function tryClick(page: any, text: string, timeout = 8000): Promise<boolean> {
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

  await host.waitForTimeout(15000);
  const hostLog: string[] = await host.evaluate(() => (window as any).__chanLog.map((e: any) => e.dir + " " + e.msg.slice(0, 60)));
  const clientLog: string[] = await client.evaluate(() => (window as any).__chanLog.map((e: any) => e.dir + " " + e.msg.slice(0, 60)));
  const clientText: string = await client.evaluate(() => document.body.innerText);
  const clientIsGospodarz = clientText.indexOf("to Ty") > -1 && clientText.slice(0, clientText.indexOf("to Ty")).includes("Gospodarz");
  console.log(JSON.stringify({
    hostLog,
    clientLog,
    hostPcs: await host.evaluate(() => (window as any).__pcs.map((p: any) => p.connectionState).join("+")),
    clientPcs: await client.evaluate(() => (window as any).__pcs.map((p: any) => p.connectionState).join("+")),
    clientIsGospodarz,
  }, null, 2));
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
