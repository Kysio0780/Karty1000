import { chromium } from "@playwright/test";
import { createGame, gameReducer } from "./src/game";

const BASE = "http://localhost:5199";
const OUT = "D:/OpenCode projekty/Gra1k/artifacts";

async function shot(page: any, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
}

function biddingState() {
  // gracz 0 ma pierwszy ruch w licytacji
  return createGame(Math.random, "Tester");
}

function playingState() {
  let s = createGame(Math.random, "Tester");
  s = gameReducer(s, { type: "BID", player: 0, amount: 110 });
  s = gameReducer(s, { type: "PASS", player: 1 });
  s = gameReducer(s, { type: "PASS", player: 2 });
  s = gameReducer(s, { type: "TAKE_TALON", player: 0 });
  s = gameReducer(s, { type: "EXCHANGE", player: 0, cards: [s.hands[0][0].id, s.hands[0][1].id] });
  s = gameReducer(s, { type: "DECLARE", player: 0, amount: 110 });
  return s;
}

function playingWithMeld() {
  const s = playingState();
  // wymuś rękę gracza z parą pik (K+Q) i meldunkiem
  const mk = (suit: string, rank: string, id: string) => ({ id, suit, rank, points: rank === "K" || rank === "Q" ? 0 : 0 });
  const hand = [
    { id: "m1", suit: "spades", rank: "K", points: 0 },
    { id: "m2", suit: "spades", rank: "Q", points: 0 },
    ...s.hands[0].slice(2),
  ];
  return {
    ...s,
    hands: [hand, s.hands[1], s.hands[2]],
    melded: [["spades"], [], []],
    trump: "spades",
    log: [...s.log, { round: s.round, text: "Tester: meldunek pik! +40 pkt.", kind: "meld" }],
  } as any;
}

const browser = await chromium.launch();
for (const w of [1440, 390, 360]) {
  const h = w < 600 ? 844 : 900;
  for (const [tag, state] of [["bidding", biddingState()], ["playing", playingState()], ["meld", playingWithMeld()]] as const) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(BASE);
    await page.evaluate(([game]) => {
      localStorage.setItem("tysiac.player-name.v1", JSON.stringify("Tester"));
      localStorage.setItem("tysiac.table.v1", JSON.stringify(game));
    }, [state]);
    await page.reload();
    await page.waitForTimeout(1500);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    await shot(page, `ui-baseline-${tag}-${w}`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    console.log(`${tag} w=${w} overflow=${overflow}`);
    await page.close();
  }
}
await browser.close();
console.log("done");
