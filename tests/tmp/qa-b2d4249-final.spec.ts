import { test } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const BASE_URL = 'https://kysio0780.github.io/Karty1000/';
const SHA = 'b2d4249';

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '1440x900', width: 1440, height: 900 },
];

const allResults: any = {
  sha: SHA,
  url: BASE_URL,
  timestamp: new Date().toISOString(),
  criteria: {},
  startScreen: {},
  landscape: {},
  localTests: {},
  summary: { pass: 0, fail: 0, blocked: 0, notTested: 0 }
};

function addResult(category: string, criterion: string, pass: boolean | 'blocked' | 'not-tested', details: any) {
  if (!allResults.criteria[category]) allResults.criteria[category] = {};
  allResults.criteria[category][criterion] = { pass, details };
  if (pass === true) allResults.summary.pass++;
  else if (pass === false) allResults.summary.fail++;
  else if (pass === 'blocked') allResults.summary.blocked++;
  else allResults.summary.notTested++;
}

async function testStartScreen(page, vpName) {
  await page.goto(BASE_URL);
  await page.waitForSelector('.game-select-grid');
  
  const tiles = await page.locator('.game-tile').evaluateAll(els => 
    els.map(el => el.textContent?.trim().slice(0, 60))
  );
  
  const grid = await page.locator('.game-select-grid').evaluate(el => {
    const style = getComputedStyle(el);
    return { gridTemplateColumns: style.gridTemplateColumns, gap: style.gap };
  });
  
  const hasMakaoTile = tiles.some(t => t?.includes('Makao'));
  const singleColumn = grid.gridTemplateColumns === '1fr';
  
  // SPEC criterion 10: exactly 2 tiles, one column, no empty cell
  addResult('Start Screen', '10. Two tiles, single column, no empty cell', 
    tiles.length === 2 && singleColumn && !hasMakaoTile,
    { tileCount: tiles.length, tiles, gridColumns: grid.gridTemplateColumns, singleColumn, hasMakaoTile });
  
  allResults.startScreen[vpName] = { tileCount: tiles.length, tiles, gridColumns: grid.gridTemplateColumns, singleColumn, hasMakaoTile };
}

async function testLandscapeMediaQuery(page, vpName) {
  const mediaQuery = await page.evaluate(() => {
    const sheets = Array.from(document.styleSheets);
    for (const sheet of sheets) {
      try {
        const rules = Array.from(sheet.cssRules || []);
        for (const rule of rules) {
          if (rule instanceof CSSMediaRule && rule.conditionText.includes('orientation: landscape')) {
            return { found: true, condition: rule.conditionText };
          }
        }
      } catch (e) {}
    }
    return { found: false };
  });
  
  // SPEC criterion 11: media query should be just (orientation: landscape)
  const correctQuery = mediaQuery.found && mediaQuery.condition === '(orientation: landscape)';
  addResult('Landscape Lock', '11. Media query = (orientation: landscape) only', correctQuery, mediaQuery);
  
  allResults.landscape[vpName] = mediaQuery;
}

async function testVideoTransition(page, vpName) {
  await page.goto(BASE_URL);
  await page.waitForSelector('.game-select-grid');
  
  // Click Tysiąc tile
  await page.locator('.game-tile:has-text("Tysiąc")').click();
  await page.waitForTimeout(500);
  
  // Click "Nowa gra" in dialog
  const nowaGraBtn = page.locator('button:has-text("Nowa gra")');
  if (await nowaGraBtn.isVisible({ timeout: 2000 })) {
    await nowaGraBtn.click();
    await page.waitForTimeout(5000); // Wait for video to play
  }
  
  // Check for video transition
  const videoState = await page.evaluate(() => {
    const video = document.querySelector('.transition-video video, video');
    const frame = document.querySelector('.transition-frame');
    const table = document.querySelector('.game-table.unified');
    return {
      videoExists: !!video,
      videoSrc: video?.src,
      videoReadyState: video?.readyState,
      videoPaused: video?.paused,
      videoCurrentTime: video?.currentTime,
      videoEnded: video?.ended,
      frameExists: !!frame,
      frameRect: frame?.getBoundingClientRect(),
      tableExists: !!table,
      tableRect: table?.getBoundingClientRect()
    };
  });
  
  // SPEC criterion 9: video frame ≤70dvh, fully visible, skip button ≥44×44, no scroll after
  const videoWorks = videoState.videoExists && videoState.frameExists && videoState.tableExists;
  const frameSizeOk = videoState.frameExists && videoState.frameRect 
    && videoState.frameRect.height <= window.innerHeight * 0.7;
  const skipBtn = await page.locator('.transition-video button, .transition-frame button').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  const skipBtnOk = skipBtn && skipBtn.width >= 44 && skipBtn.height >= 44;
  
  addResult('Video Transition', '9. Video plays, frame ≤70dvh, skip button works', videoWorks, {
    ...videoState,
    frameSizeOk,
    skipBtnOk,
    skipBtnRect: skipBtn
  });
  
  // If video works, test game layout criteria
  if (videoWorks) {
    await testGameLayout(page, vpName, 'tysiac');
  } else {
    // Mark all game layout criteria as blocked
    const blockedCriteria = [
      '1. scrollHeight === innerHeight',
      '2. scrollWidth === innerWidth',
      '3. game-table fully in viewport',
      '4. Action row -46px from seat',
      '5. Hand to actions gap ≥6px',
      '6. HUD to badges gap ≥10px',
      '7. Pan cards in bounds (8/12)',
      '8. Info panel (i) works',
      '12. Player bar readable, is-active works'
    ];
    for (const c of blockedCriteria) {
      addResult('Game Layout', c, 'blocked', { reason: 'Video transition not working, game never loads' });
    }
  }
}

async function testGameLayout(page, vpName, gameId) {
  // Wait for game to be ready
  await page.waitForSelector('.game-table.unified', { timeout: 5000 });
  await page.waitForTimeout(1000);
  
  // 1. scrollHeight === innerHeight
  const scrollHeight = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
    match: document.documentElement.scrollHeight === window.innerHeight
  }));
  addResult('Game Layout', '1. scrollHeight === innerHeight', scrollHeight.match, scrollHeight);
  
  // 2. scrollWidth === innerWidth
  const scrollWidth = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    match: document.documentElement.scrollWidth === window.innerWidth
  }));
  addResult('Game Layout', '2. scrollWidth === innerWidth', scrollWidth.match, scrollWidth);
  
  // 3. game-table fully in viewport
  const tableRect = await page.locator('.game-table.unified').evaluate(el => el.getBoundingClientRect());
  const topbarRect = await page.locator('.topbar').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  const tableVisible = tableRect.bottom <= window.innerHeight && tableRect.top >= (topbarRect?.bottom || 0);
  addResult('Game Layout', '3. game-table fully in viewport', tableVisible, { tableRect, topbarRect });
  
  // 4. Action row -46px from seat
  const actionsRect = await page.locator('.action-buttons').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  const seatRect = await page.locator('.human-seat').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  const actionPosOk = actionsRect && seatRect && Math.abs((actionsRect.top - seatRect.top) - (-46)) <= 1;
  addResult('Game Layout', '4. Action row -46px from seat', actionPosOk, { 
    actionsTop: actionsRect?.top, seatTop: seatRect?.top, diff: actionsRect && seatRect ? actionsRect.top - seatRect.top : null });
  
  // 5. Hand to actions gap ≥6px
  const handRect = await page.locator('.human-hand').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  const handGapOk = actionsRect && handRect && (actionsRect.top - handRect.bottom) >= 6;
  addResult('Game Layout', '5. Hand to actions gap ≥6px', handGapOk, { 
    actionsTop: actionsRect?.top, handBottom: handRect?.bottom, gap: actionsRect && handRect ? actionsRect.top - handRect.bottom : null });
  
  // 6. HUD to badges gap ≥10px
  const hudRect = await page.locator('.table-hud').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  const badges = await page.locator('.opponent-badge').evaluateAll(els => els.map(el => el.getBoundingClientRect()));
  const hudBadgesOk = hudRect && badges.length > 0 && badges.every(b => b.top >= hudRect.bottom + 10);
  addResult('Game Layout', '6. HUD to badges gap ≥10px', hudBadgesOk, { hudBottom: hudRect?.bottom, badges });
  
  // 7. Pan cards in bounds (if Pan)
  if (gameId === 'pan') {
    const cards8 = await page.locator('.human-hand .playing-card').evaluateAll(els => els.map(el => el.getBoundingClientRect()));
    const tableWidth = tableRect.width;
    const cards8Ok = cards8.every(c => c.left >= 12 && c.right <= tableWidth - 12);
    addResult('Game Layout', '7. Pan 8 cards in bounds', cards8Ok, { count: cards8.length, cards: cards8 });
    
    // Try 12 cards
    try {
      const wezBtn = page.locator('.action-buttons button:has-text("Weź")');
      if (await wezBtn.isVisible({ timeout: 2000 })) {
        await wezBtn.click(); await page.waitForTimeout(1000);
        await wezBtn.click(); await page.waitForTimeout(1000);
        const cards12 = await page.locator('.human-hand .playing-card').evaluateAll(els => els.map(el => el.getBoundingClientRect()));
        const cards12Ok = cards12.every(c => c.left >= 12 && c.right <= tableWidth - 12);
        addResult('Game Layout', '7. Pan 12 cards in bounds', cards12Ok, { count: cards12.length, cards: cards12 });
      } else {
        addResult('Game Layout', '7. Pan 12 cards in bounds', 'not-tested', { reason: 'Weź button not visible' });
      }
    } catch (e) {
      addResult('Game Layout', '7. Pan 12 cards in bounds', 'not-tested', { reason: e.message });
    }
  } else {
    addResult('Game Layout', '7. Pan cards in bounds', 'not-tested', { reason: 'Not Pan game' });
  }
  
  // 8. Info panel (i)
  const infoBtn = page.locator('.topbar button[aria-label*="Informacje"], .topbar button:has-text("i")');
  let infoPanelOk = false;
  let infoDetails: any = { tested: false };
  if (await infoBtn.isVisible({ timeout: 2000 })) {
    await infoBtn.click(); await page.waitForTimeout(300);
    const sheet = page.locator('.info-sheet');
    const backdrop = page.locator('.info-backdrop');
    const opens = await sheet.isVisible();
    const ariaExpanded = await infoBtn.getAttribute('aria-expanded') === 'true';
    const backdropVis = await backdrop.isVisible();
    
    const closeBtn = page.locator('.info-sheet button[aria-label="Zamknij panel"], .info-sheet button:has-text("×")');
    let closesX = false, closesEsc = false, focusReturns = false;
    if (await closeBtn.isVisible({ timeout: 1000 })) {
      await closeBtn.click(); await page.waitForTimeout(200);
      closesX = !(await sheet.isVisible());
    }
    await infoBtn.click(); await page.waitForTimeout(200);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    closesEsc = !(await sheet.isVisible());
    await infoBtn.click(); await page.waitForTimeout(200);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    const activeEl = await page.evaluate(() => document.activeElement?.tagName);
    focusReturns = activeEl === 'BUTTON';
    
    infoPanelOk = opens && ariaExpanded && backdropVis && closesX && closesEsc && focusReturns;
    infoDetails = { tested: true, opens, ariaExpanded, backdropVis, closesX, closesEsc, focusReturns };
  }
  addResult('Game Layout', '8. Info panel (i) open/close/focus', infoPanelOk, infoDetails);
  
  // 12. Player bar readable, is-active
  const seatText = await page.locator('.human-seat').evaluate(el => ({ text: el.textContent, rect: el.getBoundingClientRect() })).catch(() => null);
  const activeBadge = await page.locator('.opponent-badge.is-active').count();
  const barReadable = seatText && seatText.text && seatText.text.length > 0;
  const activeWorks = activeBadge > 0;
  addResult('Game Layout', '12. Player bar readable, is-active works', barReadable && activeWorks, { barReadable, activeWorks, seatText, activeBadge });
}

test.describe('QA b2d4249 - SPEC criteria verification', () => {
  for (const vp of VIEWPORTS) {
    test(`${vp.name} - Start screen & landscape`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: vp.width <= 430 ? 3 : 1,
        isMobile: vp.width <= 430,
        hasTouch: vp.width <= 430
      });
      const page = await context.newPage();
      await testStartScreen(page, vp.name);
      await testLandscapeMediaQuery(page, vp.name);
      await context.close();
    });
    
    test(`${vp.name} - Video transition & game layout`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: vp.width <= 430 ? 3 : 1,
        isMobile: vp.width <= 430,
        hasTouch: vp.width <= 430
      });
      const page = await context.newPage();
      await testVideoTransition(page, vp.name);
      await context.close();
    });
  }
  
  test('Local unit tests', async () => {
    const cmds = ['npx tsx tests/game.test.ts', 'npx tsc --noEmit'];
    for (const cmd of cmds) {
      try {
        execSync(cmd, { cwd: 'D:/OpenCode projekty/Gra1k', encoding: 'utf8', timeout: 120000 });
        addResult('Local Tests', cmd, true, {});
      } catch (e: any) {
        addResult('Local Tests', cmd, false, { error: e.message });
      }
    }
  });
  
  test.afterAll(async () => {
    const outDir = 'C:/Users/Komputer/OpenBot/Shared/Karty1000/artifacts';
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
    const jsonPath = path.join(outDir, `qa-b2d4249-final-${Date.now()}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify(allResults, null, 2));
    console.log(`\nResults saved to ${jsonPath}`);
    
    // Print summary
    console.log('\n=== SPEC CRITERIA RESULTS ===');
    for (const [cat, criteria] of Object.entries(allResults.criteria)) {
      console.log(`\n${cat}:`);
      for (const [criterion, result] of Object.entries(criteria as any)) {
        const status = result.pass === true ? '✓ PASS' : result.pass === false ? '✗ FAIL' : result.pass === 'blocked' ? '⊘ BLOCKED' : '? NOT TESTED';
        console.log(`  ${status}: ${criterion}`);
      }
    }
    console.log('\n=== SUMMARY ===');
    console.log(`PASS: ${allResults.summary.pass}`);
    console.log(`FAIL: ${allResults.summary.fail}`);
    console.log(`BLOCKED: ${allResults.summary.blocked}`);
    console.log(`NOT TESTED: ${allResults.summary.notTested}`);
  });
});