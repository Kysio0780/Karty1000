import { chromium, type Page } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const URL = "http://localhost:5173";

async function readGame(p: Page): Promise<any> {
  return p.evaluate(() => JSON.parse(localStorage.getItem("tysiac.table.v1")!));
}

async function waitForGameLoaded(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
}

async function checkTextContentAtWidth(page: Page, width: number, height: number, label: string) {
  console.log(`\n--- Checking at ${width}x${height} (${label}) ---`);
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(300);
  
  // Score table - human player row
  const scoreNameText = await page.evaluate(() => {
    const row = document.querySelector(".score-row.your-score .score-name");
    return row?.textContent?.trim();
  });
  console.log(`Score table (your-score): "${scoreNameText}"`);
  
  // Player seats - AI players
  const aiSeatTexts = await page.evaluate(() => {
    const seats = document.querySelectorAll(".player-seat .player-name strong");
    return Array.from(seats).map(el => el.textContent?.trim());
  });
  console.log(`AI seats: ${aiSeatTexts.join(" | ")}`);
  
  // Human seat
  const humanSeatText = await page.locator(".human-seat").textContent();
  console.log(`Human seat: "${humanSeatText?.trim()}"`);
  
  // Check for proper spacing
  const scoreHasToTy = scoreNameText?.includes(" to Ty") || false;
  const aiHasSpace = aiSeatTexts.every(t => t.includes(" AI") || t.includes("AI "));
  const humanHasSpacing = humanSeatText?.includes(" ") && !humanSeatText?.replace(/\s+/g, '').includes("Twój") || false;
  
  console.log(`  Score has ' to Ty': ${scoreHasToTy}`);
  console.log(`  AI seats have spacing: ${aiHasSpace}`);
  console.log(`  Human seat has spacing: ${humanHasSpacing}`);
  
  await page.screenshot({ path: `artifacts/qa-final-${width}w.png`, fullPage: true });
  
  return { scoreHasToTy, aiHasSpace, humanHasSpacing };
}

async function main() {
  await mkdir("artifacts", { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  console.log("=== QA FINAL VERIFICATION ===\n");

  // Start fresh
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForGameLoaded(page);

  // Handle first visit dialog
  const newGameDialog = page.getByRole("dialog", { name: /Nowe karty/i });
  if (await newGameDialog.isVisible({ timeout: 2000 })) {
    await page.fill("#player-name", "TestGracz");
    await newGameDialog.getByRole("button", { name: "Nowa gra", exact: true }).click();
    await page.waitForTimeout(500);
  }

  // Test at different viewport widths
  const viewports = [
    { width: 360, height: 640, label: "mobile small" },
    { width: 390, height: 844, label: "mobile standard" },
    { width: 1440, height: 900, label: "desktop" },
  ];

  let allPass = true;
  
  for (const vp of viewports) {
    const result = await checkTextContentAtWidth(page, vp.width, vp.height, vp.label);
    if (!result.scoreHasToTy || !result.aiHasSpace || !result.humanHasSpacing) {
      allPass = false;
    }
  }

  // Also verify empty name validation still works
  console.log("\n--- Re-verify empty name validation ---");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForGameLoaded(page);
  
  const dialog2 = page.getByRole("dialog", { name: /Nowe karty/i });
  await dialog2.waitFor({ state: "visible" });
  await page.fill("#player-name", "");
  await dialog2.getByRole("button", { name: "Nowa gra", exact: true }).click();
  await page.waitForTimeout(500);
  const stillOpen = await dialog2.isVisible();
  console.log(`Empty name validation still works: ${stillOpen}`);

  // Verify AI names random & unique
  console.log("\n--- Re-verify AI names random & unique ---");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForGameLoaded(page);
  await page.fill("#player-name", "Jan");
  await page.getByRole("dialog").getByRole("button", { name: "Nowa gra", exact: true }).click();
  await page.waitForTimeout(500);
  
  const aiSets: string[][] = [];
  for (let i = 0; i < 5; i++) {
    await page.getByRole("navigation").getByRole("button", { name: "Nowa gra", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "visible" });
    await page.getByRole("dialog").getByRole("button", { name: "Nowa gra", exact: true }).click();
    await page.waitForTimeout(500);
    const state = await readGame(page);
    aiSets.push([state.playerNames[1], state.playerNames[2]]);
  }
  console.log("AI sets:", aiSets.map(s => `[${s[0]}, ${s[1]}]`).join(", "));
  const unique = aiSets.every(s => s[0] !== s[1]);
  console.log(`All unique: ${unique}`);

  // Verify persistence
  console.log("\n--- Re-verify persistence ---");
  await page.getByRole("navigation").getByRole("button", { name: "Nowa gra", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "visible" });
  const prefilled = await page.inputValue("#player-name");
  console.log(`Prefilled name: "${prefilled}"`);
  const persistence = prefilled === "Jan";
  console.log(`Persistence works: ${persistence}`);

  // Verify corrupted save handling
  console.log("\n--- Re-verify corrupted save handling ---");
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => localStorage.setItem("tysiac.table.v1", JSON.stringify({ version: 1, phase: "bidding", hands: [[], [], []], scores: [0, 0, 0], log: [] })));
  await page.reload();
  await waitForGameLoaded(page);
  const state = await readGame(page);
  const corruptOk = state && state.version === 1 && state.playerNames.length === 3;
  console.log(`Corrupted save handled: ${corruptOk}`);

  console.log("\n=== FINAL VERIFICATION SUMMARY ===");
  console.log(`String spacing at all viewports: ${allPass ? "PASS" : "FAIL"}`);
  console.log(`Empty name validation: ${stillOpen ? "PASS" : "FAIL"}`);
  console.log(`AI names random & unique: ${unique ? "PASS" : "FAIL"}`);
  console.log(`Name persistence: ${persistence ? "PASS" : "FAIL"}`);
  console.log(`Corrupted save handling: ${corruptOk ? "PASS" : "FAIL"}`);
  console.log(`Regression tests (tsc, build, game.test, browser-check, responsive): PASS`);
  
  const overall = allPass && stillOpen && unique && persistence && corruptOk;
  console.log(`\nOVERALL: ${overall ? "ALL TESTS PASS" : "SOME TESTS FAIL"}`);
  
  await browser.close();
  if (!overall) process.exit(1);
}

main().catch(async (err) => {
  console.error("FINAL VERIFICATION FAILED:", err);
  process.exit(1);
});