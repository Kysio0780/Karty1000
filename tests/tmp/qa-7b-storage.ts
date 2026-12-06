/**
 * QA re-weryfikacja rundy naprawczej 7b (localStorage po rozłączeniu klienta).
 * Przed deploy — http://127.0.0.1:4175/Karty1000/
 */
import { chromium, type Page } from "@playwright/test";
import * as fs from "fs";

const APP_URL = "http://127.0.0.1:4175/Karty1000/";
const ART = "artifacts";
fs.mkdirSync(ART, { recursive: true });

const results: Record<string, unknown> = { steps: [] };
function step(name: string, data: unknown) {
  results.steps.push({ name, data });
  console.log(`[step] ${name}: ${JSON.stringify(data)}`);
}

const INIT = `
window.__pcs = []; window.__lslog = [];
const Orig = window.RTCPeerConnection;
window.RTCPeerConnection = function (...args) {
  const pc = new Orig(...args);
  window.__pcs.push(pc);
  return pc;
};
window.RTCPeerConnection.prototype = Orig.prototype;
const origSet = Storage.prototype.setItem;
Storage.prototype.setItem = function (k, v) {
  if (k === 'tysiac.table.v1') {
    window.__lslog.push({ t: Date.now(), stack: new Error().stack });
  }
  return origSet.call(this, k, v);
};
const origRemove = Storage.prototype.removeItem;
Storage.prototype.removeItem = function (k) {
  if (k === 'tysiac.table.v1') {
    window.__lslog.push({ t: Date.now(), remove: true });
  }
  return origRemove.call(this, k);
};
`;

async function storageKeys(page: Page): Promise<Record<string, string | null>> {
  return page.evaluate(() => {
    const out: Record<string, string | null> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      out[k] = localStorage.getItem(k);
    }
    return out;
  });
}

async function hasKey(page: Page, key: string): Promise<boolean> {
  return page.evaluate((k) => localStorage.getItem(k) !== null, key);
}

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
  // Fresh load opens the "Nowa gra" modal; otherwise open it via the nav item.
  if (!(await page.locator("#player-name").isVisible().catch(() => false))) {
    await page.locator('button[title="Nowa gra"]').first().click();
    await page.waitForTimeout(400);
  }
  await page.fill("#player-name", "TestQA");
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(800);
}

async function connectTwoBrowser(): Promise<{
  host: Page; client: Page; close: () => Promise<void>;
}> {
  const browser = await chromium.launch({ headless: true });
  const hostCtx = await browser.newContext();
  const clientCtx = await browser.newContext();
  await hostCtx.addInitScript(INIT);
  await clientCtx.addInitScript(INIT);
  const host = await hostCtx.newPage();
  const client = await clientCtx.newPage();
  const errors: string[] = [];
  for (const p of [host, client]) {
    p.on("pageerror", (e) => errors.push(`${p === host ? "host" : "client"} pageerror: ${e.message}`));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(`${p === host ? "host" : "client"} console: ${m.text()}`);
    });
  }
  (host as any).__browser = browser;

  await host.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await client.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await host.waitForTimeout(500);
  await startOffline(host);
  await startOffline(client);
  await host.waitForTimeout(300);

  // Host: create salonik
  await tryClick(host, "Gra przez WiFi");
  await host.locator("#mp-host-name").waitFor({ state: "visible", timeout: 10000 });
  await host.fill("#mp-host-name", "Gospodarz");
  await tryClick(host, "Utwórz salonik");
  const offerTa = host.locator('textarea[aria-label="Kod salonika do skopiowania"]');
  await offerTa.waitFor({ state: "visible", timeout: 15000 });
  await host.waitForFunction(
    () => (document.querySelector('textarea[aria-label="Kod salonika do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0,
    undefined,
    { timeout: 15000 }
  );
  const offer = await offerTa.inputValue();
  const offerIce = offer.includes("a=candidate");
  step("host-offer", { len: offer.length, ice: offerIce });
  await shot(host, "qa-p3e7b-01-host-offer");

  // Client: join
  await tryClick(client, "Gra przez WiFi");
  await tryClick(client, "Chcę dołączyć do salonika");
  await client.fill("#mp-join-name", "Gosc");
  await client.fill("#mp-join-code", offer);
  await tryClick(client, "Dołącz do salonika");
  const answerTa = client.locator('textarea[aria-label="Kod odpowiedzi do skopiowania"]');
  await answerTa.waitFor({ state: "visible", timeout: 15000 });
  await client.waitForFunction(
    () => (document.querySelector('textarea[aria-label="Kod odpowiedzi do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0,
    undefined,
    { timeout: 15000 }
  );
  const answer = await answerTa.inputValue();
  const answerIce = answer.includes("a=candidate");
  step("client-answer", { len: answer.length, ice: answerIce });
  await shot(client, "qa-p3e7b-02-client-answer");

  // Host: paste answer
  const answerInput = host.locator('textarea[placeholder="WKLEJ KOD ODPOWIEDZI TUTAJ"]');
  await answerInput.waitFor({ state: "visible", timeout: 10000 });
  await answerInput.fill(answer);
  await tryClick(host, "Przetwórz odpowiedź");

  // Wait for connection: client sees game view (dialog closed), host dialog closed
  await client.waitForFunction(
    () => !document.querySelector(".mp-code-textarea"),
    undefined,
    { timeout: 20000 }
  ).catch(() => {});
  await host.waitForTimeout(1000);
  await shot(host, "qa-p3e7b-03-host-connected");
  await shot(client, "qa-p3e7b-04-client-connected");

  const clientPcs = await client.evaluate(() => (window as any).__pcs.map((p: RTCPeerConnection) => p.connectionState));
  const hostPcs = await host.evaluate(() => (window as any).__pcs.map((p: RTCPeerConnection) => p.connectionState));
  step("pc-states", { host: hostPcs, client: clientPcs });

  const clientHand = await client.evaluate(() => document.querySelectorAll(".card, [class*='hand'] [class*='card']").length);
  step("client-hand-dom", { cards: clientHand });

  return {
    host, client,
    close: async () => { await browser.close(); },
  };
}

async function main() {
  // ===== Scenario A: client disconnect -> localStorage clean -> offline game saves again =====
  const { host, client, close } = await connectTwoBrowser();
  const GAME_KEY = "tysiac.table.v1";

  // Wait a moment for game start hydration
  await client.waitForTimeout(2000);

  // Pre-disconnect client storage
  const clientPre = await storageKeys(client);
  step("client-storage-pre-disconnect", { keys: Object.keys(clientPre), hasTable: GAME_KEY in clientPre });

  // Force disconnect on the CLIENT (close the whole PeerConnection; app handlers fire)
  await client.evaluate(() => {
    (window as any).__pcs.filter((p: RTCPeerConnection) => p.connectionState !== "closed").forEach((p: RTCPeerConnection) => p.close());
  });

  // Client toast
  const toast = client.locator(".mp-disconnect-toast");
  let clientToastText = "";
  try {
    await toast.waitFor({ state: "visible", timeout: 8000 });
    clientToastText = (await toast.textContent()) ?? "";
  } catch { /* none */ }
  await shot(client, "qa-p3e7b-05-client-toast");
  step("client-toast", { visible: clientToastText !== "", text: clientToastText });

  // Host toast
  let hostToastText = "";
  try {
    const htoast = host.locator(".mp-disconnect-toast");
    await htoast.waitFor({ state: "visible", timeout: 5000 });
    hostToastText = (await htoast.textContent()) ?? "";
  } catch { /* none */ }
  await shot(host, "qa-p3e7b-06-host-toast");
  step("host-toast", { visible: hostToastText !== "", text: hostToastText });

  // Auto-dismiss 3s
  await client.waitForTimeout(3600);
  const clientToastGone = (await toast.count()) === 0 || !(await toast.isVisible().catch(() => false));
  const hostToastGone = (await host.locator(".mp-disconnect-toast").count()) === 0 || !(await host.locator(".mp-disconnect-toast").isVisible().catch(() => false));
  step("toast-auto-dismiss", { client: clientToastGone, host: hostToastGone });

  // Client localStorage after dismiss
  await client.waitForTimeout(500);
  const clientPost = await storageKeys(client);
  step("client-storage-post-disconnect", { keys: Object.keys(clientPost), hasTable: GAME_KEY in clientPost });
  const lsLog = await client.evaluate(() => (window as any).__lslog.map((e: any) => ({ t: e.t, remove: !!e.remove, stack: e.stack ? e.stack.split("\n").slice(1, 6).join(" <- ") : null })));
  step("client-lslog", { entries: lsLog });
  await shot(client, "qa-p3e7b-07-client-after-dismiss");

  // Host localStorage after disconnect (host save should survive)
  const hostPost = await storageKeys(host);
  step("host-storage-post-disconnect", { keys: Object.keys(hostPost), hasTable: GAME_KEY in hostPost });
  await shot(host, "qa-p3e7b-08-host-after-dismiss");

  // ===== Scenario B: client starts a quick offline game; save must work again =====
  await startOffline(client);
  await client.waitForTimeout(1500);
  // Bid when it is our turn (player 0 bids 100 obligatorily or 110+)
  let bidClicked = false;
  for (let i = 0; i < 20 && !bidClicked; i++) {
    const bidBtn = client.getByRole("button", { name: /^Licytuj/ });
    if (await bidBtn.count() > 0 && await bidBtn.first().isVisible().catch(() => false)) {
      await bidBtn.first().click();
      bidClicked = true;
      break;
    }
    await client.waitForTimeout(700);
  }
  step("client-offline-bid", { clicked: bidClicked });
  // Wait for AI to react (phase change)
  await client.waitForTimeout(4000);
  const clientOfflineStorage = await storageKeys(client);
  step("client-storage-after-offline-game", { keys: Object.keys(clientOfflineStorage), hasTable: GAME_KEY in clientOfflineStorage });
  await shot(client, "qa-p3e7b-09-client-offline-game");

  // Host also plays a quick offline game after disconnect
  await startOffline(host);
  await host.waitForTimeout(1500);
  let hostBidClicked = false;
  for (let i = 0; i < 20 && !hostBidClicked; i++) {
    const bidBtn = host.getByRole("button", { name: /^Licytuj/ });
    if (await bidBtn.count() > 0 && await bidBtn.first().isVisible().catch(() => false)) {
      await bidBtn.first().click();
      hostBidClicked = true;
      break;
    }
    await host.waitForTimeout(700);
  }
  step("host-offline-bid", { clicked: hostBidClicked });
  await host.waitForTimeout(4000);
  const hostOfflineStorage = await storageKeys(host);
  step("host-storage-after-offline-game", { keys: Object.keys(hostOfflineStorage), hasTable: GAME_KEY in hostOfflineStorage });
  await shot(host, "qa-p3e7b-10-host-offline-game");

  await close();

  // ===== Scenario C: offline regression base (fresh context) =====
  const browser2 = await chromium.launch({ headless: true });
  const ctx = await browser2.newContext();
  const page = await ctx.newPage();
  const errors2: string[] = [];
  page.on("pageerror", (e) => errors2.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors2.push(`console: ${m.text()}`); });

  await page.goto(APP_URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  await startOffline(page);
  await page.waitForTimeout(1500);
  let bidClicked2 = false;
  for (let i = 0; i < 20 && !bidClicked2; i++) {
    const bidBtn = page.getByRole("button", { name: /^Licytuj/ });
    if (await bidBtn.count() > 0 && await bidBtn.first().isVisible().catch(() => false)) {
      await bidBtn.first().click();
      bidClicked2 = true;
      break;
    }
    await page.waitForTimeout(700);
  }
  step("offline-bid", { clicked: bidClicked2 });
  await page.waitForTimeout(4000);
  const savedAfterBid = await hasKey(page, GAME_KEY);
  step("offline-save-after-bid", { savedAfterBid });

  // Reload resumes
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  const savedAfterReload = await hasKey(page, GAME_KEY);
  const resumed = await page.getByText(/Licytuj|Twój|lew|musik/i).count() > 0;
  step("offline-reload", { savedAfterReload, resumed });
  await shot(page, "qa-p3e7b-11-offline-reload");

  // Corrupt save recovers
  await page.evaluate((k) => localStorage.setItem(k, "{corrupted"), GAME_KEY);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  const corruptedRecovered = await hasKey(page, GAME_KEY);
  const pageAlive = (await page.evaluate(() => document.body.innerText.length)) > 0;
  const freshState = await page.evaluate((k) => {
    const raw = localStorage.getItem(k);
    if (!raw) return null;
    try { const s = JSON.parse(raw); return { phase: s.phase, hand0: s.hands?.[0]?.length ?? null, hand1: s.hands?.[1]?.length ?? null, hand2: s.hands?.[2]?.length ?? null }; }
    catch { return "unparseable"; }
  }, GAME_KEY);
  step("offline-corrupt-save", { corruptedRecovered, pageAlive, freshState });
  await shot(page, "qa-p3e7b-12-offline-corrupt");

  results.errorsMp = errors2.length ? errors2 : [];
  await browser2.close();

  fs.writeFileSync(`${ART}/qa-phase3e7b-storage.json`, JSON.stringify(results, null, 2));
  console.log("DONE");
}

main().catch((e) => {
  console.error("FATAL", e);
  fs.writeFileSync(`${ART}/qa-phase3e7b-storage.json`, JSON.stringify({ fatal: String(e), ...results }, null, 2));
  process.exit(1);
});
