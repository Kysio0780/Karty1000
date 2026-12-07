/**
 * QA re-test 263db88 (produkcja):
 * 1 (2a) - nazwa klienta z formularza widoczna na stoliku po OBU stronach, player-assign niesie nazwe, state-update nie nadpisuje,
 * 2 (2b) - marker "to Ty": host przy gracz 0, klient przy mpPlayerId=1, stabilny po state-update,
 * 3 (B)  - rozlaczenie: klient natychmiast menu, host ~5 s dialog nowej gry; localStorage klienta czysty; toast auto-dismiss,
 * 4      - regresja: sesja 60 s+, 0 falszywych toastow, rozgrywka 2-osobowa (licytacja, talon, >=2 lewy), 0 pageerror,
 * 5 (C)  - nowa gra offline po rozlaczeniu dziala, zapis localStorage OK.
 */
import { chromium, type Page } from "@playwright/test";
import * as fs from "fs";

const APP_URL = "https://kysio0780.github.io/Karty1000/";
const ART = "artifacts";
fs.mkdirSync(ART, { recursive: true });

const CLIENT_NAME = "GoscQA";
const HOST_NAME = "GospodarzQA";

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
  get() { return odcDesc.get.call(this); },
  configurable: true,
});
window.__errors = [];
window.addEventListener('pageerror', (e) => window.__errors.push('pageerror: ' + e.message));
window.addEventListener('unhandledrejection', (e) => window.__errors.push('rejection: ' + String(e.reason).slice(0, 200)));
`;

const results: Record<string, unknown> = { url: APP_URL, sha: "263db88", steps: [] };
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

// Marker "to Ty" w widoku gry: zwraca nazwe obok ktorej stoi marker
async function gameViewMarkers(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll("strong, span, div"))
      .filter((el) => /to Ty/.test(el.textContent ?? "") && (el.textContent ?? "").length < 80);
    return Array.from(new Set(nodes.map((el) => el.textContent?.trim().slice(0, 60) ?? "")));
  });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext();
  await ctx.setDefaultTimeout(4000);
  await ctx.addInitScript(INIT);
  const host = await ctx.newPage();
  const client = await ctx.newPage();

  // ===== Dolaczenie =====
  await host.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await host.waitForTimeout(1200);
  await startOffline(host);
  await tryClick(host, "Gra przez WiFi");
  await host.fill("#mp-host-name", HOST_NAME);
  await tryClick(host, "Utwórz salonik");
  await host.waitForFunction(
    () => (document.querySelector('textarea[aria-label="Kod salonika do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0,
    undefined, { timeout: 20000 }
  );
  const offer = await (host.locator('textarea[aria-label="Kod salonika do skopiowania"]') as any).inputValue();

  await client.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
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
  await shot(host, "qa6-01-host-connected");
  await shot(client, "qa6-02-client-connected");

  // ===== Stabilnosc 15 s =====
  let deathAt: string | null = null;
  let falseToast: string | null = null;
  const tStab = Date.now();
  while (Date.now() - tStab < 15000) {
    const h = await snap(host, true);
    const c = await snap(client, false);
    const t = ((Date.now() - tStab) / 1000).toFixed(1);
    const alive = h.pcs.includes("connected") || c.pcs.includes("connected");
    if (!alive && !deathAt) deathAt = t;
    if ((h.toast || c.toast) && !falseToast) falseToast = h.toast ? "host" : "client";
    await host.waitForTimeout(500);
  }
  const endStab = await Promise.all([snap(host, true), snap(client, false)]);
  step("stability-15s", { deathAt, falseToast, finalHostPcs: endStab[0].pcs, finalClientPcs: endStab[1].pcs });

  // ===== 1 (2a): nazwa klienta po obu stronach + player-assign =====
  const clientChan = await client.evaluate(() => (window as any).__chanLog);
  const assignMsg = clientChan.find((e: any) => e.dir === "IN" && e.msg.includes("player-assign"))?.msg ?? null;
  const hs0 = await snap(host, true);
  const cs0 = await snap(client, false);
  const hostBody0 = await host.evaluate(() => document.body.innerText.slice(0, 2500));
  const clientBody0 = await client.evaluate(() => document.body.innerText.slice(0, 2500));
  step("2a-name-early", {
    assignMsgContainsClientName: assignMsg?.includes(CLIENT_NAME) ?? false,
    clientSeat: cs0.seat,
    clientSeatIsEnteredName: (cs0.seat ?? "").includes(CLIENT_NAME),
    clientTableShowsClientName: clientBody0.includes(CLIENT_NAME),
    hostPanelHasClientName: (hs0.panel ?? "").includes(CLIENT_NAME),
    hostTableShowsClientName: hostBody0.includes(CLIENT_NAME),
    hostSeat: hs0.seat,
  });
  await shot(client, "qa6-03-client-seat");
  await shot(host, "qa6-04-host-table");

  // 2 (2b): markery "to Ty" u obu
  step("2b-markers-early", {
    client: await gameViewMarkers(client),
    host: await gameViewMarkers(host),
  });

  // ===== Regresja: rozgrywka 60 s+ =====
  const timeline: unknown[] = [];
  let maxTricks = 0;
  let sawTalon = false;
  let sawPlaying = false;
  let actions = 0;
  let actionsClient = 0;
  let sessionBroken = false;
  let gameplayToast: string | null = null;
  let nameSamples: { t: string; clientSeat: string | null; clientHasName: boolean; hostHasName: boolean; clientMarkers: string[]; hostMarkers: string[] }[] = [];
  const tStart = Date.now();
  while (Date.now() - tStart < 180000) {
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
    if (!last || !last.t || elapsed - Number(last.t) >= 20) {
      const cSeat = (await snap(client, false)).seat;
      nameSamples.push({
        t: elapsed.toFixed(0),
        clientSeat: cSeat,
        clientHasName: (cSeat ?? "").includes(CLIENT_NAME),
        hostHasName: ((await snap(host, true)).panel ?? "").includes(CLIENT_NAME),
        clientMarkers: await gameViewMarkers(client),
        hostMarkers: await gameViewMarkers(host),
      });
      timeline.push({ t: elapsed.toFixed(1), phase: h.table?.phase ?? null, bid: h.table?.bid ?? null, tricks: h.table?.tricks ?? null });
    }
    const a1 = await autoAct(host); if (a1) { actions++; await host.waitForTimeout(250); }
    const a2 = await autoAct(client); if (a2) { actions++; actionsClient++; await client.waitForTimeout(250); }
    if (maxTricks >= 2 && sawPlaying && elapsed > 62) break;
    await host.waitForTimeout(500);
  }
  const aliveSeconds = ((Date.now() - tStart) / 1000).toFixed(1);
  step("gameplay", { sessionBroken, gameplayToast, aliveSeconds, sawTalon, sawPlaying, maxTricks, actions, actionsClient, nameSamples, timeline });
  await shot(host, "qa6-05-host-lategame");
  await shot(client, "qa6-06-client-lategame");

  // ===== 1/2 ponownie po state-update (czy nazwa/marker nie nadpisane) =====
  const hsL = await snap(host, true);
  const csL = await snap(client, false);
  const hostBodyL = await host.evaluate(() => document.body.innerText.slice(0, 2500));
  const clientBodyL = await client.evaluate(() => document.body.innerText.slice(0, 2500));
  step("2a-2b-after-gameplay", {
    clientSeat: csL.seat,
    clientSeatIsEnteredName: (csL.seat ?? "").includes(CLIENT_NAME),
    clientTableShowsClientName: clientBodyL.includes(CLIENT_NAME),
    hostPanelHasClientName: (hsL.panel ?? "").includes(CLIENT_NAME),
    hostTableShowsClientName: hostBodyL.includes(CLIENT_NAME),
    hostTableShowsRandomAiName: /Kuba|Marta|Piotr|Anna/.test(hostBodyL.replace(HOST_NAME, "")),
    markersClient: await gameViewMarkers(client),
    markersHost: await gameViewMarkers(host),
  });

  // ===== 3 (B): rozlaczenie klienta =====
  const bT0 = Date.now();
  await client.evaluate(() => {
    (window as any).__pcs.filter((p: RTCPeerConnection) => p.connectionState !== "closed").forEach((p: RTCPeerConnection) => p.close());
  });
  const bTimeline: unknown[] = [];
  let clientMenuAtMs: number | null = null;
  let hostMenuAtMs: number | null = null;
  let cToast: string | null = null;
  let hToast: string | null = null;
  let toastGoneAtMs: number | null = null;
  while (Date.now() - bT0 < 25000) {
    const t = Date.now() - bT0;
    const h = await snap(host, true);
    const c = await snap(client, false);
    if (c.toast && !cToast) cToast = c.toast;
    if (h.toast && !hToast) hToast = h.toast;
    if (cToast && !c.toast && toastGoneAtMs === null) toastGoneAtMs = t;
    const clientMenu = await client.evaluate(() => document.body.innerText.includes("Rozpocząć nową grę"));
    const hostMenu = await host.evaluate(() => document.body.innerText.includes("Rozpocząć nową grę"));
    if (clientMenu && clientMenuAtMs === null) clientMenuAtMs = t;
    if (hostMenu && hostMenuAtMs === null) hostMenuAtMs = t;
    if (t % 1000 < 550) bTimeline.push({ t, clientMenu, hostMenu, toastC: !!c.toast, toastH: !!h.toast });
    if (clientMenuAtMs !== null && hostMenuAtMs !== null) break;
    await client.waitForTimeout(400);
  }
  const clientTableAfter = await client.evaluate(() => localStorage.getItem("tysiac.table.v1"));
  const clientHasGameKey = await client.evaluate(() => Object.keys(localStorage).filter((k) => k.toLowerCase().includes("game")).join(",") || null);
  step("B-disconnect", { cToast, hToast, clientMenuAtMs, hostMenuAtMs, toastGoneAtMs, clientTableAfterDisconnect: clientTableAfter, clientGameKeys: clientHasGameKey, timeline: bTimeline.slice(0, 16) });
  await shot(client, "qa6-07-client-after-disconnect");
  await shot(host, "qa6-08-host-after-disconnect");

  // ===== 5 (C): nowa gra offline klienta po rozlaczeniu =====
  let cResult: unknown = null;
  try {
    let nameFilled = false;
    try { await client.locator("#player-name").fill("TestQA2", { timeout: 1500 }); nameFilled = true; } catch {
      try { await client.evaluate(() => { const el = document.querySelector("#player-name") as HTMLInputElement; if (el) { el.value = "TestQA2"; el.dispatchEvent(new Event("input", { bubbles: true })); } }); nameFilled = true; } catch {}
    }
    const dlgEl = client.locator('[role=dialog], .dialog-overlay, .modal').first();
    await dlgEl.locator('button:has-text("Nowa gra")').first().click({ timeout: 10000 });
    await client.waitForTimeout(1500);
    // rozegraj cos: AI rusza samo po BID
    await autoAct(client);
    await client.waitForTimeout(2000);
    await autoAct(client);
    await client.waitForTimeout(2000);
    const saved = await client.evaluate(() => {
      const raw = localStorage.getItem("tysiac.table.v1");
      if (!raw) return null;
      try { const s = JSON.parse(raw); return { phase: s.phase, round: s.round ?? null }; } catch { return "corrupt"; }
    });
    const stillErrors = await client.evaluate(() => (window as any).__errors.length);
    cResult = { nameFilled, savedAfterNewOffline: saved, errorsCount: stillErrors };
    await shot(client, "qa6-09-client-offline-newgame");
  } catch (e) {
    cResult = { error: String(e).slice(0, 200) };
  }
  step("C-new-offline", cResult);

  step("errors", {
    host: await host.evaluate(() => (window as any).__errors),
    client: await client.evaluate(() => (window as any).__errors),
  });

  fs.writeFileSync(`${ART}/qa6-retest-263db88.json`, JSON.stringify(results, null, 2));
  console.log("[done]");
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
