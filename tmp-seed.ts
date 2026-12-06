import { writeFileSync, mkdirSync } from "node:fs";
import { createGame, gameReducer, legalCards, type GameState } from "./src/game";

function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rnd = mulberry32(20261205);
let s: GameState = createGame(rnd, "Krzysztof");

const phases: Record<string, GameState> = {};
phases["bidding"] = s;

// drive auction: human (0) bids, others pass -> talon with human as bidder
const maxIter = 40;
let it = 0;
while (s.phase === "bidding" && it++ < maxIter) {
  if (s.turn === 0) {
    s = gameReducer(s, { type: "BID", player: 0, amount: s.bid + 10 });
  } else {
    s = gameReducer(s, { type: "PASS", player: s.turn });
  }
}
if (s.phase !== "talon") throw new Error("auction did not reach talon: " + s.phase);
phases["talon"] = s;

s = gameReducer(s, { type: "TAKE_TALON", player: s.bidder });
if (s.phase !== "exchange") throw new Error("no exchange: " + s.phase);
phases["exchange"] = s;

const bidder = s.bidder;
const drop = s.hands[bidder].slice(0, 2).map((c) => c.id);
s = gameReducer(s, { type: "EXCHANGE", player: bidder, cards: drop });
if (s.phase !== "contract") throw new Error("no contract: " + s.phase);
phases["contract"] = s;

const bombState = gameReducer(s, { type: "BOMB", player: bidder });
if (bombState.phase !== "roundEnd" || !bombState.result?.bombed)
  throw new Error("no bomb roundEnd: " + bombState.phase);
phases["bomb"] = bombState;

s = gameReducer(s, { type: "DECLARE", player: bidder, amount: s.bid });
if (s.phase !== "playing") throw new Error("no playing: " + s.phase);
phases["playing-pre"] = s;

// play a full trick -> trickEnd (human bidder leads with first legal card)
it = 0;
while (s.phase === "playing" && it++ < 10) {
  const legal = legalCards(s, s.turn).map((c) => c.id);
  s = gameReducer(s, { type: "PLAY", player: s.turn, cardId: legal[0] });
}
if (s.phase !== "trickEnd") throw new Error("no trickEnd: " + s.phase);
phases["trickEnd"] = s;

mkdirSync("tmp-seeds", { recursive: true });
for (const [name, st] of Object.entries(phases)) {
  writeFileSync(`tmp-seeds/${name}.json`, JSON.stringify(st));
}
console.log("seeds:", Object.keys(phases).join(", "));
