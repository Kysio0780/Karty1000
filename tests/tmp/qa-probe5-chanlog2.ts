/**
 * QA probe 5 (99de0d0): poprawny log DataChannel (bez lamania natywnych setterow).
 */
import { chromium } from "@playwright/test";

const APP_URL = "https://kysio0780.github.io/Karty1000/";

const INIT = `
window.__pcs = [];
window.__chanLog = [];
const OrigPC = window.RTCPeerConnection;
window.RTCPeerConnection = function (...args) {
  const pc = new OrigPC(...args);
  window.__pcs.push(pc);
  return pc;
};
window.RTCPeerConnection.prototype = OrigPC.prototype;

const hook = (ch, tag) => {
  const origSend = ch.send.bind(ch);
  ch.send = (d) => { window.__chanLog.push({ dir: "OUT", tag, msg: String(d).slice(0, 70) }); return origSend(d); };
  ch.addEventListener("message", (e) => window.__chanLog.push({ dir: "IN", tag, msg: String(e.data).slice(0, 70) }));
};

const origCreate = RTCPeerConnection.prototype.createDataChannel;
RTCPeerConnection.prototype.createDataChannel = function (...a) {
  const ch = origCreate.apply(this, a);
  hook(ch, "created");
  return ch;
};


["createOffer","createAnswer","setLocalDescription","setRemoteDescription"].forEach((m) => {
  const o = RTCPeerConnection.prototype[m];
  RTCPeerConnection.prototype[m] = function (...a) {
    window.__chanLog.push({ dir: "API", tag: m, msg: "" });
    return o.apply(this, a);
  };
});

const odcDesc = Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype, "ondatachannel");
Object.defineProperty(RTCPeerConnection.prototype, "ondatachannel", {
  set(fn) {
    const wrapped = (event) => { hook(event.channel, "received"); fn(event); };
    odcDesc.set.call(this, wrapped);
  },
  get() { return odcDesc.get.call(this); },
  configurable: true,
});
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
  const fmt = (log: any[]) => log.map((e: any) => `${e.dir}[${e.tag}] ${e.msg}`);
  console.log(JSON.stringify({
    hostLog: fmt(await host.evaluate(() => (window as any).__chanLog)),
    clientLog: fmt(await client.evaluate(() => (window as any).__chanLog)),
    hostPcs: await host.evaluate(() => (window as any).__pcs.map((p: any) => p.connectionState).join("+")),
    clientPcs: await client.evaluate(() => (window as any).__pcs.map((p: any) => p.connectionState).join("+")),
    clientText: (await client.evaluate(() => document.body.innerText)).slice(0, 200).replace(/\n/g, " | "),
  }, null, 2));
  const selfTest = await host.evaluate(() => {
    const before = (window as any).__chanLog.length;
    const pc = new (window as any).RTCPeerConnection();
    const ch = pc.createDataChannel("selftest");
    ch.send(JSON.stringify({ type: "selftest" }));
    return { before, after: (window as any).__chanLog.length, pcsTotal: (window as any).__pcs.length };
  });
  console.log("selfTest:", JSON.stringify(selfTest));
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
