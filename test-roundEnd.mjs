import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const ARTIFACTS_DIR = 'D:/OpenCode projekty/Gra1k/artifacts';

const viewports = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '800x360', width: 800, height: 360 },
];

// Valid roundEnd state
const roundEndState = {
  version: 1,
  gameId: "test-roundend-123",
  playerNames: ["Gracz", "Marek", "Anna"],
  phase: "roundEnd",
  hands: [[], [], []],
  talon: [],
  revealedTalon: [],
  dealer: 0,
  turn: 0,
  bidder: 0,
  bid: 100,
  passed: [false, false, false],
  trump: "hearts",
  trumpPlayer: 0,
  melded: [[], [], []],
  trick: [],
  lastTrick: [],
  trickWinner: null,
  roundPoints: [10, 20, 30],
  tricksWon: [1, 1, 1],
  scores: [240, 180, 320],
  round: 3,
  log: [
    { id: 1, text: "Rozdanie 3. Każdy otrzymuje 7 kart.", kind: "info", round: 3 },
    { id: 2, text: "Gracz: 100 pkt.", kind: "bid", round: 3 },
    { id: 3, text: "Marek: pas.", kind: "bid", round: 3 },
    { id: 4, text: "Anna: pas.", kind: "bid", round: 3 },
    { id: 5, text: "Gracz zabiera musik.", kind: "info", round: 3 },
    { id: 6, text: "Każdy gracz ma teraz po 8 kart.", kind: "info", round: 3 },
    { id: 7, text: "Gracz: gram za 100 pkt.", kind: "bid", round: 3 },
    { id: 8, text: "Gracz: meldunek kier! +100 pkt.", kind: "meld", round: 3 },
    { id: 9, text: "Marek: lewa za 20 pkt.", kind: "trick", round: 3 },
    { id: 10, text: "Gracz: kontrakt wykonany (120/100 pkt).", kind: "info", round: 3 },
  ],
  eventId: 10,
  result: { points: [120, 10, 5], changes: [100, -20, -10], fulfilled: true },
  winner: null,
  bombsUsed: 0,
};

async function seedState(page, state) {
  await page.evaluate((s) => {
    localStorage.setItem('tysiac.table.v1', JSON.stringify(s));
    localStorage.setItem('tysiac.player-name.v1', '"Gracz"');
    localStorage.setItem('tysiac.settings.v1', JSON.stringify({ sound: true, speed: "normal", cardScale: 1 }));
  }, state);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
}

async function measure(page, selector) {
  return await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right };
  }, selector);
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const results = [];

  for (const vp of viewports) {
    console.log(`\n=== ${vp.name} (DEV - roundEnd) ===`);
    const page = await browser.newPage();
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:5174/Karty1000/', { waitUntil: 'networkidle' });

    await seedState(page, roundEndState);
    await page.waitForTimeout(300);

    const banner = await measure(page, '.round-banner');
    const header = await measure(page, '.page-header');
    const table = await measure(page, '.game-table');
    const actionDock = await measure(page, '.action-dock');
    const scrollX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const bannerInDom = await page.evaluate(() => !!document.querySelector('.round-banner'));

    // Check collision
    let bannerCollision = false;
    if (banner && header) {
      const headerLeft = await page.evaluate(() => {
        const h = document.querySelector('.page-header');
        const title = h?.querySelector('h1');
        const roundNum = h?.querySelector('.round-number');
        return {
          titleRight: title ? title.getBoundingClientRect().right : 0,
          roundNumLeft: roundNum ? roundNum.getBoundingClientRect().left : 9999,
        };
      });
      if (banner.left < headerLeft.roundNumLeft && banner.right > headerLeft.titleRight) {
        bannerCollision = true;
      }
    }

    const ssPath = path.join(ARTIFACTS_DIR, `roundEnd-check-${vp.name}.png`);
    await page.screenshot({ path: ssPath, fullPage: true });

    results.push({
      viewport: vp.name,
      banner,
      header,
      table,
      actionDock,
      scrollX,
      bannerInDom,
      bannerCollision,
      screenshot: ssPath,
    });

    console.log(`  Banner in DOM: ${bannerInDom}`);
    console.log(`  Banner: ${banner ? `${Math.round(banner.width)}x${Math.round(banner.height)} @ ${Math.round(banner.left)},${Math.round(banner.top)}` : 'NOT VISIBLE'}`);
    console.log(`  Table height: ${table ? Math.round(table.height) : 'N/A'}`);
    console.log(`  ScrollX: ${scrollX}px`);
    console.log(`  Banner collision: ${bannerCollision}`);

    await page.close();
  }

  await browser.close();

  console.log('\n=== ROUNDEND SUMMARY ===');
  for (const r of results) {
    const isDesktop = r.viewport.includes('1440') || r.viewport.includes('1280') || r.viewport.includes('1024');
    const isMobile = !isDesktop;
    if (isDesktop) {
      const pass = r.bannerInDom && !r.bannerCollision && r.scrollX === 0 && r.banner;
      console.log(`${r.viewport}: ${pass ? 'PASS' : 'FAIL'} - inDOM:${r.bannerInDom} visible:${!!r.banner} collision:${r.bannerCollision} scroll:${r.scrollX} tableH:${r.table ? Math.round(r.table.height) : 'N/A'}`);
    } else {
      const pass = !r.bannerInDom && r.scrollX === 0;
      console.log(`${r.viewport}: ${pass ? 'PASS' : 'FAIL'} - inDOM:${r.bannerInDom} (expected false) scroll:${r.scrollX}`);
    }
  }

  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'roundEnd-test-results.json'), JSON.stringify(results, null, 2));
}

run().catch(console.error);