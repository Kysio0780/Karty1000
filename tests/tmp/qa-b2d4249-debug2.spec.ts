import { test } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const BASE_URL = 'https://kysio0780.github.io/Karty1000/';

test('Debug - check console and DOM after click', async ({ browser }) => {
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
  
  console.log('=== Before click ===');
  const beforeDOM = await page.evaluate(() => {
    return { bodyLength: document.body.innerHTML.length };
  });
  console.log('Body length:', beforeDOM.bodyLength);
  
  // Click Tysiąc
  await page.locator('.game-tile:has-text("Tysiąc")').click();
  await page.waitForTimeout(2000);
  
  console.log('=== After click (2s) ===');
  const afterDOM = await page.evaluate(() => {
    return {
      body: document.body.innerHTML.slice(0, 10000),
      dialogs: document.querySelectorAll('dialog, [role="dialog"]').length,
      modals: document.querySelectorAll('.modal, .overlay, .backdrop').length,
      allButtons: Array.from(document.querySelectorAll('button')).map(b => b.textContent?.trim()).filter(Boolean),
      allDivs: Array.from(document.querySelectorAll('div[id], div[class]')).slice(0, 50).map(d => ({ id: d.id, class: d.className }))
    };
  });
  
  console.log('Dialogs:', afterDOM.dialogs);
  console.log('Modals:', afterDOM.modals);
  console.log('Buttons:', afterDOM.allButtons);
  console.log('Divs (sample):', afterDOM.allDivs.slice(0, 20));
  
  // Check for any new game dialog
  const newGameDialog = await page.locator('dialog:has-text("Nowa gra"), [role="dialog"]:has-text("Nowa gra")').count();
  console.log('New game dialog count:', newGameDialog);
  
  // Check all dialogs
  const allDialogs = await page.locator('dialog').evaluateAll(els => els.map(el => ({ open: el.open, text: el.textContent?.slice(0, 200) })));
  console.log('All dialogs:', allDialogs);
  
  // Check console
  console.log('\n=== Console logs ===');
  consoleLogs.forEach(log => console.log(log));
  
  await context.close();
});