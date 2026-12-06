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

  // Search for "Gra przez WiFi" specifically
  const wifiBtns = await page.locator('button:has-text("Gra przez WiFi"), button:has-text("WiFi")').all();
  console.log('\n=== Buttons with WiFi text ===');
  for (let i = 0; i < wifiBtns.length; i++) {
    const btn = wifiBtns[i];
    const visible = await btn.isVisible().catch(() => false);
    const text = await btn.textContent().catch(() => '');
    const classes = await btn.getAttribute('class');
    const id = await btn.getAttribute('id');
    const style = await btn.getAttribute('style');
    console.log(`WifiBtn[${i}]: visible=${visible} | class="${classes}" | id="${id}" | style="${style}" | text="${text?.substring(0, 100)}"`);
  }

  // Check nav
  console.log('\n=== NAV children ===');
  const nav = page.locator('nav').first();
  const navChildren = await nav.locator('> *').all();
  for (let i = 0; i < navChildren.length; i++) {
    const child = navChildren[i];
    const visible = await child.isVisible().catch(() => false);
    const text = await child.textContent().catch(() => '');
    const classes = await child.getAttribute('class');
    const tag = await child.evaluate(el => el.tagName);
    console.log(`NavChild[${i}]: tag=${tag} visible=${visible} | class="${classes}" | text="${text?.substring(0, 100)}"`);
  }

  // Check if button exists in DOM but hidden
  console.log('\n=== Check for isMultiplayer class ===');
  const multiplayerButtons = await page.locator('.nav-item.mp-active, .nav-item:has-text("Gra przez WiFi")').all();
  for (let i = 0; i < multiplayerButtons.length; i++) {
    const btn = multiplayerButtons[i];
    const visible = await btn.isVisible().catch(() => false);
    const text = await btn.textContent().catch(() => '');
    const classes = await btn.getAttribute('class');
    console.log(`MPBtn[${i}]: visible=${visible} | class="${classes}" | text="${text?.substring(0, 100)}"`);
  }

  // Get full HTML
  const html = await page.content();
  if (html.includes('Gra przez WiFi')) {
    console.log('\n=== "Gra przez WiFi" FOUND in HTML ===');
  } else {
    console.log('\n=== "Gra przez WiFi" NOT FOUND in HTML ===');
  }

  await browser.close();
}

runDebug().catch(console.error);