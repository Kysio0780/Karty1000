import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const ARTIFACTS_DIR = 'D:/OpenCode projekty/Gra1k/artifacts';
if (!fs.existsSync(ARTIFACTS_DIR)) fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

const viewports = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '800x360', width: 800, height: 360 },
];

async function seedState(page, phase) {
  await page.evaluate((phase) => {
    const state = {
      version: 1,
      settings: {
        playerName: "Gracz",
        cardScale: 1.0,
        animationSpeed: 1,
        showHints: true,
        confirmBomb: true,
        soundEnabled: true,
      },
      match: {
        seed: "test-seed",
        round: 3,
        phase: phase,
        dealer: 0,
        scores: [240, 180, 320],
        playerNames: ["Gracz", "Marek", "Anna"],
        bid: 100,
        bidder: 0,
        trump: "hearts",
        trumpPlayer: 0,
        hands: [[], [], []],
        talon: [],
        currentTrick: [],
        trickWinner: null,
        log: [],
        roundScores: [10, 20, 30],
        melds: [[], [], []],
        gameOver: false,
        winner: null,
      },
      history: [],
    };
    localStorage.setItem('tysiac-state', JSON.stringify(state));
  }, phase);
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
    console.log(`\n=== ${vp.name} ===`);
    const page = await browser.newPage();
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:5174/Karty1000/', { waitUntil: 'networkidle' });

    // Test 1: roundEnd phase (banner visible)
    await seedState(page, 'roundEnd');
    await page.waitForTimeout(300);

    const banner = await measure(page, '.round-banner');
    const header = await measure(page, '.page-header');
    const table = await measure(page, '.game-table');
    const sectionHeading = await measure(page, '.section-heading');
    const actionDock = await measure(page, '.action-dock');
    const scoreRow = await page.evaluate(() => {
      const rows = document.querySelectorAll('.score-row');
      return Array.from(rows).map(r => {
        const rect = r.getBoundingClientRect();
        return { top: rect.top, height: rect.height };
      });
    });

    // Check horizontal scroll
    const scrollX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

    // Screenshot
    const ssPath = path.join(ARTIFACTS_DIR, `banner-roundEnd-${vp.name}.png`);
    await page.screenshot({ path: ssPath, fullPage: true });

    // Check banner collision with header elements
    let bannerCollision = false;
    if (banner && header) {
      const headerLeft = await page.evaluate(() => {
        const h = document.querySelector('.page-header');
        const title = h.querySelector('h1');
        const roundNum = h.querySelector('.round-number');
        return {
          titleRight: title ? title.getBoundingClientRect().right : 0,
          roundNumLeft: roundNum ? roundNum.getBoundingClientRect().left : 9999,
        };
      });
      if (banner.left < headerLeft.roundNumLeft && banner.right > headerLeft.titleRight) {
        bannerCollision = true;
      }
    }

    // Check table height increase (vs baseline 600@1440, 500@1280, 468@1024)
    const expectedHeights = { '1440x900': 654, '1280x800': 554, '1024x768': 522 };
    const tableHeightIncreased = table && expectedHeights[vp.name] ? table.height >= expectedHeights[vp.name] * 0.95 : null;

    results.push({
      viewport: vp.name,
      phase: 'roundEnd',
      banner,
      header,
      table,
      sectionHeading,
      actionDock,
      scoreRow,
      scrollX,
      bannerCollision,
      tableHeightIncreased,
      screenshot: ssPath,
    });

    console.log(`  Banner: ${banner ? `${Math.round(banner.width)}x${Math.round(banner.height)} @ ${Math.round(banner.left)},${Math.round(banner.top)}` : 'NOT FOUND'}`);
    console.log(`  Table height: ${table ? Math.round(table.height) : 'N/A'} (expected ~${expectedHeights[vp.name] || 'N/A'})`);
    console.log(`  ScrollX: ${scrollX}px`);
    console.log(`  Banner collision: ${bannerCollision}`);
    console.log(`  Table increased: ${tableHeightIncreased}`);

    // Test 2: playing phase (no banner)
    await seedState(page, 'playing');
    await page.waitForTimeout(300);

    const banner2 = await measure(page, '.round-banner');
    const header2 = await measure(page, '.page-header');
    const table2 = await measure(page, '.game-table');
    const scrollX2 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

    const ssPath2 = path.join(ARTIFACTS_DIR, `banner-playing-${vp.name}.png`);
    await page.screenshot({ path: ssPath2, fullPage: true });

    results.push({
      viewport: vp.name,
      phase: 'playing',
      banner: banner2,
      header: header2,
      table: table2,
      scrollX: scrollX2,
      screenshot: ssPath2,
    });

    console.log(`  Playing - Banner: ${banner2 ? 'VISIBLE (unexpected)' : 'hidden (correct)'}`);
    console.log(`  Playing - Table height: ${table2 ? Math.round(table2.height) : 'N/A'}`);
    console.log(`  Playing - ScrollX: ${scrollX2}px`);

    await page.close();
  }

  await browser.close();

  // Summary
  console.log('\n=== SUMMARY ===');
  for (const r of results) {
    if (r.phase === 'roundEnd') {
      const pass = !r.bannerCollision && r.scrollX === 0 && r.tableHeightIncreased && r.banner;
      console.log(`${r.viewport} roundEnd: ${pass ? 'PASS' : 'FAIL'} - collision:${r.bannerCollision} scroll:${r.scrollX} tableInc:${r.tableHeightIncreased} banner:${!!r.banner}`);
    } else {
      const pass = !r.banner && r.scrollX === 0 && r.table;
      console.log(`${r.viewport} playing: ${pass ? 'PASS' : 'FAIL'} - bannerHidden:${!r.banner} scroll:${r.scrollX} table:${!!r.table}`);
    }
  }

  // Save results
  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'banner-test-results.json'), JSON.stringify(results, null, 2));
}

run().catch(console.error);