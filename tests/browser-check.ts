import { chromium, type Page } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import {
  cardLabel,
  createGame,
  createDeck,
  gameReducer,
  legalCards,
  type GameState,
} from "../src/game";

const URL = "http://localhost:5173";
await mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
const errors: string[] = [];
page.on("pageerror", (error) => errors.push(error.message));
await page.goto(URL);
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(1200);
// The first game requires a non-empty player name.
const newGameDialog = page.getByRole("dialog", { name: /Nowe karty/i });
await newGameDialog.waitFor();
await newGameDialog
  .getByRole("button", { name: "Nowa gra", exact: true })
  .click();
assert.ok(await page.getByRole("alert").isVisible());
assert.equal(
  await page.evaluate(() => localStorage.getItem("tysiac.player-name.v1")),
  null,
);
await page.fill("#player-name", "Tester");
await newGameDialog
  .getByRole("button", { name: "Nowa gra", exact: true })
  .click();
await newGameDialog.waitFor({ state: "hidden" });
const initialGame = await readGame(page);
assert.equal(initialGame.playerNames[0], "Tester");
assert.equal(new Set(initialGame.playerNames).size, 3);
assert.equal(
  (await page.locator(".section-heading .round-number").textContent())?.trim(),
  `Rozdanie ${String(initialGame.round).padStart(2, "0")}`,
);
assert.equal(await page.locator(".section-heading button").count(), 0);
assert.equal(await page.locator(".game-table > .action-buttons").count(), 1);
assert.equal(await page.locator(".action-dock .action-buttons").count(), 0);
assert.equal(await page.locator(".header-actions").count(), 0);
assert.ok(await page.locator(".sidebar-nav .local-status").isVisible());
assert.ok(await page.locator(".sidebar-nav .local-status svg").isVisible());
assert.equal(
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Jak grać", exact: true })
    .count(),
  0,
);
assert.equal(
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Zasady gry", exact: true })
    .count(),
  1,
);
assert.equal(
  await page
    .locator(".action-buttons .bid-stepper")
    .evaluate((element) => getComputedStyle(element).backgroundColor),
  "rgba(18, 61, 46, 0.8)",
);
assert.match(
  (await page.locator(".table-trump-status").textContent()) ?? "",
  /Brak atu/,
);
assert.match(
  (await page.locator(".your-score .score-name strong").textContent()) ?? "",
  /Tester\s+to Ty/,
);
for (const player of [1, 2]) {
  assert.match(
    (await page.locator(`.seat-${player} .player-name strong`).textContent()) ??
      "",
    /\sAI/,
  );
}
assert.match(
  (await page.locator(".human-seat").textContent()) ?? "",
  /Tester\s+Twój ruch/,
);
// The round target lives under the topbar and is absent during bidding.
assert.equal(await page.locator(".table-round-target").count(), 0);
// Overall score chips sit next to every avatar (human + both AIs).
assert.equal(await page.locator(".human-seat .seat-score").count(), 1);
for (const player of [1, 2]) {
  assert.equal(await page.locator(`.seat-${player} .seat-score`).count(), 1);
}
await page.screenshot({ path: "artifacts/desktop.png", fullPage: true });
assert.equal(await page.locator(".human-hand .playing-card").count(), 7);
assert.ok(await page.getByRole("button", { name: "Licytuj 110" }).isVisible());
assert.equal(
  await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
  false,
);

await page
  .getByRole("navigation")
  .getByRole("button", { name: "Zasady gry", exact: true })
  .click();
await page.getByRole("dialog").waitFor();
await page.getByRole("button", { name: "Karty i punktacja" }).click();
assert.ok(
  await page
    .getByRole("heading", { name: "Meldunki", exact: true })
    .isVisible(),
);
await page.keyboard.press("Escape");
await page.getByRole("dialog").waitFor({ state: "hidden" });
await page.locator(".sidebar-profile").click();
await page.getByRole("button", { name: "Szybkie", exact: true }).click();
await page.getByRole("switch", { name: "Dźwięki gry" }).click();
await page.keyboard.press("Escape");
await page.getByRole("dialog").waitFor({ state: "hidden" });

async function readGame(p: Page): Promise<GameState> {
  return p.evaluate(() => JSON.parse(localStorage.getItem("tysiac.table.v1")!));
}

async function clickCard(p: Page, name: string, touch = false) {
  if (!touch) await p.mouse.move(260, 150);
  await p.waitForTimeout(250);
  const target = p
    .locator(".human-hand")
    .getByRole("button", { name: new RegExp(`^${name}`) });
  const point = await target.evaluate((button) => {
    const bounds = button.getBoundingClientRect();
    for (let y = bounds.top + 30; y < bounds.bottom - 15; y += 8) {
      for (let x = bounds.left + 10; x < bounds.right - 5; x += 7) {
        const hit = document.elementFromPoint(x, y);
        if (hit && button.contains(hit)) return { x, y };
      }
    }
    return null;
  });
  assert.ok(point, `Card ${name} must have a visible, clickable area`);
  if (touch) await p.touchscreen.tap(point.x, point.y);
  else await p.mouse.click(point.x, point.y);
}

// Play a complete round by interacting with the same controls as a player.
let steps = 0;
while (steps++ < 150) {
  const state = await readGame(page);
  if (state.phase === "roundEnd" || state.phase === "gameOver") break;
  if (state.turn !== 0 || state.phase === "trickEnd") {
    await page.waitForTimeout(350);
    continue;
  }
  if (state.phase === "bidding")
    await page.getByRole("button", { name: "Pas", exact: true }).click();
  else if (state.phase === "talon")
    await page
      .getByRole("button", { name: "Zabierz musik", exact: true })
      .click();
  else if (state.phase === "exchange") {
    const cards = page.locator(".human-hand .playing-card");
    await cards.first().click();
    await cards.last().click();
    await page
      .getByRole("button", { name: "Przekaż karty", exact: true })
      .click();
  } else if (state.phase === "contract")
    await page
      .getByRole("button", { name: `Gram za ${state.bid}`, exact: true })
      .click();
  else if (state.phase === "playing") {
    const card = legalCards(state, 0).at(-1)!;
    await clickCard(page, cardLabel(card));
  }
  await page.waitForTimeout(150);
}
const finished = await readGame(page);
assert.equal(finished.phase, "roundEnd");
await page.getByRole("dialog").waitFor();
await page.screenshot({ path: "artifacts/round-result.png", fullPage: true });
await page
  .getByRole("dialog")
  .getByRole("button", { name: "Następne rozdanie" })
  .click();
assert.equal((await readGame(page)).round, 2);
await page.reload();
assert.equal((await readGame(page)).round, 2);

// A deterministic winning auction exercises talon exchange and automatic melds.
const human = createGame();
const wanted = [
  "hearts-K",
  "hearts-Q",
  "hearts-A",
  "spades-A",
  "clubs-A",
  "diamonds-9",
  "diamonds-J",
];
const deck = createDeck();
human.hands[0] = wanted.map((id) => deck.find((card) => card.id === id)!);
const remaining = deck.filter((card) => !wanted.includes(card.id));
human.hands[1] = remaining.slice(0, 7);
human.hands[2] = remaining.slice(7, 14);
human.talon = remaining.slice(14);
const humanWon = gameReducer(
  gameReducer(gameReducer(human, { type: "BID", player: 0, amount: 110 }), {
    type: "PASS",
    player: 1,
  }),
  { type: "PASS", player: 2 },
);
await page.evaluate(
  (state) => localStorage.setItem("tysiac.table.v1", JSON.stringify(state)),
  humanWon,
);
await page.reload();
await page.getByRole("button", { name: "Zabierz musik", exact: true }).click();
assert.equal(await page.locator(".human-hand .playing-card").count(), 10);
await page.waitForTimeout(400);
await page.screenshot({ path: "artifacts/exchange.png", fullPage: true });
await clickCard(page, "Dziewiątka karo");
await clickCard(page, "Walet karo");
await page.getByRole("button", { name: "Przekaż karty", exact: true }).click();
assert.equal(await page.locator(".human-hand .playing-card").count(), 8);
await page.getByRole("button", { name: "Gram za 110", exact: true }).click();
assert.match(
  (await page.locator(".table-round-target").textContent()) ?? "",
  /Do ugrania:\s*110 pkt/,
);
assert.ok(await page.locator(".table-round-target").isVisible());
await clickCard(page, "Dama kier");
await page.waitForTimeout(100);
assert.equal((await readGame(page)).trump, "hearts");
assert.equal((await readGame(page)).roundPoints[0], 100);
// Human seat shows current-round points once they exceed zero.
assert.match(
  (await page.locator(".human-seat .seat-round-points").textContent()) ?? "",
  /\+100/,
);
assert.match(
  (await page.locator(".table-trump-status").textContent()) ?? "",
  /kier\s*100 pkt/,
);
assert.ok(await page.locator(".table-trump-item svg.red-suit").isVisible());
// .trick-meta ("LEWA X Z 8", "Atu: ...") was removed from the table center.
assert.equal(await page.locator(".trick-meta").count(), 0);
await page.screenshot({ path: "artifacts/meld-hearts.png", fullPage: true });

const mobile = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
});
mobile.on("pageerror", (error) => errors.push(error.message));
await mobile.goto(URL);
await mobile.evaluate(() => localStorage.clear());
await mobile.reload();
await mobile.evaluate(() => document.fonts.ready);
await mobile.waitForTimeout(1000);
// Enter submits the mobile start form.
const mobileNewGameDialog = mobile.getByRole("dialog", {
  name: /Nowe karty/i,
});
await mobileNewGameDialog.waitFor();
await mobile.fill("#player-name", "Tester");
await mobile.locator("#player-name").press("Enter");
await mobileNewGameDialog.waitFor({ state: "hidden" });
await mobile.screenshot({ path: "artifacts/mobile.png", fullPage: true });
assert.equal(
  await mobile.evaluate(
    () => document.documentElement.scrollWidth > innerWidth,
  ),
  false,
);
assert.ok(await mobile.locator(".sidebar-nav .local-status svg").isVisible());
assert.ok(
  (await mobile.locator(".sidebar-nav .local-status svg").boundingBox())!.width >=
    16,
);
await mobile.getByRole("button", { name: "Zasady gry", exact: true }).click();
await mobile.getByRole("dialog").waitFor();
await mobile.getByRole("button", { name: "Karty i punktacja" }).click();
assert.ok(
  await mobile
    .getByRole("heading", { name: "Meldunki", exact: true })
    .isVisible(),
);
await mobile.getByRole("button", { name: "Zamknij okno" }).click();
await mobile.getByRole("button", { name: "Statystyki", exact: true }).click();
await mobile.getByRole("dialog").waitFor();
assert.ok(
  await mobile.getByText("Rozegrane rozdania", { exact: true }).isVisible(),
);
await mobile.getByRole("button", { name: "Zamknij okno" }).click();
await mobile.getByRole("button", { name: "Zwiększ stawkę o 10" }).click();
assert.ok(
  await mobile.getByRole("button", { name: "Licytuj 120" }).isVisible(),
);
const originalId = (await readGame(mobile)).gameId;
const newGameNav = mobile
  .getByRole("navigation")
  .getByRole("button", { name: "Nowa gra", exact: true });
await newGameNav.click();
assert.equal(await mobile.locator("#player-name").inputValue(), "Tester");
await mobile.getByRole("button", { name: "Zostaję przy stoliku" }).click();
await mobile.getByRole("dialog").waitFor({ state: "hidden" });
assert.equal((await readGame(mobile)).gameId, originalId);
await newGameNav.click();
await mobile.locator("#player-name").fill("Tester 2");
await mobile
  .getByRole("dialog")
  .getByRole("button", { name: "Nowa gra", exact: true })
  .click();
const restarted = await readGame(mobile);
assert.notEqual(restarted.gameId, originalId);
assert.equal(restarted.playerNames[0], "Tester 2");
assert.equal(new Set(restarted.playerNames).size, 3);
assert.ok(
  await mobile.getByRole("button", { name: "Licytuj 110" }).isVisible(),
);

await mobile.evaluate(
  (state) => localStorage.setItem("tysiac.table.v1", JSON.stringify(state)),
  humanWon,
);
await mobile.reload();
await mobile.getByRole("button", { name: "Zabierz musik", exact: true }).tap();
await mobile.waitForTimeout(500);
const exchangeHand = (await readGame(mobile)).hands[0];
await clickCard(mobile, cardLabel(exchangeHand[0]), true);
await clickCard(mobile, cardLabel(exchangeHand.at(-1)!), true);
assert.ok(
  await mobile
    .getByRole("button", { name: "Przekaż karty", exact: true })
    .isEnabled(),
);
await mobile.getByRole("button", { name: "Przekaż karty", exact: true }).tap();
assert.equal((await readGame(mobile)).hands[0].length, 8);

// A truncated save must be rejected instead of crashing the UI on reload.
await page.evaluate(() =>
  localStorage.setItem(
    "tysiac.table.v1",
    JSON.stringify({
      version: 1,
      phase: "bidding",
      hands: [[], [], []],
      scores: [0, 0, 0],
      log: [],
    }),
  ),
);
await page.reload();
await page.getByRole("button", { name: "Licytuj 110" }).waitFor();
const recovered = await readGame(page);
assert.deepEqual(
  recovered.hands.map((hand) => hand.length),
  [7, 7, 7],
);
assert.deepEqual(recovered.tricksWon, [0, 0, 0]);
assert.equal(recovered.playerNames[0], "Tester");
assert.equal(await page.getByRole("dialog").count(), 0);
assert.deepEqual(errors, []);
await browser.close();
console.log(
  "Browser checks passed: names, validation, complete round, persistence, exchange, meld, dialogs, corrupt-save recovery and mobile layout.",
);
