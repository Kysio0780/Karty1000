import fs from "node:fs";
import { createGame, chooseAIAction, gameReducer, legalCards, maxBid } from "./src/game";
import type { GameState, GameAction } from "./src/game";

function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const apply = (s: GameState, a: GameAction) => gameReducer(s, a);
const ai = (s: GameState) => {
  const a = chooseAIAction(s);
  if (!a) throw new Error("no AI action in phase " + s.phase);
  return apply(s, a);
};

const states: Record<string, GameState> = {};

let s = createGame(mulberry32(20261205), "Krzysztof Wielogorski II");
// human wins the auction: bid the max the hand allows so AIs pass
let guard = 0;
while (s.phase === "bidding" && guard++ < 30) {
  if (s.turn === 0) {
    const cap = maxBid(s.hands[0]);
    if (cap >= s.bid + 10) s = apply(s, { type: "BID", player: 0, amount: cap });
    else s = apply(s, { type: "PASS", player: 0 });
  } else {
    const a = chooseAIAction(s);
    if (!a) break;
    s = apply(s, a);
  }
}
if (s.phase === "bidding") throw new Error("auction not finished");
if (s.bidder !== 0) {
  // layout fixtures only: make the human the bidder so the app does not auto-run the phase
  console.log("WARN bidder", s.bidder, "-> patched to 0");
  s = { ...structuredClone(s), bidder: 0, turn: 0 };
}
states.bidding = createGame(mulberry32(20261205), "Krzysztof Wielogorski II");
console.log("talon-ready bidder", s.bidder, "phase", s.phase);
states.talon = s;

s = apply(s, { type: "TAKE_TALON", player: s.bidder });
states.exchange = s;

const hand = s.hands[s.bidder];
const discard = [...hand]
  .sort((a, b) => (a.rank === "9" ? -1 : 1) - (b.rank === "9" ? -1 : 1))
  .slice(0, 2)
  .map(c => c.id);
s = apply(s, { type: "EXCHANGE", player: s.bidder, cards: discard });
if (s.phase !== "contract") throw new Error("expected contract, got " + s.phase);
states.contract = s;

const playFirst = (st: GameState) => {
  const c = legalCards(st, st.turn)[0];
  return apply(st, { type: "PLAY", player: st.turn, cardId: c.id });
};

// declare the contract -> playing
s = apply(s, { type: "DECLARE", player: s.bidder, amount: s.bid });
if (s.phase !== "playing") throw new Error("expected playing, got " + s.phase);
let g0 = 0;
while (s.phase === "playing" && s.turn !== 0 && g0++ < 5) s = ai(s);
if (s.phase === "playing" && s.trick.length === 0) s = playFirst(s);
if (s.phase !== "playing") throw new Error("expected playing2, got " + s.phase);
states.playing = s;

guard = 0;
while (s.phase === "playing" && s.trick.length > 0 && guard++ < 10) {
  s = s.turn === 0 ? playFirst(s) : ai(s);
  if (s.trick.length === 0) break;
}
guard = 0;
while (s.phase === "playing" && s.trick.length < 3 && guard++ < 10) {
  s = s.turn === 0 ? playFirst(s) : ai(s);
}
if (s.phase !== "trickEnd") throw new Error("expected trickEnd, got " + s.phase);
states.trickEnd = s;

guard = 0;
while (s.phase !== "roundEnd" && s.phase !== "gameOver" && guard++ < 400) {
  if (s.phase === "trickEnd") s = apply(s, { type: "COLLECT" });
  else if (s.turn === 0) s = playFirst(s);
  else s = ai(s);
}
console.log("final phase", s.phase);
states.roundEnd = s;

fs.mkdirSync("tmp-states", { recursive: true });
for (const [k, v] of Object.entries(states)) {
  fs.writeFileSync(`tmp-states/${k}.json`, JSON.stringify(v));
  console.log(k, "phase=", v.phase);
}
console.log("written", Object.keys(states).join(", "));
