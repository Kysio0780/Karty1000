import { chromium } from 'playwright';

const BASE_URL = 'http://localhost:4173/';

async function runTest() {
  console.log('[TEST] Offline regression test');
  
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  page.on('console', msg => console.log('[OFFLINE]', msg.type(), msg.text()));
  page.on('pageerror', err => console.error('[OFFLINE ERROR]', err.message));

  await page.goto(BASE_URL);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);

  // Set player name
  await page.evaluate(() => {
    localStorage.setItem('tysiac.player-name.v1', '"OfflineGracz"');
  });
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);

  // Start new game
  const newGameBtn = page.locator('button:has-text("Nowa gra"), button:has-text("Nowa partia")').first();
  await newGameBtn.click({ force: true });
  await page.waitForTimeout(2000);

  // Wait for bidding phase
  await page.waitForSelector('.phase-bidding, .bidding-phase, [data-phase="bidding"]', { timeout: 10000 });

  // Make a bid
  const bidButtons = await page.locator('button:has-text("100"), button:has-text("110"), button:has-text("120"), button:has-text("Pass"), button:has-text("Passa")').all();
  if (bidButtons.length > 0) {
    await bidButtons[0].click();
    console.log('[OFFLINE] Human bid placed');
  }

  // Wait for AI to play
  let aiPlayed = false;
  for (let i = 0; i < 15; i++) {
    await page.waitForTimeout(2000);
    const phase = await page.textContent('.game-phase, [data-phase]').catch(() => '');
    console.log(`[OFFLINE] Phase after ${i*2}s:`, phase);
    if (phase && !phase.includes('bidding') && !phase.includes('licyt')) {
      aiPlayed = true;
      console.log('[OFFLINE] AI played, exited bidding phase');
      break;
    }
  }

  if (!aiPlayed) {
    console.error('[FAIL] AI did not play after bid in offline mode');
  } else {
    console.log('[PASS] AI plays after bid in offline mode');
  }

  // Check GAME_KEY saved
  const gameKey = await page.evaluate(() => localStorage.getItem('tysiac.table.v1'));
  console.log('[OFFLINE] GAME_KEY saved:', gameKey ? 'YES' : 'NO');

  // Reload and verify
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);

  const restoredPhase = await page.textContent('.game-phase, [data-phase]').catch(() => '');
  console.log('[OFFLINE] Phase after reload:', restoredPhase);

  await browser.close();
}

runTest().catch(console.error);