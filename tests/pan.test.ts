import assert from "node:assert/strict";
import { createDeck, type Card, type Rank, type Suit } from "../src/game";
import {
  choosePanAIAction,
  createPanGame,
  panLegalPlays,
  panRankValue,
  panReducer,
  panStackTop,
  panTakeCount,
  PAN_HEART_NINE,
  PAN_LETTERS,
  type PanGameState,
} from "../src/pan/pan";
import {
  isPanGameState,
  PAN_GAME_KEY,
  clearSavedPanGame,
  loadPanGame,
  savePanGame,
} from "../src/pan/storage";
import { DEFAULT_GAME_ID, GAMES, getGame, isGameId } from "../src/games/registry";
import { DEFAULT_SETTINGS, SETTINGS_KEY } from "../src/storage";

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const card = (suit: Suit, rank: Rank): Card => ({
  id: `${suit}-${rank}`,
  suit,
  rank,
});
const heartNine = card("hearts", "9");

// ── Rejestr gier i ustawienia (menu startowe) ────────────────────────────
assert.ok(GAMES.length >= 2);
const tysiac = getGame("tysiac");
const pan = getGame("pan");
assert.equal(tysiac.storageKey, "tysiac.table.v1");
assert.equal(pan.storageKey, PAN_GAME_KEY);
assert.equal(tysiac.status, "gotowa");
assert.equal(pan.status, "gotowa");
assert.notEqual(tysiac.storageKey, pan.storageKey);
assert.equal(DEFAULT_GAME_ID, "tysiac");
assert.equal(DEFAULT_SETTINGS.lastGame, "tysiac");
assert.equal(isGameId("pan"), true);
assert.equal(isGameId("tysiac"), true);
assert.equal(isGameId("warcaby"), true);
assert.equal(isGameId("kropki"), true);
assert.equal(isGameId(undefined), false);
assert.equal(SETTINGS_KEY, "tysiac.settings.v1");

// ── Starszeństwo kart Pana ───────────────────────────────────────────────
assert.deepEqual(
  ["9", "10", "J", "Q", "K", "A"].map((rank) => panRankValue(rank as Rank)),
  [0, 1, 2, 3, 4, 5],
);
assert.ok(panRankValue("10") > panRankValue("9"));
assert.ok(panRankValue("A") > panRankValue("K"));

// ── Rozdanie: talia 24 kart, 9♥ na spodzie stosu ─────────────────────────
for (const playerCount of [2, 3, 4]) {
  for (let run = 0; run < 40; run++) {
    const game = createPanGame(
      seededRandom(run * 13 + playerCount),
      "Ala",
      "hard",
      playerCount,
    );
    assert.equal(game.playerCount, playerCount);
    assert.equal(game.playerNames.length, playerCount);
    assert.equal(new Set(game.playerNames).size, playerCount);
    assert.equal(game.phase, "playing");
    assert.equal(game.letters.length, playerCount);
    assert.deepEqual(game.letters, new Array(playerCount).fill(0));
    assert.equal(game.stack[0].id, PAN_HEART_NINE);
    const allCards = [...game.hands.flat(), ...game.stack];
    assert.equal(allCards.length, 24);
    assert.equal(new Set(allCards.map((item) => item.id)).size, 24);
    assert.ok(
      !game.hands.some((hand) =>
        hand.some((item) => item.id === PAN_HEART_NINE),
      ),
    );
    assert.notEqual(game.turn, game.starter);
    assert.ok(game.hands[game.turn].length > 0);
    assert.ok(isPanGameState(game));
    // Gracz z 9♥ otwiera stos: traci tylko tę kartę (a przy czterech 9 — trzy na stosie).
    assert.equal(
      game.hands[game.starter].length + game.stack.length - 1,
      24 / playerCount - 1,
    );
  }
}

const deck = createDeck();
assert.equal(deck.length, 24);
assert.equal(new Set(deck.map((item) => item.id)).size, 24);

// ── Legalne wyłożenia ────────────────────────────────────────────────────
function fixture(
  hands: Card[][],
  stack: Card[],
  turn = 0,
): PanGameState {
  const state = createPanGame(seededRandom(7), "Ala", "hard");
  state.hands = hands;
  state.stack = stack;
  state.turn = turn;
  state.phase = "playing";
  state.result = null;
  return state;
}

const bareNine = fixture(
  [
    [card("spades", "9"), card("clubs", "9"), card("diamonds", "9"), card("spades", "K")],
    [card("hearts", "A")],
    [card("clubs", "A")],
  ],
  [heartNine],
);
const bareNinePlays = panLegalPlays(bareNine, 0);
assert.ok(bareNinePlays.some((play) => play.kind === "nines"));
assert.equal(bareNinePlays.filter((play) => play.kind === "nines").length, 1);
assert.equal(
  bareNinePlays.filter((play) => play.kind === "single").length,
  4,
);

const seniority = fixture(
  [
    [card("spades", "9"), card("spades", "10"), card("spades", "A")],
    [card("hearts", "A")],
    [card("clubs", "A")],
  ],
  [heartNine, card("hearts", "K")],
);
const seniorityPlays = panLegalPlays(seniority, 0);
assert.deepEqual(
  seniorityPlays
    .filter((play) => play.kind === "single")
    .map((play) => play.cards[0].rank),
  ["A"],
);

const fourOfAKind = fixture(
  [
    [
      card("spades", "10"),
      card("hearts", "10"),
      card("clubs", "10"),
      card("diamonds", "10"),
      card("spades", "9"),
    ],
    [card("hearts", "A")],
    [card("clubs", "A")],
  ],
  [heartNine, card("hearts", "10")],
);
const fourPlays = panLegalPlays(fourOfAKind, 0);
assert.ok(fourPlays.some((play) => play.kind === "four"));
assert.equal(fourPlays.filter((play) => play.kind === "four")[0].cards[0].rank, "10");
// 9 jest młodsza od 10 na stosie — pojedynczo wchodzą tylko 10.
assert.deepEqual(
  fourPlays
    .filter((play) => play.kind === "single")
    .map((play) => play.cards[0].rank)
    .sort(),
  ["10", "10", "10", "10"],
);

// ── Ruch: pojedyncza karta i czwórka trafiają na stos ────────────────────
const playFourState = panReducer(fourOfAKind, {
  type: "PLAY",
  player: 0,
  cardIds: ["spades-10", "hearts-10", "clubs-10", "diamonds-10"],
});
assert.equal(playFourState.hands[0].length, 1);
assert.equal(playFourState.stack.length, 6);
assert.equal(panStackTop(playFourState).rank, "10");
assert.equal(playFourState.turn, 1);

// Kolejność stosu: nowa karta zawsze na końcu (wierzch), starsze zostają pod nią.
const aiTurn = fixture(
  [
    [card("hearts", "9")],
    [card("spades", "A"), card("spades", "K")],
    [card("clubs", "K")],
  ],
  [heartNine, card("hearts", "K")],
  1,
);
const aiPlay = panReducer(aiTurn, {
  type: "PLAY",
  player: 1,
  cardIds: ["spades-A"],
});
assert.equal(aiPlay.stack.length, 3);
assert.deepEqual(
  aiPlay.stack.map((item) => item.id),
  [PAN_HEART_NINE, "hearts-K", "spades-A"],
);
assert.equal(panStackTop(aiPlay).id, "spades-A");
assert.equal(panStackTop(aiPlay).rank, "A");
assert.equal(aiPlay.hands[1].length, 1);

const wrongPlayer = panReducer(fourOfAKind, {
  type: "PLAY",
  player: 1,
  cardIds: ["hearts-A"],
});
assert.equal(wrongPlayer, fourOfAKind);

const tooYoung = panReducer(seniority, {
  type: "PLAY",
  player: 0,
  cardIds: ["spades-9"],
});
assert.equal(tooYoung, seniority);

// ── Bieranie: 3 wierzchnie karty, 9♥ zostaje na spodzie ──────────────────
const takeState = fixture(
  [
    [card("spades", "9")],
    [card("hearts", "A"), card("clubs", "A")],
    [card("diamonds", "A")],
  ],
  [
    heartNine,
    card("hearts", "10"),
    card("hearts", "J"),
    card("hearts", "Q"),
    card("hearts", "K"),
    card("hearts", "A"),
  ],
);
assert.equal(panTakeCount(takeState), 3);
const afterTake = panReducer(takeState, { type: "TAKE", player: 0 });
assert.equal(afterTake.stack.length, 3);
assert.equal(afterTake.stack[0].id, PAN_HEART_NINE);
assert.equal(afterTake.hands[0].length, 4);
assert.deepEqual(
  afterTake.hands[0].map((item) => item.rank).sort(),
  ["9", "A", "K", "Q"].sort(),
);
assert.equal(afterTake.turn, 1);

const cleanTake = fixture(
  [
    [card("spades", "9")],
    [card("hearts", "A")],
    [card("diamonds", "A")],
  ],
  [heartNine],
);
assert.equal(panTakeCount(cleanTake), 0);
const afterCleanTake = panReducer(cleanTake, { type: "TAKE", player: 0 });
assert.equal(afterCleanTake.stack.length, 1);
assert.equal(afterCleanTake.stack[0].id, PAN_HEART_NINE);
assert.equal(afterCleanTake.hands[0].length, 1);
assert.ok(
  afterCleanTake.log.some((event) => event.text.includes("na czysto")),
);

// ── Koniec rozdania: litera i rozdanie bez litery ────────────────────────
const lastWithCards = fixture(
  [
    [card("spades", "A"), card("spades", "K")],
    [],
    [],
  ],
  [heartNine],
);
const loserRound = panReducer(lastWithCards, {
  type: "PLAY",
  player: 0,
  cardIds: ["spades-A"],
});
assert.equal(loserRound.phase, "roundEnd");
assert.deepEqual(loserRound.letters, [1, 0, 0]);
assert.equal(loserRound.result?.letter, 0);
assert.equal(loserRound.result?.letterIndex, 0);
assert.equal(PAN_LETTERS[loserRound.result!.letterIndex], "P");

const lastEmpties = fixture(
  [
    [card("spades", "A")],
    [],
    [],
  ],
  [heartNine],
);
const noLetterRound = panReducer(lastEmpties, {
  type: "PLAY",
  player: 0,
  cardIds: ["spades-A"],
});
assert.equal(noLetterRound.phase, "roundEnd");
assert.equal(noLetterRound.result?.letter, null);
assert.deepEqual(noLetterRound.letters, [0, 0, 0]);

const nextRound = panReducer(
  loserRound,
  { type: "NEXT_ROUND" },
  seededRandom(3),
);
assert.equal(nextRound.phase, "playing");
assert.equal(nextRound.round, 2);
assert.deepEqual(nextRound.letters, [1, 0, 0]);
assert.equal(nextRound.stack[0].id, PAN_HEART_NINE);
assert.equal([...nextRound.hands.flat(), ...nextRound.stack].length, 24);
assert.equal(
  panReducer(loserRound, { type: "NEXT_ROUND" }, seededRandom(3)).round,
  2,
);
assert.equal(
  panReducer(nextRound, { type: "NEXT_ROUND" }, seededRandom(3)),
  nextRound,
);

// ── Komplet P-A-N kończy partię ──────────────────────────────────────────
const nearlyOut = fixture(
  [
    [card("spades", "A"), card("spades", "K")],
    [],
    [],
  ],
  [heartNine],
);
nearlyOut.letters = [2, 1, 0];
const gameOver = panReducer(nearlyOut, {
  type: "PLAY",
  player: 0,
  cardIds: ["spades-A"],
});
assert.equal(gameOver.phase, "gameOver");
assert.deepEqual(gameOver.letters, [3, 1, 0]);
assert.equal(gameOver.result?.letterIndex, 2);
assert.equal(PAN_LETTERS[gameOver.result!.letterIndex], "N");
assert.equal(gameOver.winner, 2);

// ── AI zawsze gra legalnie, także na ostatnim miejscu ────────────────────
for (let run = 0; run < 20; run++) {
  let state = createPanGame(seededRandom(run + 100), "Ala", "medium");
  for (let step = 0; step < 400 && state.phase === "playing"; step++) {
    const action = choosePanAIAction(
      state,
      state.turn,
      "medium",
      seededRandom(run * 1000 + step),
    );
    assert.ok(action);
    const next = panReducer(state, action!, seededRandom(step));
    assert.notEqual(next, state);
    state = next;
  }
}

// ── Pełne partie: zawsze się kończą, litery i 9♥ są spójne ───────────────
for (let seed = 1; seed <= 24; seed++) {
  let state = createPanGame(seededRandom(seed), "Ala", "hard");
  let steps = 0;
  while (state.phase !== "gameOver" && steps < 20000) {
    steps++;
    if (state.phase === "roundEnd") {
      state = panReducer(
        state,
        { type: "NEXT_ROUND" },
        seededRandom(seed + steps),
      );
      continue;
    }
    const action = choosePanAIAction(
      state,
      state.turn,
      "hard",
      seededRandom(seed * 31 + steps),
    );
    assert.ok(action);
    const next = panReducer(state, action!, seededRandom(seed + steps * 7));
    assert.notEqual(next, state);
    assert.equal(next.stack[0].id, PAN_HEART_NINE);
    assert.ok(
      !next.hands.some((hand) =>
        hand.some((item) => item.id === PAN_HEART_NINE),
      ),
    );
    assert.equal([...next.hands.flat(), ...next.stack].length, 24);
    state = next;
  }
  assert.equal(state.phase, "gameOver");
  assert.ok(steps < 20000);
  assert.ok(state.letters.some((letters) => letters >= PAN_LETTERS.length));
  assert.ok(state.letters.every((letters) => letters <= PAN_LETTERS.length));
  assert.ok(isPanGameState(state));
}

// ── Walidacja zapisu pan.table.v1 ────────────────────────────────────────
const validSave = createPanGame(seededRandom(11), "Ala", "hard");
assert.equal(isPanGameState(validSave), true);
const noStack: Partial<PanGameState> = { ...validSave };
delete noStack.stack;
assert.equal(isPanGameState(noStack), false);
assert.equal(
  isPanGameState({ ...validSave, letters: [1] }),
  false,
);
assert.equal(
  isPanGameState({ ...validSave, hands: validSave.hands.slice(0, 2) }),
  false,
);
assert.equal(isPanGameState({ ...validSave, phase: "bidding" }), false);
assert.equal(isPanGameState({ ...validSave, playerCount: 9 }), false);

// ── Zapis Pana nie dotyka zapisu Tysiąca (osobny klucz) ──────────────────
const memory = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, value);
  },
  removeItem: (key: string) => {
    memory.delete(key);
  },
  clear: () => memory.clear(),
  key: () => null,
  length: 0,
} as Storage;
memory.set("tysiac.table.v1", "{\"version\":1}");
assert.equal(savePanGame(validSave), true);
assert.equal(memory.get(PAN_GAME_KEY), JSON.stringify(validSave));
assert.equal(memory.get("tysiac.table.v1"), "{\"version\":1}");
const loaded = loadPanGame("Ala", "hard");
assert.equal(loaded.gameId, validSave.gameId);
assert.equal(loaded.playerCount, validSave.playerCount);
memory.set(PAN_GAME_KEY, "{broken");
assert.notEqual(loadPanGame("Ala", "hard").gameId, validSave.gameId);
clearSavedPanGame();
assert.equal(memory.has(PAN_GAME_KEY), false);
assert.equal(memory.get("tysiac.table.v1"), "{\"version\":1}");

console.log("pan.test.ts: OK — reguły, EOF, symulacje i zapis Pana.");
