/** QA a1f5c1c — Tysiąc: kod pokoju (PeerJS), rozgrywka, sanityzacja, rozłączenie. */
import { chromium, type Page } from "@playwright/test";
import * as fs from "fs";
import { APP_URL, INIT, step, shot, startGameOffline, snap, markers, errors, tryClick } from "./qa7-helpers";

const ART = "artifacts";
fs.mkdirSync(ART, { recursive: true });
const results: Record<string, unknown> = { url: APP_URL, sha: "a1f5c1c", game: "tysiac", steps: [] };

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
    const nSel = Math.min(await sel.count(), 3);
    if (nSel >= 2) { for (let i = 0; i < nSel; i++) { await sel.nth(i).click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(150); } return "exchange-select"; }
  }
  if (await page.locator('button:has-text("Gram za")').first().isEnabled().catch(() => false)) { await page.locator('button:has-text("Gram za")').first().click({ timeout: 1500 }).catch(() => {}); return "declare"; }
  const card = page.locator('button:has(img[src*="cards"]):not([disabled])');
  if ((await card.count()) > 0) { await card.first().click({ timeout: 1500 }).catch(() => {}); return "play-card"; }
  return null;
}

async function openWifi(page: Page) {
  await tryClick(page, "Gra przez WiFi", 6000);
  await page.waitForTimeout(700);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const ctxH = await browser.newContext();
  await ctxH.addInitScript(INIT);
  const ctxC = await browser.newContext();
  await ctxC.addInitScript(INIT);
  const host = await ctxH.newPage();
  const client = await ctxC.newPage();

  // ===== Host: pokój PeerJS =====
  await host.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await startGameOffline(host, "Tysiąc", "HostQA");
  await openWifi(host);
  await host.fill("#mp-peer-name", "HostQA");
  await tryClick(host, "Utwórz pokój");
  await host.waitForFunction(() => (document.querySelector('.mp-room-code[aria-label="Kod pokoju"]') as HTMLElement)?.textContent?.trim()?.length === 6, undefined, { timeout: 25000 }).catch(() => {});
  const roomCode = await host.evaluate(() => document.querySelector('.mp-room-code[aria-label="Kod pokoju"]')?.textContent?.trim() ?? null);
  const hostQr = await host.evaluate(() => {
    const img = document.querySelector("img.mp-qr-image") as HTMLImageElement | null;
    return img ? { loaded: img.complete && img.naturalWidth > 0, w: img.naturalWidth } : null;
  });
  step(results, "host-room-code", { roomCode, validFormat: /^[A-Z2-9]{6}$/.test(roomCode ?? ""), hostQr });
  await shot(host, "qa7t-01-host-room");

  // ===== Guest: dołączenie małymi literami =====
  await client.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await startGameOffline(client, "Tysiąc", "GoscQA");
  await openWifi(client);
  await tryClick(client, "Mam kod — dołączam");
  await client.fill("#mp-peer-join-name", "GoscQA");
  await client.fill("#mp-peer-code", (roomCode ?? "").toLowerCase());
  await tryClick(client, "Dołącz", 5000);
  // oba czekają na connected
  await host.waitForFunction(() => (window as any).__pcs.some((p: RTCPeerConnection) => p.connectionState === "connected"), undefined, { timeout: 30000 }).catch(() => {});
  await client.waitForFunction(() => (window as any).__pcs.some((p: RTCPeerConnection) => p.connectionState === "connected"), undefined, { timeout: 15000 }).catch(() => {});
  await host.waitForTimeout(2500);
  const hs = await snap(host);
  const cs = await snap(client);
  const hostStatus = await host.evaluate(() => document.body.innerText.match(/Połączono[^\n]*/)?.[0] ?? null);
  step(results, "connection", { hostPcs: hs.pcs, clientPcs: cs.pcs, hostStatus, codeNormalized: roomCode });
  await shot(host, "qa7t-02-host-connected");
  await shot(client, "qa7t-03-client-connected");

  // Stabilność 10 s
  let deathAt: string | null = null; let falseToast: string | null = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 10000) {
    const h = await snap(host); const c = await snap(client);
    if (!(h.pcs.includes("connected") || c.pcs.includes("connected"))) deathAt = ((Date.now() - t0) / 1000).toFixed(1);
    if ((h.toast || c.toast) && !falseToast) falseToast = h.toast ? "host" : "client";
    await host.waitForTimeout(500);
  }
  step(results, "stability-10s", { deathAt, falseToast });

  // ===== Nazwy + markery =====
  const hBody = await host.evaluate(() => document.body.innerText.slice(0, 2200));
  const cBody = await client.evaluate(() => document.body.innerText.slice(0, 2200));
  step(results, "names-markers", {
    clientSeat: cs.seat,
    clientSeatHasName: (cs.seat ?? "").includes("GoscQA"),
    hostTableHasClientName: hBody.includes("GoscQA"),
    clientTableHasHostName: cBody.includes("HostQA"),
    markersHost: await markers(host),
    markersClient: await markers(client),
  });
  await shot(host, "qa7t-04-host-names");
  await shot(client, "qa7t-05-client-names");

  // ===== Rozgrywka end-to-end =====
  const timeline: unknown[] = [];
  let maxTricks = 0, sawTalon = false, sawPlaying = false, actions = 0, actionsClient = 0, broken = false, gameplayToast: string | null = null;
  const tStart = Date.now();
  while (Date.now() - tStart < 150000) {
    const h = await snap(host); const c = await snap(client);
    const hTableRaw = await host.evaluate(() => { try { const s = JSON.parse(localStorage.getItem("tysiac.table.v1") ?? "null"); return s ? { phase: s.phase, tricks: (s.tricksWon ?? []).reduce((a: number, b: number) => a + b, 0) } : null; } catch { return null; } });
    if (hTableRaw) {
      maxTricks = Math.max(maxTricks, hTableRaw.tricks);
      if (["talon", "exchange"].includes(hTableRaw.phase)) sawTalon = true;
      if (["playing", "trickEnd"].includes(hTableRaw.phase)) sawPlaying = true;
    }
    const elapsed = (Date.now() - tStart) / 1000;
    if (!(h.pcs.includes("connected") || c.pcs.includes("connected")) && elapsed > 8) { broken = true; break; }
    if ((h.toast || c.toast) && !gameplayToast) gameplayToast = h.toast ? "host" : "client";
    const last = (timeline as any[]).at(-1);
    if (!last || !last.t || elapsed - Number(last.t) >= 25) timeline.push({ t: elapsed.toFixed(0), phase: hTableRaw?.phase ?? null, tricks: hTableRaw?.tricks ?? null });
    const a1 = await autoAct(host); if (a1) { actions++; await host.waitForTimeout(250); }
    const a2 = await autoAct(client); if (a2) { actions++; actionsClient++; await client.waitForTimeout(250); }
    if (maxTricks >= 2 && sawPlaying && elapsed > 45) break;
    await host.waitForTimeout(500);
  }
  step(results, "gameplay", { broken, gameplayToast, aliveSeconds: ((Date.now() - tStart) / 1000).toFixed(1), sawTalon, sawPlaying, maxTricks, actions, actionsClient, timeline });
  await shot(host, "qa7t-06-host-lategame");
  await shot(client, "qa7t-07-client-lategame");

  // ===== Sanityzacja: wiadomości sieciowe + DOM gościa =====
  const chanLog = await client.evaluate(() => (window as any).__chanLog);
  const stateUpdates = chanLog.filter((e: any) => e.dir === "IN" && e.msg.includes("state-update"));
  let sanitization: unknown = { stateUpdatesReceived: stateUpdates.length };
  if (stateUpdates.length > 0) {
    try {
      const last = JSON.parse(stateUpdates.at(-1).msg);
      const hands = last.state?.hands ?? last.hands;
      if (hands) {
        const report = hands.map((h: any[], i: number) => ({
          seat: i,
          size: h.length,
          allHidden: h.every((c: any) => c.hidden === true),
        }));
        sanitization = { stateUpdatesReceived: stateUpdates.length, hands: report, guestOwnHandVisible: report[1]?.allHidden === false, opponentsHidden: report[0]?.allHidden === true && report[2]?.allHidden === true };
      } else {
        sanitization = { stateUpdatesReceived: stateUpdates.length, note: "brak hands w wiadomości", keys: Object.keys(last) };
      }
    } catch (e) { sanitization = { stateUpdatesReceived: stateUpdates.length, parseError: String(e).slice(0, 120) }; }
  }
  const domHands = await client.evaluate(() => ({
    ownHandCards: document.querySelectorAll(".human-hand button img").length,
    hiddenHands: document.querySelectorAll(".hidden-hand, .hidden-card").length,
    anyCardImgsOutsideOwnHand: Array.from(document.querySelectorAll("img[src*=cards]")).filter((img) => !(img.closest(".human-hand") ?? img.closest('[class*="own"]'))).length,
  }));
  step(results, "sanitization", { network: sanitization, dom: domHands });
  await shot(client, "qa7t-08-client-sanitized");

  // ===== Rozłączenie: zamknięcie karty gościa =====
  const bT0 = Date.now();
  const guestUrl = client.url();
  const guestErrors = await errors(client);
  const guestChanCounts = await client.evaluate(() => {
    const log = (window as any).__chanLog;
    return { total: log.length, IN: log.filter((e: any) => e.dir === "IN").length, api: log.filter((e: any) => e.dir === "API").length };
  });
  await client.close();
  let hostStartPageAt: number | null = null;
  let hostNotice: string | null = null;
  while (Date.now() - bT0 < 20000) {
    const onStart = await host.evaluate(() => !!document.querySelector('[aria-label="Lista gier"]') || document.body.innerText.includes("Kontynuuj"));
    const dlg = await host.evaluate(() => document.body.innerText.includes("Rozpocząć nową grę"));
    if ((onStart || dlg) && hostStartPageAt === null) {
      hostStartPageAt = Date.now() - bT0;
      hostNotice = await host.evaluate(() => document.body.innerText.slice(0, 700));
    }
    if (hostStartPageAt !== null && Date.now() - bT0 > 8000) break;
    await host.waitForTimeout(500);
  }
  step(results, "B-disconnect-guest-closed", { guestUrlBeforeClose: guestUrl.slice(0, 60), hostStartPageAtMs: hostStartPageAt, hostViewExcerpt: hostNotice?.slice(0, 400) ?? null, guestChanCounts, guestNotice: await host.evaluate(() => document.body.innerText.includes("Połączenie utracone") || document.body.innerText.includes("utraco") || document.body.innerText.match(/utracone/i)?.[0] ?? null) });
  await shot(host, "qa7t-09-host-after-guest-close");

  step(results, "errors", { host: await errors(host) });
  fs.writeFileSync(`${ART}/qa7-tysiac.json`, JSON.stringify(results, null, 2));
  console.log("[done]");
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
