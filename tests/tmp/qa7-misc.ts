/** QA a1f5c1c — misc: błędny/nieistniejący kod, fallback SDP (obie gry), Nowa gra/Kontynuuj, AI 4 poziomy, offline Pan. */
import { chromium, type Page } from "@playwright/test";
import * as fs from "fs";
import { APP_URL, INIT, step, shot, startGameOffline, errors, tryClick } from "./qa7-helpers";

const ART = "artifacts";
fs.mkdirSync(ART, { recursive: true });
const results: Record<string, unknown> = { url: APP_URL, sha: "a1f5c1c", steps: [] };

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
  const card = page.locator('button:has(img[src*="cards"]):not([disabled])');
  if ((await card.count()) > 0) { await card.first().click({ timeout: 1500 }).catch(() => {}); return "play-card"; }
  return null;
}

async function main() {
  const browser = await chromium.launch({ headless: true });

  // ===== 1. Błędny kod (za krótki / znaki 0/O) =====
  {
    const ctx = await browser.newContext();
    await ctx.addInitScript(INIT);
    const g = await ctx.newPage();
    await g.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startGameOffline(g, "Tysiąc", "GoscQA");
    await tryClick(g, "Gra przez WiFi");
    await tryClick(g, "Mam kod — dołączam");
    await g.fill("#mp-peer-join-name", "GoscQA");
    await g.fill("#mp-peer-code", "ABC0EF"); // 0 wypada -> 5 znaków
    const value = await g.inputValue("#mp-peer-code");
    const joinDisabled = await g.locator('button:has-text("Dołącz")').first().isDisabled().catch(() => null);
    await g.fill("#mp-peer-code", "ABCDE"); // 5 znaków
    const joinDisabled5 = await g.locator('button:has-text("Dołącz")').first().isDisabled().catch(() => null);
    step(results, "wrong-code-format", { normalizedAfter0: value, joinDisabledWith0: joinDisabled, joinDisabledWith5: joinDisabled5 });
    await shot(g, "qa7m-01-wrong-code");

    // ===== 2. Nieistniejący pokój =====
    await g.fill("#mp-peer-code", "ZZZZZZ");
    await tryClick(g, "Dołącz", 5000);
    await g.waitForFunction(() => /Nie ma pokoju|nie odpowiada|nie udało/.test(document.body.innerText), undefined, { timeout: 30000 }).catch(() => {});
    const errText = await g.evaluate(() => document.querySelector(".mp-error")?.textContent?.trim() ?? null);
    step(results, "nonexistent-room", { errText });
    await shot(g, "qa7m-02-nonexistent-room");
    step(results, "errors-wrong-code", { g: await errors(g) });
    await ctx.close();
  }

  // ===== 3. Ręczny fallback SDP — Tysiąc =====
  {
    const ctxH = await browser.newContext();
    await ctxH.addInitScript(INIT);
    const ctxC = await browser.newContext();
    await ctxC.addInitScript(INIT);
    const host = await ctxH.newPage();
    const guest = await ctxC.newPage();
    await host.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startGameOffline(host, "Tysiąc", "HostQA");
    await tryClick(host, "Gra przez WiFi");
    await tryClick(host, "Ręczne połączenie (zaawansowane)");
    await tryClick(host, "Chcę stworzyć salonik", 4000);
    await host.fill("#mp-host-name", "HostQA");
    await tryClick(host, "Utwórz salonik");
    await host.waitForFunction(() => (document.querySelector('textarea[aria-label="Kod salonika do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0, undefined, { timeout: 20000 });
    const offer = await (host.locator('textarea[aria-label="Kod salonika do skopiowania"]') as any).inputValue();

    await guest.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startGameOffline(guest, "Tysiąc", "GoscQA");
    await tryClick(guest, "Gra przez WiFi");
    await tryClick(guest, "Ręczne połączenie (zaawansowane)");
    await tryClick(guest, "Chcę dołączyć do salonika", 4000);
    await guest.fill("#mp-join-name", "GoscQA");
    await guest.fill("#mp-join-code", offer);
    await tryClick(guest, "Dołącz do salonika");
    const answerTa = guest.locator('textarea[aria-label="Kod odpowiedzi do skopiowania"]');
    await answerTa.waitFor({ state: "visible", timeout: 30000 });
    await guest.waitForFunction(() => (document.querySelector('textarea[aria-label="Kod odpowiedzi do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0, undefined, { timeout: 20000 });
    const answer = await answerTa.inputValue();
    const answerInput = host.locator('textarea[placeholder="WKLEJ KOD ODPOWIEDZI TUTAJ"]');
    await answerInput.waitFor({ state: "visible", timeout: 10000 });
    await answerInput.fill(answer);
    await tryClick(host, "Przetwórz odpowiedź");
    await host.waitForFunction(() => (window as any).__pcs.some((p: RTCPeerConnection) => p.connectionState === "connected"), undefined, { timeout: 25000 }).catch(() => {});
    await guest.waitForFunction(() => (window as any).__pcs.some((p: RTCPeerConnection) => p.connectionState === "connected"), undefined, { timeout: 15000 }).catch(() => {});
    const hostPcs = await host.evaluate(() => (window as any).__pcs.map((p: RTCPeerConnection) => p.connectionState).join("+"));
    const guestPcs = await guest.evaluate(() => (window as any).__pcs.map((p: RTCPeerConnection) => p.connectionState).join("+"));
    step(results, "sdp-fallback-tysiac", { hostPcs, guestPcs });
    await shot(host, "qa7m-03-sdp-tysiac-host");
    step(results, "errors-sdp-tysiac", { host: await errors(host), guest: await errors(guest) });
    await ctxH.close();
    await ctxC.close();
  }

  // ===== 4. Ręczny fallback SDP — Pan =====
  {
    const ctxH = await browser.newContext();
    await ctxH.addInitScript(INIT);
    const ctxC = await browser.newContext();
    await ctxC.addInitScript(INIT);
    const host = await ctxH.newPage();
    const guest = await ctxC.newPage();
    await host.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startGameOffline(host, "Pan", "HostQA");
    await tryClick(host, "Gra przez WiFi");
    await tryClick(host, "Ręczne połączenie (zaawansowane)", 5000);
    await host.fill("#pan-host-name-manual", "HostQA");
    await tryClick(host, "Utwórz stół (kod ręczny)", 5000);
    await host.waitForFunction(() => (document.querySelector('textarea[aria-label="Kod pokoju"]') as HTMLTextAreaElement)?.value?.length > 0, undefined, { timeout: 20000 }).catch(() => {});
    const offer = await host.evaluate(() => (document.querySelector('textarea[aria-label="Kod pokoju"]') as HTMLTextAreaElement)?.value ?? "");

    await guest.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startGameOffline(guest, "Pan", "GoscQA");
    await tryClick(guest, "Gra przez WiFi");
    await tryClick(guest, "Ręczne połączenie (zaawansowane)", 5000);
    await guest.fill("#pan-join-name-manual", "GoscQA");
    await guest.fill("#pan-join-code-manual", offer);
    await tryClick(guest, "Dołącz (kod ręczny)", 5000);
    await guest.waitForFunction(() => (document.querySelector('textarea[aria-label="Kod odpowiedzi"]') as HTMLTextAreaElement)?.value?.length > 0, undefined, { timeout: 20000 }).catch(() => {});
    const answer = await guest.evaluate(() => (document.querySelector('textarea[aria-label="Kod odpowiedzi"]') as HTMLTextAreaElement)?.value ?? "");
    const answerInput = host.locator('textarea[placeholder="WKLEJ KOD ODPOWIEDZI"]');
    await answerInput.waitFor({ state: "visible", timeout: 10000 });
    await answerInput.fill(answer);
    await tryClick(host, "Połącz", 5000);
    await host.waitForFunction(() => document.body.innerText.includes("Połączono — stolik Pana"), undefined, { timeout: 25000 }).catch(() => {});
    await guest.waitForFunction(() => document.body.innerText.includes("Połączono — stolik Pana"), undefined, { timeout: 15000 }).catch(() => {});
    const hostOk = await host.evaluate(() => document.body.innerText.includes("Połączono — stolik Pana"));
    const guestOk = await guest.evaluate(() => document.body.innerText.includes("Połączono — stolik Pana"));
    step(results, "sdp-fallback-pan", { offerLen: offer.length, answerLen: answer.length, hostOk, guestOk });
    await shot(host, "qa7m-04-sdp-pan-host");
    step(results, "errors-sdp-pan", { host: await errors(host), guest: await errors(guest) });
    await ctxH.close();
    await ctxC.close();
  }

  // ===== 5. Nowa gra / Kontynuuj (Tysiąc offline) =====
  {
    const ctx = await browser.newContext();
    await ctx.addInitScript(INIT);
    const p = await ctx.newPage();
    await p.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startGameOffline(p, "Tysiąc", "TestQA");
    for (let i = 0; i < 6; i++) { await autoAct(p); await p.waitForTimeout(1200); }
    const before = await p.evaluate(() => { try { const s = JSON.parse(localStorage.getItem("tysiac.table.v1") ?? "null"); return { phase: s?.phase, bid: s?.bid ?? null, round: s?.round ?? null }; } catch { return null; } });
    // Nowa gra z trakcie partii -> potwierdzenie
    await tryClick(p, "Nowa gra", 4000);
    await p.waitForTimeout(600);
    await p.fill("#player-name", "TestQA");
    await p.locator('form button[type="submit"]').first().click();
    await p.waitForTimeout(1500);
    const after = await p.evaluate(() => {
      const t = document.body.innerText;
      const s = JSON.parse(localStorage.getItem("tysiac.table.v1") ?? "null");
      return { rozdanie01: t.includes("Rozdanie 01") || t.includes("ROZDANIE 01"), scores: (t.match(/0\s*pkt/g) ?? []).length, phase: s?.phase ?? null };
    });
    step(results, "new-game-fresh", { before, after });
    await shot(p, "qa7m-05-new-game");
    // Kontynuuj po reload
    await p.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
    await p.waitForTimeout(2000);
    const cont = await p.evaluate(() => document.body.innerText.includes("Kontynuuj"));
    if (cont) {
      await tryClick(p, "Kontynuuj", 5000);
      await p.waitForTimeout(2000);
    }
    const restored = await p.evaluate(() => {
      const t = document.body.innerText;
      const s = JSON.parse(localStorage.getItem("tysiac.table.v1") ?? "null");
      return { phase: s?.phase ?? null, bid: s?.bid ?? null, inGame: t.includes("Rozdanie") || t.includes("Licytuj") };
    });
    step(results, "continue-restored", { expectedPhase: before?.phase ?? null, restored });
    await shot(p, "qa7m-06-continue");
    step(results, "errors-newgame", { p: await errors(p) });
    await ctx.close();
  }

  // ===== 6. AI 4 poziomy (offline Tysiąc) + offline Pan =====
  {
    const ctx = await browser.newContext();
    await ctx.addInitScript(INIT);
    const p = await ctx.newPage();
    const aiRuns: unknown[] = [];
    for (const level of [0, 1, 2, 3]) {
      await p.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
      await p.waitForTimeout(1500);
      await p.locator('button[aria-label="Nowa partia: Tysiąc"]').first().click({ timeout: 8000 }).catch(() => {});
      await p.waitForSelector("#player-name", { state: "visible", timeout: 8000 }).catch(() => {});
      // wybór poziomu w dialogu nowej gry
      const levelBtns = p.locator('.difficulty-options button[role="radio"]');
      const n = await levelBtns.count();
      if (n >= 4) await levelBtns.nth(level).click({ timeout: 2000 }).catch(() => {});
      const levelLabel = await p.evaluate(() => document.querySelector('[aria-label*="poziom"], [title*="poziom"]')?.getAttribute("aria-label") ?? null);
      await p.fill("#player-name", "TestQA");
      await p.locator('form button[type="submit"]').first().click();
      await p.waitForTimeout(800);
      let aiActed = false;
      const t0 = Date.now();
      while (Date.now() - t0 < 20000) {
        const a = await autoAct(p);
        const bid = await p.evaluate(() => { try { return JSON.parse(localStorage.getItem("tysiac.table.v1") ?? "null")?.bid ?? null; } catch { return null; } });
        if (bid !== null && bid > 100) { aiActed = true; break; }
        if (!a) await p.waitForTimeout(500);
      }
      aiRuns.push({ level, levelButtonsFound: n, levelLabel, aiActed, errors: (await errors(p)).length });
    }
    step(results, "ai-levels-tysiac", aiRuns);

    // Offline Pan: 2 ruchy
    await p.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await startGameOffline(p, "Pan", "TestQA");
    let panMoves = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 30000 && panMoves < 2) {
      const zagraj = p.locator('button:has-text("Zagraj kartę")');
      const wez = p.locator('button:has-text("Weź")');
      if ((await zagraj.count()) > 0 && (await zagraj.first().isEnabled().catch(() => false))) {
        const card = p.locator(".human-hand button:not([disabled])");
        if ((await card.count()) > 0) await card.first().click({ timeout: 1500 }).catch(() => {});
        await zagraj.first().click({ timeout: 1500 }).catch(() => {});
        panMoves++;
      } else if ((await wez.count()) > 0 && (await wez.first().isEnabled().catch(() => false))) {
        await wez.first().click({ timeout: 1500 }).catch(() => {});
        panMoves++;
      } else await p.waitForTimeout(700);
    }
    const panErrs = await errors(p);
    step(results, "offline-pan", { moves: panMoves, errors: panErrs.length });
    await shot(p, "qa7m-07-offline-pan");
    step(results, "errors-final", { p: await errors(p) });
    await ctx.close();
  }

  fs.writeFileSync(`${ART}/qa7-misc.json`, JSON.stringify(results, null, 2));
  console.log("[done]");
  await browser.close();
}

main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
