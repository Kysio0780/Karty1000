import { test } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const BASE_URL = 'https://kysio0780.github.io/Karty1000/';

test('Debug - full flow with dialog', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  
  const consoleLogs: string[] = [];
  page.on('console', msg => consoleLogs.push(`[${msg.type()}] ${msg.text()}`));
  page.on('pageerror', err => consoleLogs.push(`[pageerror] ${err.message}`));
  
  await page.goto(BASE_URL);
  await page.waitForSelector('.game-select-grid');
  
  // Click Tysiąc tile
  await page.locator('.game-tile:has-text("Tysiąc")').click();
  await page.waitForTimeout(500);
  
  // Check for new game dialog and click "Nowa gra"
  const nowaGraBtn = page.locator('button:has-text("Nowa gra")');
  if (await nowaGraBtn.isVisible({ timeout: 2000 })) {
    console.log('"Nowa gra" button found, clicking...');
    await nowaGraBtn.click();
    await page.waitForTimeout(500);
  }
  
  // Now check for video
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(1000);
    const state = await page.evaluate(() => {
      const video = document.querySelector('.transition-video video, video');
      const frame = document.querySelector('.transition-frame');
      const table = document.querySelector('.game-table.unified');
      return {
        videoExists: !!video,
        videoSrc: video?.src,
        videoPaused: video?.paused,
        videoCurrentTime: video?.currentTime,
        videoEnded: video?.ended,
        frameExists: !!frame,
        frameRect: frame?.getBoundingClientRect(),
        tableExists: !!table,
        tableRect: table?.getBoundingClientRect()
      };
    });
    console.log(`  ${i+1}s:`, state);
    if (state.tableExists) {
      console.log('Game table appeared!');
      break;
    }
  }
  
  // Final check
  const finalState = await page.evaluate(() => {
    const table = document.querySelector('.game-table.unified');
    const video = document.querySelector('.transition-video video, video');
    const frame = document.querySelector('.transition-frame');
    const dialogs = document.querySelectorAll('dialog, [role="dialog"]');
    return {
      tableExists: !!table,
      tableRect: table?.getBoundingClientRect(),
      videoExists: !!video,
      videoPaused: video?.paused,
      videoCurrentTime: video?.currentTime,
      videoEnded: video?.ended,
      frameExists: !!frame,
      openDialogs: Array.from(dialogs).filter(d => d.open || (d as any).getAttribute('aria-modal') === 'true').length
    };
  });
  console.log('Final state:', finalState);
  
  console.log('\n=== Console logs ===');
  consoleLogs.forEach(log => console.log(log));
  
  await context.close();
});