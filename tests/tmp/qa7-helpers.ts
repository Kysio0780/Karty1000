/** Wspólne narzędzia QA re-test a1f5c1c. */
import type { Page } from "@playwright/test";

export const APP_URL = "https://kysio0780.github.io/Karty1000/";

export const INIT = `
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
  ch.send = (d) => { window.__chanLog.push({ dir: "OUT", msg: String(d).slice(0, 400000) }); return origSend(d); };
  ch.addEventListener("message", (e) => window.__chanLog.push({ dir: "IN", msg: String(e.data).slice(0, 400000) }));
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

export function step(results: unknown, name: string, data: unknown) {
  const r = results as { steps: unknown[] };
  r.steps.push({ name, data });
  console.log(`[step] ${name}: ${JSON.stringify(data).slice(0, 900)}`);
}

export async function shot(page: Page, name: string) {
  await page.screenshot({ path: `artifacts/${name}.png` });
}

/** Strona startowa -> kafelek gry -> dialog nowej gry -> offline start. */
export async function startGameOffline(page: Page, tile: string, name: string) {
  await page.waitForTimeout(1500);
  const tileBtn = page.locator(`button[aria-label="Nowa partia: ${tile}"]`).first();
  let dialogOpen = await page.locator("#player-name").isVisible().catch(() => false);
  for (let attempt = 0; attempt < 4 && !dialogOpen; attempt++) {
    const cnt = await tileBtn.count();
    console.log(`[startGameOffline] attempt ${attempt}, tileCount=${cnt}`);
    if (cnt > 0) {
      await tileBtn.click({ timeout: 8000 }).catch((e) => console.log(`[startGameOffline] click err ${String(e).slice(0, 120)}`));
    } else {
      await page.locator('button[title="Nowa gra"]').first().click({ timeout: 5000 }).catch(() => {});
    }
    dialogOpen = await page.waitForSelector("#player-name", { state: "visible", timeout: 8000 }).then(() => true).catch(() => false);
  }
  if (!dialogOpen) {
    const bodyTxt = await page.evaluate(() => document.body.innerText.slice(0, 200));
    console.log(`[startGameOffline] DIALOG NEVER OPENED, body=${bodyTxt.split(String.fromCharCode(10)).join(" | ")}`);
  }
  await page.fill("#player-name", name);
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForTimeout(1000);
}

export async function tryClick(page: Page, text: string, timeout = 6000): Promise<boolean> {
  try {
    await page.locator(`button[title="${text}"], button:has-text("${text}")`).first().click({ timeout });
    return true;
  } catch {
    return false;
  }
}

export type Snap = { pcs: string; toast: string | null; seat: string | null; panel: string | null };
export async function snap(page: Page): Promise<Snap> {
  return page.evaluate(() => {
    const seatEl = document.querySelector(".human-seat strong");
    const aside = Array.from(document.querySelectorAll("aside, .sidebar, [class*=score]"))
      .map((el) => (el.textContent ?? "").slice(0, 400))
      .find((t) => t.includes("to Ty")) ?? null;
    return {
      pcs: (window as any).__pcs.map((p: RTCPeerConnection) => p.connectionState).join("+"),
      toast: document.querySelector(".mp-disconnect-toast")?.textContent?.slice(0, 70) ?? null,
      seat: seatEl?.textContent?.slice(0, 60) ?? null,
      panel: aside,
    };
  });
}

export async function markers(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll("strong, span, div"))
      .filter((el) => /to Ty/.test(el.textContent ?? "") && (el.textContent ?? "").length < 80);
    return Array.from(new Set(nodes.map((el) => el.textContent?.trim().slice(0, 60) ?? "")));
  });
}

export async function errors(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as any).__errors);
}
