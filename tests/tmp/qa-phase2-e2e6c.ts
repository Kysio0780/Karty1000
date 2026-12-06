import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE_URL = 'http://127.0.0.1:4175/Karty1000/';
const ARTIFACTS_DIR = path.join(process.cwd(), 'artifacts');
if (!fs.existsSync(ARTIFACTS_DIR)) fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

const log = (...args: unknown[]) => console.log('[E2E6]', new Date().toISOString(), ...args);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shot = async (page: any, name: string) => {
  const file = path.join(ARTIFACTS_DIR, `qa-p2e6-${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  log('screenshot', file);
};

const rtcInit = () => {
  (window as any).__pcs = [];
  (window as any).__rtc = 0;
  const Original = window.RTCPeerConnection;
  (window as any).RTCPeerConnection = new Proxy(Original, {
    construct(target: any, args: any) {
      const pc = new target(...args);
      (window as any).__rtc++;
      (window as any).__pcs.push(pc);
      const idx = (window as any).__pcs.length - 1;
      console.log('[RTC] pc#' + idx + ' created');
      pc.addEventListener('connectionstatechange', () =>
        console.log('[RTC] pc#' + idx + ' state=' + pc.connectionState),
      );
      pc.addEventListener('iceconnectionstatechange', () =>
        console.log('[RTC] pc#' + idx + ' ice=' + pc.iceConnectionState),
      );
      return pc;
    },
  });
};

const readTextarea = async (page: any, label: string): Promise<string> => {
  const loc = page.locator(`textarea[aria-label="${label}"]`);
  return (await loc.inputValue()).trim();
};

async function run() {
  const browser = await chromium.launch({ headless: true });
  const hostCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const clientCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  await hostCtx.addInitScript(rtcInit);
  await clientCtx.addInitScript(rtcInit);
  const host = await hostCtx.newPage();
  const client = await clientCtx.newPage();
  host.on('console', (m) => { if (/RTC|error|Error|ICE|connection/.test(m.text())) log('[host]', m.text()); });
  client.on('console', (m) => { if (/RTC|error|Error|ICE|connection/.test(m.text())) log('[client]', m.text()); });
  host.on('pageerror', (e) => log('[host pageerror]', e.message));
  client.on('pageerror', (e) => log('[client pageerror]', e.message));

  const boot = async (page: any, name: string) => {
    await page.goto(BASE_URL);
    await page.evaluate((n: string) => localStorage.setItem('tysiac.player-name.v1', JSON.stringify(n)), name);
    await page.reload();
    await page.waitForTimeout(800);
  };

  try {
    // ========== TEST 1: Host creates room ==========
    log('TEST1 host creates room');
    await boot(host, 'TestHost');
    await host.click('button:has-text("Gra przez WiFi")');
    await host.waitForSelector('#mp-host-name');
    await host.fill('#mp-host-name', 'TestHost');
    await host.click('button:has-text("Utwórz salonik")');
    const offer = await readTextarea(host, 'Kod salonika do skopiowania').catch(async () => {
      await host.waitForSelector('textarea.mp-code-textarea', { timeout: 15000 });
      return (await host.locator('textarea.mp-code-textarea').inputValue()).trim();
    });
    log('offer length', offer.length, 'hasCandidate', offer.includes('a=candidate'), 'hasType', offer.includes('"type":"offer"'));
    await shot(host, '01-host-offer');
    const hostRtc1 = await host.evaluate(() => (window as any).__rtc);
    log('host pc count after offer', hostRtc1);

    // ========== TEST 2: Client joins ==========
    log('TEST2 client joins');
    await boot(client, 'TestClient');
    await client.click('button:has-text("Gra przez WiFi")');
    await client.waitForSelector('.mp-mode-btn');
    await client.click('button:has-text("Chcę dołączyć do salonika")');
    await client.waitForSelector('#mp-join-name');
    await client.fill('#mp-join-name', 'TestClient');
    await client.fill('#mp-join-code', offer);
    await client.click('button:has-text("Dołącz do salonika")');
    await client.waitForSelector('textarea[aria-label="Kod odpowiedzi do skopiowania"]', { timeout: 20000 });
    const answer = await readTextarea(client, 'Kod odpowiedzi do skopiowania');
    log('answer length', answer.length, 'hasCandidate', answer.includes('a=candidate'), 'hasType', answer.includes('"type":"answer"'));
    await shot(client, '02-client-answer');
    const clientRtc = await client.evaluate(() => (window as any).__rtc);
    log('client pc count after answer', clientRtc);

    // ========== TEST 3: Client copies answer ==========
    log('TEST3 client copy answer');
    await client.click('button[aria-label="Kopiuj kod odpowiedzi"]');
    await sleep(300);
    const clip = await client.evaluate(() => navigator.clipboard.readText()).catch(() => 'NO_CLIPBOARD');
    log('clipboard matches answer', clip === answer, 'clipboard length', clip.length);
    await shot(client, '03-client-copied');

    // ========== TEST 4: Host processes answer ==========
    log('TEST4 host processes answer');
    await host.waitForSelector('textarea.mp-code-input', { timeout: 10000 });
    await host.fill('textarea.mp-code-input', answer);
    await host.click('button:has-text("Przetwórz odpowiedź")');

    // Wait for connection - check RTC state directly
    let connected = false;
    for (let i = 0; i < 30; i++) {
      await sleep(1000);
      const hpc = await host.evaluate(() => (window as any).__pcs.map((p: any) => p.connectionState));
      const cpc = await client.evaluate(() => (window as any).__pcs.map((p: any) => p.connectionState));
      if (hpc.includes('connected') && cpc.includes('connected')) {
        connected = true;
        log('RTC connected at', i, 'seconds', 'host', hpc, 'client', cpc);
        break;
      }
    }

    // Check RTC state
    const hostPcs = await host.evaluate(() => (window as any).__pcs.map((p: any) => ({ state: p.connectionState, ice: p.iceConnectionState })));
    const clientPcs = await client.evaluate(() => (window as any).__pcs.map((p: any) => ({ state: p.connectionState, ice: p.iceConnectionState })));
    log('host pcs', JSON.stringify(hostPcs));
    log('client pcs', JSON.stringify(clientPcs));

    const hostConn = await host.evaluate(() => {
      const t = document.body.innerText;
      return { 
        connected: t.includes('Jesteś połączony') || t.includes('Połączono'),
        error: t.includes('Połączenie utracone') || t.includes('Błąd połączenia'),
        status: (t.match(/Błąd połączenia|Oczekiwanie na gracza|Łączenie|Połączono[^\n]*/) || [''])[0] 
      };
    });
    const clientConn = await client.evaluate(() => {
      const t = document.body.innerText;
      return { 
        connected: t.includes('Jesteś połączony') || t.includes('Połączono'),
        error: t.includes('Połączenie utracone') || t.includes('Błąd połączenia'),
        status: (t.match(/Błąd połączenia|Łączenie|Połączono[^\n]*/) || [''])[0] 
      };
    });
    log('host ui', JSON.stringify(hostConn));
    log('client ui', JSON.stringify(clientConn));
    await shot(host, '04-host-after-answer');
    await shot(client, '04-client-after-answer');

    if (!connected) {
      log('FAIL: RTC connection not established');
      return;
    }

    // ========== TEST 5: Client localStorage (no GAME_KEY, no old table.v1) ==========
    log('TEST5 client localStorage');
    const clientStorage = await client.evaluate(() => ({
      table: localStorage.getItem('tysiac.table.v1'),
      keys: Object.keys(localStorage).filter((k) => /GAME|table|tysiac/i.test(k)),
    }));
    log('client storage', JSON.stringify(clientStorage));

    // ========== TEST 6: Client hand visibility (only own cards) ==========
    log('TEST6 client hand visibility');
    await sleep(2000);
    const clientHand = await client.evaluate(() => {
      const cards = document.querySelectorAll('.human-hand .playing-card');
      const hidden = document.querySelectorAll('.human-hand .playing-card img[alt*="zakryte"]');
      return { count: cards.length, hiddenCount: hidden.length };
    });
    log('client hand', JSON.stringify(clientHand));
    await shot(client, '06-client-hand');

    // ========== TEST 7: Client plays own turn (humanPlayerId) ==========
    log('TEST7 client plays own turn');
    // Get mpPlayerId from client
    const clientMpId = await client.evaluate(() => {
      // Try to get from React state via a global or from the component
      // The mpPlayerId is set via onPlayerAssigned callback
      return (window as any).__mpPlayerId ?? 1;
    });
    log('client mpPlayerId', clientMpId);

    // Wait for client's turn in bidding phase - check host's authoritative state
    for (let i = 0; i < 20; i++) {
      await sleep(500);
      const g = await host.evaluate(() => JSON.parse(localStorage.getItem('tysiac.table.v1')!));
      log('host game state tick', i, 'phase', g.phase, 'turn', g.turn, 'bid', g.bid, 'mpPlayerId', g.mpPlayerId);
      if (g.phase === 'bidding' && g.turn === 1) { // Client is player 1
        log('client turn to bid (player 1)');
        break;
      }
    }
    // Find bid button on client and click
    const bidBtn = client.locator('button:has-text("Licytuj")').first();
    if (await bidBtn.isVisible({ timeout: 5000 })) {
      await bidBtn.click();
      log('client bid clicked');
      await sleep(1000);
    } else {
      log('bid button not visible on client');
    }

    // ========== TEST 8: Action validation via gameReducer (network action) ==========
    log('TEST8 action validation');
    // The client action should be validated by host's gameReducer
    await sleep(2000);
    const hostGame = await host.evaluate(() => JSON.parse(localStorage.getItem('tysiac.table.v1')!));
    log('host game after client bid', hostGame.phase, hostGame.turn, hostGame.bid, hostGame.lastAction);

    // ========== TEST 9: Disconnection handling - mpError visible ==========
    log('TEST9 disconnect handling');
    // Close client context to simulate disconnect
    await clientCtx.close();
    await sleep(3000);
    const hostErr = await host.evaluate(() => {
      const t = document.body.innerText;
      return { error: t.includes('Połączenie utracone'), connected: t.includes('Jesteś połączony') };
    });
    log('host after client disconnect', JSON.stringify(hostErr));
    await shot(host, '09-host-after-disconnect');

    // ========== TEST 10: Host localStorage has GAME_KEY ==========
    log('TEST10 host localStorage');
    const hostStorage = await host.evaluate(() => ({
      table: localStorage.getItem('tysiac.table.v1') ? 'present' : 'missing',
      keys: Object.keys(localStorage).filter((k) => /GAME|table|tysiac/i.test(k)),
    }));
    log('host storage', JSON.stringify(hostStorage));

  } catch (err: any) {
    log('FAILED', err?.message, err?.stack);
    await shot(host, '99-host-failure').catch(() => {});
    await shot(client, '99-client-failure').catch(() => {});
  } finally {
    await browser.close();
  }
}
run();