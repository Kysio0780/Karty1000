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
  await page.waitForTimeout(3000);

  // Check for existing modals
  const modals = await page.locator('.modal, [role="dialog"]').all();
  console.log('\n=== EXISTING MODALS ===');
  for (const m of modals) {
    const classes = await m.getAttribute('class');
    const visible = await m.isVisible();
    console.log(`Modal: class="${classes}" | visible=${visible}`);
  }

  // Close any existing modal first
  const closeBtn = page.locator('.modal-close, .icon-button.modal-close, button:has-text("Zamknij"), button:has-text("Anuluj")').first();
  if (await closeBtn.isVisible().catch(() => false)) {
    console.log('Closing existing modal...');
    await closeBtn.click({ force: true });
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
        console.log(`Element: class="${classes}" | id="${id}" | text="${text?.substring(0, 150)}"`);
      }
    }
  }

  // Specifically look for mp-dialog
  const mpDialog = page.locator('.mp-dialog, [class*="mp-dialog"], [data-mp-dialog]');
  const mpDialogCount = await mpDialog.count();
  console.log('\n=== mp-dialog count:', mpDialogCount);
  if (mpDialogCount > 0) {
    for (let i = 0; i < mpDialogCount; i++) {
      const el = mpDialog.nth(i);
      const classes = await el.getAttribute('class');
      const visible = await el.isVisible();
      console.log(`mp-dialog[${i}]: class="${classes}" | visible=${visible}`);
    }
  }

  // Look for any dialog-like elements
  const dialogs = await page.locator('[role="dialog"], .dialog, .modal-content, .popup').all();
  console.log('\n=== ALL DIALOG-LIKE ELEMENTS ===');
  for (const d of dialogs) {
    const classes = await d.getAttribute('class');
    const visible = await d.isVisible();
    const text = await d.textContent();
    console.log(`Dialog: class="${classes}" | visible=${visible} | text="${text?.substring(0, 200)}"`);
  }

  await browser.close();
}

runDebug().catch(console.error);