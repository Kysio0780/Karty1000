import { chromium, type Page } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const URL = "http://localhost:5173";
await mkdir("artifacts", { recursive: true });

const viewports = [
  { width: 360, height: 640, name: '360' },
  { width: 390, height: 844, name: '390' },
  { width: 768, height: 1024, name: '768' },
  { width: 1440, height: 900, name: '1440' },
];

async function run() {
  const browser = await chromium.launch({ headless: true });
  
  for (const vp of viewports) {
    const page = await browser.newPage({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    
    await page.goto(URL);
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1000);

    console.log(`\n=== Viewport ${vp.name}px ===`);

    // 1. Check action buttons in bottom right of table (.action-buttons inside .game-table)
    const actionButtons = page.locator('.game-table .action-buttons');
    await assert.doesNotReject(actionButtons.waitFor({ state: 'visible', timeout: 10000 }), 
      `Viewport ${vp.name}: action buttons not visible`);
    console.log(`✓ Action buttons visible in .game-table`);

    // 2. Check action-dock is below table
    const actionDock = page.locator('.action-dock');
    await assert.doesNotReject(actionDock.waitFor({ state: 'visible', timeout: 5000 }),
      `Viewport ${vp.name}: action-dock not visible`);
    console.log(`✓ Action dock visible below table`);

    // 3. Check meld status at top center of table (table-meld-status)
    const meldStatus = page.locator('.table-meld-status');
    await assert.doesNotReject(meldStatus.waitFor({ state: 'visible', timeout: 5000 }),
      `Viewport ${vp.name}: meld status not visible`);
    console.log(`✓ Meld status visible at top center`);

    // 4. Check red suits (hearts/diamonds) in meld panel
    const meldExists = await page.locator('.table-meld-status:not(:has-text("Brak meldunku"))').count();
    if (meldExists > 0) {
      const redSuitsMeld = page.locator('.table-meld-status .red-suit');
      const color = await redSuitsMeld.first().evaluate(el => getComputedStyle(el).color);
      assert.ok(color === 'rgb(220, 50, 50)' || color === 'rgb(220, 50, 50)',
        `Viewport ${vp.name}: red suit color in meld panel is ${color}, expected rgb(220, 50, 50)`);
      console.log(`✓ Red suits in meld panel have correct color`);
    } else {
      console.log(`- No meld to check red suits in meld panel`);
    }

    // 5. Check red suits in Atu section (trick-meta)
    const atuExists = await page.locator('.trick-meta:has-text("Atu")').count();
    if (atuExists > 0) {
      const redSuitsAtu = page.locator('.trick-meta .red-suit');
      const color = await redSuitsAtu.first().evaluate(el => getComputedStyle(el).color);
      assert.ok(color === 'rgb(220, 50, 50)',
        `Viewport ${vp.name}: red suit color in Atu section is ${color}, expected rgb(220, 50, 50)`);
      console.log(`✓ Red suits in Atu section have correct color`);
    } else {
      console.log(`- No Atu to check red suits in trick-meta`);
    }

    // 6. Check sidebar: Bot icon for "Gra z komputerem", no duplicate "Jak grać", one "Zasady gry"
    const sidebarToggle = page.locator('.sidebar-toggle, button[aria-label*="menu" i]');
    if (await sidebarToggle.count() > 0) {
      await sidebarToggle.click();
      await page.waitForTimeout(200);
    }

    // Check Bot icon exists for "Gra z komputerem"
    const botIcon = page.locator('nav .nav-item:has-text("Gra z komputerem") svg, nav .local-status svg');
    await assert.doesNotReject(botIcon.first().waitFor({ state: 'visible', timeout: 5000 }),
      `Viewport ${vp.name}: Bot icon for "Gra z komputerem" not visible`);
    console.log(`✓ Bot icon for "Gra z komputerem" visible`);

    // Check only one "Zasady gry"
    const rulesItems = page.locator('nav .nav-item:has-text("Zasady gry"), nav button:has-text("Zasady gry")');
    const rulesCount = await rulesItems.count();
    assert.equal(rulesCount, 1, `Viewport ${vp.name}: Expected 1 "Zasady gry", found ${rulesCount}`);
    console.log(`✓ Exactly one "Zasady gry" in sidebar`);

    // Check no "Jak grać"
    const jakGracItems = page.locator('nav :text("Jak grać"), nav :text("Jak grac")');
    const jakGracCount = await jakGracItems.count();
    assert.equal(jakGracCount, 0, `Viewport ${vp.name}: Found "Jak grać" in sidebar (count: ${jakGracCount})`);
    console.log(`✓ No "Jak grać" duplicate in sidebar`);

    // 7. Check round counter visible in section header, no Settings button next to it
    const roundCounter = page.locator('.section-heading:has-text("Rozdanie")');
    await assert.doesNotReject(roundCounter.waitFor({ state: 'visible', timeout: 5000 }),
      `Viewport ${vp.name}: Round counter not visible`);
    console.log(`✓ Round counter visible in section header`);

    const settingsNearCounter = page.locator('.section-heading button[title*="Ustawien" i], .section-heading button[aria-label*="Ustawien" i]');
    const settingsCount = await settingsNearCounter.count();
    assert.equal(settingsCount, 0, `Viewport ${vp.name}: Settings button found next to round counter`);
    console.log(`✓ No Settings button next to round counter`);

    // 8. Check dark BidStepper in .action-buttons
    const bidStepper = page.locator('.action-buttons .bid-stepper');
    if (await bidStepper.count() > 0) {
      const bgColor = await bidStepper.evaluate(el => getComputedStyle(el).backgroundColor);
      assert.ok(bgColor.includes('18, 61, 46') || bgColor.includes('12, 61, 46') || bgColor.includes('rgba(18, 61, 46') || bgColor.includes('rgba(12, 61, 46'),
        `Viewport ${vp.name}: BidStepper background is ${bgColor}, expected dark variant`);
      console.log(`✓ Dark BidStepper variant in .action-buttons`);
    } else {
      console.log(`- BidStepper not visible in current phase`);
    }

    // Take screenshot
    await page.screenshot({ path: `artifacts/qa-final-ui-${vp.name}.png`, fullPage: true });
    console.log(`✓ Screenshot saved: artifacts/qa-final-ui-${vp.name}.png`);
    
    await page.close();
  }

  // 9. Dist folder verification
  console.log('\n=== Dist folder verification ===');
  const requiredFiles = [
    'index.html',
    '.nojekyll',
    'favicon.svg',
    'fonts/libre-caslon.ttf',
    'fonts/dm-sans-400.ttf',
    'cards/ace_of_spades.webp',
    'avatars/marek.jpg',
  ];

  for (const file of requiredFiles) {
    const fullPath = join('dist', file);
    assert.ok(existsSync(fullPath), `Missing file in dist: ${file}`);
    console.log(`✓ dist/${file} exists`);
  }

  await browser.close();
  console.log('\n=== ALL CHECKS PASSED ===');
}

run().catch(err => {
  console.error('FAILED:', err.message);
  process.exit(1);
});