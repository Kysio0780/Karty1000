import { test } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const BASE_URL = 'https://kysio0780.github.io/Karty1000/';

test('Debug video transition and start screen', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true
  });
  const page = await context.newPage();
  
  const screenshots: string[] = [];
  async function snap(name: string) {
    const p = path.join('C:/Users/Komputer/OpenBot/Shared/Karty1000/artifacts', `debug-${name}-${Date.now()}.png`);
    await page.screenshot({ path: p, fullPage: true });
    screenshots.push(p);
    console.log(`Screenshot: ${p}`);
  }
  
  await page.goto(BASE_URL);
  await page.waitForSelector('.game-select-grid');
  await snap('01-start-screen');
  
  // Check start screen grid
  const gridInfo = await page.locator('.game-select-grid').evaluate(el => {
    const style = getComputedStyle(el);
    return {
      gridTemplateColumns: style.gridTemplateColumns,
      gridTemplateRows: style.gridTemplateRows,
      gap: style.gap
    };
  });
  console.log('Start grid:', gridInfo);
  
  // Check tiles
  const tiles = await page.locator('.game-tile').evaluateAll(els => 
    els.map(el => el.textContent?.trim().slice(0, 60))
  );
  console.log('Tiles:', tiles);
  
  // Click Tysiąc
  await page.locator('.game-tile:has-text("Tysiąc")').click();
  await page.waitForTimeout(500);
  await snap('02-after-click-tile');
  
  // Check for video overlay
  const videoInfo = await page.evaluate(() => {
    const video = document.querySelector('.transition-video video, video');
    const frame = document.querySelector('.transition-frame');
    const skipBtn = document.querySelector('.transition-video button, .transition-frame button');
    return {
      videoExists: !!video,
      videoSrc: video?.src,
      videoReadyState: video?.readyState,
      videoPaused: video?.paused,
      videoCurrentTime: video?.currentTime,
      videoDuration: video?.duration,
      frameExists: !!frame,
      frameRect: frame?.getBoundingClientRect(),
      skipBtnExists: !!skipBtn,
      skipBtnRect: skipBtn?.getBoundingClientRect()
    };
  });
  console.log('Video info:', videoInfo);
  
  // Wait and check periodically
  for (let i = 0; i < 15; i++) {
    await page.waitForTimeout(1000);
    const state = await page.evaluate(() => {
      const video = document.querySelector('.transition-video video, video');
      const frame = document.querySelector('.transition-frame');
      const table = document.querySelector('.game-table.unified');
      return {
        videoPaused: video?.paused,
        videoCurrentTime: video?.currentTime,
        videoEnded: video?.ended,
        frameExists: !!frame,
        tableExists: !!table,
        tableRect: table?.getBoundingClientRect()
      };
    });
    console.log(`  ${i+1}s:`, state);
    if (state.tableExists) {
      console.log('Game table appeared!');
      break;
    }
    await snap(`03-video-${i+1}s`);
  }
  
  // Final state
  await snap('04-final');
  
  const finalState = await page.evaluate(() => {
    const table = document.querySelector('.game-table.unified');
    const video = document.querySelector('.transition-video video, video');
    const frame = document.querySelector('.transition-frame');
    return {
      tableExists: !!table,
      tableRect: table?.getBoundingClientRect(),
      videoExists: !!video,
      videoPaused: video?.paused,
      videoCurrentTime: video?.currentTime,
      videoEnded: video?.ended,
      frameExists: !!frame
    };
  });
  console.log('Final state:', finalState);
  
  await context.close();
  
  // Save screenshots list
  fs.writeFileSync(
    path.join('C:/Users/Komputer/OpenBot/Shared/Karty1000/artifacts', `debug-screenshots-${Date.now()}.json`),
    JSON.stringify(screenshots, null, 2)
  );
});