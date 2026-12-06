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

  // Clear localStorage to start fresh
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);

  console.log('\n=== AFTER CLEAR LOCALSTORAGE ===');
  
  // Check for modals
  const modals = await page.locator('.modal, [role="dialog"]').all();
  for (const m of modals) {
    const classes = await m.getAttribute('class');
    const visible = await m.isVisible();
    console.log(`Modal: class="${classes}" | visible=${visible}`);
  }

  // Click "Gra przez WiFi" button
  console.log('\n=== CLICKING "Gra przez WiFi" ===');
  const wifiBtn = page.locator('button:has-text("Gra przez WiFi"), button[title="Gra przez WiFi"]').first();
  await wifiBtn.click({ force: true });
  await page.waitForTimeout(3000);

  // Check all visible elements with mp- or modal classes
  const allElements = await page.locator('*').all();
  console.log('\n=== ALL VISIBLE ELEMENTS AFTER CLICK ===');
  for (const el of allElements) {
    const visible = await el.isVisible().catch(() => false);
    if (visible) {
      const classes = await el.getAttribute('class');
      const id = await el.getAttribute('id');
      const text = await el.textContent();
      if (classes && (classes.includes('mp-') || classes.includes('modal') || classes.includes('dialog'))) {
        console.log(`Element: class="${classes}" | id="${id}" | text="${text?.substring(0, 150)}"`);
      }
    }
  }

  // Specifically look for mp-dialog
  const mpDialog = page.locator('.mp-dialog, [class*="mp-dialog"], [data-mp-dialog]');
  const mpDialogCount = await mpDialog.count();
  console.log('\n=== mp-dialog count:', mpDialogCount);

  // Look for any dialog-like elements
  const dialogs = await page.locator('[role="dialog"], .dialog, .modal-content, .popup').all();
  console.log('\n=== ALL DIALOG-LIKE ELEMENTS ===');
  for (const d of dialogs) {
    const classes = await d.getAttribute('class');
    const visible = await d.isVisible();
    const text = await d.textContent();
    console.log(`Dialog: class="${classes}" | visible=${visible} | text="${text?.substring(0, 200)}"`);
  }

  // Also check the "Nowa gra" button in nav
  console.log('\n=== CLICKING "Nowa gra" in nav first ===');
  const newGameNav = page.locator('button.nav-item.new-game-nav, button:has-text("Nowa gra")').first();
  await newGameNav.click({ force: true });
  await page.waitForTimeout(2000);

  // Check modals again
  const modals2 = await page.locator('.modal, [role="dialog"]').all();
  for (const m of modals2) {
    const classes = await m.getAttribute('class');
    const visible = await m.isVisible();
    const text = await m.textContent();
    console.log(`Modal: class="${classes}" | visible=${visible} | text="${text?.substring(0, 100)}"`);
  }

  await browser.close();
}

runDebug().catch(console.error);