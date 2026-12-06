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

  // Set player name
  await page.evaluate(() => {
    localStorage.setItem('tysiac.player-name.v1', '"TestGracz"');
  });
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);

  console.log('\n=== CLICKING "Gra przez WiFi" ===');
  const wifiBtn = page.locator('button:has-text("Gra przez WiFi"), button[title="Gra przez WiFi"]').first();
  await wifiBtn.click({ force: true });
  await page.waitForTimeout(2000);

  // Check dialog content
  const allElements = await page.locator('*').all();
  console.log('\n=== ALL VISIBLE ELEMENTS AFTER CLICK ===');
  for (const el of allElements) {
    const visible = await el.isVisible().catch(() => false);
    if (visible) {
      const classes = await el.getAttribute('class');
      const id = await el.getAttribute('id');
      const text = await el.textContent();
      if (classes && (classes.includes('mp-') || classes.includes('modal') || classes.includes('dialog'))) {
        console.log(`Element: class="${classes}" | id="${id}" | text="${text?.substring(0, 300)}"`);
      }
    }
  }

  // Click "Utwórz salonik" button
  console.log('\n=== CLICKING "Utwórz salonik" ===');
  const createBtn = page.locator('button:has-text("Utwórz salonik")').first();
  await createBtn.click({ force: true });
  await page.waitForTimeout(5000);

  // Check dialog content again
  console.log('\n=== AFTER "Utwórz salonik" ===');
  const allElements2 = await page.locator('*').all();
  for (const el of allElements2) {
    const visible = await el.isVisible().catch(() => false);
    if (visible) {
      const classes = await el.getAttribute('class');
      const id = await el.getAttribute('id');
      const text = await el.textContent();
      if (classes && (classes.includes('mp-') || classes.includes('modal') || classes.includes('dialog') || classes.includes('code'))) {
        console.log(`Element: class="${classes}" | id="${id}" | text="${text?.substring(0, 500)}"`);
      }
    }
  }

  // Check for any textarea
  const textareas = await page.locator('textarea').all();
  console.log('\n=== ALL TEXTAREAS ===');
  for (let i = 0; i < textareas.length; i++) {
    const ta = textareas[i];
    const visible = await ta.isVisible().catch(() => false);
    const value = await ta.inputValue().catch(() => '');
    const classes = await ta.getAttribute('class');
    const placeholder = await ta.getAttribute('placeholder');
    console.log(`Textarea[${i}]: visible=${visible} | class="${classes}" | placeholder="${placeholder}" | value="${value.substring(0, 200)}"`);
  }

  await browser.close();
}

runDebug().catch(console.error);