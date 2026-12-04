import assert from "node:assert/strict";
import {
  beats,
  CARD_POINTS,
  chooseAIAction,
  createDeck,
  createGame,
  gameReducer,
  isGameState,
  legalCards,
  maxBid,
  type Card,
  type GameState,
  type Rank,
  type Suit,
} from "../src/game";

const card = (suit: Suit, rank: Rank): Card => ({
  id: `${suit}-${rank}`,
  suit,
  rank,
});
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

let state = createGame();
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
