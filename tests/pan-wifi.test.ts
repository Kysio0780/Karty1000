/**
 * „Przez Wi-Fi" w Panie: kody pokoju, własność ruchu i przebieg host + gość + AI.
 * Czysta logika transportu (bez WebRTC/DOM), więc da się sprawdzić w node.
 */
import assert from "node:assert/strict";
import {
  compressPanSignal,
  decompressPanSignal,
  filterPanStateForSeat,
  ownsPanAction,
  type PanSignal,
} from "../src/network/panTransport";
import { createGame, filterStateForClient, isHiddenCard } from "../src/game";
import {
  choosePanAIAction,
  createPanGame,
  panLegalPlays,
  panReducer,
  panStackTop,
  panTakeCount,
  type PanAction,
  type PanGameState,
} from "../src/pan/pan";

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// ── Kod pokoju (skompresowane SDP) — czytelny po obu stronach ────────────
const offer: PanSignal = {
  type: "offer",
  sdp: "v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\ns=-\r\nm=application 9 UDP",
  playerName: "Ala",
};
const offerCode = compressPanSignal(offer);
assert.ok(offerCode.length > 20);
const decodedOffer = decompressPanSignal(offerCode);
assert.deepEqual(decodedOffer, offer);
assert.equal(decompressPanSignal("to-nie-kod"), null);
assert.equal(decompressPanSignal(""), null);

const answer: PanSignal = {
  type: "answer",
  sdp: "v=0\r\no=- 456 2 IN IP4 10.0.0.2\r\ns=-\r\nm=application 9 UDP",
  playerName: "Bartek",
};
assert.deepEqual(decompressPanSignal(compressPanSignal(answer)), answer);

// ── Własność ruchu: tylko swoje miejsce (nowe rozdanie — każdy) ──────────
assert.equal(ownsPanAction({ type: "TAKE", player: 1 }, 1), true);
assert.equal(ownsPanAction({ type: "TAKE", player: 0 }, 1), false);
assert.equal(
  ownsPanAction({ type: "PLAY", player: 2, cardIds: ["hearts-A"] }, 1),
  false,
);
assert.equal(ownsPanAction({ type: "NEXT_ROUND" }, 2), true);

// ── Symulacja stołu: host 0, gość 1, AI 2 ────────────────────────────────
const base = createPanGame(seededRandom(5), "Ala", "hard");
assert.equal(base.playerCount, 3);
const mpState: PanGameState = {
  ...base,
  playerNames: ["Ala", "Bartek", "AI"],
};
assert.deepEqual(mpState.playerNames, ["Ala", "Bartek", "AI"]);

// Ruch gościa: reducer przyjmuje tylko jego kolejkę (host waliduje właściciela).
function moveFor(state: PanGameState, seat: number): PanAction | null {
  if (state.phase !== "playing" || state.turn !== seat) return null;
  const plays = panLegalPlays(state, seat);
  if (plays.length) {
    const play = plays[0];
    return { type: "PLAY", player: seat, cardIds: play.cards.map((c) => c.id) };
  }
  return { type: "TAKE", player: seat };
}

let state = createPanGame(seededRandom(11), "Ala", "hard");
state = { ...state, playerNames: ["Ala", "Bartek", "AI"] };
let guestMoves = 0;
let hostMoves = 0;
let aiMoves = 0;
let steps = 0;
while (state.phase === "playing" && steps < 400) {
  steps++;
  const seat = state.turn;
  if (seat === 2) {
    const action = choosePanAIAction(state, 2, "hard", seededRandom(steps));
    assert.ok(action);
    const before = state.stack.length;
    state = panReducer(state, action!);
    if (state.stack.length !== before) aiMoves++;
    continue;
  }
  const action = moveFor(state, seat)!;
  // Host sprawdza, że ruch przychodzi z właściwego miejsca.
  assert.equal(ownsPanAction(action, seat), true);
  state = panReducer(state, action);
  if (seat === 1) guestMoves++;
  else hostMoves++;
  if (state.phase === "playing") {
    assert.notEqual(state.turn, seat, "kolej nie może stać w miejscu");
    assert.ok(panStackTop(state));
    assert.ok(panTakeCount(state) >= 0);
  }
}
assert.equal(state.phase !== "playing", true);
assert.ok(hostMoves > 0, "host wykonał ruchy");
assert.ok(guestMoves > 0, "gość wykonał ruchy");
assert.ok(aiMoves > 0, "AI wykonało ruchy");

// ── Sanitizacja stanu: gość nie dostaje kart przeciwników ────────────────
const wireState = createPanGame(seededRandom(21), "Ala", "hard");
wireState.playerNames = ["Ala", "Bartek", "AI"];
const forGuest = filterPanStateForSeat(wireState, 1);

assert.deepEqual(forGuest.hands[1], wireState.hands[1], "własna ręka gościa bez zmian");
for (const seat of [0, 2]) {
  assert.equal(forGuest.hands[seat].length, wireState.hands[seat].length);
  assert.ok(
    forGuest.hands[seat].every((card) => isHiddenCard(card)),
    `ręka miejsca ${seat} jest ukryta`,
  );
  const realIds = new Set(wireState.hands[seat].map((card) => card.id));
  assert.ok(
    forGuest.hands[seat].every((card) => !realIds.has(card.id)),
    `karty miejsca ${seat} nie wyciekły`,
  );
}
// Host zachowuje pełny stan lokalnie — filtrujemy tylko kopię do wysyłki.
assert.ok(wireState.hands[0].every((card) => !isHiddenCard(card)));
assert.deepEqual(
  wireState.hands.map((hand) => hand.length),
  forGuest.hands.map((hand) => hand.length),
);
assert.ok(panStackTop(forGuest));
assert.equal(forGuest.phase, wireState.phase);

// Tysiąc: ten sam kontrakt dla game-start/state-update do gościa (miejsce 1).
const tysiacState = createGame(seededRandom(31), "Ala", "hard");
const tysiacForClient = filterStateForClient(tysiacState, 1);
assert.deepEqual(tysiacForClient.hands[1], tysiacState.hands[1]);
for (const seat of [0, 2]) {
  assert.equal(tysiacForClient.hands[seat].length, tysiacState.hands[seat].length);
  assert.ok(
    tysiacForClient.hands[seat].every((card) => isHiddenCard(card)),
    `Tysiąc: ręka miejsca ${seat} ukryta`,
  );
}

console.log(
  `pan-wifi.test.ts: OK — kody pokoju, własność ruchu i partia host+gość+AI (kroki: ${steps}).`,
);
