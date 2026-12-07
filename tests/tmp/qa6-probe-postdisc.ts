import { chromium, type Page } from "@playwright/test";
const APP_URL = "https://kysio0780.github.io/Karty1000/";
const INIT = `
window.__pcs = [];
const OrigPC = window.RTCPeerConnection;
window.RTCPeerConnection = function (...args) { const pc = new OrigPC(...args); window.__pcs.push(pc); return pc; };
window.RTCPeerConnection.prototype = OrigPC.prototype;
window.__errors = [];
window.addEventListener('pageerror', (e) => window.__errors.push('pageerror: ' + e.message));
`;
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
  try { await page.locator(`button[title="${text}"], button:has-text("${text}")`).first().click({ timeout }); return true; } catch { return false; }
}
async function main() {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext();
  await ctx.addInitScript(INIT);
  const host = await ctx.newPage();
  const client = await ctx.newPage();
  await host.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await host.waitForTimeout(1200);
  await startOffline(host);
  await tryClick(host, "Gra przez WiFi");
  await host.fill("#mp-host-name", "GospodarzQA");
  await tryClick(host, "Utwórz salonik");
  await host.waitForFunction(() => (document.querySelector('textarea[aria-label="Kod salonika do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0, undefined, { timeout: 20000 });
  const offer = await (host.locator('textarea[aria-label="Kod salonika do skopiowania"]') as any).inputValue();
  await client.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
  await client.waitForTimeout(1200);
  await startOffline(client);
  await tryClick(client, "Gra przez WiFi");
  await tryClick(client, "Chcę dołączyć do salonika");
  await client.fill("#mp-join-name", "GoscQA");
  await client.fill("#mp-join-code", offer);
  await tryClick(client, "Dołącz do salonika");
  const answerTa = client.locator('textarea[aria-label="Kod odpowiedzi do skopiowania"]');
  await answerTa.waitFor({ state: "visible", timeout: 30000 });
  await client.waitForFunction(() => (document.querySelector('textarea[aria-label="Kod odpowiedzi do skopiowania"]') as HTMLTextAreaElement)?.value?.length > 0, undefined, { timeout: 20000 });
  const answer = await answerTa.inputValue();
  const answerInput = host.locator('textarea[placeholder="WKLEJ KOD ODPOWIEDZI TUTAJ"]');
  await answerInput.waitFor({ state: "visible", timeout: 10000 });
  await answerInput.fill(answer);
  await tryClick(host, "Przetwórz odpowiedź");
  await host.waitForFunction(() => (window as any).__pcs.some((p: RTCPeerConnection) => p.connectionState === "connected"), undefined, { timeout: 20000 }).catch(() => {});
  console.log("connected");
  await host.waitForTimeout(3000);
  await client.evaluate(() => { (window as any).__pcs.filter((p: RTCPeerConnection) => p.connectionState !== "closed").forEach((p: RTCPeerConnection) => p.close()); });
  await client.waitForTimeout(9000);
  for (const [tag, page] of [["CLIENT", client], ["HOST", host]] as const) {
    const txt = await page.evaluate(() => document.body.innerText.slice(0, 1200));
    const dlg = await page.evaluate(() => Array.from(document.querySelectorAll("[role=dialog], .dialog-overlay, .modal")).map(d => (d as HTMLElement).innerText.slice(0, 400)));
    console.log(`\n===== ${tag} body =====\n${txt}`);
    console.log(`${tag} dialogs: ${JSON.stringify(dlg)}`);
    const inputs = await page.evaluate(() => Array.from(document.querySelectorAll("input, button")).map(el => ({ tag: el.tagName, id: el.id, type: (el as HTMLInputElement).type, text: (el.tagName === "BUTTON" ? el.textContent?.trim().slice(0, 30) : null), placeholder: (el as HTMLInputElement).placeholder, visible: !!(el as HTMLElement).offsetParent, disabled: (el as HTMLInputElement).disabled, readOnly: (el as HTMLInputElement).readOnly })));
    console.log(`${tag} controls: ${JSON.stringify(inputs.filter(i => i.visible))}`);
    await page.screenshot({ path: `artifacts/qa6-probe-${tag.toLowerCase()}.png` });
  }
  await browser.close();
}
main().catch((e) => { console.error("FATAL", String(e).slice(0, 300)); process.exit(1); });
