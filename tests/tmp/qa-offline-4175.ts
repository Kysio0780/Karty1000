import { chromium } from 'playwright';

const BASE_URL = 'http://127.0.0.1:4175/Karty1000/';
const log = (...a: unknown[]) => console.log('[OFFLINE]', ...a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await page.goto(BASE_URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    // first run asks for a name
    await page.waitForSelector('#player-name');
    await page.fill('#player-name', 'OfflineTest');
    await page.locator('#player-name').press('Enter');
    await page.waitForSelector('.human-hand .playing-card', { timeout: 10000 });
    const start = await page.evaluate(() => JSON.parse(localStorage.getItem('tysiac.table.v1')!));
    log('start', start.phase, 'hand', start.hands[0].length, 'round', start.round);

    // human bid, then AI must act
    await page.getByRole('button', { name: /Licytuj 110/ }).click();
    let aiActed = false;
    for (let i = 0; i < 20; i++) {
      await sleep(700);
      const g = await page.evaluate(() => JSON.parse(localStorage.getItem('tysiac.table.v1')!));
      log('tick', i, 'phase', g.phase, 'turn', g.turn, 'bid', g.bid, 'passed', JSON.stringify(g.passed));
      if (g.phase !== 'bidding' || g.turn !== 0 || g.passed[1] || g.passed[2] || g.bid > 100) { aiActed = true; break; }
    }
    log('AI acted after human bid:', aiActed);

    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('tysiac.table.v1')!));
    await page.reload();
    await page.waitForTimeout(1200);
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem('tysiac.table.v1')!));
    log('persist after reload:', before.gameId === after.gameId, 'phase', after.phase, 'hand', after.hands[0].length);

    // corrupt save recovery
    await page.evaluate(() => localStorage.setItem('tysiac.table.v1', JSON.stringify({ version: 1, phase: 'bidding', hands: [[], [], []], scores: [0, 0, 0], log: [] })));
    await page.reload();
    await page.waitForSelector('.human-hand .playing-card', { timeout: 10000 });
    const recovered = await page.evaluate(() => JSON.parse(localStorage.getItem('tysiac.table.v1')!));
    log('corrupt-save recovered hand lengths:', recovered.hands.map((h: any[]) => h.length).join(','));
    log('pageerrors:', JSON.stringify(errors));
  } catch (e: any) {
    log('FAILED', e.message);
  } finally {
    await browser.close();
  }
}
run();
