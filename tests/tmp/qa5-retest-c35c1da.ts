/**
 * QA re-test c35c1da (produkcja):
 * 2a - nazwa klienta z formularza w playerNames (seat klienta = wpisana nazwa),
 * 2b - marker "to Ty"/"(Ty)" u klienta przy gracz 1 (widok gry + dialog),
 * B  - klient wraca do menu do ~3-5 s po rozlaczeniu (host ~5-6 s),
 * regresja - sesja 60 s+, 0 falszywych toastow, 0 pageerror, rozgrywka end-to-end.
 */
import { chromium, type Page } from "@playwright/test";
import * as fs from "fs";

const APP_URL = "https://kysio0780.github.io/Karty1000/";
const ART = "artifacts";
fs.mkdirSync(ART, { recursive: true });

const CLIENT_NAME = "GoscQA";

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
  ch.send = (d) => { window.__chanLog.push({ dir: "OUT", msg: String(d).slice(0, 160) }); return origSend(d); };
  ch.addEventListener("message", (e) => window.__chanLog.push({ dir: "IN", msg: String(e.data).slice(0, 160) }));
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

const results: Record<string, unknown> = { url: APP_URL, sha: "c35c1da", steps: [] };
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

type Snap = { pcs: string; toast: string | null; table: { phase: string; bid: number; tricks: number } | null; seat: string | null; panel: string | null };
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
    // Prawy panel "Przy stoliku": lista graczy z ew. "to Ty"
    const aside = Array.from(document.querySelectorAll("aside, .sidebar, [class*=score]"))
      .map((el) => (el.textContent ?? "").slice(0, 400))
      .find((t) => t.includes("to Ty")) ?? null;
    return {
      pcs: (window as any).__pcs.map((p: RTCPeerConnection) => p.connectionState).join("+"),
      toast: document.querySelector(".mp-disconnect-toast")?.textContent?.slice(0, 70) ?? null,
      table,
      seat: seatEl?.textContent?.slice(0, 40) ?? null,
      panel: aside,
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
  await client.fill("#mp-join-name", CLIENT_NAME);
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
  await host.waitForFunction(() => (window as any).__pcs.some((p: RTCPeerConnection) => p.connectionState === "connected"), undefined, { timeout: 20000 }).catch(() => {});
  step("connection", {
    hostPcs: (await snap(host, true)).pcs,
    clientPcs: (await snap(client, false)).pcs,
  });
  await shot(host, "qa5-01-host-connected");
  await shot(client, "qa5-02-client-connected");

  // ===== Stabilnosc 15 s =====
  const stability: unknown[] = [];
  let deathAt: string | null = null;
  let falseToast: string | null = null;
  const tStab = Date.now();
  while (Date.now() - tStab < 15000) {
    const h = await snap(host, true);
    const c = await snap(client, false);
    const t = ((Date.now() - tStab) / 1000).toFixed(1);
    const alive = h.pcs.includes("connected") || c.pcs.includes("connected");
    if (!alive && !deathAt) { deathAt = t; stability.push({ t, event: "DEAD" }); }
    if ((h.toast || c.toast) && !falseToast) { falseToast = h.toast ? "host" : "client"; stability.push({ t, event: "TOAST" }); }
    await host.waitForTimeout(500);
  }
  const endStab = await Promise.all([snap(host, true), snap(client, false)]);
  step("stability-15s", { deathAt, falseToast, finalHostPcs: endStab[0].pcs, finalClientPcs: endStab[1].pcs, events: stability });

  // ===== 2a: nazwa klienta + 2b: markery =====
  const clientChan = await client.evaluate(() => (window as any).__chanLog);
  const hostChan = await host.evaluate(() => (window as any).__chanLog);
  const assignMsg = clientChan.find((e: any) => e.dir === "IN" && e.msg.includes("player-assign"))?.msg ?? null;
  const hs = await snap(host, true);
  const cs = await snap(client, false);
  const handLabels = await client.evaluate(() =>
    Array.from(document.querySelectorAll('button:has(img[src*="cards"])')).slice(0, 12).map((b) => b.getAttribute("aria-label"))
  );
  step("2a-name", {
    assignMsgContainsClientName: assignMsg?.includes(CLIENT_NAME) ?? false,
    clientSeat: cs.seat,
    clientSeatIsEnteredName: (cs.seat ?? "").includes(CLIENT_NAME),
    hostPanelHasClientName: (hs.panel ?? "").includes(CLIENT_NAME),
    hostSeat: hs.seat,
    handDistinct: new Set(handLabels.filter(Boolean)).size,
  });
  await shot(client, "qa5-03-client-seat");
  await shot(host, "qa5-04-host-panel");

  // 2b: marker "to Ty" w widoku gry klienta — obok ktorej nazwy
  const clientMarkers = await client.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll("strong, span"))
      .filter((el) => /to Ty/.test(el.textContent ?? "") && (el.textContent ?? "").length < 80);
    return nodes.map((el) => el.textContent?.trim().slice(0, 60));
  });
  // 2b: marker "(Ty)" w dialogu multiplayer klienta
  await tryClick(client, "Gra przez WiFi", 4000);
  await client.waitForTimeout(700);
  const dialogText = await client.evaluate(() => {
    const dlg = document.querySelector("[role=dialog], .modal, .dialog") ?? document.body;
    return dlg.textContent?.slice(0, 600) ?? "";
  });
  const tyIdx: number[] = [];
  (dialogText.match(/(\S[\S ]{0,20})\(Ty\)/g) ?? []).forEach(() => {});
  const closeBtn = client.locator('button[aria-label="Zamknij okno"]').first();
  if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click().catch(() => {});
  await client.waitForTimeout(400);
  step("2b-markers", { gameViewMarkers: clientMarkers, dialogHasTy: dialogText.includes("(Ty)"), dialogAroundTy: (dialogText.match(/.{0,30}\(Ty\)/g) ?? []).slice(0, 3) });
  await shot(client, "qa5-05-client-dialog");

  // ===== Regresja: rozgrywka 60 s+ =====
  const timeline: unknown[] = [];
  let maxTricks = 0;
  let sawTalon = false;
  let sawPlaying = false;
  let actions = 0;
  let actionsClient = 0;
  let sessionBroken = false;
  let gameplayToast: string | null = null;
  const tStart = Date.now();
  while (Date.now() - tStart < 100000) {
    const h = await snap(host, true);
    const c = await snap(client, false);
    if (h.table) {
      maxTricks = Math.max(maxTricks, h.table.tricks);
      if (h.table.phase === "talon" || h.table.phase === "exchange") sawTalon = true;
      if (h.table.phase === "playing" || h.table.phase === "trickEnd") sawPlaying = true;
    }
    const elapsed = (Date.now() - tStart) / 1000;
    const alive = h.pcs.includes("connected") || c.pcs.includes("connected");
    if (!alive && elapsed > 8) { sessionBroken = true; timeline.push({ t: elapsed.toFixed(1), event: "SESSION_DEAD" }); break; }
    if (h.toast || c.toast) { gameplayToast = h.toast ? "host" : "client"; timeline.push({ t: elapsed.toFixed(1), event: "TOAST" }); }
    const last = (timeline as any[])[(timeline as any[]).length - 1];
    if (!last || !last.t || elapsed - Number(last.t) >= 15) {
      timeline.push({ t: elapsed.toFixed(1), phase: h.table?.phase ?? null, bid: h.table?.bid ?? null, tricks: h.table?.tricks ?? null, seatC: c.seat });
    }
    const a1 = await autoAct(host); if (a1) { actions++; await host.waitForTimeout(250); }
    const a2 = await autoAct(client); if (a2) { actions++; actionsClient++; await client.waitForTimeout(250); }
    if (maxTricks >= 2 && sawPlaying && elapsed > 62) break;
    await host.waitForTimeout(500);
  }
  const aliveSeconds = ((Date.now() - tStart) / 1000).toFixed(1);
  step("gameplay", { sessionBroken, gameplayToast, aliveSeconds, sawTalon, sawPlaying, maxTricks, actions, actionsClient, timeline });
  await shot(host, "qa5-06-host-lategame");
  await shot(client, "qa5-07-client-lategame");

  // ===== B: rozlaczenie klienta -> menu do 3-5 s =====
  const bT0 = Date.now();
  await client.evaluate(() => {
    (window as any).__pcs.filter((p: RTCPeerConnection) => p.connectionState !== "closed").forEach((p: RTCPeerConnection) => p.close());
  });
  const bTimeline: unknown[] = [];
  let clientMenuAtMs: number | null = null;
  let hostMenuAtMs: number | null = null;
  let cToast: string | null = null;
  let hToast: string | null = null;
  while (Date.now() - bT0 < 20000) {
    const t = Date.now() - bT0;
    const h = await snap(host, true);
    const c = await snap(client, false);
    if (c.toast && !cToast) cToast = c.toast;
    if (h.toast && !hToast) hToast = h.toast;
    const clientMenu = await client.evaluate(() => document.body.innerText.includes("Gra z komputerem") && !document.body.innerText.includes("Rozdanie 01"));
    const hostMenu = await host.evaluate(() => document.body.innerText.includes("Gra z komputerem") && !document.body.innerText.includes("Rozdanie 01"));
    if (clientMenu && clientMenuAtMs === null) clientMenuAtMs = t;
    if (hostMenu && hostMenuAtMs === null) hostMenuAtMs = t;
    if (t % 1000 < 550) bTimeline.push({ t, clientMenu, hostMenu, toastC: c.toast, toastH: h.toast });
    if (clientMenuAtMs !== null && hostMenuAtMs !== null) break;
    await client.waitForTimeout(400);
  }
  const clientTableAfter = await client.evaluate(() => localStorage.getItem("tysiac.table.v1"));
  step("B-disconnect", { cToast, hToast, clientMenuAtMs, hostMenuAtMs, clientTableAfterDisconnect: clientTableAfter, timeline: bTimeline.slice(0, 14) });
  await shot(client, "qa5-08-client-after-disconnect");
  await shot(host, "qa5-09-host-after-disconnect");

  step("errors", {
    host: await host.evaluate(() => (window as any).__errors),
    client: await client.evaluate(() => (window as any).__errors),
  });

  fs.writeFileSync(`${ART}/qa5-retest-c35c1da.json`, JSON.stringify(results, null, 2));
  console.log("[done]");
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
