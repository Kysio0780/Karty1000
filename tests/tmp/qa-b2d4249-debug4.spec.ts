import { test } from '@playwright/test';

const BASE_URL = 'https://kysio0780.github.io/Karty1000/';

test('Debug - network and console', async ({ browser }) => {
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
  
  const networkLogs: any[] = [];
  page.on('response', resp => {
    if (resp.url().includes('.mp4') || resp.url().includes('transition') || resp.url().includes('przejscie')) {
      networkLogs.push({ url: resp.url(), status: resp.status(), contentType: resp.headers()['content-type'] });
    }
  });
  
  await page.goto(BASE_URL);
  await page.waitForSelector('.game-select-grid');
  
  // Click Tysiąc tile
  await page.locator('.game-tile:has-text("Tysiąc")').click();
  await page.waitForTimeout(500);
  
  // Click "Nowa gra" in dialog
  const nowaGraBtn = page.locator('button:has-text("Nowa gra")');
  if (await nowaGraBtn.isVisible({ timeout: 2000 })) {
    await nowaGraBtn.click();
    await page.waitForTimeout(3000);
  }
  
  // Check for video element in DOM
  const videoCheck = await page.evaluate(() => {
    const allVideos = document.querySelectorAll('video');
    return Array.from(allVideos).map(v => ({
      src: v.src,
      readyState: v.readyState,
      paused: v.paused,
      currentTime: v.currentTime,
      duration: v.duration,
      parentClass: v.parentElement?.className,
      parentId: v.parentElement?.id
    }));
  });
  console.log('All videos:', videoCheck);
  
  // Check for transition elements
  const transitionCheck = await page.evaluate(() => {
    return {
      transitionVideo: document.querySelector('.transition-video')?.outerHTML?.slice(0, 500),
      transitionFrame: document.querySelector('.transition-frame')?.outerHTML?.slice(0, 500),
      gameTable: document.querySelector('.game-table.unified')?.outerHTML?.slice(0, 500),
      dialogs: Array.from(document.querySelectorAll('dialog, [role="dialog"]')).map(d => ({
        open: (d as any).open,
        ariaModal: d.getAttribute('aria-modal'),
        text: d.textContent?.slice(0, 200)
      }))
    };
  });
  console.log('Transition check:', transitionCheck);
  
  // Try to fetch video directly
  const videoFetch = await page.evaluate(async () => {
    try {
      const res = await fetch('/Karty1000/przejscie-karty-pion.mp4');
      return { status: res.status, contentLength: res.headers.get('content-length'), contentType: res.headers.get('content-type') };
    } catch (e) {
      return { error: e.message };
    }
  });
  console.log('Video fetch:', videoFetch);
  
  console.log('\n=== Console logs ===');
  consoleLogs.forEach(log => console.log(log));
  
  console.log('\n=== Network (mp4/transition) ===');
  networkLogs.forEach(log => console.log(log));
  
  await context.close();
});