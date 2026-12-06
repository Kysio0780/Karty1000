import { chromium } from 'playwright';

const BASE_URL = 'http://localhost:4173/';

async function runDebug() {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  page.on('console', msg => console.log('[PAGE]', msg.type(), msg.text()));
  page.on('pageerror', err => console.error('[PAGE ERROR]', err.message));

  await page.goto(BASE_URL);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);

  // Clear localStorage to start fresh
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);

  console.log('\n=== AFTER CLEAR LOCALSTORAGE ===');
  
  // Close the "new game" confirmation modal first
  const stayBtn = page.locator('button:has-text("Zostaję przy stoliku"), button:has-text("Zosta")').first();
  if (await stayBtn.isVisible().catch(() => false)) {
    console.log('Closing "new game" confirmation modal...');
    await stayBtn.click({ force: true });
    await page.waitForTimeout(1000);
  }

  // Click "Gra przez WiFi" button
  console.log('\n=== CLICKING "Gra przez WiFi" ===');
  const wifiBtn = page.locator('button:has-text("Gra przez WiFi"), button[title="Gra przez WiFi"]').first();
  await wifiBtn.click({ force: true });
  await page.waitForTimeout(3000);

  // Check all visible elements
  const allElements = await page.locator('*').all();
  console.log('\n=== ALL VISIBLE ELEMENTS AFTER CLICK ===');
  for (const el of allElements) {
    const visible = await el.isVisible().catch(() => false);
    if (visible) {
      const classes = await el.getAttribute('class');
      const id = await el.getAttribute('id');
      const text = await el.textContent();
      if (classes && (classes.includes('mp-') || classes.includes('modal') || classes.includes('dialog'))) {
        console.log(`Element: class="${classes}" | id="${id}" | text="${text?.substring(0, 200)}"`);
      }
    }
  }

  // Look for "Utwórz salonik"
  const createBtn = page.locator('button:has-text("Utwórz salonik"), button:has-text("Utwórz"), button:has-text("Create")');
  const count = await createBtn.count();
  console.log('\n=== "Utwórz salonik" buttons:', count);
  for (let i = 0; i < count; i++) {
    const btn = createBtn.nth(i);
    const visible = await btn.isVisible().catch(() => false);
    const classes = await btn.getAttribute('class');
    console.log(`Button[${i}]: visible=${visible} | class="${classes}"`);
  }

  // Look for all buttons in dialog
  const dialogButtons = page.locator('.modal button, [role="dialog"] button, .mp-dialog button, .dialog button');
  const btnCount = await dialogButtons.count();
  console.log('\n=== ALL BUTTONS IN DIALOGS ===');
  for (let i = 0; i < btnCount; i++) {
    const btn = dialogButtons.nth(i);
    const text = await btn.textContent();
    const visible = await btn.isVisible().catch(() => false);
    const classes = await btn.getAttribute('class');
    console.log(`Dialog Button[${i}]: "${text}" | visible=${visible} | class="${classes}"`);
  }

  // Check for mp-dialog specifically
  const mpDialog = page.locator('.mp-dialog, [class*="mp-dialog"], [data-mp-dialog]');
  const mpCount = await mpDialog.count();
  console.log('\n=== mp-dialog elements:', mpCount);

  await browser.close();
}

runDebug().catch(console.error);