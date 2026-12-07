/** QA a1f5c1c — Pan: kod pokoju (PeerJS), połączenie, nazwy, sanitacja, disconnect. */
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
const hook = (ch) => {
  const origSend = ch.send.bind(ch);
  ch.send = (d) => { window.__chanLog.push({ dir: "OUT", msg: String(d).slice(0, 200) }); return origSend(d); };
  ch.addEventListener("message", (e) => window.__chanLog.push({ dir: "IN", msg: String(e.data).slice(0, 200) }));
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
  get() { return odcDesc.get; },
  configurable: true,
});
window.__errors = [];
window.addEventListener('pageerror', (e) => window.__errors.push('pageerror: ' + e.message));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('rejection: ' + String(e.reason).slice(0, 200)));
`;

const results: Record<string, unknown> = { url: APP_URL, sha: "a1f5c1c", game: "pan", steps: [] };
function step(name: string, data: unknown) {
  (results.steps as unknown[]).push({ name, data });
  console.log(`[step] ${name}: ${JSON.stringify(data).slice(0, 900)}`);
}
async function shot(page: Page, name: string) {
  await page.screenshot({ path: `${ART}/${name}.png` });
}

/** Start offline (kafelek) -> wybór trybu „Przez Wi-Fi" -> dialog panWifi. */
async function startPanViaWifi(page: Page, name: string) {
  await page.waitForTimeout(1200);
  const tileBtn = page.locator('button[aria-label="Nowa partia: Pan"]').first();
  if ((await tileBtn.count()) > 0) { await tileBtn.click({ timeout: 8000 }).catch(() => {}); }
  await page.waitForSelector("#player-name", { state: "visible", timeout: 10000 });
  const modeBtn = page.locator('.new-game-modes button:has-text("Przez Wi-Fi")').first();
  if ((await modeBtn.count()) > 0) { await modeBtn.click({ timeout: 5000 }).catch(() => {}); }
  await page.fill("#player-name", name);
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(1000);
}

async function tryClick(page: Page, text: string, timeout = 6000): Promise<boolean> {
  try {
    await page.locator(`button:has-text("${text}")`).first().click({ timeout });
    return true;
  } catch { return false; }
}

// auto ruch dla Pana (host/guest): „Zagraj kartę" / „Weź"
async function autoActPan(page: Page): Promise<string | null> {
  const zagraj = page.locator('button:has-text("Zagraj kartę")');
  if ((await zagraj.count()) > 0 && (await zagraj.first().isEnabled().catch(() => false))) {
    const card = page.locator(".human-hand button:not([disabled])");
    if ((await card.count()) > 0) { await card.first().click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(200); }
    await zagraj.first().click({ timeout: 1500 }).catch(() => {});
    return "play";
  }
  const wez = page.locator('button:has-text("Weź")');
  if ((await wez.count()) > 0 && (await wez.first().isEnabled().catch(() => false))) { await wez.first().click({ timeout: 1500 }).catch(() => {}); return "take"; }
  return null;
}

async function snap(page: Page) {
  return page.evaluate(() => {
    const pcs = (window as any).__pcs.map((p) => p.connectionState).join("+");
    const seats = Array.from(document.querySelectorAll(".human-seat strong, .player-identity strong")).map((el) => (el.textContent || "").trim().slice(0, 40));
    const ownHand = document.querySelectorAll(".human-hand button").length;
    const otherCards = Array.from(document.querySelectorAll("img[src*='cards']")).filter((img) => !(img.closest(".human-hand"))).length;
    const markerSet = new Set<string>();
    document.querySelectorAll("strong, span, div").forEach((el) => {
      const t = el.textContent || "";
      if (/to Ty/.test(t) && t.length < 80) markerSet.add(t.trim().slice(0, 60));
    });
    return { pcs, seats, ownHand, otherCards, markers: Array.from(markerSet) };
  });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const ctxH = await browser.newContext();
  await ctxH.addInitScript(INIT);
  const ctxC = await browser.newContext();
  await ctxC.addInitScript(INIT);
  const host = await ctxH.newPage();
  const guest = await ctxC.newPage();

  // ===== Host: start Pan via Wi-Fi -> #pan-host-name -> "Utwórz stół"
  await host.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await startPanViaWifi(host, "HostQA");
  await host.waitForSelector("#pan-host-name", { state: "visible", timeout: 10000 });
  await host.fill("#pan-host-name", "HostQA");
  await tryClick(host, "Utwórz stół", 5000);
  await host.waitForFunction(() => /^[A-Z2-9]{6}$/.test(((document.querySelector('.mp-room-code[aria-label="Kod pokoju"]') as HTMLElement)?.textContent || "").trim()), undefined, { timeout: 20000 });
  const roomCode = await host.evaluate(() => document.querySelector('.mp-room-code[aria-label="Kod pokoju"]')?.textContent?.trim() ?? null);
  const hostQr = await host.evaluate(() => { const img = document.querySelector("img.mp-qr-image") as HTMLImageElement | null; return img ? { loaded: img.complete && img.naturalWidth > 0, w: img.naturalWidth } : null; });
  step("pan-host-room-code", { roomCode, validFormat: /^[A-Z2-9]{6}$/.test(roomCode ?? ""), hostQr });
  await shot(host, "qa8p-01-host-room");

  // ===== Guest: start Pan via Wi-Fi -> "Mam kod — dołączam" -> #pan-join-name, #pan-room-code (lowercase) -> "Dołącz"
  await guest.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await startPanViaWifi(guest, "GoscQA");
  await guest.waitForTimeout(500);
  await tryClick(guest, "Mam kod — dołączam", 5000);
  await guest.waitForTimeout(500);
  await guest.fill("#pan-join-name", "GoscQA");
  await guest.fill("#pan-room-code", (roomCode ?? "").toLowerCase());
  await tryClick(guest, "Dołącz", 5000);
  await guest.waitForFunction(() => document.body.innerText.includes("Połączono — stolik Pana"), undefined, { timeout: 30000 });
  await host.waitForFunction(() => document.body.innerText.includes("Połączono — stolik Pana"), undefined, { timeout: 30000 });
  await host.waitForTimeout(2500);
  const hs = await snap(host);
  const gs = await snap(guest);
  step("pan-connection", { hostPcs: hs.pcs, guestPcs: gs.pcs, hostSeats: hs.seats, guestSeats: gs.seats });
  await shot(host, "qa8p-02-host-connected");
  await shot(guest, "qa8p-03-guest-connected");

  // ===== Nazwy + markery + sanitacja (gość widzi tylko własną rękę)
  const hText = await host.evaluate(() => document.body.innerText);
  const gText = await guest.evaluate(() => document.body.innerText);
  step("pan-names-markers", {
    hostHasHostName: hText.includes("HostQA"),
    hostHasGuestName: hText.includes("GoscQA"),
    guestHasHostName: gText.includes("HostQA"),
    guestHasGuestName: gText.includes("GoscQA"),
    hostMarkers: hs.markers,
    guestMarkers: gs.markers,
  });
  const domGuest = await guest.evaluate(() => ({
    ownHandButtons: document.querySelectorAll(".human-hand button").length,
    otherCardImgs: Array.from(document.querySelectorAll("img[src*='cards']")).filter((img) => !(img.closest(".human-hand"))).length,
  }));
  step("pan-sanitization-dom", domGuest);

  // ===== Rozgrywka: auto ruch przez ~70 s, sesja ma live PC
  let actions = 0;
  let broken = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 70000) {
    const h = await snap(host);
    const g = await snap(guest);
    if (!(h.pcs.includes("connected") || g.pcs.includes("connected"))) { broken = true; break; }
    if ((await autoActPan(host)) !== null) actions++;
    if ((await autoActPan(guest)) !== null) actions++;
    await host.waitForTimeout(500);
  }
  const h2 = await snap(host);
  const g2 = await snap(guest);
  step("pan-gameplay", { broken, actions, hostPcs: h2.pcs, guestPcs: g2.pcs });
  await shot(host, "qa8p-04-host-lategame");
  await shot(guest, "qa8p-05-guest-lategame");

  // ===== Disconnect: zamknięcie karty gościa -> host na stronie startowej
  const bT0 = Date.now();
  await guest.close();
  let hostStartAt: number | null = null;
  let hostNotice: string | null = null;
  while (Date.now() - bT0 < 20000) {
    const onStart = await host.evaluate(() => document.body.innerText.includes("Wróć do przerwanej partii") || document.body.innerText.includes("Kontynuuj"));
    if (onStart && hostStartAt === null) { hostStartAt = Date.now() - bT0; hostNotice = await host.evaluate(() => document.body.innerText.slice(0, 500)); }
    if (hostStartAt !== null && Date.now() - bT0 > 9000) break;
    await host.waitForTimeout(500);
  }
  step("pan-disconnect-host-start", { hostStartAtMs: hostStartAt, notice: hostNotice?.slice(0, 300) ?? null });
  await shot(host, "qa8p-06-host-after-guest-close");

  step("errors", { host: await host.evaluate(() => (window as any).__errors), guest: await guest.evaluate(() => (window as any).__errors) });
  fs.writeFileSync(`${ART}/qa8-pan.json`, JSON.stringify(results, null, 2));
  console.log("[done]");
  await browser.close();
}
main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
