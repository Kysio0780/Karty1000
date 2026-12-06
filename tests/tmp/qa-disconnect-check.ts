import { chromium } from 'playwright';

const BASE_URL = 'http://127.0.0.1:4175/Karty1000/';
const log = (...args: unknown[]) => console.log('[DISC]', new Date().toISOString(), ...args);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const rtcInit = () => {
  (window as any).__pcs = [];
  (window as any).__rtc = 0;
  const Original = window.RTCPeerConnection;
  (window as any).RTCPeerConnection = new Proxy(Original, {
    construct(target: any, args: any) {
      const pc = new target(...args);
      (window as any).__rtc++;
      (window as any).__pcs.push(pc);
      return pc;
    },
  });
};

async function run() {
  const browser = await chromium.launch({ headless: true });
  const hostCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const clientCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await hostCtx.addInitScript(rtcInit);
  await clientCtx.addInitScript(rtcInit);
  const host = await hostCtx.newPage();
  const client = await clientCtx.newPage();

  const boot = async (page: any, name: string) => {
    await page.goto(BASE_URL);
    await page.evaluate((n: string) => localStorage.setItem('tysiac.player-name.v1', JSON.stringify(n)), name);
    await page.reload();
    await page.waitForTimeout(800);
  };

  try {
    await boot(host, 'TestHost');
    await host.click('button:has-text("Gra przez WiFi")');
    await host.waitForSelector('#mp-host-name');
    await host.fill('#mp-host-name', 'TestHost');
    await host.click('button:has-text("Utwórz salonik")');
    const offer = await host.locator('textarea[aria-label="Kod salonika do skopiowania"]').inputValue();

    await boot(client, 'TestClient');
    await client.click('button:has-text("Gra przez WiFi")');
    await client.waitForSelector('.mp-mode-btn');
    await client.click('button:has-text("Chcę dołączyć do salonika")');
    await client.waitForSelector('#mp-join-name');
    await client.fill('#mp-join-name', 'TestClient');
    await client.fill('#mp-join-code', offer.trim());
    await client.click('button:has-text("Dołącz do salonika")');
    await client.waitForSelector('textarea[aria-label="Kod odpowiedzi do skopiowania"]', { timeout: 20000 });
    const answer = await client.locator('textarea[aria-label="Kod odpowiedzi do skopiowania"]').inputValue();

    await client.click('button[aria-label="Kopiuj kod odpowiedzi"]');
    await sleep(300);

    await host.waitForSelector('textarea.mp-code-input', { timeout: 10000 });
    await host.fill('textarea.mp-code-input', answer.trim());
    await host.click('button:has-text("Przetwórz odpowiedź")');

    // Wait for RTC connected
    for (let i = 0; i < 30; i++) {
      await sleep(1000);
      const hpc = await host.evaluate(() => (window as any).__pcs.map((p: any) => p.connectionState));
      const cpc = await client.evaluate(() => (window as any).__pcs.map((p: any) => p.connectionState));
      if (hpc.includes('connected') && cpc.includes('connected')) {
        log('RTC connected');
        break;
      }
    }

    await sleep(2000);

    // Check mpError and mpConnected in React state via a global or by checking the dialog
    const hostStateBefore = await host.evaluate(() => {
      const allText = document.body.innerText;
      return { 
        hasError: allText.includes('Połączenie utracone'),
        hasConnected: allText.includes('Jesteś połączony') || allText.includes('Połączono'),
        dialogOpen: document.querySelector('.modal-backdrop') !== null
      };
    });
    log('host state before disconnect', hostStateBefore);

    // Close client to trigger disconnect
    await clientCtx.close();
    await sleep(3000);

    const hostStateAfter = await host.evaluate(() => {
      const allText = document.body.innerText;
      return { 
        hasError: allText.includes('Połączenie utracone'),
        hasConnected: allText.includes('Jesteś połączony') || allText.includes('Połączono'),
        dialogOpen: document.querySelector('.modal-backdrop') !== null,
        dialogText: document.querySelector('.modal-backdrop')?.innerText?.slice(0, 200) || 'no modal'
      };
    });
    log('host state after disconnect', hostStateAfter);

    // Also check if mpError state is set by looking at the sidebar or any toast
    const fullText = await host.evaluate(() => document.body.innerText);
    log('full body text after disconnect (first 500):', fullText.slice(0, 500));

  } catch (err: any) {
    log('FAILED', err?.message);
  } finally {
    await browser.close();
  }
}
run();