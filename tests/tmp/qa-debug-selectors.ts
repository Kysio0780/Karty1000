import { chromium } from 'playwright';

const BASE_URL = 'http://localhost:5173/Karty1000/';

async function runDebug() {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  page.on('console', msg => console.log('[PAGE]', msg.type(), msg.text()));
  page.on('pageerror', err => console.error('[PAGE ERROR]', err.message));

  await page.goto(BASE_URL);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);

  // List all buttons
  const buttons = await page.locator('button').all();
  console.log('\n=== ALL BUTTONS ===');
  for (const btn of buttons) {
    const text = await btn.textContent();
    const classes = await btn.getAttribute('class');
    const title = await btn.getAttribute('title');
    console.log(`Button: "${text}" | class="${classes}" | title="${title}"`);
  }

  // List all dialogs/modals
  const dialogs = await page.locator('[role="dialog"], .dialog, .modal, .mp-dialog').all();
  console.log('\n=== DIALOGS/MODALS ===');
  for (const d of dialogs) {
    const classes = await d.getAttribute('class');
    const visible = await d.isVisible();
    console.log(`Dialog: class="${classes}" | visible=${visible}`);
  }

  // Click "Gra przez WiFi" button
  console.log('\n=== CLICKING "Gra przez WiFi" ===');
  const wifiBtn = page.locator('button:has-text("Gra przez WiFi"), button[title="Gra przez WiFi"]').first();
  await wifiBtn.click({ force: true });
  await page.waitForTimeout(2000);

  // Check what appeared
  const allElements = await page.locator('*').all();
  console.log('\n=== AFTER CLICK - VISIBLE ELEMENTS WITH mp- CLASS ===');
  for (const el of allElements) {
    const classes = await el.getAttribute('class');
    if (classes && classes.includes('mp-')) {
      const visible = await el.isVisible();
      const text = await el.textContent();
      console.log(`Element: class="${classes}" | visible=${visible} | text="${text?.substring(0, 100)}"`);
    }
  }

  await browser.close();
}

runDebug().catch(console.error);