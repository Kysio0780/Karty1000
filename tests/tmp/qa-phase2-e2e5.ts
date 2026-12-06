import { chromium, Page, BrowserContext } from 'playwright';
import fs from 'fs';
import path from 'path';

const BASE_URL = 'http://localhost:4173/';
const ARTIFACTS_DIR = path.join(process.cwd(), 'artifacts');

if (!fs.existsSync(ARTIFACTS_DIR)) {
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
}

async function waitForSelector(page: Page, selector: string, timeout = 10000) {
  await page.waitForSelector(selector, { state: 'visible', timeout });
}

async function clickAndWait(page: Page, selector: string, timeout = 10000) {
  await page.waitForSelector(selector, { state: 'visible', timeout });
  await page.waitForFunction(() => !document.querySelector('.modal-backdrop'), { timeout: 5000 }).catch(() => {});
  await page.click(selector, { force: true });
}

async function fillAndWait(page: Page, selector: string, value: string, timeout = 10000) {
  await page.waitForSelector(selector, { state: 'visible', timeout });
  await page.fill(selector, value);
}

async function getText(page: Page, selector: string, timeout = 5000) {
  await page.waitForSelector(selector, { state: 'visible', timeout });
  return await page.textContent(selector);
}

async function takeScreenshot(page: Page, name: string) {
  const filepath = path.join(ARTIFACTS_DIR, `qa-p2e5-${name}.png`);
  await page.screenshot({ path: filepath, fullPage: true });
  return filepath;
}

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function runTest() {
  console.log('[TEST] Starting Phase 2 WebRTC E2E - 5th attempt (full signaling flow)');
  
  const browser = await chromium.launch({ headless: false });
  
  const hostContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const clientContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  
  const hostPage = await hostContext.newPage();
  const clientPage = await clientContext.newPage();

  // Enable console logging
  hostPage.on('console', msg => console.log('[HOST]', msg.type(), msg.text()));
  clientPage.on('console', msg => console.log('[CLIENT]', msg.type(), msg.text()));
  hostPage.on('pageerror', err => console.error('[HOST ERROR]', err.message));
  clientPage.on('pageerror', err => console.error('[CLIENT ERROR]', err.message));

  // RTCPeerConnection counter
  await hostPage.addInitScript(() => {
    (window as any).rtcCounter = 0;
    const OriginalRTCPeerConnection = window.RTCPeerConnection;
    window.RTCPeerConnection = new Proxy(OriginalRTCPeerConnection, {
      construct(target, args) {
        (window as any).rtcCounter++;
        console.log('[RTC] Host: New PeerConnection created, total:', (window as any).rtcCounter);
        return new target(...args);
      }
    });
  });
  
  await clientPage.addInitScript(() => {
    (window as any).rtcCounter = 0;
    const OriginalRTCPeerConnection = window.RTCPeerConnection;
    window.RTCPeerConnection = new Proxy(OriginalRTCPeerConnection, {
      construct(target, args) {
        (window as any).rtcCounter++;
        console.log('[RTC] Client: New PeerConnection created, total:', (window as any).rtcCounter);
        return new target(...args);
      }
    });
  });

  try {
    // ========== SETUP: Set player name on both pages to avoid "newGame" dialog ==========
    console.log('\n=== SETUP: Setting player name ===');
    for (const [name, page] of [['Host', hostPage], ['Client', clientPage]]) {
      await page.goto(BASE_URL);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1000);
      
      // Set player name in localStorage
      await page.evaluate(() => {
        localStorage.setItem('tysiac.player-name.v1', '"TestGracz"');
      });
      await page.reload();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(1000);
      
      // Check if newGame dialog is gone
      const modalCount = await page.locator('.modal').count();
      console.log(`[SETUP] ${name} modals after setting player name:`, modalCount);
    }

    // ========== TEST 1: Host creates room and generates SDP offer ==========
    console.log('\n=== TEST 1: Host creates room ===');
    await hostPage.goto(BASE_URL);
    await hostPage.waitForLoadState('networkidle');
    await hostPage.waitForTimeout(1000);
    await takeScreenshot(hostPage, '01-host-loaded');

    await clickAndWait(hostPage, 'button:has-text("Gra przez WiFi")');
    await waitForSelector(hostPage, '.mp-dialog, [class*="mp-dialog"], [role="dialog"]');
    await takeScreenshot(hostPage, '02-host-mp-dialog');

    // Fill host name first
    const hostNameInput = hostPage.locator('#mp-host-name, input.mp-input').first();
    await hostNameInput.fill('TestHost');
    await sleep(500);

    await clickAndWait(hostPage, 'button:has-text("Utwórz salonik")');

    // Wait for offer code to appear
    await waitForSelector(hostPage, '.mp-code code, .mp-offer-code, textarea[readonly], [class*="offer"]', { timeout: 15000 });
    await sleep(2000); // wait for ICE gathering

    const offerCode = await hostPage.textContent('.mp-code code, .mp-offer-code, textarea[readonly], [class*="offer"]');
    console.log('[TEST] Offer code length:', offerCode?.length);
    console.log('[TEST] Offer code preview:', offerCode?.substring(0, 200));

    if (!offerCode || !offerCode.includes('type":"offer') || !offerCode.includes('a=candidate')) {
      console.error('[FAIL] Offer code missing or incomplete');
      await takeScreenshot(hostPage, '03-host-offer-FAIL');
      throw new Error('Offer code invalid');
    }
    
    console.log('[PASS] Offer contains type=offer and ICE candidates');
    await takeScreenshot(hostPage, '03-host-offer-generated');
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'qa-p2e5-offer.json'), offerCode || '');

    // Check RTCPeerConnection counter
    const hostRtcCounter = await hostPage.evaluate(() => (window as any).rtcCounter);
    console.log('[TEST] Host RTCPeerConnection count:', hostRtcCounter);

    // ========== TEST 2: Client joins with offer ==========
    console.log('\n=== TEST 2: Client joins with offer ===');
    await clientPage.goto(BASE_URL);
    await clientPage.waitForLoadState('networkidle');
    await clientPage.waitForTimeout(1000);
    await takeScreenshot(clientPage, '04-client-loaded');

    await clickAndWait(clientPage, 'button:has-text("Gra przez WiFi")');
    await waitForSelector(clientPage, '.mp-dialog, [class*="mp-dialog"], [role="dialog"]');
    await takeScreenshot(clientPage, '05-client-mp-dialog');

    // Click "Chcę dołączyć do salonika" to switch to join mode
    await clickAndWait(clientPage, 'button:has-text("Chcę dołączyć do salonika"), .mp-mode-btn');
    await sleep(1000);
    await takeScreenshot(clientPage, '05b-client-join-mode');

    // Fill in client name
    const clientNameInput = clientPage.locator('#mp-join-name, input.mp-input').first();
    await clientNameInput.fill('TestClient');
    await sleep(500);

    // Find and fill join input
    const joinSelectors = [
      'textarea[placeholder*="kod"]',
      'textarea[id*="join"]',
      '.mp-join-input',
      'input#mp-join-code',
      'input.mp-code-input',
      'textarea'
    ];
    
    let filled = false;
    for (const sel of joinSelectors) {
      try {
        await fillAndWait(clientPage, sel, offerCode || '');
        filled = true;
        break;
      } catch (e) {
        // try next selector
      }
    }
    if (!filled) throw new Error('Could not find join input');

    await clickAndWait(clientPage, 'button:has-text("Dołącz")');
    
    // Wait for answer code with longer timeout and debugging
    console.log('[TEST] Waiting for answer code to appear...');
    await sleep(5000); // Give more time for the async answer generation
    
    // Check what's in the dialog now
    const dialogContent = await clientPage.textContent('.multiplayer-dialog, .mp-dialog, [role="dialog"]').catch(() => '');
    console.log('[TEST] Dialog content after clicking Dołącz:', dialogContent?.substring(0, 500));
    
    // Check for any error
    const errorContent = await clientPage.textContent('.mp-error, .error-message, [data-error]').catch(() => '');
    if (errorContent) {
      console.log('[TEST] Error in dialog:', errorContent);
    }
    
    await waitForSelector(clientPage, '.mp-code code, .mp-answer-code, textarea[readonly], [class*="answer"]', { timeout: 30000 });
    await sleep(2000);

    const answerCode = await clientPage.textContent('.mp-code code, .mp-answer-code, textarea[readonly], [class*="answer"]');
    console.log('[TEST] Answer code length:', answerCode?.length);
    console.log('[TEST] Answer code preview:', answerCode?.substring(0, 200));

    if (!answerCode || !answerCode.includes('type":"answer') || !answerCode.includes('a=candidate')) {
      console.error('[FAIL] Answer code missing or incomplete');
      await takeScreenshot(clientPage, '06-client-answer-FAIL');
      throw new Error('Answer code invalid');
    }

    console.log('[PASS] Answer contains type=answer and ICE candidates');
    await takeScreenshot(clientPage, '06-client-answer-generated');
    fs.writeFileSync(path.join(ARTIFACTS_DIR, 'qa-p2e5-answer.json'), answerCode || '');

    const clientRtcCounter = await clientPage.evaluate(() => (window as any).rtcCounter);
    console.log('[TEST] Client RTCPeerConnection count:', clientRtcCounter);

    // ========== TEST 2b: Client copies answer ==========
    console.log('\n=== TEST 2b: Client copies answer ===');
    // Click the copy button (icon button with Copy icon)
    await waitForSelector(clientPage, 'button:has(svg.lucide-copy), .mp-copy-btn, button[aria-label="Kopiuj kod odpowiedzi"]', { timeout: 10000 });
    await sleep(500);
    await clickAndWait(clientPage, 'button:has(svg.lucide-copy), .mp-copy-btn, button[aria-label="Kopiuj kod odpowiedzi"]');
    console.log('[TEST] Client clicked copy answer button');
    await sleep(1000);
    await takeScreenshot(clientPage, '06b-client-copied-answer');

    // ========== TEST 3: Host connects with answer ==========
    console.log('\n=== TEST 3: Host connects with answer ===');
    const answerSelectors = [
      'textarea[placeholder*="odpowied"]',
      'textarea[id*="answer"]',
      '.mp-code-input',
      'textarea.mp-code-input',
      'textarea'
    ];

    let answerFilled = false;
    for (const sel of answerSelectors) {
      try {
        await fillAndWait(hostPage, sel, answerCode || '');
        answerFilled = true;
        break;
      } catch (e) {
        // try next
      }
    }
    if (!answerFilled) throw new Error('Could not find answer input on host');

    await clickAndWait(hostPage, 'button:has-text("Przetwórz odpowiedź")');

    // Wait for game to start
    await waitForSelector(hostPage, '.phase-bidding, .bidding-phase, [data-phase="bidding"], .game-table, .game-area', { timeout: 15000 });
    await sleep(2000);

    await waitForSelector(clientPage, '.game-table, .game-area, .phase-bidding, .bidding-phase', { timeout: 10000 });

    await takeScreenshot(hostPage, '07-host-game-started');
    await takeScreenshot(clientPage, '07-client-game-started');

    const hostPhase = await hostPage.textContent('.game-phase, [data-phase]').catch(() => '');
    const clientPhase = await clientPage.textContent('.game-phase, [data-phase]').catch(() => '');
    console.log('[TEST] Host phase:', hostPhase);
    console.log('[TEST] Client phase:', clientPhase);

    // ========== TEST 4: Full game playthrough ==========
    console.log('\n=== TEST 4: Game playthrough ===');
    let gameEnded = false;
    let maxRounds = 15;
    let round = 0;

    while (!gameEnded && round < maxRounds) {
      round++;
      console.log(`[TEST] Round ${round}`);

      await sleep(3000);

      // Check for game over
      const hostGameOver = await hostPage.locator('.game-over, .round-end, .game-end, .winner').count();
      const clientGameOver = await clientPage.locator('.game-over, .round-end, .game-end, .winner').count();

      if (hostGameOver > 0 || clientGameOver > 0) {
        gameEnded = true;
        console.log('[TEST] Game ended');
        break;
      }

      // Check phase
      const hostPhaseNow = await hostPage.textContent('.game-phase, [data-phase]').catch(() => '');
      const clientPhaseNow = await clientPage.textContent('.game-phase, [data-phase]').catch(() => '');
      console.log('[TEST] Host phase:', hostPhaseNow);
      console.log('[TEST] Client phase:', clientPhaseNow);

      // If bidding, make a bid
      if (hostPhaseNow?.includes('bidding') || hostPhaseNow?.includes('licyt')) {
        const bidButtons = await hostPage.locator('button:has-text("100"), button:has-text("110"), button:has-text("120"), button:has-text("Pass"), button:has-text("Passa")').all();
        if (bidButtons.length > 0) {
          await bidButtons[0].click();
          console.log('[TEST] Host placed bid');
          await sleep(2000);
        }
      }

      if (round % 3 === 0) {
        await takeScreenshot(hostPage, `host-round-${round}`);
        await takeScreenshot(clientPage, `client-round-${round}`);
      }
    }

    await takeScreenshot(hostPage, '08-host-final');
    await takeScreenshot(clientPage, '08-client-final');

    // ========== TEST 5: Client hand visibility ==========
    console.log('\n=== TEST 5: Client hand visibility ===');
    const clientHand = await clientPage.locator('.hand, .player-hand, [data-player-hand]').first();
    const clientCards = await clientHand.locator('.card, .hand-card').count();

    const opponentHand = await clientPage.locator('.opponent-hand, .other-hand, [data-opponent-hand]').first();
    const opponentCardsFaceUp = await opponentHand.locator('.card:not(.card-back), .hand-card:not(.card-back)').count();

    console.log('[TEST] Client own cards visible:', clientCards);
    console.log('[TEST] Opponent cards face-up on client:', opponentCardsFaceUp);

    await takeScreenshot(clientPage, '09-client-hand-visibility');

    // ========== TEST 6: Client localStorage check ==========
    console.log('\n=== TEST 6: Client localStorage ===');
    const clientStorage = await clientPage.evaluate(() => {
      return localStorage.getItem('tysiac.table.v1') || localStorage.getItem('GAME_KEY') || 'NOT_FOUND';
    });
    console.log('[TEST] Client localStorage GAME_KEY:', clientStorage);
    if (clientStorage !== 'NOT_FOUND') {
      console.warn('[WARN] Client has GAME_KEY in localStorage (should not)');
    } else {
      console.log('[PASS] Client does not save GAME_KEY');
    }

    // ========== TEST 7: Disconnection handling ==========
    console.log('\n=== TEST 7: Disconnection handling ===');
    await clientContext.close();
    await sleep(3000);

    const errorVisible = await hostPage.locator('.mp-error, .error-message, [data-error], .disconnected').count();
    console.log('[TEST] mpError visible on host after client disconnect:', errorVisible > 0);
    if (errorVisible > 0) {
      console.log('[PASS] mpError displayed on disconnection');
      await takeScreenshot(hostPage, '10-host-disconnect-error');
    } else {
      console.log('[WARN] mpError not visible on disconnection');
    }

    // ========== TEST 8: Offline regression ==========
    console.log('\n=== TEST 8: Offline regression ===');
    const offlineContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const offlinePage = await offlineContext.newPage();

    offlinePage.on('console', msg => console.log('[OFFLINE]', msg.type(), msg.text()));
    offlinePage.on('pageerror', err => console.error('[OFFLINE ERROR]', err.message));

    await offlinePage.goto(BASE_URL);
    await offlinePage.waitForLoadState('networkidle');

    // Set player name for offline test
    await offlinePage.evaluate(() => {
      localStorage.setItem('tysiac.player-name.v1', '"OfflineGracz"');
    });
    await offlinePage.reload();
    await offlinePage.waitForLoadState('networkidle');
    await offlinePage.waitForTimeout(1000);

    // Start new game
    await clickAndWait(offlinePage, 'button:has-text("Nowa gra"), button:has-text("Nowa partia")');

    await waitForSelector(offlinePage, '.phase-bidding, .bidding-phase, [data-phase="bidding"]', { timeout: 10000 });

    // Make a bid
    const bidButtons = await offlinePage.locator('button:has-text("100"), button:has-text("110"), button:has-text("120"), button:has-text("Pass"), button:has-text("Passa")').all();
    if (bidButtons.length > 0) {
      await bidButtons[0].click();
      console.log('[OFFLINE] Human bid placed');
    }

    // Wait for AI to play
    let aiPlayed = false;
    for (let i = 0; i < 15; i++) {
      await sleep(2000);
      const phase = await offlinePage.textContent('.game-phase, [data-phase]').catch(() => '');
      console.log(`[OFFLINE] Phase after ${i*2}s:`, phase);
      if (phase && !phase.includes('bidding') && !phase.includes('licyt')) {
        aiPlayed = true;
        console.log('[OFFLINE] AI played, exited bidding phase');
        break;
      }
    }

    if (!aiPlayed) {
      console.error('[FAIL] AI did not play after bid in offline mode');
      await takeScreenshot(offlinePage, 'offline-AI-FAIL');
    } else {
      console.log('[PASS] AI plays after bid in offline mode');
    }

    // Check GAME_KEY saved
    const gameKey = await offlinePage.evaluate(() => localStorage.getItem('tysiac.table.v1'));
    console.log('[OFFLINE] GAME_KEY saved:', gameKey ? 'YES' : 'NO');

    // Reload and verify
    await offlinePage.reload();
    await offlinePage.waitForLoadState('networkidle');
    await sleep(1000);

    const restoredPhase = await offlinePage.textContent('.game-phase, [data-phase]').catch(() => '');
    console.log('[OFFLINE] Phase after reload:', restoredPhase);

    await takeScreenshot(offlinePage, '11-offline-regression');
    await offlineContext.close();

    // ========== Final RTC counter check ==========
    const finalHostCounter = await hostPage.evaluate(() => (window as any).rtcCounter);
    console.log('\n[TEST] Final Host RTCPeerConnection count:', finalHostCounter);
    if (finalHostCounter < 5) {
      console.log('[PASS] RTCPeerConnection count stable');
    } else {
      console.log('[WARN] RTCPeerConnection count high:', finalHostCounter);
    }

    console.log('\n=== ALL TESTS COMPLETED ===');

  } catch (error) {
    console.error('[TEST] FAILED:', error);
    await takeScreenshot(hostPage, 'host-error');
    await takeScreenshot(clientPage, 'client-error');
    throw error;
  } finally {
    await hostContext.close();
    await clientContext.close();
    await browser.close();
  }
}

runTest().catch(console.error);