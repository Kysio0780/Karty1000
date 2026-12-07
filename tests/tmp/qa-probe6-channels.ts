/**
 * QA probe 6 (99de0d0): pelny przeplyw z logami DataChannel + storage + BroadcastChannel.
 * Bot gra tylko u hosta; klient obserwuje. Pytanie: czy/kim plynie stan do klienta.
 */
import { chromium } from "@playwright/test";
import * as fs from "fs";

const APP_URL = "https://kysio0780.github.io/Karty1000/";

const INIT = `
window.__pcs = [];
window.__chanLog = [];
window.__storeLog = [];
window.__bcLog = [];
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
  window.__chanLog.push({ dir: "API", tag: "createDataChannel", msg: "" });
  hook(ch, "created");
  return ch;
};
const odcDesc = Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype, "ondatachannel");
Object.defineProperty(RTCPeerConnection.prototype, "ondatachannel", {
  set(fn) { odcDesc.set.call(this, (event) => { window.__chanLog.push({ dir: "API", tag: "ondatachannel", msg: "" }); hook(event.channel, "received"); fn(event); }); },
  get() { return odcDesc.get.call(this); },
  configurable: true,
});
["createOffer","createAnswer","setLocalDescription","setRemoteDescription"].forEach((m) => {
  const o = RTCPeerConnection.prototype[m];
  RTCPeerConnection.prototype[m] = function (...a) {
    window.__chanLog.push({ dir: "API", tag: m, msg: "" });
    return o.apply(this, a);
  };
});
const origSet = Storage.prototype.setItem;
Storage.prototype.setItem = function (k, v) {
  if (String(k).startsWith("tysiac")) window.__storeLog.push({ k, len: String(v).length });
  return origSet.call(this, k, v);
};
const OrigBC = window.BroadcastChannel;
window.BroadcastChannel = function (name) {
  const ch = new OrigBC(name);
  window.__bcLog.push({ event: "constructed", name });
  const origPost = ch.postMessage.bind(ch);
  ch.postMessage = (m) => { window.__bcLog.push({ event: "post", name, msg: String(JSON.stringify(m)).slice(0, 70) }); return origPost(m); };
  ch.addEventListener("message", (e) => window.__bcLog.push({ event: "recv", name, msg: String(JSON.stringify(e.data)).slice(0, 70) }));
  return ch;
};
window.BroadcastChannel.prototype = OrigBC.prototype;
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
  await host.waitForTimeout(6000);

  // Bot: tylko host; 45 s
  for (let i = 0; i < 60; i++) {
    const bid = host.getByRole("button", { name: /^Licytuj/ });
    if ((await bid.count()) > 0 && (await bid.first().isEnabled().catch(() => false))) { await bid.first().click({ timeout: 2000 }).catch(() => {}); await host.waitForTimeout(400); continue; }
    const pass = host.getByRole("button", { name: "Pas", exact: true });
    if ((await pass.count()) > 0 && (await pass.first().isEnabled().catch(() => false))) { await pass.first().click({ timeout: 2000 }).catch(() => {}); await host.waitForTimeout(400); continue; }
    for (const t of ["Zabierz musik", "Przekaż karty", "Gram za"]) {
      const b = host.locator(`button:has-text("${t}")`);
      if ((await b.count()) > 0 && (await b.first().isEnabled().catch(() => false))) { await b.first().click({ timeout: 2000 }).catch(() => {}); await host.waitForTimeout(400); }
    }
    const card = host.locator('button:has(img[src*="cards"]):not([disabled])');
    if ((await card.count()) > 0) { await card.first().click({ timeout: 2000 }).catch(() => {}); await host.waitForTimeout(400); }
    await host.waitForTimeout(500);
  }

  const fmt = (log: any[]) => log.map((e: any) => `${e.dir}[${e.tag}] ${e.msg}`);
  const out = {
    hostChan: fmt(await host.evaluate(() => (window as any).__chanLog)),
    clientChan: fmt(await client.evaluate(() => (window as any).__chanLog)),
    hostStore: await host.evaluate(() => (window as any).__storeLog.filter((e: any) => e.k.includes("table"))),
    clientStore: await client.evaluate(() => (window as any).__storeLog.filter((e: any) => e.k.includes("table"))),
    hostBC: fmt(await host.evaluate(() => (window as any).__bcLog)),
    clientBC: fmt(await client.evaluate(() => (window as any).__bcLog)),
    hostPcs: await host.evaluate(() => (window as any).__pcs.map((p: any) => p.connectionState).join("+")),
    clientPcs: await client.evaluate(() => (window as any).__pcs.map((p: any) => p.connectionState).join("+")),
    clientText: (await client.evaluate(() => document.body.innerText)).replace(/\n/g, " | ").slice(0, 500),
    hostText: (await host.evaluate(() => document.body.innerText)).replace(/\n/g, " | ").slice(0, 300),
  };
  fs.writeFileSync("artifacts/qa-probe6-channels.json", JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2).slice(0, 4000));
  await host.screenshot({ path: "artifacts/qa-probe6-host.png" });
  await client.screenshot({ path: "artifacts/qa-probe6-client.png" });
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
