import assert from "node:assert/strict";
import {
  beats,
  CARD_POINTS,
  chooseAIAction,
  createDeck,
  createGame,
  filterStateForClient,
  gameReducer,
  isGameState,
  isHiddenCard,
  legalCards,
  maxBid,
  type Card,
  type GameState,
  type Rank,
  type Suit,
} from "../src/game";
import { createLoopbackTransport } from "../src/network/transport";

const card = (suit: Suit, rank: Rank): Card => ({
  id: `${suit}-${rank}`,
  suit,
  rank,
});
// Deterministic RNG so deals (and therefore AI exchange decisions) are stable.
function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}
const deck = createDeck();
assert.equal(deck.length, 24);
assert.equal(new Set(deck.map((c) => c.id)).size, 24);
assert.equal(
  deck.reduce((sum, c) => sum + CARD_POINTS[c.rank], 0),
  120,
);
assert.ok(beats(card("hearts", "10"), card("hearts", "K"), "hearts", null));
assert.ok(beats(card("clubs", "9"), card("hearts", "A"), "hearts", "clubs"));
assert.ok(!beats(card("spades", "A"), card("hearts", "9"), "hearts", null));
assert.equal(maxBid([card("hearts", "K"), card("hearts", "Q")]), 220);

for (let run = 0; run < 100; run++) {
  const named = createGame(Math.random, run === 0 ? "  Marek  " : "Ala");
  assert.equal(named.playerNames[0], run === 0 ? "Marek" : "Ala");
  assert.equal(
    new Set(named.playerNames.map((name) => name.toLocaleLowerCase("pl"))).size,
    3,
  );
  assert.ok(isGameState(named));
}
const named = createGame(() => 0.25, "Ala");
const namedBid = gameReducer(named, { type: "BID", player: 0, amount: 110 });
assert.ok(namedBid.log.some((event) => event.text.includes("Ala: 110 pkt.")));
const continued = gameReducer(
  { ...named, phase: "roundEnd" },
  { type: "NEXT_ROUND" },
);
assert.deepEqual(continued.playerNames, named.playerNames);
const truncated: Partial<GameState> = { ...named };
delete truncated.tricksWon;
assert.equal(isGameState(truncated), false);
const invalidNames: Partial<GameState> = { ...named, playerNames: ["Ala"] };
assert.equal(isGameState(invalidNames), false);

let state = createGame(seededRandom(42));
assert.deepEqual(
  state.hands.map((h) => h.length),
  [7, 7, 7],
);
assert.equal(state.turn, 0);
assert.equal(
  gameReducer(state, { type: "BID", player: 1, amount: 110 }),
  state,
);
assert.equal(
  gameReducer(state, { type: "BID", player: 0, amount: 105 }),
  state,
);
assert.equal(
  gameReducer(state, { type: "BID", player: 0, amount: Number.NaN }),
  state,
);
state = gameReducer(state, { type: "PASS", player: 0 });
state = gameReducer(state, { type: "PASS", player: 1 });
assert.equal(state.phase, "talon");
assert.equal(state.bidder, 2);
state = gameReducer(state, { type: "TAKE_TALON", player: 2 });
assert.equal(state.hands[2].length, 10);
assert.equal(state.talon.length, 0);
const invalid = gameReducer(state, {
  type: "EXCHANGE",
  player: 2,
  cards: [state.hands[2][0].id, state.hands[2][0].id],
});
assert.equal(invalid, state);
state = gameReducer(state, chooseAIAction(state)!);
assert.deepEqual(
  state.hands.map((h) => h.length),
  [8, 8, 8],
);

const follow = createGame();
follow.phase = "playing";
follow.turn = 0;
follow.trump = "clubs";
follow.hands[0] = [
  card("hearts", "9"),
  card("hearts", "A"),
  card("clubs", "K"),
];
follow.trick = [{ player: 2, card: card("hearts", "Q") }];
assert.deepEqual(
  legalCards(follow, 0).map((c) => c.id),
  ["hearts-A"],
);
follow.trick.push({ player: 1, card: card("clubs", "9") });
assert.deepEqual(
  legalCards(follow, 0).map((c) => c.id),
  ["hearts-9", "hearts-A"],
);
follow.hands[0] = [card("spades", "A"), card("clubs", "Q"), card("clubs", "A")];
follow.trick = [
  { player: 2, card: card("hearts", "Q") },
  { player: 1, card: card("clubs", "K") },
];
assert.deepEqual(
  legalCards(follow, 0).map((c) => c.id),
  ["clubs-A"],
);
follow.hands[0] = [card("spades", "A"), card("clubs", "Q")];
assert.deepEqual(
  legalCards(follow, 0).map((c) => c.id),
  ["clubs-Q"],
);

const meld = createGame();
meld.phase = "playing";
meld.turn = 0;
meld.hands[0] = [card("hearts", "K"), card("hearts", "Q"), card("spades", "A")];
const announced = gameReducer(meld, {
  type: "PLAY",
  player: 0,
  cardId: "hearts-Q",
});
assert.equal(announced.trump, "hearts");
assert.equal(announced.roundPoints[0], 100);
assert.equal(
  meld.roundPoints[0],
  0,
  "Reducer must not mutate the old snapshot",
);

function finishFixture(
  points: number[],
  bid: number,
  scores = [0, 0, 0],
): GameState {
  const fixture = createGame();
  fixture.phase = "trickEnd";
  fixture.bidder = 0;
  fixture.bid = bid;
  fixture.trickWinner = 1;
  fixture.hands = [[], [], []];
  fixture.roundPoints = points;
  fixture.scores = scores;
  fixture.trick = [
    { player: 0, card: card("hearts", "9") },
    { player: 1, card: card("spades", "9") },
    { player: 2, card: card("clubs", "9") },
  ];
  return gameReducer(fixture, { type: "COLLECT" });
}
assert.deepEqual(
  finishFixture([126, 35, 19], 120).result!.changes,
  [120, 40, 20],
);
assert.deepEqual(
  finishFixture([99, 0, 21], 100).result!.changes,
  [-100, 0, 20],
);
assert.deepEqual(
  finishFixture([100, 85, 35], 100, [0, 800, 0]).result!.changes,
  [100, 0, 40],
);
assert.equal(finishFixture([100, 0, 20], 100, [900, 0, 0]).winner, 0);

let rounds = 0;
for (let run = 0; run < 50; run++) {
  let game = createGame();
  let steps = 0;
  while (game.phase !== "gameOver" && steps++ < 30000) {
    const action =
      game.phase === "trickEnd"
        ? ({ type: "COLLECT" } as const)
        : game.phase === "roundEnd"
          ? ({ type: "NEXT_ROUND" } as const)
          : chooseAIAction(game);
    assert.ok(action, `No action in ${game.phase}`);
    const next = gameReducer(game, action);
    assert.notEqual(
      next,
      game,
      `Stalled in ${game.phase}, turn ${game.turn}, action ${action.type}`,
    );
    if (next.phase === "roundEnd" || next.phase === "gameOver") {
      rounds++;
      const meldTotal = next.melded
        .flat()
        .reduce(
          (sum, suit) =>
            sum + { hearts: 100, diamonds: 80, clubs: 60, spades: 40 }[suit],
          0,
        );
      if (next.result?.bombed) {
        // Runda zakończona bombą: bez punktów z lew i meldunku.
        assert.ok(
          next.roundPoints.every((p) => p === 0) || meldTotal === 0,
          `Bombed round must score 0 for the bombing side, got ${next.roundPoints}`,
        );
      } else {
        assert.equal(
          next.roundPoints.reduce((a, b) => a + b, 0),
          120 + meldTotal,
        );
        assert.equal(
          next.tricksWon.reduce((a, b) => a + b, 0),
          8,
        );
      }
    }
    const liveCards = [
      ...next.hands.flat(),
      ...next.talon,
      ...next.trick.map((p) => p.card),
    ];
    assert.equal(new Set(liveCards.map((c) => c.id)).size, liveCards.length);
    game = next;
  }
  assert.equal(game.phase, "gameOver", `Game ${run} must eventually finish`);
}
console.log(
  `All rule tests passed. Simulated 50 complete games and ${rounds} rounds.`,
);

// filterStateForClient tests
const filterTestState = createGame();
filterTestState.hands = [
  [card("hearts", "A"), card("hearts", "K")],
  [card("spades", "10"), card("spades", "9")],
  [card("clubs", "Q"), card("clubs", "J")],
];

// Player 0 (human) should see their own cards, others hidden
const filteredForPlayer0 = filterStateForClient(filterTestState, 0);
assert.equal(filteredForPlayer0.hands[0].length, 2, "Player 0 keeps own hand");
assert.equal(filteredForPlayer0.hands[0][0].id, "hearts-A", "Player 0 sees own card IDs");
assert.equal(filteredForPlayer0.hands[1].length, 2, "Player 1 hand count preserved");
assert.ok(isHiddenCard(filteredForPlayer0.hands[1][0]), "Player 1 cards are hidden");
assert.equal(filteredForPlayer0.hands[2].length, 2, "Player 2 hand count preserved");
assert.ok(isHiddenCard(filteredForPlayer0.hands[2][0]), "Player 2 cards are hidden");

// Global state (scores, phase, etc.) should be intact
assert.equal(filteredForPlayer0.phase, filterTestState.phase);
assert.deepEqual(filteredForPlayer0.scores, filterTestState.scores);
assert.deepEqual(filteredForPlayer0.roundPoints, filterTestState.roundPoints);
assert.equal(filteredForPlayer0.trump, filterTestState.trump);
assert.equal(filteredForPlayer0.bid, filterTestState.bid);

// Player 1 should see their own cards, others hidden
const filteredForPlayer1 = filterStateForClient(filterTestState, 1);
assert.equal(filteredForPlayer1.hands[1].length, 2);
assert.equal(filteredForPlayer1.hands[1][0].id, "spades-10");
assert.ok(isHiddenCard(filteredForPlayer1.hands[0][0]));
assert.ok(isHiddenCard(filteredForPlayer1.hands[2][0]));

// Player 2 should see their own cards, others hidden
const filteredForPlayer2 = filterStateForClient(filterTestState, 2);
assert.equal(filteredForPlayer2.hands[2].length, 2);
assert.equal(filteredForPlayer2.hands[2][0].id, "clubs-Q");
assert.ok(isHiddenCard(filteredForPlayer2.hands[0][0]));
assert.ok(isHiddenCard(filteredForPlayer2.hands[1][0]));

// Original state must not be mutated
assert.equal(filterTestState.hands[1][0].id, "spades-10", "Original state unchanged");
assert.equal(filterTestState.hands[2][0].id, "clubs-Q", "Original state unchanged");

console.log("filterStateForClient tests passed.");

// Transport loopback stale-closure test
{
  // Create a state where it's AI's turn (player 1)
  let currentState = createGame();
  currentState.turn = 1; // AI's turn
  currentState.phase = "bidding";
  currentState.bidder = 0;
  currentState.bid = 100;
  currentState.passed = [false, false, false];

  let dispatchedActions: ReturnType<typeof createLoopbackTransport> extends { send: (a: infer A) => void } ? A : never[] = [];

  const transport = createLoopbackTransport({
    localPlayerId: 0,
    aiLevels: ["hard", "hard"],
    random: () => 0.5,
    getState: () => currentState,
    applyAction: (action) => {
      dispatchedActions.push(action);
      currentState = gameReducer(currentState, action);
      return currentState;
    },
    getSpeed: () => "fast",
  });

  transport.init(0);

  // Wait for AI to act (delay is max(950, 300) = 950ms for bidding with fast speed)
  await new Promise((r) => setTimeout(r, 1100));

  // Verify AI action was dispatched and state advanced
  assert.ok(dispatchedActions.length > 0, "AI should have acted");
  const firstAction = dispatchedActions[0];
  assert.ok(firstAction.type === "BID" || firstAction.type === "PASS", "AI should bid or pass");

  // Simulate state change from outside (like a new render)
  // The transport's getState should see the updated state
  const stateAfterFirstAI = currentState;
  const stateChanged = stateAfterFirstAI.bid !== 100 || stateAfterFirstAI.passed[1];
  assert.ok(stateChanged, "State should have mutated from initial");

  // Advance to next AI turn (player 2)
  currentState.turn = 2;
  currentState.phase = "bidding";
  await new Promise((r) => setTimeout(r, 1100));

  assert.ok(dispatchedActions.length >= 2, "Second AI should have acted");

  transport.destroy();
  console.log("Transport stale-closure test passed.");
}
