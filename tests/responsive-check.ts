import { chromium, type Page } from "@playwright/test";
import assert from "node:assert/strict";
import { createGame, gameReducer } from "../src/game";

const browser = await chromium.launch();
const widths = [
  360, 390, 520, 521, 600, 680, 768, 940, 941, 1024, 1120, 1280, 1440, 1920,
];

async function assertActionsClear(page: Page, width: number, stage: string) {
  const result = await page.evaluate(() => {
    const actions = document.querySelector(".action-buttons")!;
    const table = document.querySelector(".game-table")!;
    const actionBounds = actions.getBoundingClientRect();
    const tableBounds = table.getBoundingClientRect();
    const collisions = [
      ".human-hand",
      ".human-seat",
      ".table-bottom-left",
      ".table-bottom-right",
    ].filter((selector) => {
      const element = document.querySelector(selector)!;
      if (getComputedStyle(element).display === "none") return false;
      const bounds = element.getBoundingClientRect();
      return (
        actionBounds.left < bounds.right - 1 &&
        actionBounds.right > bounds.left + 1 &&
        actionBounds.top < bounds.bottom - 1 &&
        actionBounds.bottom > bounds.top + 1
      );
    });
    return {
      collisions,
      inBounds:
        actionBounds.left >= tableBounds.left - 1 &&
        actionBounds.right <= tableBounds.right + 1 &&
        actionBounds.top >= tableBounds.top - 1 &&
        actionBounds.bottom <= tableBounds.bottom + 1,
    };
  });
  assert.deepEqual(
    result.collisions,
    [],
    `${stage}: action controls overlap at ${width}px`,
  );
  assert.ok(result.inBounds, `${stage}: actions leave the table at ${width}px`);
}

for (const width of widths) {
  const page = await browser.newPage({
    viewport: { width, height: width < 600 ? 844 : 900 },
  });
  const failed: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) failed.push(response.url());
  });
  await page.goto("http://localhost:5173");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  const nameInput = page.locator("#player-name");
  if (await nameInput.isVisible()) {
    await nameInput.fill("Tester");
    await nameInput.press("Enter");
    await nameInput.waitFor({ state: "hidden" });
  }
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
    `Initial overflow at ${width}px`,
  );
  assert.equal(
    await page
      .locator(".human-hand img")
      .evaluateAll((images) =>
        images.every(
          (image) =>
            (image as HTMLImageElement).complete &&
            (image as HTMLImageElement).naturalWidth > 0,
        ),
      ),
    true,
  );
  await assertActionsClear(page, width, "Bidding");
  if ([360, 390, 768, 1440].includes(width))
    await page.screenshot({
      path: `artifacts/ui-fixed-${width}.png`,
      fullPage: true,
    });

  let state = createGame();
  state = gameReducer(state, { type: "BID", player: 0, amount: 110 });
  state = gameReducer(state, { type: "PASS", player: 1 });
  state = gameReducer(state, { type: "PASS", player: 2 });
  state = gameReducer(state, { type: "TAKE_TALON", player: 0 });
  await page.evaluate(
    (game) => localStorage.setItem("tysiac.table.v1", JSON.stringify(game)),
    state,
  );
  await page.reload();
  await page.waitForTimeout(800);
  assert.equal(await page.locator(".human-hand .playing-card").count(), 10);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
    false,
    `Exchange overflow at ${width}px`,
  );
  const inBounds = await page
    .locator(".human-hand .playing-card")
    .evaluateAll((cards) => {
      const table = document
        .querySelector(".game-table")!
        .getBoundingClientRect();
      return cards.every((card) => {
        const bounds = card.getBoundingClientRect();
        return bounds.left >= table.left - 1 && bounds.right <= table.right + 1;
      });
    });
  assert.ok(inBounds, `Every card must fit on the table at ${width}px`);
  await assertActionsClear(page, width, "Exchange");
  if (width === 360)
    await page.screenshot({
      path: "artifacts/mobile-exchange.png",
      fullPage: true,
    });
  assert.deepEqual(failed, [], `No failed assets at ${width}px`);
  await page.close();
}
await browser.close();
console.log(
  `Responsive checks passed at ${widths.length} viewport widths, including all 10 exchange cards and image loading.`,
);
