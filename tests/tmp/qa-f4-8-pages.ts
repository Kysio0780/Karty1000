/**
 * QA fazy 4-8 na produkcji: https://kysio0780.github.io/Karty1000/ (deploy 81aee36).
 */
import { chromium, type Page } from "@playwright/test";
import * as fs from "fs";

const APP_URL = "https://kysio0780.github.io/Karty1000/";
const ART = "artifacts";
fs.mkdirSync(ART, { recursive: true });

const results: Record<string, unknown> = { url: APP_URL, sha: "65d8c3b", steps: [] };
function step(name: string, data: unknown) {
  results.steps.push({ name, data });
  console.log(`[step] ${name}: ${JSON.stringify(data)}`);
}

const INIT = `
window.__pcs = [];
const Orig = window.RTCPeerConnection;
window.RTCPeerConnection = function (...args) {
  const pc = new Orig(...args);
  window.__pcs.push(pc);
  return pc;
};
window.RTCPeerConnection.prototype = Orig.prototype;
window.__errors = [];
window.addEventListener('pageerror', (e) => window.__errors.push('pageerror: ' + e.message));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('rejection: ' + String(e.reason).slice(0, 200)));
`;

async function shot(page: Page, name: string) {
  await page.screenshot({ path: `${ART}/${name}.png`, fullPage: false });
}

async function tryClick(page: Page, text: string, timeout = 8000): Promise<boolean> {
  try {
    await page.locator(`button[title="${text}"], button:has-text("${text}")`).first().click({ timeout });
    return true;
  } catch {
    step("tryClick-failed", { text });
    return false;
  }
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

async function errorsOf(page: Page, tag: string): Promise<string[]> {
  return page.evaluate(() => (window as any).__errors ?? []);
}

async function main() {
  const browser = await chromium.launch({ headless: true });

  // ===== 1. Start gry na produkcji =====
  const ctx1 = await browser.newContext();
  await ctx1.addInitScript(INIT);
  const page = await ctx1.newPage();
  const t0 = Date.now();
  await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  const bootMs = Date.now() - t0;
  const bodyText = await page.evaluate(() => document.body.innerText);
  const tableVisible = bodyText.includes("Twój stolik");
  step("boot", { bootMs, tableVisible, hasMenu: bodyText.includes("Gra z komputerem") && bodyText.includes("Gra przez WiFi") });
  await shot(page, "qa-f48-01-boot");

  // Offline game starts (Phase baseline)
  await startOffline(page);
  let bidVisible = false;
  for (let i = 0; i < 20 && !bidVisible; i++) {
    const bidBtn = page.getByRole("button", { name: /^Licytuj/ });
    if (await bidBtn.count() > 0 && await bidBtn.first().isVisible().catch(() => false)) bidVisible = true;
    else await page.waitForTimeout(700);
  }
  step("offline-game-start", { bidVisible });
  await shot(page, "qa-f48-02-offline-game");
  await ctx1.close();

  // ===== 2. Faza 4: selektor liczby ludzi w dialogu multiplayer =====
  const ctx2 = await browser.newContext();
  await ctx2.addInitScript(INIT);
  const host = await ctx2.newPage();
  await host.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await host.waitForTimeout(1200);
  await startOffline(host);
  await tryClick(host, "Gra przez WiFi");
  await host.waitForTimeout(500);
  await shot(host, "qa-f48-03-host-dialog");

  // ===== 3. Faza 8 + 202a23d: QR oferty widoczny, selektor graczy, stan połączenia =====
  await host.fill("#mp-host-name", "Gospodarz");
  await tryClick(host, "Utwórz salonik");
  await host.waitForFunction(
    () => (document.querySelector('textarea[aria-label="Kod salonika do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0,
    undefined,
    { timeout: 20000 }
  );
  // Faza 4: selektor liczby ludzi (host, widok connecting)
  const humanCountSel = host.locator(".mp-human-count select");
  const humanCountVisible = await humanCountSel.isVisible().catch(() => false);
  let options: string[] = [];
  let noticeText = "";
  if (humanCountVisible) {
    options = await humanCountSel.locator("option").allTextContents();
    noticeText = (await host.locator(".mp-human-count").textContent()) ?? "";
  }
  step("phase4-human-count", { visible: humanCountVisible, options, notice: noticeText.slice(0, 250) });
  await shot(host, "qa-f48-03b-human-count");
  const offerQr = host.locator(".mp-qr-image").first();
  const offerQrVisible = await offerQr.isVisible().catch(() => false);
  const offerQrLoaded = offerQrVisible ? await offerQr.evaluate((el: HTMLImageElement) => el.naturalWidth > 0 && el.src.startsWith("data:image")) : false;
  const offer = await (host.locator('textarea[aria-label="Kod salonika do skopiowania"]') as any).inputValue();
  step("host-offer-qr", { qrVisible: offerQrVisible, qrLoaded: offerQrLoaded, offerLen: offer.length, ice: offer.includes("a=candidate") });
  await shot(host, "qa-f48-04-host-offer-qr");

  // Klient: QR odpowiedzi
  const client = await ctx2.newPage();
  await client.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await client.waitForTimeout(1200);
  await startOffline(client);
  await tryClick(client, "Gra przez WiFi");
  await tryClick(client, "Chcę dołączyć do salonika");
  await client.fill("#mp-join-name", "Gosc");
  await client.fill("#mp-join-code", offer);
  await tryClick(client, "Dołącz do salonika");
  await client.waitForTimeout(10000);
  const clientDialogState = await client.evaluate(() => document.body.innerText.slice(0, 500));
  const answerTa = client.locator('textarea[aria-label="Kod odpowiedzi do skopiowania"]');
  const answerVisible = await answerTa.isVisible().catch(() => false);
  if (!answerVisible) {
    await shot(client, "qa-f48-05a-client-no-answer");
    step("client-no-answer-state", { text: clientDialogState.replace(/\n/g, " | ").slice(0, 400) });
  }
  await answerTa.waitFor({ state: "visible", timeout: 30000 });
  await client.waitForFunction(
    () => (document.querySelector('textarea[aria-label="Kod odpowiedzi do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0,
    undefined,
    { timeout: 20000 }
  );
  const answerQr = client.locator(".mp-qr-image").first();
  const answerQrVisible = await answerQr.isVisible().catch(() => false);
  const answerQrLoaded = answerQrVisible ? await answerQr.evaluate((el: HTMLImageElement) => el.naturalWidth > 0 && el.src.startsWith("data:image")) : false;
  const answer = await answerTa.inputValue();
  step("client-answer-qr", { qrVisible: answerQrVisible, qrLoaded: answerQrLoaded, answerLen: answer.length, ice: answer.includes("a=candidate") });
  await shot(client, "qa-f48-05-client-answer-qr");

  // Host: przetworz odpowiedź
  const answerInput = host.locator('textarea[placeholder="WKLEJ KOD ODPOWIEDZI TUTAJ"]');
  await answerInput.waitFor({ state: "visible", timeout: 10000 });
  await answerInput.fill(answer);
  await tryClick(host, "Przetwórz odpowiedź");
  await host.waitForTimeout(4000);

  const hostPcs = await host.evaluate(() => (window as any).__pcs.map((p: RTCPeerConnection) => p.connectionState));
  const clientPcs = await client.evaluate(() => (window as any).__pcs.map((p: RTCPeerConnection) => p.connectionState));
  const clientDialogClosed = !(await client.locator(".mp-code-textarea").first().isVisible().catch(() => false));
  const clientHand = await client.evaluate(() => document.querySelectorAll(".card, [class*='hand'] [class*='card']").length);
  step("connection", { hostPcs, clientPcs, clientDialogClosed, clientHand });
  await shot(host, "qa-f48-06-host-connected");
  await shot(client, "qa-f48-07-client-connected");

  // Gra przez WebRTC: klient gra własną turę (BID) gdy przypada
  let clientBid = false;
  let bidDetail: Record<string, unknown> = {};
  for (let i = 0; i < 30 && !clientBid; i++) {
    const bidBtn = client.getByRole("button", { name: /^Licytuj/ });
    if (await bidBtn.count() > 0 && await bidBtn.first().isVisible().catch(() => false)) {
      const bidText = await bidBtn.first().textContent();
      await bidBtn.first().click();
      clientBid = true;
      bidDetail = { bidText: bidText?.trim() };
      break;
    }
    await client.waitForTimeout(1000);
  }
  // czekaj na przetworzenie akcji przez hosta (faza opuszcza bidding)
  await client.waitForTimeout(5000);
  const hostState = await host.evaluate(() => {
    const raw = localStorage.getItem("tysiac.table.v1");
    if (!raw) return null;
    try { const s = JSON.parse(raw); return { phase: s.phase, bid: s.bid, round: s.round }; } catch { return "unparseable"; }
  });
  bidDetail.clicked = clientBid;
  bidDetail.hostStateAfterBid = hostState;
  step("client-bid-webrtc", bidDetail);
  await shot(client, "qa-f48-06b-client-bid");
  await shot(host, "qa-f48-06c-host-after-bid");

  // Stan połączenia w dialogu (202a23d): otwórz WiFi dialog ponownie u hosta
  await tryClick(host, "Gra przez WiFi");
  await host.waitForTimeout(800);
  const hostDialogText = await host.evaluate(() => document.body.innerText);
  const connectedStatus = hostDialogText.includes("Połączono") || hostDialogText.includes("gra w toku");
  const connectionHint = hostDialogText.includes("Stan:") ? (hostDialogText.split("Stan:")[1] ?? "").slice(0, 60).trim() : null;
  const playerSelectorVisible = await host.locator(".mp-human-count").isVisible().catch(() => false);
  const dialogOpened = await host.locator('button[aria-label="Zamknij okno"]').first().isVisible().catch(() => false);
  step("host-dialog-state", { dialogOpened, connectedStatus, connectionHint, playerSelectorVisible });
  await shot(host, "qa-f48-08-host-dialog-state");
  // zamknij dialog (X), żeby widok gry był dostępny do toastu
  if (dialogOpened) await host.locator('button[aria-label="Zamknij okno"]').first().click().catch(() => {});
  await host.waitForTimeout(400);

  // ===== 4. Toast rozłączenia na produkcji (toast trwa 5 s) =====
  await client.evaluate(() => {
    (window as any).__pcs.filter((p: RTCPeerConnection) => p.connectionState !== "closed").forEach((p: RTCPeerConnection) => p.close());
  });
  const ctoast = client.locator(".mp-disconnect-toast");
  let clientToast = "";
  try { await ctoast.waitFor({ state: "visible", timeout: 6000 }); clientToast = (await ctoast.textContent()) ?? ""; } catch { /* none */ }
  const htoast = host.locator(".mp-disconnect-toast");
  let hostToast = "";
  try { await htoast.waitFor({ state: "visible", timeout: 2000 }); hostToast = (await htoast.textContent()) ?? ""; } catch { /* none */ }
  await shot(client, "qa-f48-09-client-toast");
  await shot(host, "qa-f48-10-host-toast");
  step("disconnect-toast", { client: clientToast, host: hostToast });

  // localStorage klienta po rozłączeniu (timeout 5 s -> menu)
  await client.waitForTimeout(5500);
  const clientKeys = await client.evaluate(() => Object.keys(localStorage));
  const clientHasTable = clientKeys.includes("tysiac.table.v1");
  const clientGameView = await client.evaluate(() => document.body.innerText.includes("Rozdanie"));
  step("client-storage-after-disconnect", { keys: clientKeys, hasTable: clientHasTable, gameViewStillVisible: clientGameView });

  // Kolejna gra offline klienta zapisuje
  await startOffline(client);
  await client.waitForTimeout(1500);
  let offlineBid = false;
  for (let i = 0; i < 15 && !offlineBid; i++) {
    const bidBtn = client.getByRole("button", { name: /^Licytuj/ });
    if (await bidBtn.count() > 0 && await bidBtn.first().isVisible().catch(() => false)) { await bidBtn.first().click(); offlineBid = true; break; }
    await client.waitForTimeout(700);
  }
  await client.waitForTimeout(3500);
  const clientHasTableAfter = await client.evaluate(() => Object.keys(localStorage).includes("tysiac.table.v1"));
  step("client-offline-save-after-disconnect", { bidClicked: offlineBid, hasTable: clientHasTableAfter });
  await shot(client, "qa-f48-11-client-offline");

  const hostErr = await errorsOf(host, "host");
  const clientErr = await errorsOf(client, "client");
  step("console-errors", { host: hostErr, client: clientErr });
  await ctx2.close();

  fs.writeFileSync(`${ART}/qa-phase4-8-pages.json`, JSON.stringify(results, null, 2));
  await browser.close();
  console.log("DONE");
}

main().catch(async (e) => {
  console.error("FATAL", e);
  try {
    fs.writeFileSync(`${ART}/qa-phase4-8-pages.json`, JSON.stringify({ fatal: String(e), ...results }, null, 2));
  } catch { /* ignore */ }
  process.exit(1);
});
