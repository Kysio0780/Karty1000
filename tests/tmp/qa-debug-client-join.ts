import { chromium } from 'playwright';

const BASE_URL = 'http://localhost:4173/';

async function runDebug() {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  page.on('console', msg => console.log('[CLIENT]', msg.type(), msg.text()));
  page.on('pageerror', err => console.error('[CLIENT ERROR]', err.message));

  await page.goto(BASE_URL);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);

  // Set player name
  await page.evaluate(() => {
    localStorage.setItem('tysiac.player-name.v1', '"TestGracz"');
  });
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);

  console.log('\n=== CLICKING "Gra przez WiFi" ===');
  await page.click('button:has-text("Gra przez WiFi")', { force: true });
  await page.waitForTimeout(1000);

  // Click "Chcę dołączyć do salonika"
  console.log('\n=== CLICKING "Chcę dołączyć do salonika" ===');
  await page.click('button:has-text("Chcę dołączyć do salonika")', { force: true });
  await page.waitForTimeout(1000);

  // Fill client name
  console.log('\n=== FILLING CLIENT NAME ===');
  const nameInput = page.locator('#mp-join-name, input.mp-input').first();
  await nameInput.fill('TestClient');
  await page.waitForTimeout(500);

  // Find and fill join input with a dummy offer code
  console.log('\n=== FILLING JOIN CODE ===');
  const offerCode = '{"type":"offer","sdp":"v=0\\r\\no=- 123456789 2 IN IP4 127.0.0.1\\r\\ns=-\\r\\nt=0 0\\r\\na=group:BUNDLE 0\\r\\na=extmap-allow-mixed\\r\\na=msid-semantic: WMS\\r\\nm=application 9 UDP/DTLS/SCTP webrtc\\r\\nc=IN IP4 0.0.0.0\\r\\na=ice-ufrag:test\\r\\na=ice-pwd:test\\r\\na=mid:0\\r\\na=sendrecv\\r\\na=dcmap:0 subprotocol=\\"\\";ordered=true\\r\\n"}';
  
  const joinInput = page.locator('input#mp-join-code, input.mp-code-input, textarea').first();
  await joinInput.fill(offerCode);
  await page.waitForTimeout(500);

  // Click Dołącz
  console.log('\n=== CLICKING "Dołącz" ===');
  await page.click('button:has-text("Dołącz")', { force: true });
  
  // Wait and see what happens
  console.log('\n=== WAITING FOR ANSWER ===');
  await page.waitForTimeout(10000);

  // Check all elements
  console.log('\n=== ALL VISIBLE ELEMENTS AFTER JOIN ===');
  const allElements = await page.locator('*').all();
  for (const el of allElements) {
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

  // Check for inputs
  const inputs = await page.locator('input').all();
  console.log('\n=== ALL INPUTS ===');
  for (let i = 0; i < inputs.length; i++) {
    const inp = inputs[i];
    const visible = await inp.isVisible().catch(() => false);
    const value = await inp.inputValue().catch(() => '');
    const classes = await inp.getAttribute('class');
    const placeholder = await inp.getAttribute('placeholder');
    const id = await inp.getAttribute('id');
    console.log(`Input[${i}]: visible=${visible} | id="${id}" | class="${classes}" | placeholder="${placeholder}" | value="${value.substring(0, 200)}"`);
  }

  await browser.close();
}

runDebug().catch(console.error);