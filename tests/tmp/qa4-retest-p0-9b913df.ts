/**
 * QA re-test P0 fix (produkcja 9b913df):
 * mpPlayerId usuniety z deps efektu transportu — player-assign nie niszczy zywego pc.
 * 1. Trwale polaczenie (brak smierci po handshake, brak falszywych toastow).
 * 2. Przydzial gracza u klienta: seat "Gosc", wlasna reka, mpPlayerId STABILNY.
 * 3. Rozgrywka 2-ludzka end-to-end: licytacja, musik, kontrakt, lewy.
 * 4. B: powrot do menu po rozlaczeniu.
 * 5. C: nowa gra offline + zapis localStorage.
 */
import { chromium, type Page } from "@playwright/test";
import * as fs from "fs";

const APP_URL = "https://kysio0780.github.io/Karty1000/";
const ART = "artifacts";
fs.mkdirSync(ART, { recursive: true });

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
  ch.send = (d) => { window.__chanLog.push({ dir: "OUT", msg: String(d).slice(0, 90) }); return origSend(d); };
  ch.addEventListener("message", (e) => window.__chanLog.push({ dir: "IN", msg: String(e.data).slice(0, 90) }));
};
const origCreate = RTCPeerConnection.prototype.createDataChannel;
RTCPeerConnection.prototype.createDataChannel = function (...a) {
  const ch = origCreate.apply(this, a);
  window.__chanLog.push({ dir: "API", msg: "createDataChannel" });
  hook(ch, "created");
  return ch;
};
const odcDesc = Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype, "ondatachannel");
Object.defineProperty(RTCPeerConnection.prototype, "ondatachannel", {
  set(fn) { odcDesc.set.call(this, (event) => { window.__chanLog.push({ dir: "API", msg: "ondatachannel" }); hook(event.channel, "received"); fn(event); }); },
  get() { return odcDesc.get.call(this); },
  configurable: true,
});
window.__errors = [];
window.addEventListener('pageerror', (e) => window.__errors.push('pageerror: ' + e.message));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('rejection: ' + String(e.reason).slice(0, 200)));
`;

const results: Record<string, unknown> = { url: APP_URL, sha: "9b913df", steps: [] };
function step(name: string, data: unknown) {
  (results.steps as unknown[]).push({ name, data });
  console.log(`[step] ${name}: ${JSON.stringify(data)}`);
}
async function shot(page: Page, name: string) {
  await page.screenshot({ path: `${ART}/${name}.png` });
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
async function tryClick(page: Page, text: string, timeout = 6000): Promise<boolean> {
  try {
    await page.locator(`button[title="${text}"], button:has-text("${text}")`).first().click({ timeout });
    return true;
  } catch {
    return false;
  }
}

// Jeden krok automatu; przyciski akcji renderuja sie tylko w turze wlasciciela.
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

type Snap = { pcs: string; toast: string | null; table: { phase: string; bid: number; tricks: number } | null; seat: string | null };
async function snap(page: Page, isHost: boolean): Promise<Snap> {
  return page.evaluate((isHost) => {
    const tableRaw = localStorage.getItem("tysiac.table.v1");
    let table: { phase: string; bid: number; tricks: number } | null = null;
    if (isHost && tableRaw) {
      try {
        const s = JSON.parse(tableRaw);
        table = { phase: s.phase, bid: s.bid, tricks: (s.tricksWon ?? []).reduce((a: number, b: number) => a + b, 0) };
      } catch { table = null; }
    }
    const seatEl = document.querySelector(".human-seat strong");
    return {
      pcs: (window as any).__pcs.map((p: RTCPeerConnection) => p.connectionState).join("+"),
      toast: document.querySelector(".mp-disconnect-toast")?.textContent?.slice(0, 70) ?? null,
      table,
      seat: seatEl?.textContent ?? null,
    };
  }, isHost);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext();
  await ctx.setDefaultTimeout(4000);
  await ctx.addInitScript(INIT);
  const host = await ctx.newPage();
  const client = await ctx.newPage();

  // ===== Dolaczenie =====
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

  // Czekamy na connected obustronnie
  await host.waitForFunction(() => (window as any).__pcs.some((p: RTCPeerConnection) => p.connectionState === "connected"), undefined, { timeout: 20000 }).catch(() => {});
  step("connection", {
    hostPcs: (await snap(host, true)).pcs,
    clientPcs: (await snap(client, false)).pcs,
  });
  await shot(host, "qa4-01-host-connected");
  await shot(client, "qa4-02-client-connected");

  // ===== Stabilnosc po handshake: 15 s probkowania co 500 ms =====
  const stability: unknown[] = [];
  let deathAt: string | null = null;
  let falseToast: string | null = null;
  const tStab = Date.now();
  while (Date.now() - tStab < 15000) {
    const h = await snap(host, true);
    const c = await snap(client, false);
    const t = ((Date.now() - tStab) / 1000).toFixed(1);
    const alive = h.pcs.includes("connected") || c.pcs.includes("connected");
    if (!alive && !deathAt) { deathAt = t; stability.push({ t, event: "DEAD", h: h.pcs, c: c.pcs }); }
    if ((h.toast || c.toast) && !falseToast) { falseToast = h.toast ? "host" : "client"; stability.push({ t, event: "TOAST", h: h.toast, c: c.toast }); }
    await host.waitForTimeout(500);
  }
  const endStab = await Promise.all([snap(host, true), snap(client, false)]);
  step("stability-15s", { deathAt, falseToast, finalHostPcs: endStab[0].pcs, finalClientPcs: endStab[1].pcs, events: stability });
  await shot(host, "qa4-03-host-stable");
  await shot(client, "qa4-04-client-stable");

  // ===== Przydzial gracza: seat, reka, przypisania w kanale =====
  const clientChan = await client.evaluate(() => (window as any).__chanLog);
  const hostChan = await host.evaluate(() => (window as any).__chanLog);
  const assignMsgs = {
    sent: hostChan.filter((e: any) => e.dir === "OUT" && e.msg.includes("player-assign")).length,
    got: clientChan.filter((e: any) => e.dir === "IN" && e.msg.includes("player-assign")).length,
    gotGameStart: clientChan.some((e: any) => e.dir === "IN" && e.msg.includes("game-start")),
  };
  const hs = await snap(host, true);
  const cs = await snap(client, false);
  const handLabels = await client.evaluate(() =>
    Array.from(document.querySelectorAll('button:has(img[src*="cards"])')).slice(0, 12).map((b) => b.getAttribute("aria-label"))
  );
  const distinctHand = new Set(handLabels.filter(Boolean)).size;
  step("A-assignment", {
    ...assignMsgs,
    hostSeat: hs.seat, clientSeatAtAssign: cs.seat,
    clientNotHost: !(cs.seat ?? "").includes("Gospodarz"),
    clientHandDistinct: distinctHand,
    handLabelsSample: handLabels.slice(0, 5),
  });
  await shot(client, "qa4-05-client-seat");

  // ===== Rozgrywka 2-ludzka: oba boty, min. 60 s grywalnosci =====
  const timeline: unknown[] = [];
  let maxTricks = 0;
  let sawContract = false;
  let sawPlaying = false;
  let sawTalonOrExchange = false;
  let actions = 0;
  let actionsClient = 0;
  let sessionBroken = false;
  let gameplayToast: string | null = null;
  const seatSamples: (string | null)[] = [];
  const tStart = Date.now();
  while (Date.now() - tStart < 110000) {
    const h = await snap(host, true);
    const c = await snap(client, false);
    if (h.table) {
      maxTricks = Math.max(maxTricks, h.table.tricks);
      if (h.table.phase === "talon" || h.table.phase === "exchange") sawTalonOrExchange = true;
      if (h.table.phase === "contract") sawContract = true;
      if (h.table.phase === "playing" || h.table.phase === "trickEnd") sawPlaying = true;
    }
    const elapsed = (Date.now() - tStart) / 1000;
    const alive = h.pcs.includes("connected") || c.pcs.includes("connected");
    if (!alive && elapsed > 8) { sessionBroken = true; timeline.push({ t: elapsed.toFixed(1), event: "SESSION_DEAD", h: h.pcs, c: c.pcs }); break; }
    if (h.toast || c.toast) { gameplayToast = h.toast ? "host" : "client"; timeline.push({ t: elapsed.toFixed(1), event: "TOAST", h: h.toast, c: c.toast }); }
    const last = (timeline as any[])[(timeline as any[]).length - 1];
    if (!last || !last.t || elapsed - Number(last.t) >= 10) {
      timeline.push({ t: elapsed.toFixed(1), hPcs: h.pcs, cPcs: c.pcs, phase: h.table?.phase ?? null, bid: h.table?.bid ?? null, tricks: h.table?.tricks ?? null, seatH: h.seat, seatC: c.seat });
    }
    if (Math.floor(elapsed) % 10 === 0) seatSamples.push(c.seat);
    const a1 = await autoAct(host); if (a1) { actions++; await host.waitForTimeout(250); }
    const a2 = await autoAct(client); if (a2) { actions++; actionsClient++; await client.waitForTimeout(250); }
    if (maxTricks >= 2 && sawPlaying && elapsed > 62) break;
    await host.waitForTimeout(500);
  }
  const aliveSeconds = ((Date.now() - tStart) / 1000).toFixed(1);
  step("gameplay", { sessionBroken, gameplayToast, aliveSeconds, sawTalonOrExchange, sawContract, sawPlaying, maxTricks, actions, actionsClient, timeline });
  await shot(host, "qa4-06-host-lategame");
  await shot(client, "qa4-07-client-lategame");

  // ===== B: swiadome rozlaczenie -> powrot do menu =====
  await client.evaluate(() => {
    (window as any).__pcs.filter((p: RTCPeerConnection) => p.connectionState !== "closed").forEach((p: RTCPeerConnection) => p.close());
  });
  const bTimeline: unknown[] = [];
  let hToast = "", cToast = "";
  for (let i = 0; i < 24; i++) {
    await client.waitForTimeout(500);
    const h = await snap(host, true), c = await snap(client, false);
    if (h.toast && !hToast) hToast = h.toast;
    if (c.toast && !cToast) cToast = c.toast;
    const gameGone = (await client.evaluate(() => !document.body.innerText.includes("Rozdanie 01")));
    const menu = await client.evaluate(() => document.body.innerText.includes("Gra z komputerem") && !document.body.innerText.includes("Rozdanie 01"));
    if (i % 2 === 0 || hToast || cToast) bTimeline.push({ t: ((i + 1) * 0.5).toFixed(1), toastH: h.toast, toastC: c.toast, gameGone, menu });
    if (menu) break;
  }
  const clientMenuReached = await client.evaluate(() => document.body.innerText.includes("Gra z komputerem") && !document.body.innerText.includes("Rozdanie 01"));
  step("B-disconnect", { hostToast: hToast, clientToast: cToast, clientMenuReached, timeline: bTimeline.slice(0, 10) });
  await shot(client, "qa4-08-client-after-disconnect");
  await shot(host, "qa4-09-host-after-disconnect");

  // ===== C: Nowa gra offline -> zapis =====
  const formVisible = await client.locator("#player-name").isVisible().catch(() => false);
  if (!formVisible) {
    await tryClick(client, "Nowa gra", 4000);
    await client.waitForTimeout(600);
  }
  await startOffline(client);
  let bid = false;
  for (let i = 0; i < 15 && !bid; i++) {
    const bidBtn = client.getByRole("button", { name: /^Licytuj/ });
    if ((await bidBtn.count()) > 0 && (await bidBtn.first().isVisible().catch(() => false))) { await bidBtn.first().click({ timeout: 1500 }).catch(() => {}); bid = true; break; }
    await client.waitForTimeout(700);
  }
  await client.waitForTimeout(1500);
  step("C-offline-save", {
    formWasVisible: formVisible,
    bid,
    hasTable: await client.evaluate(() => localStorage.getItem("tysiac.table.v1") !== null),
    pcs: (await snap(client, false)).pcs,
  });
  await shot(client, "qa4-10-client-offline");

  step("errors", {
    host: await host.evaluate(() => (window as any).__errors),
    client: await client.evaluate(() => (window as any).__errors),
  });

  fs.writeFileSync(`${ART}/qa4-retest-p0-9b913df.json`, JSON.stringify(results, null, 2));
  console.log("[done]");
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
