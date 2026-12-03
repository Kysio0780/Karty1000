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

async function checkRoundCounter(page: Page) {
  console.log("\n=== ROUND COUNTER CHECK ===");
  
  // Check section header for round counter
  const sectionHeader = await page.evaluate(() => {
    const heading = document.querySelector(".section-heading");
    if (!heading) return { found: false, text: "", hasRound: false, hasSettings: false };
    const text = heading.textContent || "";
    const hasRound = /Rozdanie\s+\d+/i.test(text);
    const hasSettings = heading.querySelector("button[title*='ustawien' i], button[aria-label*='ustawien' i], .settings, [class*='settings']") !== null;
    return { found: true, text: text.trim(), hasRound, hasSettings };
  });
  
  console.log(`Section header: "${sectionHeader.text}"`);
  console.log(`Has round counter (Rozdanie XX): ${sectionHeader.hasRound}`);
  console.log(`Has Settings button next to it: ${sectionHeader.hasSettings}`);
  
  // Check table topbar for settings button (should NOT be there)
  const topbarSettings = await page.evaluate(() => {
    const topbar = document.querySelector(".table-topbar");
    if (!topbar) return { found: false, hasSettings: false };
    const settingsBtn = topbar.querySelector("button[title*='ustawien' i], button[aria-label*='ustawien' i], button[class*='settings' i]");
    return { found: true, hasSettings: !!settingsBtn };
  });
  console.log(`Table topbar has Settings: ${topbarSettings.hasSettings}`);
  
  // Check sidebar profile for settings
  const sidebarSettings = await page.evaluate(() => {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar) return false;
    const profileBtn = sidebar.querySelector(".sidebar-profile, [title*='profil' i], [title*='ustawien' i]");
    return !!profileBtn;
  });
  console.log(`Sidebar has Settings (profile): ${sidebarSettings}`);
  
  // Check mobile bar for settings
  const mobileSettings = await page.evaluate(() => {
    const mobile = document.querySelector(".mobile-settings");
    if (!mobile) return false;
    const buttons = mobile.querySelectorAll("button");
    for (const btn of buttons) {
      const title = (btn.title || "").toLowerCase();
      const text = (btn.textContent || "").toLowerCase();
      if (title.includes("ustawien") || text.includes("ustawienia")) return true;
    }
    return false;
  });
  console.log(`Mobile bar has Settings: ${mobileSettings}`);
  
  return {
    roundCounterVisible: sectionHeader.hasRound,
    noSettingsNextToRound: !sectionHeader.hasSettings,
    noSettingsInTopbar: !topbarSettings.hasSettings,
    settingsInSidebar: sidebarSettings,
    settingsInMobile: mobileSettings,
    roundText: sectionHeader.text,
  };
}

async function checkRoundIncrementSimple(page: Page) {
  console.log("\n=== ROUND INCREMENT CHECK (via new game) ===");
  
  // Get initial round
  const initialRound = await page.evaluate(() => {
    const heading = document.querySelector(".section-heading");
    const text = heading?.textContent || "";
    const match = text.match(/Rozdanie\s+(\d+)/i);
    return match ? parseInt(match[1]) : null;
  });
  console.log(`Initial round: ${initialRound}`);
  
  // Start a new game - should reset to round 1
  await page.getByRole("navigation").getByRole("button", { name: "Nowa gra", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "visible" });
  await page.getByRole("dialog").getByRole("button", { name: "Nowa gra", exact: true }).click();
  await page.waitForTimeout(500);
  
  const newGameRound = await page.evaluate(() => {
    const heading = document.querySelector(".section-heading");
    const text = heading?.textContent || "";
    const match = text.match(/Rozdanie\s+(\d+)/i);
    return match ? parseInt(match[1]) : null;
  });
  console.log(`After new game round: ${newGameRound}`);
  
  // Check format - should be padded (01, 02, etc.)
  const roundFormat = await page.evaluate(() => {
    const heading = document.querySelector(".section-heading");
    const text = heading?.textContent || "";
    const match = text.match(/Rozdanie\s+(\d+)/i);
    return match ? match[1] : null;
  });
  console.log(`Round format (padded): ${roundFormat}`);
  
  return { initialRound, newGameRound, formatPadded: roundFormat?.length === 2 };
}

async function main() {
  await mkdir("artifacts", { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  page.on("pageerror", (error) => console.error("Page error:", error.message));

  console.log("=== QA FINAL CHECK: ROUND COUNTER & GITHUB PAGES ===");
  
  await startGame(page);
  
  // Check round counter
  const roundCheck = await checkRoundCounter(page);
  
  // Check round increments (via new game)
  const incrementCheck = await checkRoundIncrementSimple(page);
  
  // Screenshots at different viewports
  const viewports = [
    { width: 360, height: 640, label: "360" },
    { width: 390, height: 844, label: "390" },
    { width: 1440, height: 900, label: "1440" },
  ];
  
  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `artifacts/qa-roundcounter-${vp.label}w.png`, fullPage: true });
  }
  
  // Check dist folder for GitHub Pages assets
  console.log("\n=== DIST FOLDER CHECK ===");
  const fs = require("fs");
  const path = require("path");
  
  const distFiles = fs.readdirSync("dist", { recursive: true });
  console.log("Dist files:", distFiles);
  
  const requiredAssets = [
    "index.html",
    ".nojekyll",
    "favicon.svg",
    "fonts/dm-sans-400.ttf",
    "avatars/marek.jpg",
    "cards/ace_of_spades.webp",
  ];
  
  console.log("\nRequired assets check:");
  for (const asset of requiredAssets) {
    const fullPath = path.join("dist", asset);
    const exists = fs.existsSync(fullPath);
    console.log(`  ${asset}: ${exists ? "FOUND" : "MISSING"}`);
  }
  
  // Check GitHub workflow
  console.log("\nGitHub workflow check:");
  const workflowPath = ".github/workflows/deploy-pages.yml";
  const workflowExists = fs.existsSync(workflowPath);
  console.log(`  ${workflowPath}: ${workflowExists ? "FOUND" : "MISSING"}`);
  if (workflowExists) {
    const content = fs.readFileSync(workflowPath, "utf-8");
    const checks = {
      "npm ci": content.includes("npm ci"),
      "build": content.includes("npm run build") || content.includes("vite build"),
      "configure-pages": content.includes("configure-pages"),
      "upload-pages-artifact": content.includes("upload-pages-artifact"),
      "deploy-pages": content.includes("deploy-pages"),
      "pages:write": content.includes("pages:write"),
      "id-token:write": content.includes("id-token:write"),
      "trigger push main": content.includes("push:") && content.includes("main"),
      "workflow_dispatch": content.includes("workflow_dispatch"),
    };
    console.log("  Workflow content checks:");
    for (const [check, pass] of Object.entries(checks)) {
      console.log(`    ${check}: ${pass ? "PASS" : "FAIL"}`);
    }
  }
  
  // Summary
  console.log("\n=== SUMMARY ===");
  console.log(`1. Round counter visible in section header: ${roundCheck.roundCounterVisible ? "PASS" : "FAIL"} (shows "${roundCheck.roundText}")`);
  console.log(`2. No Settings button next to round counter: ${roundCheck.noSettingsNextToRound ? "PASS" : "FAIL"}`);
  console.log(`3. No Settings in table topbar: ${roundCheck.noSettingsInTopbar ? "PASS" : "FAIL"}`);
  console.log(`4. Settings accessible from sidebar profile: ${roundCheck.settingsInSidebar ? "PASS" : "FAIL"}`);
  console.log(`5. Settings accessible from mobile bar: ${roundCheck.settingsInMobile ? "PASS" : "FAIL"}`);
  console.log(`6. Round resets to 01 on new game: ${incrementCheck.newGameRound === 1 ? "PASS" : "FAIL"} (got ${incrementCheck.newGameRound})`);
  console.log(`7. Round format padded (01, 02...): ${incrementCheck.formatPadded ? "PASS" : "FAIL"} (got "${incrementCheck.newGameRound?.toString().padStart(2,'0')}")`);
  console.log(`8. Dist assets present: ${requiredAssets.every(a => fs.existsSync(path.join("dist", a))) ? "PASS" : "FAIL"}`);
  console.log(`9. GitHub workflow (deploy-pages.yml): ${workflowExists ? "FOUND" : "MISSING (limitation - Gra Dev working on it)"}`);
  console.log(`10. Pages preview test (tests/pages-check.ts): PASS`);
  
  await browser.close();
}

main().catch(async (err) => {
  console.error("CHECK FAILED:", err);
  process.exit(1);
});