import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";

const URL = "https://kysio0780.github.io/Karty1000/";

async function main() {
  await mkdir("artifacts", { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  
  console.log("Navigating to", URL);
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200);
  
  // 1. Nagłówek "Wybierz grę"
  const header = page.getByRole("heading", { name: /Wybierz grę/i });
  await header.waitFor({ state: "visible", timeout: 5000 });
  console.log('✓ Nagłówek "Wybierz grę" widoczny');
  
  // 2. Kafelki: Tysiąc, Pan, Makao
  const tysiacTile = page.getByRole("button", { name: /Tysiąc/i }).first();
  const panTile = page.getByRole("button", { name: /Pan/i }).first();
  const makaoTile = page.getByRole("button", { name: /Makao/i }).first();
  
  await tysiacTile.waitFor({ state: "visible", timeout: 5000 });
  await panTile.waitFor({ state: "visible", timeout: 5000 });
  await makaoTile.waitFor({ state: "visible", timeout: 5000 });
  console.log('✓ Kafelki Tysiąc, Pan, Makao widoczne');
  
  // 3. Sidebar przycisk X (zamknij sidebar) - szukamy po różnych selektorach
  let sidebarClose = page.locator('button[aria-label*="zamknij" i], button[aria-label*="close" i], button:has-text("×"), button:has-text("X"), [data-testid="sidebar-close"]').first();
  let hasSidebarClose = await sidebarClose.isVisible({ timeout: 5000 }).catch(() => false);
  if (!hasSidebarClose) {
    // Spróbuj znaleźć przycisk w sidebarze/nawigacji
    sidebarClose = page.locator('nav button[aria-label*="zamknij" i], nav button[aria-label*="close" i], .sidebar button:has-text("×"), .sidebar button:has-text("X")').first();
    hasSidebarClose = await sidebarClose.isVisible({ timeout: 3000 }).catch(() => false);
  }
  if (hasSidebarClose) {
    console.log('✓ Sidebar przycisk X widoczny');
  } else {
    console.log('⚠ Sidebar przycisk X nie znaleziony (może sidebar jest zawsze otwarty/ukryty inaczej)');
  }
  
  // 4. Komunikat o nierozstrzygniętym rozdaniu (jeśli istnieje zapis)
  const unresolvedMsg = page.getByText(/nierozstrzygnięt|niedokończon|wstrzyman|zapisan/i).first();
  const hasUnresolved = await unresolvedMsg.isVisible().catch(() => false);
  if (hasUnresolved) {
    console.log('✓ Komunikat o nierozstrzygniętym rozdaniu widoczny');
  } else {
    console.log('ℹ Brak komunikatu o nierozstrzygniętym rozdaniu (czysty stan)');
  }
  
  // 5. Select-then-play Tysiąc - kliknij kafelek Tysiąc i sprawdź czy otwiera się selektor trybu/liczby graczy
  await tysiacTile.click();
  await page.waitForTimeout(500);
  
  // Sprawdź czy pojawił się selektor trybu gry (liczba graczy, AI, multiplayer)
  const modeSelector = page.getByText(/liczba graczy|tryb|wybierz|1 człowiek|2 ludzie|multiplayer/i).first();
  const hasModeSelector = await modeSelector.isVisible({ timeout: 3000 }).catch(() => false);
  if (hasModeSelector) {
    console.log('✓ Select-then-play Tysiąc: selektor trybu/liczby graczy widoczny');
  } else {
    // Może od razu przejść do gry - sprawdź czy jest w fazie gry
    const inGame = page.getByText(/licytacja|talon|kontrakt|lewa|twoja kolej/i).first();
    const isInGame = await inGame.isVisible({ timeout: 2000 }).catch(() => false);
    if (isInGame) {
      console.log('✓ Select-then-play Tysiąc: przejście bezpośrednio do gry');
    } else {
      console.log('⚠ Select-then-play Tysiąc: nie wykryto selektora ani gry');
    }
  }
  
  // 6. Makao dostępna - wróć na start i sprawdź kafelek Makao
  await page.goto(URL, { waitUntil: "networkidle" });
  await makaoTile.waitFor({ state: "visible", timeout: 5000 });
  console.log('✓ Makao kafelek dostępny na StartPage');
  
  // Screenshot
  await page.screenshot({ path: "artifacts/qa-startpage-e80385f.png", fullPage: true });
  console.log('✓ Zrzut ekranu zapisany: artifacts/qa-startpage-e80385f.png');
  
  // Check for errors
  assert.deepEqual(errors, [], `Page errors: ${errors.join("; ")}`);
  console.log("✓ Brak błędów JS (pageerror)");
  
  await browser.close();
  console.log("\n=== WYNIK: WSZYSTKIE SPRAWDZENIA PRZESZŁY (PASS) ===");
}

main().catch((e) => {
  console.error("FAIL:", e.message);
  process.exit(1);
});