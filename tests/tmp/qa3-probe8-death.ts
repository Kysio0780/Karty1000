/** Probe8: dokladny moment smierci sesji po player-assign (f30b0e0) + zachowanie klienta po rozlaczeniu. */
import { chromium, type Page } from "@playwright/test";
import * as fs from "fs";

const APP_URL = "https://kysio0780.github.io/Karty1000/";
fs.mkdirSync("artifacts", { recursive: true });

const INIT = `
window.__pcs = [];
window.__chanLog = [];
const OrigPC = window.RTCPeerConnection;
window.RTCPeerConnection = function (...args) {
  const pc = new OrigPC(...args);
  pc.addEventListener("connectionstatechange", () => window.__chanLog.push({ dir: "PC", msg: pc.connectionState }));
  window.__pcs.push(pc);
  return pc;
};
window.RTCPeerConnection.prototype = OrigPC.prototype;
const hook = (ch) => {
  const origSend = ch.send.bind(ch);
  ch.send = (d) => { window.__chanLog.push({ dir: "OUT", msg: String(d).slice(0, 80) }); return origSend(d); };
  ch.addEventListener("message", (e) => window.__chanLog.push({ dir: "IN", msg: String(e.data).slice(0, 80) }));
};
const origCreate = RTCPeerConnection.prototype.createDataChannel;
RTCPeerConnection.prototype.createDataChannel = function (...a) {
  const ch = origCreate.apply(this, a);
  window.__chanLog.push({ dir: "API", msg: "createDataChannel" });
  hook(ch);
  return ch;
};
const odcDesc = Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype, "ondatachannel");
Object.defineProperty(RTCPeerConnection.prototype, "ondatachannel", {
  set(fn) { odcDesc.set.call(this, (event) => { window.__chanLog.push({ dir: "API", msg: "ondatachannel" }); hook(event.channel); fn(event); }); },
  get() { return odcDesc.get.call(this); },
  configurable: true,
});
window.__errors = [];
window.addEventListener('pageerror', (e) => window.__errors.push('pageerror: ' + e.message));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('rejection: ' + String(e.reason).slice(0, 150)));
`;

async function tryClick(page: Page, text: string, timeout = 5000): Promise<boolean> {
  try { await page.locator(`button[title="${text}"], button:has-text("${text}")`).first().click({ timeout }); return true; } catch { return false; }
}
async function startOffline(page: Page) {
  if (!(await page.locator("#player-name").isVisible().catch(() => false))) {
    await page.locator('button[title="Nowa gra"]').first().click();
    await page.waitForTimeout(400);
  }
  await page.fill("#player-name", "TestQA");
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(800);
}
type P = { pcs: number; states: string; toast: string | null; seat: string | null; inGame: boolean; menu: boolean };
async function poll(page: Page): Promise<P> {
  return page.evaluate(() => {
    const txt = document.body.innerText;
    return {
      pcs: (window as any).__pcs.length,
      states: (window as any).__pcs.map((p: RTCPeerConnection) => p.connectionState).join("+"),
      toast: document.querySelector(".mp-disconnect-toast")?.textContent?.slice(0, 60) ?? null,
      seat: document.querySelector(".human-seat strong")?.textContent ?? null,
      inGame: txt.includes("Rozdanie"),
      menu: txt.includes("Gra z komputerem") && !txt.includes("Rozdanie"),
    };
  });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext();
  await ctx.setDefaultTimeout(4000);
  await ctx.addInitScript(INIT);
  const host = await ctx.newPage();
  const client = await ctx.newPage();

  await host.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await host.waitForTimeout(1200);
  await startOffline(host);
  await tryClick(host, "Gra przez WiFi");
  await host.fill("#mp-host-name", "Gospodarz");
  await tryClick(host, "Utwórz salonik");
  await host.waitForFunction(() => (document.querySelector('textarea[aria-label="Kod salonika do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0, undefined, { timeout: 20000 });
  const offer = await (host.locator('textarea[aria-label="Kod salonika do skopiowania"]') as any).inputValue();

  await client.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await client.waitForTimeout(1200);
  await startOffline(client);
  await tryClick(client, "Gra przez WiFi");
  await tryClick(client, "Chcę dołączyć do salonika");
  await client.fill("#mp-join-name", "Gosc");
  await client.fill("#mp-join-code", offer);
  await tryClick(client, "Dołącz do salonika");
  await client.waitForFunction(() => (document.querySelector('textarea[aria-label="Kod odpowiedzi do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0, undefined, { timeout: 25000 });
  const answer = await (client.locator('textarea[aria-label="Kod odpowiedzi do skopiowania"]') as any).inputValue();
  const answerInput = host.locator('textarea[placeholder="WKLEJ KOD ODPOWIEDZI TUTAJ"]');
  await answerInput.waitFor({ state: "visible", timeout: 10000 });
  await answerInput.fill(answer);
  await tryClick(host, "Przetwórz odpowiedź");

  const timeline: Array<{ t: number; h: P; c: P }> = [];
  const t0 = Date.now();
  let deadAt: number | null = null;
  while (Date.now() - t0 < 30000) {
    const h = await poll(host);
    const c = await poll(client);
    const t = (Date.now() - t0) / 1000;
    const prev = timeline[timeline.length - 1];
    if (!prev || prev.h.states !== h.states || prev.c.states !== c.states || prev.h.toast !== h.toast || prev.c.toast !== c.toast || prev.h.inGame !== h.inGame || prev.c.inGame !== c.inGame || prev.h.menu !== h.menu || prev.c.menu !== c.menu) {
      timeline.push({ t: Number(t.toFixed(1)), h, c });
      if (!deadAt && t > 2 && (c.states.includes("closed") || c.states.includes("failed") || !c.states.includes("connected"))) deadAt = Number(t.toFixed(1));
    }
    await host.waitForTimeout(400);
  }
  const cLog = await client.evaluate(() => (window as any).__chanLog);
  const hLog = await host.evaluate(() => (window as any).__chanLog);
  const cErr = await client.evaluate(() => (window as any).__errors);
  const hErr = await host.evaluate(() => (window as any).__errors);
  await host.screenshot({ path: "artifacts/qa3-probe8-host-end.png" });
  await client.screenshot({ path: "artifacts/qa3-probe8-client-end.png" });
  fs.writeFileSync("artifacts/qa3-probe8-death.json", JSON.stringify({ deadAt, timeline, cLog, hLog, cErr, hErr }, null, 2));
  console.log(JSON.stringify({ deadAt, timeline, cLogCount: cLog.length, hLogCount: hLog.length, cErr, hErr }, null, 2));
  await browser.close();
}
main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
