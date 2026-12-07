/**
 * QA re-test P1 (produkcja 99de0d0): sesja zywa i grywalna min. 60 s,
 * licytacja + min. 1 lewa, brak falszywych toastow po handshake,
 * dialog "Polaczono", localStorage klienta po swiadomym rozlaczeniu.
 */
import { chromium, type Page } from "@playwright/test";
import * as fs from "fs";

const APP_URL = "https://kysio0780.github.io/Karty1000/";
const ART = "artifacts";
fs.mkdirSync(ART, { recursive: true });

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

const results: Record<string, unknown> = { url: APP_URL, sha: "99de0d0", steps: [] };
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

async function tryClick(page: Page, text: string, timeout = 8000): Promise<boolean> {
  try {
    await page.locator(`button[title="${text}"], button:has-text("${text}")`).first().click({ timeout });
    return true;
  } catch {
    return false;
  }
}

async function errorsOf(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).__errors ?? []);
}

type Snap = { pcs: string; toast: string | null; table: { phase: string; bid: number; tricks: number; round: number } | null };
async function snap(page: Page, isHost: boolean): Promise<Snap> {
  return page.evaluate((isHost) => {
    const tableRaw = localStorage.getItem("tysiac.table.v1");
    let table: { phase: string; bid: number; tricks: number; round: number } | null = null;
    if (isHost && tableRaw) {
      try {
        const s = JSON.parse(tableRaw);
        table = { phase: s.phase, bid: s.bid, tricks: (s.tricksWon ?? []).reduce((a: number, b: number) => a + b, 0), round: s.round };
      } catch { table = null; }
    }
    return {
      pcs: (window as any).__pcs.map((p: RTCPeerConnection) => p.connectionState).join("+"),
      toast: document.querySelector(".mp-disconnect-toast")?.textContent?.slice(0, 70) ?? null,
      table,
    };
  }, isHost);
}

// Jeden krok automat gracza na stronie; zwraca opis wykonanej akcji lub null.
async function autoAct(page: Page): Promise<string | null> {
  const enabled = (loc: string) => page.locator(loc).first().isEnabled().catch(() => false);
  // Licytacja
  const bid = page.getByRole("button", { name: /^Licytuj/ });
  if ((await bid.count()) > 0 && (await enabled('button:has-text("Licytuj")'))) { await bid.first().click().catch(() => {}); return "bid"; }
  const pass = page.getByRole("button", { name: "Pas", exact: true });
  if ((await pass.count()) > 0 && (await enabled('button:has-text("Pas")'))) { await pass.first().click().catch(() => {}); return "pass"; }
  // Musik
  if (await enabled('button:has-text("Zabierz musik")')) { await page.locator('button:has-text("Zabierz musik")').first().click().catch(() => {}); return "talon"; }
  // Wymiana: najpierw przycisk, jak zablokowany - zaznacz 2 karty
  const give = page.locator('button:has-text("Przekaż karty")');
  if ((await give.count()) > 0) {
    if (await give.first().isEnabled().catch(() => false)) { await give.first().click().catch(() => {}); return "exchange-confirm"; }
    const sel = page.locator('button:has(img[src*="cards"]):not([disabled])');
    const n = await sel.count();
    if (n >= 2) { await sel.nth(0).click().catch(() => {}); await page.waitForTimeout(120); await sel.nth(1).click().catch(() => {}); return "exchange-select"; }
  }
  // Kontrakt
  if (await enabled('button:has-text("Gram za")')) { await page.locator('button:has-text("Gram za")').first().click().catch(() => {}); return "declare"; }
  // Zagranie karty
  const card = page.locator('button:has(img[src*="cards"]):not([disabled])');
  if ((await card.count()) > 0) { await card.first().click().catch(() => {}); return "play-card"; }
  return null;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext();
  await ctx.setDefaultTimeout(4000);
  await ctx.addInitScript(INIT);
  const host = await ctx.newPage();
  const client = await ctx.newPage();
  for (const [p, tag] of [[host, "H"], [client, "C"]] as const) {
    p.on("pageerror", (e) => console.log(`[${tag} pageerror]`, e.message.slice(0, 200)));
  }

  // ===== Dolaczenie klienta do salonika =====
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

  const tConnect = Date.now();
  // Poczekaj na connected obustronnie
  let connOk = false;
  for (let i = 0; i < 20; i++) {
    await host.waitForTimeout(500);
    const h = await snap(host, true), c = await snap(client, false);
    if (h.pcs === "connected" && c.pcs === "connected") { connOk = true; break; }
  }
  step("connection", { connOk, hostPcs: (await snap(host, true)).pcs, clientPcs: (await snap(client, false)).pcs });
  await shot(host, "qa2-01-host-connected");
  await shot(client, "qa2-02-client-connected");

  // ===== Falszywe toasty po handshake: 10 s obserwacji bez akcji =====
  let falseToast: string | null = null;
  const falseToastTimeline: unknown[] = [];
  for (let i = 0; i < 20; i++) {
    await host.waitForTimeout(500);
    const h = await snap(host, true), c = await snap(client, false);
    if (i % 4 === 0 || h.toast || c.toast) falseToastTimeline.push({ t: ((i + 1) * 0.5).toFixed(1), h: h.toast, c: c.toast, pcs: `${h.pcs}/${c.pcs}` });
    if (h.toast || c.toast) { falseToast = h.toast ? "host" : "client"; break; }
  }
  step("false-toast-check", { falseToast, timeline: falseToastTimeline });

  // ===== Gameplay: licytacja + lewa, sesja zywa min. 60 s =====
  const timeline: unknown[] = [];
  let maxTricks = 0;
  let sawPlaying = false;
  let sawContract = false;
  let actions = 0;
  const tStart = Date.now();
  let sessionBroken = false;
  while (Date.now() - tStart < 90000) {
    const h = await snap(host, true);
    const c = await snap(client, false);
    if (h.table) { maxTricks = Math.max(maxTricks, h.table.tricks); if (h.table.phase === "contract") sawContract = true; if (h.table.phase === "playing" || h.table.phase === "trickEnd") sawPlaying = true; }
    const alive = h.pcs.includes("connected") || c.pcs.includes("connected");
    if (!alive && Date.now() - tConnect > 8000) { sessionBroken = true; timeline.push({ t: ((Date.now() - tStart) / 1000).toFixed(1), event: "SESSION_DEAD", h: h.pcs, c: c.pcs }); break; }
    if (h.toast || c.toast) { timeline.push({ t: ((Date.now() - tStart) / 1000).toFixed(1), event: "TOAST", h: h.toast, c: c.toast }); }
    const elapsed = (Date.now() - tStart) / 1000;
    if (timeline.length === 0 || elapsed >= ((timeline.length as number) + 1) * 5) {
      timeline.push({ t: elapsed.toFixed(1), hPcs: h.pcs, cPcs: c.pcs, phase: h.table?.phase ?? null, bid: h.table?.bid ?? null, tricks: h.table?.tricks ?? null });
    }
    const a1 = await autoAct(host); if (a1) { actions++; await host.waitForTimeout(300); }
    if (maxTricks >= 1 && sawPlaying && Date.now() - tStart > 62000) break;
    await host.waitForTimeout(600);
  }
  const aliveSeconds = ((Date.now() - tStart) / 1000).toFixed(1);
  step("gameplay", { sessionBroken, aliveSeconds, sawBiddingContract: sawContract, sawPlaying, maxTricks, actions, timeline });
  await shot(host, "qa2-03-host-lategame");
  await shot(client, "qa2-04-client-lategame");

  // ===== Stan polaczenia w dialogu =====
  async function dialogCheck(page: Page, tag: string) {
    const clicked = await tryClick(page, "Gra przez WiFi", 4000);
    await page.waitForTimeout(700);
    const txt = await page.evaluate(() => document.body.innerText);
    const connected = txt.includes("Połączono — gra w toku") && txt.includes("Jesteś połączony z salonikiem");
    const players = (txt.match(/Przy stoliku[\s\S]{0,120}/) ?? [""])[0].replace(/\n/g, " | ");
    await shot(page, `qa2-05-${tag}-dialog`);
    const closeBtn = page.locator('button[aria-label="Zamknij okno"]').first();
    if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click().catch(() => {});
    await page.waitForTimeout(400);
    return { clicked, connected, players: players.slice(0, 120) };
  }
  const hostDialog = await dialogCheck(host, "host");
  const clientDialog = await dialogCheck(client, "client");
  const clientSelfId = await client.evaluate(() => {
    const t = document.body.innerText;
    const idx = t.indexOf("to Ty");
    return idx > -1 ? t.slice(Math.max(0, idx - 60), idx + 8).replace(/\n/g, " ") : null;
  });
  step("dialog-state", { host: hostDialog, client: clientDialog, clientSelfId });

  // ===== Swiadome rozlaczenie: klient zamyka polaczenie =====
  await client.evaluate(() => {
    (window as any).__pcs.filter((p: RTCPeerConnection) => p.connectionState !== "closed").forEach((p: RTCPeerConnection) => p.close());
  });
  const toastTimeline: unknown[] = [];
  let hToast = "", cToast = "";
  for (let i = 0; i < 20; i++) {
    await host.waitForTimeout(500);
    const h = await snap(host, true), c = await snap(client, false);
    if (h.toast && !hToast) hToast = h.toast;
    if (c.toast && !cToast) cToast = c.toast;
    if (h.toast || c.toast) toastTimeline.push({ t: ((i + 1) * 0.5).toFixed(1), h: h.toast, c: c.toast });
    if (hToast && cToast) break;
  }
  step("disconnect-toast", { host: hToast, client: cToast, timeline: toastTimeline.slice(0, 6) });
  await shot(client, "qa2-06-client-toast");
  await shot(host, "qa2-07-host-toast");

  // Po timeout 5 s: klient wraca do menu, localStorage czysty
  await client.waitForTimeout(6000);
  const clientKeys = await client.evaluate(() => Object.keys(localStorage));
  const clientMenu = await client.locator("#player-name").isVisible().catch(() => false);
  step("client-after-disconnect", { keys: clientKeys, hasTable: clientKeys.includes("tysiac.table.v1"), menuVisible: clientMenu });
  await shot(client, "qa2-08-client-menu");

  // Nowa gra offline klienta zapisuje (menu moze byc niewidoczne - probuj "Nowa gra")
  {
    if (!clientMenu) {
      const ng = await tryClick(client, "Nowa gra", 4000);
      await client.waitForTimeout(600);
      step("client-recovery", { clickedNowaGra: ng, formVisible: await client.locator("#player-name").isVisible().catch(() => false) });
    }
    await startOffline(client);
    let bid = false;
    for (let i = 0; i < 15 && !bid; i++) {
      const bidBtn = client.getByRole("button", { name: /^Licytuj/ });
      if ((await bidBtn.count()) > 0 && (await bidBtn.first().isVisible().catch(() => false))) { await bidBtn.first().click(); bid = true; break; }
      await client.waitForTimeout(700);
    }
    await client.waitForTimeout(1500);
    step("client-offline-save", { bid, hasTable: await client.evaluate(() => localStorage.getItem("tysiac.table.v1") !== null) });
  }

  step("errors", { host: await errorsOf(host), client: await errorsOf(client) });
  fs.writeFileSync(`${ART}/qa-retest-p1-99de0d0.json`, JSON.stringify(results, null, 2));
  console.log("[done]");
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
