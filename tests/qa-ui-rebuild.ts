import { chromium, type Page } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const URL = "http://localhost:5173";

async function waitForGameLoaded(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

async function startGame(page: Page, playerName = "Tester") {
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForGameLoaded(page);
  
  const dialog = page.getByRole("dialog", { name: /Nowe karty/i });
  if (await dialog.isVisible({ timeout: 2000 })) {
    await page.fill("#player-name", playerName);
    await dialog.getByRole("button", { name: "Nowa gra", exact: true }).click();
    await page.waitForTimeout(500);
  }
}

async function checkViewport(page: Page, width: number, height: number, label: string) {
  console.log(`\n=== ${label} (${width}x${height}) ===`);
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(300);
  
  const results: Record<string, boolean> = {};
  
  // 1. Action buttons in bottom right of table (.action-buttons inside .game-table)
  const actionButtonsInTable = await page.evaluate(() => {
    const table = document.querySelector(".game-table");
    const buttons = table?.querySelector(".action-buttons");
    return !!buttons;
  });
  results.actionButtonsInTable = actionButtonsInTable;
  console.log(`1. Action buttons in .game-table: ${actionButtonsInTable ? "PASS" : "FAIL"}`);
  
  // 2. Action dock UNDER the table (not inside game-table)
  const actionDockPosition = await page.evaluate(() => {
    const table = document.querySelector(".game-table");
    const dock = document.querySelector(".action-dock");
    if (!table || !dock) return "missing";
    const tableRect = table.getBoundingClientRect();
    const dockRect = dock.getBoundingClientRect();
    return dockRect.top > tableRect.bottom ? "under" : "inside";
  });
  results.actionDockUnder = actionDockPosition === "under";
  console.log(`2. Action dock under table: ${actionDockPosition === "under" ? "PASS" : "FAIL"} (${actionDockPosition})`);
  
  // 3. Meld info at top center of table (suit icon, color name, points)
  const meldInfo = await page.evaluate(() => {
    const table = document.querySelector(".game-table");
    if (!table) return null;
    // Look for meld indicator in table center area
    const meldEl = table.querySelector(".table-center .meld-info, .meld-indicator, [class*='meld']");
    if (meldEl) return meldEl.textContent?.trim();
    // Check for suit icon + color name + points in table center
    const center = table.querySelector(".table-center");
    if (center) return center.textContent?.trim().slice(0, 200);
    return null;
  });
  console.log(`3. Meld info at table center: ${meldInfo ? "FOUND: " + meldInfo.slice(0, 100) : "NOT FOUND"}`);
  results.meldInfo = !!meldInfo;
  
  // 4. "Gra z komputerem" and "Zasady gry" in sidebar
  const sidebarItems = await page.evaluate(() => {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar) return {};
    const text = sidebar.textContent || "";
    return {
      hasGraZKomputerem: text.includes("Gra z komputerem"),
      hasZasadyGry: text.includes("Zasady gry") || text.includes("Jak grać"),
    };
  });
  results.sidebarItems = sidebarItems.hasGraZKomputerem && sidebarItems.hasZasadyGry;
  console.log(`4. Sidebar items: ${JSON.stringify(sidebarItems)}`);
  
  // 5. Duplicate "Zasady gry" button REMOVED from table topbar
  const topbarRulesButton = await page.evaluate(() => {
    const topbar = document.querySelector(".table-topbar");
    if (!topbar) return false;
    const buttons = topbar.querySelectorAll("button");
    for (const btn of buttons) {
      if (btn.textContent?.includes("Zasady") || btn.querySelector("circle-help, [class*='help']")) {
        return true;
      }
    }
    return false;
  });
  results.noDuplicateRules = !topbarRulesButton;
  console.log(`5. No duplicate Zasady in topbar: ${!topbarRulesButton ? "PASS" : "FAIL"}`);
  
  // 6. Settings button removed next to round counter, but round counter visible in section header
  const roundCounter = await page.evaluate(() => {
    const heading = document.querySelector(".section-heading");
    if (!heading) return { visible: false, text: "", hasRound: false };
    const text = heading.textContent || "";
    const hasRound = text.includes("Rozdanie") || text.match(/roz.*\d+/i);
    return { visible: true, text: text.trim(), hasRound };
  });
  console.log(`6. Section header: ${roundCounter.visible ? "FOUND" : "MISSING"} - "${roundCounter.text}" (has round: ${roundCounter.hasRound})`);
  results.roundCounterVisible = roundCounter.hasRound;
  
  // 7. Settings accessible from sidebar profile
  const sidebarSettings = await page.evaluate(() => {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar) return false;
    const profileBtn = sidebar.querySelector(".sidebar-profile, [title*='profil' i], [title*='ustawien' i]");
    return !!profileBtn;
  });
  console.log(`7. Settings in sidebar profile: ${sidebarSettings ? "PASS" : "FAIL"}`);
  results.sidebarSettings = sidebarSettings;
  
  // 8. Settings accessible from mobile bar
  const mobileSettings = await page.evaluate(() => {
    const mobile = document.querySelector(".mobile-settings");
    if (!mobile) return false;
    const buttons = mobile.querySelectorAll("button");
    for (const btn of buttons) {
      const title = (btn.title || "").toLowerCase();
      const text = (btn.textContent || "").toLowerCase();
      if (title.includes("ustawien") || text.includes("ustawienia")) {
        return true;
      }
    }
    return false;
  });
  console.log(`8. Settings in mobile bar: ${mobileSettings ? "PASS" : "FAIL"}`);
  results.mobileSettings = mobileSettings;
  
  // 9. Action buttons visible and clickable (not overlapping with hand/seat)
  const buttonsClickable = await page.evaluate(() => {
    const buttons = document.querySelectorAll(".action-buttons button:not([disabled])");
    return buttons.length > 0;
  });
  console.log(`9. Action buttons present: ${buttonsClickable ? "PASS" : "FAIL"}`);
  results.buttonsClickable = buttonsClickable;
  
  // Check for specific action buttons based on game phase
  const actionButtonsDetail = await page.evaluate(() => {
    const container = document.querySelector(".action-buttons");
    if (!container) return [];
    return Array.from(container.querySelectorAll("button")).map(btn => ({
      text: btn.textContent?.trim(),
      disabled: btn.disabled,
      visible: btn.offsetWidth > 0 && btn.offsetHeight > 0,
    }));
  });
  console.log(`   Action buttons: ${JSON.stringify(actionButtonsDetail)}`);
  
  // 10. No collisions - check that hand, seat, labels don't overlap
  const collisionCheck = await page.evaluate(() => {
    const elements = [
      { sel: ".human-hand", name: "hand" },
      { sel: ".human-seat", name: "seat" },
      { sel: ".table-bottom-left", name: "bottom-left" },
      { sel: ".table-bottom-right", name: "bottom-right" },
      { sel: ".action-dock", name: "action-dock" },
      { sel: ".game-table", name: "table" },
    ];
    const rects = elements.map(el => {
      const node = document.querySelector(el.sel);
      return node ? { name: el.name, rect: node.getBoundingClientRect() } : null;
    }).filter(Boolean);
    
    const collisions: string[] = [];
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!;
        const b = rects[j]!;
        // Check if they significantly overlap (more than just touching)
        const overlapX = Math.max(0, Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left));
        const overlapY = Math.max(0, Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top));
        if (overlapX > 10 && overlapY > 10) {
          collisions.push(`${a.name} overlaps ${b.name} (${overlapX.toFixed(0)}x${overlapY.toFixed(0)})`);
        }
      }
    }
    return collisions;
  });
  console.log(`10. Collisions: ${collisionCheck.length === 0 ? "NONE" : collisionCheck.join("; ")}`);
  results.noCollisions = collisionCheck.length === 0;
  
  // Screenshot
  await page.screenshot({ path: `artifacts/qa-ui-${width}w.png`, fullPage: true });
  
  return results;
}

async function main() {
  await mkdir("artifacts", { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  page.on("pageerror", (error) => console.error("Page error:", error.message));

  console.log("=== QA UI REBUILD VERIFICATION ===");
  
  await startGame(page);
  
  // Check at multiple viewports
  const viewports = [
    { width: 360, height: 640, label: "Mobile 360" },
    { width: 390, height: 844, label: "Mobile 390" },
    { width: 768, height: 1024, label: "Tablet 768" },
    { width: 1024, height: 768, label: "Tablet 1024" },
    { width: 1440, height: 900, label: "Desktop 1440" },
    { width: 1920, height: 1080, label: "Desktop 1920" },
  ];
  
  const allResults: Record<string, any> = {};
  
  for (const vp of viewports) {
    allResults[vp.label] = await checkViewport(page, vp.width, vp.height, vp.label);
  }
  
  // Additional checks at desktop
  console.log("\n=== ADDITIONAL DESKTOP CHECKS ===");
  
  // Check that we can actually play - click a button
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  
  // Check for specific buttons that should exist
  const hasPassButton = await page.getByRole("button", { name: "Pas", exact: true }).isVisible().catch(() => false);
  console.log(`Pas button visible: ${hasPassButton}`);
  
  const hasBidButton = await page.locator(".action-buttons button:has-text('Licytuj')").first().isVisible().catch(() => false);
  console.log(`Licytuj button visible: ${hasBidButton}`);
  
  // Check meld info more specifically during bidding
  const meldDetails = await page.evaluate(() => {
    const table = document.querySelector(".game-table");
    if (!table) return null;
    // Look for any meld-related elements
    const meldEls = table.querySelectorAll("[class*='meld'], [class*='Meld']");
    return Array.from(meldEls).map(el => ({
      class: el.className,
      text: el.textContent?.trim().slice(0, 100),
    }));
  });
  console.log(`Meld elements: ${JSON.stringify(meldDetails)}`);
  
  // Check sidebar nav items
  const navItems = await page.evaluate(() => {
    const nav = document.querySelector(".sidebar-nav");
    if (!nav) return [];
    return Array.from(nav.querySelectorAll("button")).map(btn => ({
      text: btn.textContent?.trim(),
      title: btn.title,
    }));
  });
  console.log(`Sidebar nav items: ${JSON.stringify(navItems)}`);
  
  // Check table topbar buttons
  const topbarButtons = await page.evaluate(() => {
    const topbar = document.querySelector(".table-topbar");
    if (!topbar) return [];
    return Array.from(topbar.querySelectorAll("button")).map(btn => ({
      text: btn.textContent?.trim(),
      title: btn.title,
      ariaLabel: btn.getAttribute("aria-label"),
    }));
  });
  console.log(`Table topbar buttons: ${JSON.stringify(topbarButtons)}`);
  
  // Summary
  console.log("\n=== SUMMARY ===");
  let totalPass = 0;
  let totalChecks = 0;
  
  for (const [label, results] of Object.entries(allResults)) {
    const passes = Object.values(results).filter(v => v === true).length;
    const checks = Object.values(results).length;
    totalPass += passes;
    totalChecks += checks;
    console.log(`${label}: ${passes}/${checks} PASS`);
  }
  
  console.log(`\nTOTAL: ${totalPass}/${totalChecks} checks passed`);
  
  await browser.close();
  
  if (totalPass < totalChecks) {
    process.exit(1);
  }
}

main().catch(async (err) => {
  console.error("VERIFICATION FAILED:", err);
  process.exit(1);
});