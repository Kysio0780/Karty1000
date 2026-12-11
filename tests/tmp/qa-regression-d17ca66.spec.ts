import { chromium, test, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
const BASE = "https://kysio0780.github.io/Karty1000/";
const SHA = "d17ca66";
const OUT = "C:/Users/Komputer/OpenBot/Shared/Karty1000/artifacts";
fs.mkdirSync(OUT, { recursive: true });
const R: any = { sha: SHA, url: BASE, ts: new Date().toISOString(), checks: {}, net: {} };
async function shot(page: Page, name: string) {
  const p = OUT + "/qa-" + SHA + "-" + name + ".png";
  await page.screenshot({ path: p }).catch(() => {});
  return "artifacts/qa-" + SHA + "-" + name + ".png";
}
function wire(page: Page, key: string) {
  const st = (R.net[key] ||= { pageerrors: [], console: [], failed: [], badRequests: [] });
  page.on("pageerror", (e) => st.pageerrors.push(String(e).slice(0, 300)));
  page.on("console", (m) => { if (m.type() === "error") st.console.push(m.text().slice(0, 300)); });
  page.on("requestfailed", (r) => st.failed.push(r.url().slice(0, 160) + " :: " + r.failure()?.errorText));
  page.on("response", (r) => { if (r.status() >= 400) st.badRequests.push(r.status() + " " + r.url().slice(0, 160)); });
}
async function freshPage(ctx: BrowserContext) {
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: "networkidle", timeout: 60000 });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  return page;
}
async function startGame(page: Page, game: string, opts: any = {}) {
  await page.locator('button[aria-label="Nowa partia: ' + game + '"]').click();
  await page.waitForSelector(".game-config-panel", { timeout: 10000 });
  const panelInfo = await page.locator(".game-config-panel").evaluate((el) => {
    const seats = Array.from(el.querySelectorAll(".config-seat")).map((s) => ({
      input: (s.querySelector("input") as any)?.value ?? null,
      inputDisabled: (s.querySelector("input") as any)?.disabled ?? null,
      modes: Array.from(s.querySelectorAll(".config-mode")).map((b) => ({ t: b.textContent?.trim(), disabled: (b as any).disabled, active: b.classList.contains("is-active") })),
      difficulty: (s.querySelector("select.config-difficulty") as any)?.value ?? null,
    }));
    return {
      text: (el.textContent || "").replace(/\s+/g, " ").slice(0, 800),
      countOptions: Array.from(el.querySelectorAll(".config-option")).map((b) => ({ t: b.textContent?.trim(), active: b.classList.contains("is-active"), disabled: (b as any).disabled })),
      seats,
      startText: el.querySelector(".config-start")?.textContent?.trim(),
      startDisabled: (el.querySelector(".config-start") as any)?.disabled,
      closeLabel: el.querySelector('button[aria-label="Zamknij konfigurację"]')?.getAttribute("aria-label"),
    };
  });
  if (opts.count) await page.locator(".config-option").filter({ hasText: new RegExp("^" + opts.count + "$") }).click();
  if (opts.name) await page.locator(".config-seat").first().locator("input").fill(opts.name);
  await page.locator(".config-start").click();
  return panelInfo;
}
async function waitTable(page: Page) {
  let ok = false; let n = 0;
  for (; n < 24; n++) {
    await page.waitForTimeout(500);
    if (await page.locator('.transition-video').count() === 0 && await page.locator('.game-table').count() > 0) { ok = true; break; }
  }
  return { ok, polls: n };
}
async function videoSample(page: Page) {
  return await page.evaluate(() => {
    const wrap = document.querySelector('.transition-video');
    const v = document.querySelector('.transition-video video') as any;
    const r = wrap?.getBoundingClientRect();
    return {
      present: !!wrap, paused: v?.paused ?? null, readyState: v?.readyState ?? null,
      currentSrc: v?.currentSrc ?? null, currentTime: v?.currentTime ?? null,
      rect: r ? { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y) } : null,
      inner: { w: window.innerWidth, h: window.innerHeight },
      objectFit: v ? getComputedStyle(v).objectFit : null,
      skipEls: document.querySelectorAll('.transition-skip, .transition-video button, .transition-video a').length,
      skipText: /pomiń/i.test(document.body.innerText || ''),
      tablePresent: !!document.querySelector('.game-table'),
    };
  });
}
async function panMeasure(page: Page) {
  return await page.evaluate(() => {
    function box(el: any) { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom), top: Math.round(r.top), left: Math.round(r.left) }; }
    function inter(a: any, b: any) { if (!a || !b) return null; const x = Math.min(a.right, b.right) - Math.max(a.left, b.left); const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); return x > 0 && y > 0 ? { w: Math.round(x), h: Math.round(y) } : null; }
    const cap = document.querySelector('.pan-stack-caption');
    const stack = document.querySelector('.pan-stack');
    const hand = document.querySelector('.human-hand');
    const seat = document.querySelector('.human-seat');
    const actions = document.querySelector('.pan-actions');
    const xBtn = document.querySelector('button[aria-label="Wyjdź z gry"]');
    let xFromPoint: any = null;
    if (xBtn) { const r = xBtn.getBoundingClientRect(); const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); xFromPoint = { isButton: el === xBtn || !!(xBtn as any).contains(el), label: el?.getAttribute('aria-label') }; }
    const hh = Array.from(document.querySelectorAll('.opponent-badge .hidden-hand.unified')).map((h) => {
      const cnt = parseInt(h.getAttribute('aria-label') || '') || 0;
      const vis = h.querySelectorAll('.hidden-card').length;
      return { ariaCount: cnt, visibleCards: vis, more: h.querySelector('.hidden-more')?.textContent?.trim() ?? null, expectedMore: cnt > vis ? '+' + (cnt - vis) : null };
    });
    return {
      caption: cap ? { text: cap.textContent?.trim(), box: box(cap), truncated: (cap as any).scrollWidth > (cap as any).clientWidth + 1 } : null,
      overlaps: { captionVsHand: inter(box(cap), box(hand)), captionVsStack: inter(box(cap), box(stack)), actionsVsHand: inter(box(actions), box(hand)), actionsVsSeat: inter(box(actions), box(seat)), handVsSeat: inter(box(hand), box(seat)) },
      actionsBox: box(actions), handBox: box(hand), seatBox: box(seat),
      exitX: xBtn ? { box: box(xBtn), fromPoint: xFromPoint } : null,
      handCards: document.querySelectorAll('.human-hand .playing-card').length,
      hiddenHands: hh, scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
    };
  });
}
test('regression d17ca66', async () => {
test.setTimeout(900000);
const browser = await chromium.launch({ headless: true });
// PAN 390
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await freshPage(ctx); wire(page, 'pan390');
  R.checks.start390 = await page.evaluate(() => ({
    tiles: Array.from(document.querySelectorAll('.game-tile')).map((e) => (e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80)),
    tileCount: document.querySelectorAll('.game-tile').length,
    hasMakaoText: /makao/i.test(document.body.innerText),
    gridCols: getComputedStyle(document.querySelector('.game-select-grid')!).gridTemplateColumns,
    scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
  }));
  R.shots = [await shot(page, '01-start-390')];
  R.checks.panConfigPanel = await startGame(page, 'Pan', { name: 'QAJan', count: '2' });
  await page.waitForTimeout(700);
  R.checks.videoSample1 = await videoSample(page);
  R.shots.push(await shot(page, '02-video-390'));
  await page.mouse.click(195, 400); await page.keyboard.press('Escape'); await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  R.checks.videoAfterClickEscSpace = await videoSample(page);
  R.checks.videoThenTable = await waitTable(page);
  await page.waitForTimeout(1200);
  R.shots.push(await shot(page, '03-pan-table-390'));
  R.checks.panMeasure390 = await panMeasure(page);
  const move: any = { tried: false };
  for (let i = 0; i < 24; i++) {
    const st = await page.evaluate(() => {
      const take = Array.from(document.querySelectorAll('.pan-actions button')).find((b) => /Weź/.test(b.textContent || ''));
      return { status: document.querySelector('.human-status')?.textContent || '', takeDisabled: (take as any)?.disabled ?? null, hasEnabledCard: !!document.querySelector('.human-hand .playing-card:not(:disabled)') };
    });
    if (/Twój ruch/.test(st.status) || st.takeDisabled === false) {
      move.tried = true; move.pre = st;
      const card = page.locator('.human-hand .playing-card:not(:disabled)').first();
      if (await card.count()) { move.cardAria = await card.getAttribute('aria-label'); await card.click().catch((e: any) => { move.cardClickError = String(e).slice(0, 200); }); }
      await page.waitForTimeout(600);
      move.afterSelect = await page.evaluate(() => Array.from(document.querySelectorAll('.pan-actions button')).map((b) => ({ t: (b.textContent || '').replace(/\s+/g, ' ').trim(), disabled: (b as any).disabled })));
      const zag = page.locator('.pan-actions button').filter({ hasText: 'Zagraj' }).first();
      const wy = page.locator('.pan-actions button').filter({ hasText: 'Wyłóż' }).first();
      if (await zag.isEnabled().catch(() => false)) { await zag.click(); move.played = 'Zagraj'; }
      else if (await wy.isEnabled().catch(() => false)) { await wy.click(); move.played = 'Wyłóż'; }
      else { const tk = page.locator('.pan-actions button').filter({ hasText: 'Weź' }).first(); if (await tk.isEnabled().catch(() => false)) { await tk.click(); move.played = 'Weź'; } }
      await page.waitForTimeout(1500);
      move.after = await page.evaluate(() => ({ status: document.querySelector('.human-status')?.textContent || '', handCards: document.querySelectorAll('.human-hand .playing-card').length }));
      break;
    }
    await page.waitForTimeout(500);
  }
  R.checks.panMove = move;
  R.checks.panMeasure390AfterMove = await panMeasure(page);
  R.shots.push(await shot(page, '04-pan-after-move-390'));
  const xTest: any = {};
  const xBtn = page.locator('button[aria-label="Wyjdź z gry"]').first();
  xTest.visible = await xBtn.isVisible().catch(() => false);
  if (xTest.visible) {
    await xBtn.click().catch((e: any) => { xTest.clickError = String(e).slice(0, 200); });
    await page.waitForTimeout(800);
    xTest.dialogText = await page.evaluate(() => (document.querySelector('[role="dialog"]')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 220) || null);
    R.shots.push(await shot(page, '05-pan-exit-confirm-390'));
    const cancel = page.locator('button').filter({ hasText: 'Anuluj' }).first();
    if (await cancel.isVisible().catch(() => false)) { await cancel.click(); await page.waitForTimeout(500); }
    xTest.tableAfterCancel = await page.locator('.game-table').count();
  }
  R.checks.panExitX = xTest;
  await ctx.close();
}
// TYSIAC 390
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await freshPage(ctx); wire(page, 'tysiac390');
  R.checks.tysiacConfigPanel = await startGame(page, 'Tysiąc', { name: 'QATest' });
  await page.waitForTimeout(700);
  R.checks.tysiacVideo = await videoSample(page);
  R.checks.tysiacVideoThenTable = await waitTable(page);
  await page.waitForTimeout(1000);
  R.shots.push(await shot(page, '06-tysiac-table-390'));
  R.checks.tysiacInitial = await page.evaluate(() => ({
    center: (document.querySelector('.table-center')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 250),
    recipientEls: document.querySelectorAll('.card-recipient').length,
    cardAriaWithDla: Array.from(document.querySelectorAll('.human-hand .playing-card')).map((c) => c.getAttribute('aria-label')).filter((t) => /dla /.test(t || '')),
    cardAriaSample: Array.from(document.querySelectorAll('.human-hand .playing-card')).slice(0, 3).map((c) => c.getAttribute('aria-label')),
    handCards: document.querySelectorAll('.human-hand .playing-card').length,
    badges: document.querySelectorAll('.opponent-badge').length,
    hiddenHands: Array.from(document.querySelectorAll('.opponent-badge .hidden-hand.unified')).map((h) => ({ label: h.getAttribute('aria-label'), vis: h.querySelectorAll('.hidden-card').length, more: h.querySelector('.hidden-more')?.textContent?.trim() ?? null })),
    scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
    hasMakao: /makao/i.test(document.body.innerText),
  }));
  const obs: any[] = [];
  for (let i = 0; i < 24; i++) {
    const snap = await page.evaluate(() => ({
      center: (document.querySelector('.table-center')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 180),
      recipientEls: document.querySelectorAll('.card-recipient').length,
      recipientTexts: Array.from(document.querySelectorAll('.card-recipient')).map((e) => e.textContent?.trim()),
      dlaInAria: Array.from(document.querySelectorAll('.playing-card')).some((c) => /, dla /.test(c.getAttribute('aria-label') || '')),
      buttons: Array.from(document.querySelectorAll('.action-buttons button')).map((b) => ({ t: (b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40), disabled: (b as any).disabled })),
    }));
    obs.push({ i, ...snap });
    if (snap.recipientEls > 0 || snap.dlaInAria) break;
    const pas = page.locator('.action-buttons button').filter({ hasText: /^Pas/ }).first();
    const lic = page.locator('.action-buttons button').filter({ hasText: /Licytuj|Dalej|Weź/ }).first();
    if (await pas.isEnabled().catch(() => false)) await pas.click().catch(() => {});
    else if (await lic.isEnabled().catch(() => false)) await lic.click().catch(() => {});
    await page.waitForTimeout(900);
  }
  R.checks.tysiacProbe = obs;
  R.shots.push(await shot(page, '07-tysiac-probe-390'));
  await ctx.close();
}
// REDUCED MOTION
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await freshPage(ctx); wire(page, 'reduced');
  await startGame(page, 'Pan', { name: 'QARed', count: '3' });
  await page.waitForTimeout(800);
  R.checks.reducedMotion = await page.evaluate(() => ({ videoPresent: !!document.querySelector('.transition-video'), tablePresent: !!document.querySelector('.game-table') }));
  await ctx.close();
}
// PAN 360/430 + DESKTOP
for (const vp of [{ w: 360, h: 640, k: '360' }, { w: 430, h: 932, k: '430' }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: true, hasTouch: true });
  const page = await freshPage(ctx); wire(page, 'pan' + vp.k);
  await startGame(page, 'Pan', { name: 'QA' + vp.k, count: '4' });
  await waitTable(page);
  await page.waitForTimeout(1000);
  R.shots.push(await shot(page, '08-pan-table-' + vp.k));
  (R.checks as any)['panMeasure' + vp.k] = await panMeasure(page);
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await freshPage(ctx); wire(page, 'desktop');
  R.checks.desktopStart = await page.evaluate(() => ({ tiles: document.querySelectorAll('.game-tile').length, makao: /makao/i.test(document.body.innerText) }));
  await startGame(page, 'Pan', { name: 'QADesk', count: '4' });
  await page.waitForTimeout(700);
  R.checks.desktopVideo = await videoSample(page);
  R.shots.push(await shot(page, '09-video-desktop-1440'));
  R.checks.desktopWait = await waitTable(page);
  await page.waitForTimeout(800);
  R.checks.desktopPan = await panMeasure(page);
  R.shots.push(await shot(page, '10-pan-desktop-1440'));
  await ctx.close();
}
await browser.close();
fs.writeFileSync(OUT + '/qa-' + SHA + '-results.json', JSON.stringify(R, null, 2));
console.log('WROTE', OUT + '/qa-' + SHA + '-results.json shots=' + (R.shots || []).length);
console.log(JSON.stringify(R.net, null, 2));
});
