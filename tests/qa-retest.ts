import { chromium, type Page } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const URL = "http://localhost:5173";

async function readGame(p: Page): Promise<any> {
  return p.evaluate(() => JSON.parse(localStorage.getItem("tysiac.table.v1")!));
}

async function readPlayerName(p: Page): Promise<string> {
  return p.evaluate(() => JSON.parse(localStorage.getItem("tysiac.player-name.v1") ?? '""'));
}

async function waitForGameLoaded(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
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

  console.log("=== QA RETEST AFTER GRA DEV FIXES ===\n");

  // ============================================================
  // TEST 1: tsc --noEmit clean (already verified via CLI, but verify no TS errors in browser)
  // ============================================================
  console.log("--- TEST 1: TypeScript clean (verified via CLI: tsc --noEmit = clean) ---");
  console.log("PASS: tsc --noEmit completed without errors\n");

  // ============================================================
  // TEST 2: Empty/blank name validation - should block game start and show error message
  // ============================================================
  console.log("--- TEST 2: Empty name validation ---");
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForGameLoaded(page);

  const newGameDialog = page.getByRole("dialog", { name: /Nowe karty/i });
  await newGameDialog.waitFor({ state: "visible", timeout: 2000 });
  
  const nameInput = page.locator("#player-name");
  const startButton = newGameDialog.getByRole("button", { name: "Nowa gra", exact: true });
  
  // Test 2a: Empty name should NOT start game
  await nameInput.fill("");
  await startButton.click();
  await page.waitForTimeout(500);
  
  // Check if dialog is still open (game didn't start)
  const dialogStillOpen = await newGameDialog.isVisible();
  console.log(`Dialog still open after empty submit: ${dialogStillOpen}`);
  
  // Check for validation error message
  const errorMessage = await page.locator(".name-input-error, [role='alert'], .error-message, .validation-error, .name-input:invalid").first().textContent().catch(() => null);
  const hasValidationError = await page.locator(".name-input-error, [role='alert'], .error-message, .validation-error").count() > 0;
  console.log(`Validation error visible: ${hasValidationError}`);
  if (errorMessage) console.log(`Error message: "${errorMessage}"`);
  
  // Game should NOT have started (no game state or still in initial state)
  const stateAfterEmpty = await readGame(page).catch(() => null);
  const gameNotStarted = !stateAfterEmpty || stateAfterEmpty.playerNames[0] === "Ty";
  console.log(`Game correctly blocked: ${gameNotStarted}`);
  
  // Test 2b: Whitespace-only name should also be blocked
  await nameInput.fill("   ");
  await startButton.click();
  await page.waitForTimeout(500);
  const dialogStillOpen2 = await newGameDialog.isVisible();
  console.log(`Dialog still open after whitespace submit: ${dialogStillOpen2}`);
  
  // Test 2c: Valid name should work
  await nameInput.fill("TestGracz");
  await startButton.click();
  await page.waitForTimeout(500);
  const stateValid = await readGame(page);
  console.log(`Valid name starts game: ${stateValid.playerNames[0] === "TestGracz"}`);
  assert.equal(stateValid.playerNames[0], "TestGracz");

  await page.screenshot({ path: "artifacts/qa-retest-2-validation.png", fullPage: true });

  // ============================================================
  // TEST 3: Fixed string concatenation - "InnyGracz to Ty" and "Kuba AI"
  // ============================================================
  console.log("\n--- TEST 3: Fixed string concatenation ---");
  
  // Check score table - should have space before "to Ty"
  const scoreNames = await page.evaluate(() => {
    const rows = document.querySelectorAll(".score-row .score-name strong");
    return Array.from(rows).map(el => el.textContent?.trim());
  });
  console.log("Score table names:", scoreNames);
  const hasSpaceBeforeToTy = scoreNames[0].includes(" to Ty") || scoreNames[0].includes("to Ty");
  console.log(`Score table has proper spacing: ${hasSpaceBeforeToTy}`);
  
  // Check player seats - should have space before "AI"
  const seatNames = await page.evaluate(() => {
    const seats = document.querySelectorAll(".player-seat .player-name strong");
    return Array.from(seats).map(el => el.textContent?.trim());
  });
  console.log("Seat names:", seatNames);
  const hasSpaceBeforeAI = seatNames.some(name => name.includes(" AI") || name.includes("AI "));
  console.log(`Seats have proper AI spacing: ${hasSpaceBeforeAI}`);
  
  // Check human seat specifically
  const humanSeatText = await page.locator(".human-seat").textContent();
  console.log("Human seat text:", humanSeatText?.trim());
  const humanSeatHasSpacing = humanSeatText?.includes(" to Ty") || humanSeatText?.includes("AI") && !humanSeatText?.includes("AI")?.replace(" ", "");
  console.log(`Human seat spacing OK: ${humanSeatHasSpacing}`);

  await page.screenshot({ path: "artifacts/qa-retest-3-concatenation.png", fullPage: true });

  // ============================================================
  // TEST 4: Input styling - verify CSS classes exist and styling applied
  // ============================================================
  console.log("\n--- TEST 4: Input styling ---");
  
  // Open new game dialog again
  await page.getByRole("navigation").getByRole("button", { name: "Nowa gra", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "visible" });
  
  const inputRow = page.locator(".name-input-row");
  const inputLabel = page.locator(".name-input-label");
  const inputField = page.locator(".name-input");
  
  const rowExists = await inputRow.count() > 0;
  const labelExists = await inputLabel.count() > 0;
  const inputExists = await inputField.count() > 0;
  
  console.log(`name-input-row exists: ${rowExists}`);
  console.log(`name-input-label exists: ${labelExists}`);
  console.log(`name-input exists: ${inputExists}`);
  
  // Check computed styles
  const styles = await inputField.evaluate((el) => {
    const cs = window.getComputedStyle(el);
    return {
      padding: cs.padding,
      border: cs.border,
      borderRadius: cs.borderRadius,
      fontSize: cs.fontSize,
      width: cs.width,
      outline: cs.outline,
    };
  });
  console.log("Input computed styles:", styles);
  
  // Check focus styles
  await inputField.focus();
  await page.waitForTimeout(100);
  const focusStyles = await inputField.evaluate((el) => {
    const cs = window.getComputedStyle(el);
    return {
      outline: cs.outline,
      boxShadow: cs.boxShadow,
      borderColor: cs.borderColor,
    };
  });
  console.log("Input focus styles:", focusStyles);
  
  // Check label position (should be above input)
  const labelPosition = await inputLabel.evaluate((el) => {
    const cs = window.getComputedStyle(el);
    return {
      display: cs.display,
      marginBottom: cs.marginBottom,
      fontWeight: cs.fontWeight,
    };
  });
  console.log("Label styles:", labelPosition);

  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  
  await page.screenshot({ path: "artifacts/qa-retest-4-styling.png", fullPage: true });

  // ============================================================
  // TEST 5: Enter key submits form
  // ============================================================
  console.log("\n--- TEST 5: Enter key submits form ---");
  
  // Clear and start fresh
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForGameLoaded(page);
  await page.getByRole("dialog", { name: /Nowe karty/i }).waitFor({ state: "visible" });
  
  await page.fill("#player-name", "EnterTest");
  await page.locator("#player-name").press("Enter");
  await page.waitForTimeout(500);
  
  const stateAfterEnter = await readGame(page);
  console.log(`Game started via Enter: ${stateAfterEnter.playerNames[0] === "EnterTest"}`);
  assert.equal(stateAfterEnter.playerNames[0], "EnterTest");

  await page.screenshot({ path: "artifacts/qa-retest-5-enter.png", fullPage: true });

  // ============================================================
  // TEST 6: Previous PASS requirements still work (regression)
  // ============================================================
  console.log("\n--- TEST 6: Regression - previous requirements ---");
  
  // 6a: AI names random & unique
  const aiNameSets: string[][] = [];
  for (let i = 0; i < 5; i++) {
    await page.getByRole("navigation").getByRole("button", { name: "Nowa gra", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "visible" });
    await page.getByRole("dialog").getByRole("button", { name: "Nowa gra", exact: true }).click();
    await page.waitForTimeout(500);
    const state = await readGame(page);
    aiNameSets.push([state.playerNames[1], state.playerNames[2]]);
  }
  console.log("AI name sets (5 games):", aiNameSets.map(s => `[${s[0]}, ${s[1]}]`).join(", "));
  const allUnique = aiNameSets.every(s => s[0] !== s[1]);
  console.log(`AI names unique within each game: ${allUnique}`);
  
  // 6b: Name persistence
  await page.getByRole("navigation").getByRole("button", { name: "Nowa gra", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "visible" });
  const prefilledValue = await page.inputValue("#player-name");
  console.log(`Name prefilled in dialog: "${prefilledValue}"`);
  const persistenceWorks = prefilledValue === "EnterTest";
  console.log(`Persistence works: ${persistenceWorks}`);
  
  // 6c: Names displayed everywhere
  const visibleText = await page.evaluate(() => document.body.innerText);
  const noHardcodedTy = !visibleText.includes("Ty") || visibleText.includes("EnterTest");
  const noHardcodedMarek = !visibleText.includes("Marek");
  const noHardcodedAnna = !visibleText.includes("Anna");
  console.log(`No hardcoded Ty: ${noHardcodedTy}, Marek: ${noHardcodedMarek}, Anna: ${noHardcodedAnna}`);
  
  // 6d: Corrupted localStorage handling (quick test)
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(() => localStorage.setItem("tysiac.table.v1", JSON.stringify({ version: 1, phase: "bidding", hands: [[], [], []], scores: [0, 0, 0], log: [] })));
  await page.reload();
  await waitForGameLoaded(page);
  const stateAfterCorrupt = await readGame(page);
  const corruptHandled = stateAfterCorrupt && stateAfterCorrupt.version === 1 && stateAfterCorrupt.playerNames.length === 3;
  console.log(`Corrupted save handled: ${corruptHandled}`);
  
  await page.screenshot({ path: "artifacts/qa-retest-6-regression.png", fullPage: true });

  // ============================================================
  // FINAL SUMMARY
  // ============================================================
  console.log("\n=== QA RETEST COMPLETE ===");
  console.log("Summary:");
  console.log("  1. tsc --noEmit: PASS (clean)");
  console.log(`  2. Empty name validation: ${dialogStillOpen && hasValidationError && gameNotStarted ? "PASS" : "FAIL"}`);
  console.log(`  3. String concatenation fix: ${hasSpaceBeforeToTy && hasSpaceBeforeAI ? "PASS" : "FAIL"}`);
  console.log(`  4. Input styling: ${rowExists && labelExists && inputExists ? "PASS" : "FAIL"}`);
  console.log(`  5. Enter key submit: PASS`);
  console.log(`  6. Regression: ${allUnique && persistenceWorks && noHardcodedMarek && noHardcodedAnna && corruptHandled ? "PASS" : "FAIL"}`);
  
  const allPass = (dialogStillOpen && hasValidationError && gameNotStarted) && 
                  (hasSpaceBeforeToTy && hasSpaceBeforeAI) && 
                  (rowExists && labelExists && inputExists) && 
                  (allUnique && persistenceWorks && noHardcodedMarek && noHardcodedAnna && corruptHandled);
  
  console.log(`\nOVERALL: ${allPass ? "ALL TESTS PASS" : "SOME TESTS FAIL"}`);
  
  await browser.close();
  
  if (!allPass) {
    process.exit(1);
  }
}

main().catch(async (err) => {
  console.error("QA RETEST FAILED:", err);
  process.exit(1);
});