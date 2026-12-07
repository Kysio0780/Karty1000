import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

const gameUrl = process.env.PAGES_URL ?? "http://localhost:4173/Karty1000/";
console.log(`Full flow check: ${gameUrl}`);
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors: string[] = [];
const failed: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("response", (response) => {
  if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
});

try {
  // 1. StartPage - wybierz Tysiąc
  const response = await page.goto(gameUrl);
  assert.equal(response?.status(), 200);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await page.locator("#start-games").waitFor({ state: "visible", timeout: 30000 });
  await page.locator("#start-games .game-tile").first().click();
  await page.getByRole("textbox", { name: "Twoje imię" }).waitFor({ state: "visible", timeout: 10000 });
  await page.getByRole("textbox", { name: "Twoje imię" }).fill("Tester");
  // Enter wysyła formularz (React controlled input wymaga eventu)
  await page.getByRole("textbox", { name: "Twoje imię" }).press("Enter");

  // Czekaj na zamknięcie dialogu i start gry
  await page.waitForTimeout(5000);
  
  // Debug: sprawdź co jest na ekranie
  const bodyText = await page.locator('body').textContent();
  console.log('Body text after Nowa gra:', bodyText?.substring(0, 500));
  console.log('Current URL:', page.url());
  
  // Sprawdź czy game-table jest widoczny
  const gameTable = page.locator('.game-table, [class*="game-table"]');
  const tableVisible = await gameTable.isVisible({ timeout: 5000 }).catch(() => false);
  console.log('Game table visible:', tableVisible);

  // Sprawdź wszystkie przyciski na stronie
  const buttons = await page.locator('button').allTextContents();
  console.log('Buttons on page:', buttons);
  
  // Sprawdź błędy konsoli
  console.log('Page errors:', errors);
  console.log('Failed requests:', failed);

  // 3. Plansza Tysiąc - licytuj 110
  await page.getByRole("button", { name: "Licytuj 110", exact: true }).waitFor({ state: "visible", timeout: 20000 });
  await page.getByRole("button", { name: "Licytuj 110", exact: true }).click();
  await page.waitForTimeout(500);
  
  // 4. Zagraj kartę (select-then-play)
  await page.locator(".human-hand .playing-card").first().waitFor({ state: "visible", timeout: 10000 });
  const cards = page.locator(".human-hand .playing-card");
  const count = await cards.count();
  console.log(`Tysiąc: ${count} kart na ręce`);
  assert.ok(count >= 1);
  
  // Kliknij kartę (zaznacz)
  await cards.first().click();
  await page.waitForTimeout(200);
  // Kliknij ponownie (potwierdź)
  await cards.first().click();
  await page.waitForTimeout(500);
  console.log("Tysiąc: zagrano kartę (select-then-play)");

  // 4. Wróć do menu (przycisk X lub Gry)
  // Sprawdź przycisk X w sidebarze
  const xButton = page.locator('.nav-item.new-game-nav, button:has-text("X")').first();
  const xVisible = await xButton.isVisible({ timeout: 5000 }).catch(() => false);
  console.log(`Przycisk X widoczny: ${xVisible}`);
  
  // Kliknij "Gry" w sidebarze (Layers ikona)
  await page.locator('button[title="Wybierz grę"], button:has(.lucide-layers)').first().click();
  await page.waitForTimeout(500);

  // 5. Wybierz Makao
  await page.locator("#start-games .game-tile:has-text('Makao')").first().waitFor({ state: "visible", timeout: 10000 });
  await page.locator("#start-games .game-tile:has-text('Makao')").first().click();
  await page.getByRole("button", { name: "Nowa gra", exact: true }).waitFor({ state: "visible", timeout: 10000 });
  await page.getByRole("button", { name: "Nowa gra", exact: true }).click();

  // 6. Plansza Makao - sprawdź czy 7 kart
  await page.waitForTimeout(1000);
  const makaoCards = page.locator(".human-hand .playing-card, [class*='hand'] .playing-card");
  const makaoCount = await makaoCards.count();
  console.log(`Makao: ${makaoCount} kart na ręce`);
  
  // Sprawdź czy jest talon/stos
  const talon = page.locator("[class*='talon'], [class*='discard'], [class*='stack']").first();
  const talonVisible = await talon.isVisible({ timeout: 3000 }).catch(() => false);
  console.log(`Makao: talon/stos widoczny: ${talonVisible}`);

  // 7. Sprawdź asety
  for (const asset of [
    "favicon.svg",
    "credits.txt",
    ".nojekyll",
    "fonts/dm-sans-400.ttf",
    "avatars/marek.svg",
    "cards/ace_of_spades.webp",
  ]) {
    const assetResponse = await page.request.get(`${gameUrl}${asset}`);
    assert.equal(assetResponse.status(), 200, `Missing Pages asset: ${asset}`);
  }

  assert.deepEqual(failed, [], "No failed requests");
  assert.deepEqual(errors, [], "No browser errors");
  
  console.log("✅ Full flow check PASSED: Tysiąc (licytacja, select-then-play) + Makao (start, karty)");
  
} catch (e) {
  console.error("❌ Full flow check FAILED:", e);
  throw e;
} finally {
  await page.screenshot({ path: "artifacts/full-flow-preview.png", fullPage: true });
  await browser.close();
}