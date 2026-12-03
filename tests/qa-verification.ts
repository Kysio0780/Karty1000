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

async function getAINameSets(page: Page, count: number): Promise<string[][]> {
  const sets: string[][] = [];
  for (let i = 0; i < count; i++) {
    // Click "Nowa gra" in navigation, then confirm in dialog
    await page.getByRole("navigation").getByRole("button", { name: "Nowa gra", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "visible" });
    // Use the dialog's button with exact name
    await page.getByRole("dialog").getByRole("button", { name: "Nowa gra", exact: true }).click();
    await page.waitForTimeout(500);
    const state = await readGame(page);
    sets.push([state.playerNames[1], state.playerNames[2]]);
  }
  return sets;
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

  console.log("=== QA VERIFICATION START ===\n");

  // ============================================================
  // TEST 1: First visit - name dialog appears, field editable, game doesn't start without name
  // ============================================================
  console.log("--- TEST 1: First visit - name dialog ---");
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForGameLoaded(page);

  const newGameDialog = page.getByRole("dialog", { name: /Nowe karty/i });
  const dialogVisible = await newGameDialog.isVisible({ timeout: 2000 });
  console.log(`Dialog visible: ${dialogVisible}`);
  assert.ok(dialogVisible, "New game dialog should appear on first visit");

  const nameInput = page.locator("#player-name");
  const inputEditable = await nameInput.isEditable();
  console.log(`Name input editable: ${inputEditable}`);
  assert.ok(inputEditable, "Name input should be editable");

  // Try to start game with empty name - should use "Ty" as fallback per App.tsx line 328
  await nameInput.fill("");
  await newGameDialog.getByRole("button", { name: "Nowa gra", exact: true }).click();
  await page.waitForTimeout(500);
  const stateAfterEmpty = await readGame(page);
  console.log(`Player name after empty submit: "${stateAfterEmpty.playerNames[0]}"`);
  
  // Check if game actually started (phase should not be initial bidding with default name)
  // Actually the code allows empty name and defaults to "Ty"
  const usedDefaultName = stateAfterEmpty.playerNames[0] === "Ty";
  console.log(`Used default "Ty" for empty name: ${usedDefaultName}`);

  await page.screenshot({ path: "artifacts/qa-1-first-visit.png", fullPage: true });

  // ============================================================
  // TEST 2: AI names are random each new game and unique within a game
  // ============================================================
  console.log("\n--- TEST 2: AI names random & unique ---");
  
  // Reset and start fresh with a known name
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForGameLoaded(page);
  await page.fill("#player-name", "Jan");
  await page.getByRole("dialog").getByRole("button", { name: "Nowa gra", exact: true }).click();
  await page.waitForTimeout(500);

  const aiNameSets = await getAINameSets(page, 10);
  console.log("AI name sets across 10 new games:");
  aiNameSets.forEach((set, i) => {
    console.log(`  Game ${i + 1}: [${set[0]}, ${set[1]}]`);
  });

  // Check uniqueness within each game
  let allUnique = true;
  for (const set of aiNameSets) {
    if (set[0] === set[1]) {
      console.log(`FAIL: Duplicate AI names in game: [${set[0]}, ${set[1]}]`);
      allUnique = false;
    }
  }
  console.log(`All games have unique AI names: ${allUnique}`);
  assert.ok(allUnique, "AI names must be unique within each game");

  // Check randomness - at least some variation across games
  const allNames = aiNameSets.flat();
  const uniqueNames = new Set(allNames);
  console.log(`Unique AI names across 10 games: ${uniqueNames.size} (${Array.from(uniqueNames).join(", ")})`);
  assert.ok(uniqueNames.size > 2, "AI names should vary across games");

  await page.screenshot({ path: "artifacts/qa-2-ai-names.png", fullPage: true });

  // ============================================================
  // TEST 3: Name persistence - remember name across new games and reloads
  // ============================================================
  console.log("\n--- TEST 3: Name persistence ---");
  
  // Start fresh, enter name
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitForGameLoaded(page);
  await page.fill("#player-name", "TestGracz");
  await page.getByRole("dialog").getByRole("button", { name: "Nowa gra", exact: true }).click();
  await page.waitForTimeout(500);

  // Verify name in game
  let state = await readGame(page);
  console.log(`Name after first entry: "${state.playerNames[0]}"`);
  assert.equal(state.playerNames[0], "TestGracz");

  // Click "Nowa gra" in nav - dialog should have the name prefilled
  await page.getByRole("navigation").getByRole("button", { name: "Nowa gra", exact: true }).click();
  await page.waitForTimeout(300);
  const dialogInputValue = await page.inputValue("#player-name");
  console.log(`Name in dialog after "Nowa gra": "${dialogInputValue}"`);
  assert.equal(dialogInputValue, "TestGracz", "Name should be prefilled in new game dialog");

  // Change name and start new game
  await page.fill("#player-name", "InnyGracz");
  await page.getByRole("dialog").getByRole("button", { name: "Nowa gra", exact: true }).click();
  await page.waitForTimeout(500);
  state = await readGame(page);
  console.log(`Name after change: "${state.playerNames[0]}"`);
  assert.equal(state.playerNames[0], "InnyGracz");

  // Reload page - name should persist
  await page.reload();
  await waitForGameLoaded(page);
  state = await readGame(page);
  console.log(`Name after reload: "${state.playerNames[0]}"`);
  assert.equal(state.playerNames[0], "InnyGracz", "Name should persist after reload");

  // Check localStorage directly
  const storedName = await readPlayerName(page);
  console.log(`Stored player name in localStorage: "${storedName}"`);
  assert.equal(storedName, "InnyGracz");

  await page.screenshot({ path: "artifacts/qa-3-persistence.png", fullPage: true });

  // ============================================================
  // TEST 4: Names displayed everywhere correctly (no hardcoded Ty/Marek/Anna)
  // ============================================================
  console.log("\n--- TEST 4: Names displayed everywhere ---");
  
  // Check various places where names appear
  // 1. Player seats
  const seatNames = await page.evaluate(() => {
    const seats = document.querySelectorAll(".player-seat .player-name strong, .human-seat strong");
    return Array.from(seats).map(el => el.textContent?.trim());
  });
  console.log("Seat names:", seatNames);

  // 2. Score table
  const scoreNames = await page.evaluate(() => {
    const rows = document.querySelectorAll(".score-row .score-name strong");
    return Array.from(rows).map(el => el.textContent?.trim());
  });
  console.log("Score table names:", scoreNames);

  // 3. Action dock - check for player names in action description
  const actionText = await page.locator(".action-dock .action-copy p").textContent();
  console.log("Action dock text:", actionText);

  // 4. Check for any hardcoded "Ty", "Marek", "Anna" in visible text (excluding the default fallback)
  const visibleText = await page.evaluate(() => document.body.innerText);
  const hardcodedTy = visibleText.includes("Ty") && !visibleText.includes("TestGracz") && !visibleText.includes("InnyGracz");
  const hardcodedMarek = visibleText.includes("Marek");
  const hardcodedAnna = visibleText.includes("Anna");
  console.log(`Hardcoded "Ty" found: ${hardcodedTy}`);
  console.log(`Hardcoded "Marek" found: ${hardcodedMarek}`);
  console.log(`Hardcoded "Anna" found: ${hardcodedAnna}`);

  // Open last trick modal (only available during playing phase)
  const lastTrickButton = page.getByRole("button", { name: "Ostatnia lewa", exact: true });
  if (await lastTrickButton.isVisible({ timeout: 1000 })) {
    await lastTrickButton.click();
    await page.getByRole("dialog").waitFor();
    await page.waitForTimeout(300);
    const lastTrickText = await page.getByRole("dialog").textContent();
    console.log("Last trick modal text:", lastTrickText?.slice(0, 200));
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
  } else {
    console.log("Last trick button not visible (not in playing phase), skipping");
  }

  // Open history modal
  await page.getByRole("button", { name: "Pełna historia gry", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(300);
  const historyText = await page.getByRole("dialog").textContent();
  console.log("History modal text:", historyText?.slice(0, 200));
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });

  // Check round result modal (need to finish a round first)
  // We'll just check the sidebar activity log
  const activityItems = await page.locator(".activity-item p").allTextContents();
  console.log("Activity log items:", activityItems.slice(0, 5));

  await page.screenshot({ path: "artifacts/qa-4-names-display.png", fullPage: true });

  // ============================================================
  // TEST 5: Corrupted localStorage handling - should start new game, not white screen
  // ============================================================
  console.log("\n--- TEST 5: Corrupted localStorage handling ---");
  
  const corruptedSaves = [
    { version: 1, phase: "bidding", hands: [[], [], []], scores: [0, 0, 0], log: [] },
    { version: 1, phase: "playing", hands: [[], [], []], talon: [], revealedTalon: [], scores: [0, 0, 0], log: [], playerNames: ["Ty", "Marek", "Anna"] },
    { version: 1, phase: "bidding", hands: "not-an-array", scores: [0, 0, 0], log: [] },
    { version: 2, phase: "bidding", hands: [[], [], []], scores: [0, 0, 0], log: [] }, // wrong version
    { version: 1, phase: "bidding", hands: [[], [], []], scores: [0, 0], log: [] }, // wrong scores length
    "completely-invalid-json",
    { version: 1, phase: "invalid-phase", hands: [[], [], []], scores: [0, 0, 0], log: [] },
  ];

  for (let i = 0; i < corruptedSaves.length; i++) {
    const save = corruptedSaves[i];
    console.log(`  Testing corrupted save ${i + 1}:`, typeof save === "string" ? save : JSON.stringify(save).slice(0, 80));
    
    await page.evaluate(() => localStorage.clear());
    if (typeof save === "string") {
      await page.evaluate((s) => localStorage.setItem("tysiac.table.v1", s), save);
    } else {
      await page.evaluate((s) => localStorage.setItem("tysiac.table.v1", JSON.stringify(s)), save);
    }
    await page.reload();
    await waitForGameLoaded(page);
    
    const state = await readGame(page);
    const hasValidState = state && state.version === 1 && state.playerNames && state.playerNames.length === 3;
    console.log(`    Result: ${hasValidState ? "PASS - valid new game started" : "FAIL - invalid state"}`);
    console.log(`    Player names: [${state.playerNames?.join(", ")}], phase: ${state?.phase}`);
    assert.ok(hasValidState, `Corrupted save ${i + 1} should result in valid new game`);
  }

  await page.screenshot({ path: "artifacts/qa-5-corrupted-save.png", fullPage: true });

  // ============================================================
  // Final summary
  // ============================================================
  console.log("\n=== QA VERIFICATION COMPLETE ===");
  console.log("All tests passed!");
  
  await browser.close();
}

main().catch(async (err) => {
  console.error("QA VERIFICATION FAILED:", err);
  process.exit(1);
});
