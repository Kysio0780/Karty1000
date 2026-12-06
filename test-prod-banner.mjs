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
    console.log(`\n=== ${vp.name} (PROD) ===`);
    const page = await browser.newPage();
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('https://kysio0780.github.io/Karty1000/', { waitUntil: 'networkidle' });

    // Test roundEnd phase (banner visible)
    await seedState(page, 'roundEnd');
    await page.waitForTimeout(300);

    const banner = await measure(page, '.round-banner');
    const header = await measure(page, '.page-header');
    const table = await measure(page, '.game-table');
    const actionDock = await measure(page, '.action-dock');
    const scrollX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

    const ssPath = path.join(ARTIFACTS_DIR, `prod-banner-roundEnd-${vp.name}.png`);
    await page.screenshot({ path: ssPath, fullPage: true });

    // Check if banner is in DOM but hidden
    const bannerInDom = await page.evaluate(() => !!document.querySelector('.round-banner'));
    const bannerComputedStyle = await page.evaluate(() => {
      const el = document.querySelector('.round-banner');
      if (!el) return null;
      const style = window.getComputedStyle(el);
      return { display: style.display, visibility: style.visibility, opacity: style.opacity };
    });

    results.push({
      viewport: vp.name,
      phase: 'roundEnd',
      banner,
      bannerInDom,
      bannerComputedStyle,
      header,
      table,
      actionDock,
      scrollX,
      screenshot: ssPath,
    });

    console.log(`  Banner in DOM: ${bannerInDom}`);
    console.log(`  Banner computed: ${JSON.stringify(bannerComputedStyle)}`);
    console.log(`  Banner measured: ${banner ? `${Math.round(banner.width)}x${Math.round(banner.height)} @ ${Math.round(banner.left)},${Math.round(banner.top)}` : 'NOT VISIBLE'}`);
    console.log(`  Table height: ${table ? Math.round(table.height) : 'N/A'}`);
    console.log(`  ScrollX: ${scrollX}px`);

    // Test playing phase (no banner)
    await seedState(page, 'playing');
    await page.waitForTimeout(300);

    const banner2 = await measure(page, '.round-banner');
    const table2 = await measure(page, '.game-table');
    const scrollX2 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const bannerInDom2 = await page.evaluate(() => !!document.querySelector('.round-banner'));

    const ssPath2 = path.join(ARTIFACTS_DIR, `prod-banner-playing-${vp.name}.png`);
    await page.screenshot({ path: ssPath2, fullPage: true });

    results.push({
      viewport: vp.name,
      phase: 'playing',
      banner: banner2,
      bannerInDom: bannerInDom2,
      table: table2,
      scrollX: scrollX2,
      screenshot: ssPath2,
    });

    console.log(`  Playing - Banner in DOM: ${bannerInDom2}`);
    console.log(`  Playing - Table height: ${table2 ? Math.round(table2.height) : 'N/A'}`);
    console.log(`  Playing - ScrollX: ${scrollX2}px`);

    await page.close();
  }

  await browser.close();

  // Summary
  console.log('\n=== PROD SUMMARY ===');
  for (const r of results) {
    if (r.phase === 'roundEnd') {
      console.log(`${r.viewport} roundEnd: bannerInDom=${r.bannerInDom} computed=${JSON.stringify(r.bannerComputedStyle)} visible=${!!r.banner} tableH=${r.table ? Math.round(r.table.height) : 'N/A'} scrollX=${r.scrollX}`);
    } else {
      console.log(`${r.viewport} playing: bannerInDom=${r.bannerInDom} tableH=${r.table ? Math.round(r.table.height) : 'N/A'} scrollX=${r.scrollX}`);
    }
  }

  fs.writeFileSync(path.join(ARTIFACTS_DIR, 'prod-banner-test-results.json'), JSON.stringify(results, null, 2));
}

run().catch(console.error);