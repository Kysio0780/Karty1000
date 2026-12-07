/** QA a1f5c1c — Pan: kod pokoju (PeerJS), rozgrywka z AI, sanityzacja, rozłączenie. */
import { chromium, type Page } from "@playwright/test";
import * as fs from "fs";
import { APP_URL, INIT, step, shot, startGameOffline, snap, markers, errors, tryClick } from "./qa7-helpers";

const ART = "artifacts";
fs.mkdirSync(ART, { recursive: true });
const results: Record<string, unknown> = { url: APP_URL, sha: "a1f5c1c", game: "pan", steps: [] };

async function openWifi(page: Page) {
  await tryClick(page, "Gra przez WiFi", 6000);
  await page.waitForTimeout(700);
}

/** Strona startowa -> kafelek Pana -> tryb "Przez Wi-Fi" -> dialog panWifi. */
async function startGameViaWifi(page: Page, tile: string, name: string) {
  await page.waitForTimeout(1500);
  await page.locator(`button[aria-label="Nowa partia: ${tile}"]`).first().click({ timeout: 10000 });
  await page.waitForSelector("#player-name", { state: "visible", timeout: 10000 });
  await page.fill("#player-name", name);
  await page.locator('.new-game-modes button:has-text("Przez Wi-Fi")').first().click({ timeout: 5000 });
  await page.locator('form button[type="submit"]').first().click({ timeout: 5000 });
  await page.waitForSelector("#pan-host-name, #pan-join-name", { state: "visible", timeout: 10000 });
}

async function autoActPan(page: Page): Promise<string | null> {
  const zagraj = page.locator('button:has-text("Zagraj kartę")');
  const wez = page.locator('button[class*="button"]:has-text("Weź")');
  if ((await zagraj.count()) > 0 && (await zagraj.first().isEnabled().catch(() => false))) {
    const card = page.locator(".human-hand button:not([disabled])");
    if ((await card.count()) > 0) { await card.first().click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(200); }
    await zagraj.first().click({ timeout: 1500 }).catch(() => {});
    return "play";
  }
  if ((await wez.count()) > 0 && (await wez.first().isEnabled().catch(() => false))) { await wez.first().click({ timeout: 1500 }).catch(() => {}); return "take"; }
  return null;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const ctxH = await browser.newContext();
  await ctxH.addInitScript(INIT);
  const ctxC = await browser.newContext();
  await ctxC.addInitScript(INIT);
  const host = await ctxH.newPage();
  const client = await ctxC.newPage();

  // ===== Host: stół Pana z kodem pokoju =====
  await host.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await startGameViaWifi(host, "Pan", "HostQA");
  await host.fill("#pan-host-name", "HostQA");
  await tryClick(host, "Utwórz stół", 5000);
  await host.waitForFunction(() => /^[A-Z2-9]{6}$/.test((document.querySelector('.mp-room-code[aria-label="Kod pokoju"]') as HTMLElement)?.textContent?.trim() ?? ""), undefined, { timeout: 25000 }).catch(() => {});
  const roomCode = await host.evaluate(() => document.querySelector('.mp-room-code[aria-label="Kod pokoju"]')?.textContent?.trim() ?? null);
  const hostQr = await host.evaluate(() => {
    const img = document.querySelector("img.mp-qr-image") as HTMLImageElement | null;
    return img ? { loaded: img.complete && img.naturalWidth > 0, w: img.naturalWidth } : null;
  });
  step(results, "host-room-code", { roomCode, validFormat: /^[A-Z2-9]{6}$/.test(roomCode ?? ""), hostQr });
  await shot(host, "qa7p-01-host-room");

  // ===== Guest: dołączenie małymi literami =====
  await client.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await startGameViaWifi(client, "Pan", "GoscQA");
  await client.fill("#pan-join-name", "GoscQA");
  await client.fill("#pan-join-code", (roomCode ?? "").toLowerCase());
  await tryClick(client, "Dołącz", 5000);
  await host.waitForFunction(() => document.body.innerText.includes("Połączono — stolik Pana"), undefined, { timeout: 30000 }).catch(() => {});
  await client.waitForFunction(() => document.body.innerText.includes("Połączono — stolik Pana"), undefined, { timeout: 15000 }).catch(() => {});
  await host.waitForTimeout(2500);
  const hs = await snap(host);
  const cs = await snap(client);
  const hostStatus = await host.evaluate(() => document.body.innerText.includes("Połączono — stolik Pana"));
  const clientStatus = await client.evaluate(() => document.body.innerText.includes("Połączono — stolik Pana"));
  step(results, "connection", { hostPcs: hs.pcs, clientPcs: cs.pcs, hostStatus, clientStatus });
  await shot(host, "qa7p-02-host-connected");
  await shot(client, "qa7p-03-client-connected");

  // Stabilność 8 s
  let deathAt: string | null = null; let falseToast: string | null = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    const h = await snap(host); const c = await snap(client);
    if (!(h.pcs.includes("connected") || c.pcs.includes("connected"))) deathAt = ((Date.now() - t0) / 1000).toFixed(1);
    if ((h.toast || c.toast) && !falseToast) falseToast = h.toast ? "host" : "client";
    await host.waitForTimeout(500);
  }
  step(results, "stability-8s", { deathAt, falseToast });

  // ===== Nazwy + markery =====
  step(results, "names-markers", {
    markersHost: await markers(host),
    markersClient: await markers(client),
    hostHasGoscQA: (await host.evaluate(() => document.body.innerText.includes("GoscQA"))),
    clientHasHostQA: (await client.evaluate(() => document.body.innerText.includes("HostQA"))),
  });
  await shot(host, "qa7p-04-host-names");
  await shot(client, "qa7p-05-client-names");

  // ===== Rozgrywka: gość + gospodarz + AI =====
  const timeline: unknown[] = [];
  let actions = 0, actionsClient = 0, broken = false, stackSeen = false;
  const tStart = Date.now();
  while (Date.now() - tStart < 90000) {
    const h = await snap(host); const c = await snap(client);
    const elapsed = (Date.now() - tStart) / 1000;
    if (!(h.pcs.includes("connected") || c.pcs.includes("connected")) && elapsed > 8) { broken = true; timeline.push({ t: elapsed.toFixed(1), event: "DEAD" }); break; }
    const last = (timeline as any[]).at(-1);
    if (!last || !last.t || elapsed - Number(last.t) >= 20) {
      const info = await client.evaluate(() => ({
        stack: document.querySelector('[class*="stack"]')?.textContent?.slice(0, 60) ?? null,
        letters: (document.body.innerText.match(/P-?A-?N|litery/g) ?? []).slice(0, 3),
        myCards: document.querySelectorAll(".human-hand button").length,
      }));
      if (info.stack) stackSeen = true;
      timeline.push({ t: elapsed.toFixed(0), ...info });
    }
    const a1 = await autoActPan(host); if (a1) { actions++; await host.waitForTimeout(300); }
    const a2 = await autoActPan(client); if (a2) { actions++; actionsClient++; await client.waitForTimeout(300); }
    if (actionsClient >= 3 && elapsed > 40) break;
    await host.waitForTimeout(500);
  }
  step(results, "gameplay", { broken, actions, actionsClient, stackSeen, timeline });
  await shot(host, "qa7p-06-host-lategame");
  await shot(client, "qa7p-07-client-lategame");

  // ===== Sanityzacja =====
  const chanLog = await client.evaluate(() => (window as any).__chanLog);
  const stateMsgs = chanLog.filter((e: any) => e.dir === "IN" && e.msg.includes("hands"));
  let sanitization: unknown = { stateMsgs: stateMsgs.length };
  if (stateMsgs.length > 0) {
    try {
      const last = JSON.parse(stateMsgs.at(-1).msg);
      const state = last.state ?? last;
      const hands = state.hands;
      if (Array.isArray(hands)) {
        const report = hands.map((h: any[], i: number) => ({ seat: i, size: h.length, allHidden: h.every((c: any) => c.hidden === true) }));
        sanitization = { stateMsgs: stateMsgs.length, hands: report, guestOwnHandVisible: report[1]?.allHidden === false, opponentsHidden: report[0]?.allHidden === true && report[2]?.allHidden === true };
      } else sanitization = { stateMsgs: stateMsgs.length, keys: Object.keys(state) };
    } catch (e) { sanitization = { stateMsgs: stateMsgs.length, parseError: String(e).slice(0, 120) }; }
  }
  const domHands = await client.evaluate(() => ({
    ownHandCards: document.querySelectorAll(".human-hand button img").length,
    hiddenHands: document.querySelectorAll(".hidden-hand, .hidden-card").length,
    cardImgsOutsideOwnHand: Array.from(document.querySelectorAll("img[src*=cards]")).filter((img) => !img.closest(".human-hand")).length,
  }));
  step(results, "sanitization", { network: sanitization, dom: domHands });
  await shot(client, "qa7p-08-client-sanitized");

  // ===== Rozłączenie: zamknięcie karty gościa =====
  const bT0 = Date.now();
  await client.close();
  let hostStartPageAt: number | null = null;
  let hostNotice: string | null = null;
  while (Date.now() - bT0 < 20000) {
    const onStart = await host.evaluate(() => !!document.querySelector('[aria-label="Lista gier"]') && document.body.innerText.includes("Kontynuuj"));
    if (onStart && hostStartPageAt === null) {
      hostStartPageAt = Date.now() - bT0;
      hostNotice = await host.evaluate(() => document.body.innerText.slice(0, 700));
    }
    if (hostStartPageAt !== null && Date.now() - bT0 > 8000) break;
    await host.waitForTimeout(500);
  }
  step(results, "B-disconnect-guest-closed", { hostStartPageAtMs: hostStartPageAt, hostNotice: hostNotice?.slice(0, 400) ?? null });
  await shot(host, "qa7p-09-host-after-guest-close");

  step(results, "errors", { host: await errors(host) });
  fs.writeFileSync(`${ART}/qa7-pan.json`, JSON.stringify(results, null, 2));
  console.log("[done]");
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
