import { chromium } from 'playwright';

const BASE_URL = 'https://kysio0780.github.io/Karty1000/';

async function runDebug() {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  page.on('console', msg => console.log('[PAGE]', msg.type(), msg.text()));
  page.on('pageerror', err => console.error('[PAGE ERROR]', err.message));

  await page.goto(BASE_URL);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);

  // Set player name
  await page.evaluate(() => {
    localStorage.setItem('tysiac.player-name.v1', '"TestGracz"');
  });
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);

  // List all buttons
  console.log('\n=== ALL BUTTONS ===');
  const buttons = await page.locator('button').all();
  for (let i = 0; i < buttons.length; i++) {
    const btn = buttons[i];
    const visible = await btn.isVisible().catch(() => false);
    const text = await btn.textContent().catch(() => '');
    const classes = await btn.getAttribute('class');
    const id = await btn.getAttribute('id');
    const title = await btn.getAttribute('title');
    console.log(`Button[${i}]: visible=${visible} | class="${classes}" | id="${id}" | title="${title}" | text="${text?.substring(0, 100)}"`);
  }

  await browser.close();
}

runDebug().catch(console.error);