import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

const gameUrl = process.env.PAGES_URL ?? "http://localhost:4173/Karty1000/";
const origin = new URL(gameUrl).origin;
console.log(`Pages check: ${gameUrl}`);
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors: string[] = [];
const failed: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("response", (response) => {
  if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
});

const response = await page.goto(gameUrl);
assert.equal(response?.status(), 200);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.evaluate(() => document.fonts.ready);

// Nowy UI: strona startowa z kafelkami gier (brak #player-name)
// Czekamy na siatkę gier
await page.locator("#start-games").waitFor({ state: "visible", timeout: 30000 });
// Klikamy w kafelku "Tysiąc"
const tysiacTile = page.locator("#start-games .game-tile").first();
await tysiacTile.waitFor({ state: "visible", timeout: 15000 });
await tysiacTile.click();

// Panel konfiguracji nowej gry (SPEC 10): miejsca, tryb, przycisk startu
await page.locator(".game-config-panel").waitFor({ state: "visible", timeout: 10000 });
await page.getByRole("textbox", { name: "Imię miejsca 1" }).fill("Tester");
await page.getByRole("button", { name: "Rozpocznij grę", exact: true }).click();

// Czekamy na planszę gry - przycisk licytacji
await page.getByRole("button", { name: "Licytuj 110", exact: true }).waitFor({ state: "visible", timeout: 15000 });
assert.equal(await page.locator(".human-hand .playing-card").count(), 7);
await page.waitForFunction(() =>
  Array.from(document.querySelectorAll(".human-hand img")).every(
    (image) =>
      (image as HTMLImageElement).complete &&
      (image as HTMLImageElement).naturalWidth > 0,
  ),
);
assert.equal(
  await page.locator(".human-hand img").evaluateAll((images) =>
    images.every(
      (image) =>
        (image as HTMLImageElement).complete &&
        (image as HTMLImageElement).naturalWidth > 0,
    ),
  ),
  true,
);
assert.equal(await page.evaluate(() => document.fonts.check('16px "DM Sans"')), true);
await page.getByRole("button", { name: "Licytuj 110", exact: true }).click();
await page.waitForTimeout(400);
assert.ok(await page.locator(".game-table > .action-buttons").isVisible());
await page.screenshot({ path: "artifacts/pages-preview.png", fullPage: true });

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
const avatarResponse = await page.request.get(`${gameUrl}avatars/marek.svg`);
assert.match(
  avatarResponse.headers()["content-type"] ?? "",
  /image\/svg\+xml/,
  "Avatar must be served as SVG, not the index.html fallback",
);
assert.deepEqual(failed, [], "No failed requests under /Karty1000/");
assert.deepEqual(errors, [], "No browser errors under /Karty1000/");

const rootPage = await browser.newPage();
const rootResponse = await rootPage.goto(`${origin}/`);
console.log(`Preview root: HTTP ${rootResponse?.status()}, final URL: ${rootPage.url()}`);
await browser.close();
console.log("GitHub Pages preview passed: game, controls, fonts, cards, avatars, favicon and public files load under /Karty1000/ without 404s.");