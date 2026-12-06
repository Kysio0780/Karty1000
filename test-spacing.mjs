import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const ARTIFACTS_DIR = 'D:/OpenCode projekty/Gra1k/artifacts';

const viewports = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1024x768', width: 1024, height: 768 },
];

// Valid playing state
const playingState = {
  version: 1,
  gameId: "test-playing-123",
  playerNames: ["Gracz", "Marek", "Anna"],
  phase: "playing",
  hands: [
    [{ id: "hearts-A", suit: "hearts", rank: "A" }],
    [{ id: "spades-K", suit: "spades", rank: "K" }],
    [{ id: "clubs-Q", suit: "clubs", rank: "Q" }],
  ],
  talon: [],
  revealedTalon: [],
  dealer: 0,
  turn: 0,
  bidder: 0,
  bid: 100,
  passed: [false, false, false],
  trump: "hearts",
  trumpPlayer: 0,
  melded: [["hearts"], [], []],
  trick: [],
  lastTrick: [],
  trickWinner: null,
  roundPoints: [100, 10, 20],
  tricksWon: [2, 1, 0],
  scores: [240, 180, 320],
  round: 3,
  log: [
    { id: 1, text: "Rozdanie 3. Każdy otrzymuje 7 kart.", kind: "info", round: 3 },
    { id: 2, text: "Gracz: 100 pkt.", kind: "bid", round: 3 },
  ],
  eventId: 2,
  result: null,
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

async function getComputedStyle(page, selector, props) {
  return await page.evaluate(([sel, props]) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const style = window.getComputedStyle(el);
    const result = {};
    for (const p of props) result[p] = style[p];
    return result;
  }, [selector, props]);
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const results = [];

  for (const vp of viewports) {
    console.log(`\n=== ${vp.name} (DEV - spacing check) ===`);
    const page = await browser.newPage();
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:5174/Karty1000/', { waitUntil: 'networkidle' });

    await seedState(page, playingState);
    await page.waitForTimeout(300);

    // Measure key elements
    const mainContent = await measure(page, '.main-content');
    const pageHeader = await measure(page, '.page-header');
    const sectionHeading = await measure(page, '.section-heading');
    const actionDock = await measure(page, '.action-dock');
    const gameTable = await measure(page, '.game-table');
    const tableFooter = await measure(page, '.table-footer');
    const banner = await measure(page, '.round-banner');
    const bannerInDom = await page.evaluate(() => !!document.querySelector('.round-banner'));

    // Get computed styles for spacing
    const mainStyle = await getComputedStyle(page, '.main-content', ['paddingTop', 'paddingBottom']);
    const headerStyle = await getComputedStyle(page, '.page-header', ['marginBottom']);
    const headingStyle = await getComputedStyle(page, '.section-heading', ['marginBottom']);
    const dockStyle = await getComputedStyle(page, '.action-dock', ['marginBottom']);
    const footerStyle = await getComputedStyle(page, '.table-footer', ['marginTop']);

    // Calculate vertical flow
    const scrollX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

    const ssPath = path.join(ARTIFACTS_DIR, `spacing-check-${vp.name}.png`);
    await page.screenshot({ path: ssPath, fullPage: true });

    // Check banner collision
    let bannerCollision = false;
    if (banner && pageHeader) {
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

    results.push({
      viewport: vp.name,
      mainContent,
      pageHeader,
      sectionHeading,
      actionDock,
      gameTable,
      tableFooter,
      banner,
      bannerInDom,
      bannerCollision,
      scrollX,
      mainStyle,
      headerStyle,
      headingStyle,
      dockStyle,
      footerStyle,
      screenshot: ssPath,
    });

    console.log(`  main-content: padding ${mainStyle?.paddingTop} / ${mainStyle?.paddingBottom}`);
    console.log(`  page-header: margin-bottom ${headerStyle?.marginBottom}`);
    console.log(`  section-heading: margin-bottom ${headingStyle?.marginBottom}`);
    console.log(`  action-dock: margin-bottom ${dockStyle?.marginBottom}`);
    console.log(`  table-footer: margin-top ${footerStyle?.marginTop}`);
    console.log(`  game-table height: ${gameTable ? Math.round(gameTable.height) : 'N/A'}`);
    console.log(`  page-header height: ${pageHeader ? Math.round(pageHeader.height) : 'N/A'}`);
    console.log(`  section-heading top: ${sectionHeading ? Math.round(sectionHeading.top) : 'N/A'}`);
    console.log(`  action-dock top: ${actionDock ? Math.round(actionDock.top) : 'N/A'}`);
    console.log(`  game-table top: ${gameTable ? Math.round(gameTable.top) : 'N/A'}`);
    console.log(`  table-footer top: ${tableFooter ? Math.round(tableFooter.top) : 'N/A'}`);
    console.log(`  ScrollX: ${scrollX}px`);
    console.log(`  Banner collision: ${bannerCollision}`);
    console.log(`  Banner in DOM: ${bannerInDom}`);

    await page.close();
  }

  await browser.close();

  // Summary
  console.log('\n=== SPACING SUMMARY ===');
  for (const r of results) {
    const pass = r.scrollX === 0 && !r.bannerCollision && !r.bannerInDom;
    console.log(`${r.viewport}: ${pass ? 'PASS' : 'FAIL'} - scrollX:${r.scrollX} bannerCollision:${r.bannerCollision} bannerHidden:${!r.bannerInDom} tableH:${r.gameTable ? Math.round(r.gameTable.height) : 'N/A'}`);
  }

  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'spacing-test-results.json'), JSON.stringify(results, null, 2));
}

run().catch(console.error);