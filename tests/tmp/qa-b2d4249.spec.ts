import { test, expect } from '@playwright/test';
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

const GAMES = ['tysiac', 'pan'];

async function waitForGameLoad(page) {
  await page.waitForSelector('.game-table.unified', { timeout: 15000 });
  await page.waitForTimeout(500);
}

async function startGame(page, gameId) {
  await page.goto(BASE_URL);
  await page.waitForSelector('.game-select-grid');
  
  const tile = page.locator(`.game-tile:has-text("${gameId === 'tysiac' ? 'Tysiąc' : 'Pan'}")`);
  await tile.click();
  
  await page.waitForSelector('.game-table.unified', { timeout: 20000 });
  await page.waitForTimeout(500);
}

async function measureLayout(page, viewportName, gameId) {
  const results: any = {};
  
  // 1. scrollHeight === innerHeight
  results.scrollHeight = await page.evaluate(() => ({
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
    match: document.documentElement.scrollHeight === window.innerHeight
  }));
  
  // 2. scrollWidth === innerWidth
  results.scrollWidth = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    match: document.documentElement.scrollWidth === window.innerWidth
  }));
  
  // 3. game-table fully in viewport
  const tableRect = await page.locator('.game-table.unified').evaluate(el => el.getBoundingClientRect());
  const topbarRect = await page.locator('.topbar').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  
  results.tableInViewport = {
    bottom: tableRect.bottom,
    top: tableRect.top,
    innerHeight: window.innerHeight,
    topbarBottom: topbarRect?.bottom || 0,
    fullyVisible: tableRect.bottom <= window.innerHeight && tableRect.top >= (topbarRect?.bottom || 0)
  };
  
  // 4. Action row position relative to seat bar (should be -46px)
  const actionsRect = await page.locator('.action-buttons').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  const seatRect = await page.locator('.human-seat').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  
  results.actionRowPosition = actionsRect && seatRect ? {
    actionsTop: actionsRect.top,
    seatTop: seatRect.top,
    diff: actionsRect.top - seatRect.top,
    expected: -46,
    match: Math.abs((actionsRect.top - seatRect.top) - (-46)) <= 1
  } : null;
  
  // 5. Hand to actions gap (>= 6px)
  const handRect = await page.locator('.human-hand').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  results.handToActionsGap = actionsRect && handRect ? {
    actionsTop: actionsRect.top,
    handBottom: handRect.bottom,
    gap: actionsRect.top - handRect.bottom,
    match: (actionsRect.top - handRect.bottom) >= 6
  } : null;
  
  // 6. HUD to badges gap (>= 10px, no intersection)
  const hudRect = await page.locator('.table-hud').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  const badges = await page.locator('.opponent-badge').evaluateAll(els => 
    els.map(el => el.getBoundingClientRect())
  );
  
  results.hudToBadges = hudRect && badges.length > 0 ? {
    hudBottom: hudRect.bottom,
    badges: badges.map(b => ({
      top: b.top,
      gap: b.top - hudRect.bottom,
      match: (b.top - hudRect.bottom) >= 10
    })),
    noIntersection: badges.every(b => b.top >= hudRect.bottom)
  } : null;
  
  // 7. Pan cards within bounds (8 and 12 cards)
  if (gameId === 'pan') {
    const cards8 = await page.locator('.human-hand .playing-card').evaluateAll(els => 
      els.map(el => el.getBoundingClientRect())
    );
    const tableWidth = tableRect.width;
    
    results.panCards8 = cards8.length > 0 ? {
      count: cards8.length,
      allInBounds: cards8.every(c => c.left >= 12 && c.right <= tableWidth - 12),
      cards: cards8.map(c => ({ left: c.left, right: c.right, width: c.width }))
    } : null;
    
    try {
      const wezButton = page.locator('.action-buttons button:has-text("Weź")');
      if (await wezButton.isVisible({ timeout: 2000 })) {
        await wezButton.click();
        await page.waitForTimeout(1000);
        await wezButton.click();
        await page.waitForTimeout(1000);
        
        const cards12 = await page.locator('.human-hand .playing-card').evaluateAll(els => 
          els.map(el => el.getBoundingClientRect())
        );
        
        results.panCards12 = cards12.length > 0 ? {
          count: cards12.length,
          allInBounds: cards12.every(c => c.left >= 12 && c.right <= tableWidth - 12),
          cards: cards12.map(c => ({ left: c.left, right: c.right, width: c.width }))
        } : null;
      }
    } catch (e) {
      results.panCards12 = { error: e.message };
    }
  }
  
  // 8. Info panel (i)
  const infoBtn = page.locator('.topbar button[aria-label*="Informacje"], .topbar button:has-text("i")');
  results.infoPanel = { tested: false };
  
  if (await infoBtn.isVisible({ timeout: 2000 })) {
    await infoBtn.click();
    await page.waitForTimeout(300);
    
    const sheet = page.locator('.info-sheet');
    const backdrop = page.locator('.info-backdrop');
    
    const sheetVisible = await sheet.isVisible();
    const ariaExpanded = await infoBtn.getAttribute('aria-expanded');
    
    results.infoPanel = {
      tested: true,
      opens: sheetVisible,
      ariaExpanded: ariaExpanded === 'true',
      backdropVisible: await backdrop.isVisible()
    };
    
    const closeBtn = page.locator('.info-sheet button[aria-label="Zamknij panel"], .info-sheet button:has-text("×")');
    if (await closeBtn.isVisible({ timeout: 1000 })) {
      await closeBtn.click();
      await page.waitForTimeout(200);
      results.infoPanel.closesWithX = !(await sheet.isVisible());
    }
    
    await infoBtn.click();
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    results.infoPanel.closesWithEscape = !(await sheet.isVisible());
    
    await infoBtn.click();
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const activeElement = await page.evaluate(() => document.activeElement?.tagName);
    results.infoPanel.focusReturns = activeElement === 'BUTTON';
  }
  
  // 9. Transition video frame size
  const videoFrame = await page.locator('.transition-frame').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  results.transitionVideo = videoFrame ? {
    width: videoFrame.width,
    height: videoFrame.height,
    maxHeight70dvh: videoFrame.height <= window.innerHeight * 0.7,
    aspectRatio: videoFrame.width / videoFrame.height,
    expectedAspect: 9/16
  } : { notPresent: true };
  
  // 12. Player bar readability
  const seatText = await page.locator('.human-seat').evaluate(el => ({
    text: el.textContent,
    rect: el.getBoundingClientRect()
  })).catch(() => null);
  
  results.playerBar = seatText ? {
    text: seatText.text,
    rect: seatText.rect,
    readable: seatText.text && seatText.text.length > 0
  } : null;
  
  const activeBadge = await page.locator('.opponent-badge.is-active').evaluate(el => el.getBoundingClientRect()).catch(() => null);
  results.activeBadge = activeBadge ? {
    visible: true,
    rect: activeBadge
  } : { visible: false };
  
  return results;
}

async function testStartScreen(page, viewportName) {
  await page.goto(BASE_URL);
  await page.waitForSelector('.game-select-grid');
  
  const tiles = await page.locator('.game-tile').evaluateAll(els => 
    els.map(el => ({
      text: el.textContent,
      rect: el.getBoundingClientRect()
    }))
  );
  
  const grid = await page.locator('.game-select-grid').evaluate(el => {
    const style = getComputedStyle(el);
    return {
      gridTemplateColumns: style.gridTemplateColumns,
      gap: style.gap
    };
  });
  
  return {
    tileCount: tiles.length,
    tiles: tiles.map(t => t.text?.trim()),
    gridColumns: grid.gridTemplateColumns,
    gridGap: grid.gap,
    singleColumn: grid.gridTemplateColumns === '1fr' || (grid.gridTemplateColumns.includes('1fr') && !grid.gridTemplateColumns.includes('2fr'))
  };
}

async function testLandscapeOverlay(page, viewportName) {
  const overlay = await page.locator('.portrait-lock').evaluate(el => {
    const style = getComputedStyle(el);
    return {
      display: style.display,
      zIndex: style.zIndex,
      backgroundColor: style.backgroundColor
    };
  }).catch(() => ({ notFound: true }));
  
  return { portraitLock: overlay };
}

test.describe('QA b2d4249 - Makao removal + single column mobile', () => {
  const allResults: any = {
    sha: SHA,
    url: BASE_URL,
    timestamp: new Date().toISOString(),
    viewports: {},
    startScreen: {},
    landscape: {},
    localTests: {}
  };
  
  for (const vp of VIEWPORTS) {
    test(`${vp.name} - Tysiąc and Pan`, async ({ browser }) => {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: vp.width <= 430 ? 3 : 1,
        isMobile: vp.width <= 430,
        hasTouch: vp.width <= 430
      });
      const page = await context.newPage();
      
      const consoleErrors: string[] = [];
      page.on('console', msg => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', err => consoleErrors.push(err.message));
      
      allResults.viewports[vp.name] = {
        tysiac: {},
        pan: {},
        consoleErrors
      };
      
      // Start screen
      allResults.startScreen[vp.name] = await testStartScreen(page, vp.name);
      
      // Tysiąc
      try {
        await startGame(page, 'tysiac');
        allResults.viewports[vp.name].tysiac = await measureLayout(page, vp.name, 'tysiac');
      } catch (e) {
        allResults.viewports[vp.name].tysiac = { error: e.message };
      }
      
      // Pan
      try {
        await startGame(page, 'pan');
        allResults.viewports[vp.name].pan = await measureLayout(page, vp.name, 'pan');
      } catch (e) {
        allResults.viewports[vp.name].pan = { error: e.message };
      }
      
      // Landscape overlay
      allResults.landscape[vp.name] = await testLandscapeOverlay(page, vp.name);
      
      await context.close();
    });
  }
  
  test('local unit tests', async () => {
    const testCommands = [
      'npx tsx tests/game.test.ts',
      'npx tsx tests/browser-check.ts',
      'npx tsx tests/responsive-check.ts',
      'npx tsx tests/pages-check.ts',
      'npx tsc --noEmit'
    ];
    
    for (const cmd of testCommands) {
      try {
        const output = execSync(cmd, { cwd: 'D:/OpenCode projekty/Gra1k', encoding: 'utf8', timeout: 120000 });
        allResults.localTests[cmd] = { success: true, output: output.slice(-2000) };
      } catch (e: any) {
        allResults.localTests[cmd] = { success: false, error: e.message, output: e.stdout?.slice(-2000) || '' };
      }
    }
  });
  
  test.afterAll(async () => {
    const outDir = 'C:/Users/Komputer/OpenBot/Shared/Karty1000/artifacts';
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
    
    const jsonPath = path.join(outDir, `qa-b2d4249-${Date.now()}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify(allResults, null, 2));
    console.log(`\nResults saved to ${jsonPath}`);
    
    // Print summary
    console.log('\n=== SUMMARY ===');
    for (const vpName of Object.keys(allResults.viewports)) {
      console.log(`\n${vpName}:`);
      for (const game of ['tysiac', 'pan']) {
        const r = allResults.viewports[vpName][game];
        if (r.error) {
          console.log(`  ${game}: ERROR - ${r.error}`);
          continue;
        }
        console.log(`  ${game}:`);
        console.log(`    scrollHeight: ${r.scrollHeight?.match ? 'PASS' : 'FAIL'} (${r.scrollHeight?.scrollHeight} vs ${r.scrollHeight?.innerHeight})`);
        console.log(`    scrollWidth: ${r.scrollWidth?.match ? 'PASS' : 'FAIL'} (${r.scrollWidth?.scrollWidth} vs ${r.scrollWidth?.innerWidth})`);
        console.log(`    tableInViewport: ${r.tableInViewport?.fullyVisible ? 'PASS' : 'FAIL'}`);
        console.log(`    actionRowPosition: ${r.actionRowPosition?.match ? 'PASS' : 'FAIL'} (diff: ${r.actionRowPosition?.diff}px, expected -46)`);
        console.log(`    handToActionsGap: ${r.handToActionsGap?.match ? 'PASS' : 'FAIL'} (gap: ${r.handToActionsGap?.gap}px)`);
        console.log(`    hudToBadges: ${r.hudToBadges?.noIntersection ? 'PASS' : 'FAIL'}`);
        if (game === 'pan') {
          console.log(`    panCards8: ${r.panCards8?.allInBounds ? 'PASS' : 'FAIL'} (${r.panCards8?.count} cards)`);
          console.log(`    panCards12: ${r.panCards12?.allInBounds ? 'PASS' : (r.panCards12?.error ? 'ERROR' : 'FAIL')}`);
        }
        console.log(`    infoPanel: ${r.infoPanel?.opens ? 'PASS' : 'FAIL'} (opens), ${r.infoPanel?.closesWithX ? 'PASS' : 'FAIL'} (X), ${r.infoPanel?.closesWithEscape ? 'PASS' : 'FAIL'} (Esc)`);
        console.log(`    playerBar: ${r.playerBar?.readable ? 'PASS' : 'FAIL'}`);
        console.log(`    activeBadge: ${r.activeBadge?.visible ? 'PASS' : 'NOT FOUND'}`);
      }
    }
    
    console.log('\nStart Screen:');
    for (const vpName of Object.keys(allResults.startScreen)) {
      const s = allResults.startScreen[vpName];
      console.log(`  ${vpName}: ${s.tileCount} tiles [${s.tiles?.join(', ')}], singleColumn: ${s.singleColumn}`);
    }
    
    console.log('\nLocal Tests:');
    for (const [cmd, r] of Object.entries(allResults.localTests)) {
      console.log(`  ${cmd}: ${r.success ? 'PASS' : 'FAIL'}`);
    }
  });
});