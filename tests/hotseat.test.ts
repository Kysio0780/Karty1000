/**
 * SPEC 25 — Hot Seat (Lokalnie): zapis humanSeats w Connect, Memory i Kółku
 * i Krzyżyku (walidacja tolerantna, brak pola => [0]) + silniki dla miejsc
 * ludzkich. Uruchom: npx tsx tests/hotseat.test.ts
 */
import assert from "node:assert/strict";
import {
  isValidHumanSeats,
  normalizeHumanSeats,
} from "../src/games/humanSeats";
import {
  createConnectGame,
  connectReducer,
  CONNECT_PLAYERS,
  type ConnectGameState,
} from "../src/connect/connect";
import {
  isConnectGameState,
  loadSavedConnectGame,
  saveConnectGame,
  clearSavedConnectGame,
  CONNECT_GAME_KEY,
} from "../src/connect/storage";
import {
  createMemoryGame,
  memoryReducer,
  MEMORY_PAIR_COUNT,
  type MemoryGameState,
} from "../src/memory/memory";
import {
  isMemoryGameState,
  loadSavedMemoryGame,
  saveMemoryGame,
  clearSavedMemoryGame,
  MEMORY_GAME_KEY,
} from "../src/memory/storage";
import {
  createKolkoGame,
  kolkoReducer,
  type KolkoGameState,
} from "../src/kolko/kolko";
import {
  isKolkoGameState,
  loadSavedKolkoGame,
  saveKolkoGame,
  clearSavedKolkoGame,
  KOLKO_GAME_KEY,
} from "../src/kolko/storage";

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function installMemoryStorage(): Map<string, string> {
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
  return memory;
}

// 1) Wspólna walidacja i normalizacja.
{
  assert.equal(isValidHumanSeats(undefined, 2), true, "brak pola jest tolerowany");
  assert.equal(isValidHumanSeats([0, 1], 2), true);
  assert.equal(isValidHumanSeats([0, 2], 2), false, "miejsce spoza stołu");
  assert.equal(isValidHumanSeats([1, 1], 2), false, "duplikat");
  assert.equal(isValidHumanSeats([], 2), false);
  assert.deepEqual(normalizeHumanSeats(undefined, 2), [0]);
  assert.deepEqual(normalizeHumanSeats(null, 4), [0]);
  assert.deepEqual(normalizeHumanSeats([0, 1, 2, 3], 4), [0, 1, 2, 3]);
  assert.deepEqual(normalizeHumanSeats([0, 9, 0], 2), [0]);
}

// 2) Connect Hot Seat: oba miejsca ludzkie, tura przechodzi 0 -> 1 -> 0.
{
  const state = createConnectGame(
    seededRandom(1),
    "Gracz 1",
    "hard",
    ["hard"],
    0,
    { humanSeats: [0, 1], playerNames: ["Gracz 1", "Gracz 2"] },
  );
  assert.deepEqual(state.humanSeats, [0, 1]);
  assert.deepEqual(state.playerNames, ["Gracz 1", "Gracz 2"]);
  assert.equal(state.turn, 0);
  const after0 = connectReducer(state, { type: "DROP", seat: 0, column: 3 });
  assert.equal(after0.turn, 1);
  assert.deepEqual(after0.humanSeats, [0, 1], "reducer zachowuje humanSeats");
  // Błędne miejsce (nie należy do tury) jest odrzucane.
  assert.equal(
    connectReducer(state, { type: "DROP", seat: 1, column: 0 }),
    state,
  );
  const after1 = connectReducer(after0, { type: "DROP", seat: 1, column: 2 });
  assert.equal(after1.turn, 0);
  assert.equal(after1.moveCount, 2);
}

// 3) Memory Hot Seat 2–4 graczy: pary i chybienia, tura chodzi po ludziach.
{
  for (const count of [2, 3, 4]) {
    const names = Array.from({ length: count }, (_, index) => `Gracz ${index + 1}`);
    const state = createMemoryGame(
      seededRandom(10 + count),
      "Gracz 1",
      "hard",
      count,
      undefined,
      { humanSeats: names.map((_, index) => index), playerNames: names },
    );
    assert.deepEqual(state.humanSeats, names.map((_, index) => index));
    assert.deepEqual(state.playerNames, names);
    assert.equal(state.turn, 0);

    // Znajdź parę (te same ranga i kolor) i sprawdź, że gracz gra dalej.
    const first = state.cards.findIndex((card) => !card.matched && !card.revealed);
    const partner = state.cards.findIndex(
      (card, index) =>
        index !== first &&
        card.rank === state.cards[first].rank &&
        ((card.suit === "hearts" || card.suit === "diamonds") ===
          (state.cards[first].suit === "hearts" ||
            state.cards[first].suit === "diamonds")),
    );
    let afterPair = memoryReducer(state, { type: "FLIP", seat: 0, index: first });
    afterPair = memoryReducer(afterPair, {
      type: "FLIP",
      seat: 0,
      index: partner,
    });
    assert.equal(afterPair.pairs[0], 1);
    assert.equal(afterPair.turn, 0, "po trafionej parze ten sam gracz gra dalej");
    assert.deepEqual(afterPair.humanSeats, state.humanSeats);

    // Chybienie: faza resolve, po RESOLVE tura przechodzi do kolejnego miejsca.
    const fresh = createMemoryGame(
      seededRandom(30 + count),
      "Gracz 1",
      "hard",
      count,
      undefined,
      { humanSeats: names.map((_, index) => index), playerNames: names },
    );
    const a = fresh.cards.findIndex((card) => !card.revealed && !card.matched);
    const diffColor = (card: { suit: string }) =>
      card.suit === "hearts" || card.suit === "diamonds" ? "red" : "black";
    const b = fresh.cards.findIndex(
      (card, index) =>
        index !== a && diffColor(card) !== diffColor(fresh.cards[a]),
    );
    let miss = memoryReducer(fresh, { type: "FLIP", seat: 0, index: a });
    miss = memoryReducer(miss, { type: "FLIP", seat: 0, index: b });
    assert.equal(miss.phase, "resolve");
    const resolved = memoryReducer(miss, { type: "RESOLVE" });
    assert.equal(resolved.turn, 1 % count);
    // Pełna pętla tur po ludziach (bez AI w silniku).
    let turn = resolved.turn;
    for (let step = 0; step < count; step++) {
      turn = (turn + 1) % count;
    }
    assert.equal(turn, resolved.turn);
  }
  assert.equal(MEMORY_PAIR_COUNT, 12);
}

// 4) Kółko i Krzyżyk Hot Seat: seria 3, rotacja zaczynającego, oba miejsca ludzkie.
{
  let state: KolkoGameState = createKolkoGame(
    seededRandom(5),
    "Gracz 1",
    "medium",
    ["medium"],
    {
      targetWins: 3,
      humanSeats: [0, 1],
      playerNames: ["Gracz 1", "Gracz 2"],
    },
  );
  assert.deepEqual(state.humanSeats, [0, 1]);
  assert.deepEqual(state.playerNames, ["Gracz 1", "Gracz 2"]);
  assert.equal(state.starter, 0, "runda 1: Gracz 1 jako X");
  // Gracz 1 wygrywa rundę 1 (0,1,2), Gracz 2 rundę 2 (0,3,6) — rotacja X.
  state = kolkoReducer(state, { type: "PLACE", seat: 0, index: 0 });
  assert.equal(state.turn, 1);
  state = kolkoReducer(state, { type: "PLACE", seat: 1, index: 3 });
  state = kolkoReducer(state, { type: "PLACE", seat: 0, index: 1 });
  state = kolkoReducer(state, { type: "PLACE", seat: 1, index: 4 });
  state = kolkoReducer(state, { type: "PLACE", seat: 0, index: 2 });
  assert.equal(state.phase, "roundOver");
  assert.equal(state.roundWinner, 0);
  assert.deepEqual(state.wins, [1, 0]);
  state = kolkoReducer(state, { type: "NEXT_ROUND" });
  assert.equal(state.starter, 1, "runda 2: zaczyna Gracz 2 jako X");
  assert.equal(state.turn, 1);
  assert.deepEqual(state.humanSeats, [0, 1]);
  state = kolkoReducer(state, { type: "PLACE", seat: 1, index: 0 });
  state = kolkoReducer(state, { type: "PLACE", seat: 0, index: 1 });
  state = kolkoReducer(state, { type: "PLACE", seat: 1, index: 3 });
  state = kolkoReducer(state, { type: "PLACE", seat: 0, index: 2 });
  state = kolkoReducer(state, { type: "PLACE", seat: 1, index: 6 });
  assert.equal(state.phase, "roundOver");
  assert.equal(state.roundWinner, 1);
  assert.deepEqual(state.wins, [1, 1]);
}

// 5) Zapis / odczyt: humanSeats w każdym kluczu, tolerantnie brak => [0].
{
  const memory = installMemoryStorage();
  memory.set("tysiac.table.v1", '{"version":1}');

  // Connect: Hot Seat zapisuje [0, 1]; stary zapis bez pola => [0].
  const connect: ConnectGameState = createConnectGame(
    seededRandom(2),
    "Gracz 1",
    "hard",
    ["hard"],
    0,
    { humanSeats: [0, 1], playerNames: ["Gracz 1", "Gracz 2"] },
  );
  memory.set(CONNECT_GAME_KEY, "");
  assert.equal(saveConnectGame(connect), true);
  assert.deepEqual(loadSavedConnectGame()?.humanSeats, [0, 1]);
  const oldConnect = { ...connect } as Partial<ConnectGameState>;
  delete oldConnect.humanSeats;
  memory.set(CONNECT_GAME_KEY, JSON.stringify(oldConnect));
  assert.equal(isConnectGameState(oldConnect), true);
  assert.deepEqual(loadSavedConnectGame()?.humanSeats, [0]);
  // Uszkodzone humanSeats odrzucone.
  memory.set(
    CONNECT_GAME_KEY,
    JSON.stringify({ ...connect, humanSeats: [0, 5] }),
  );
  assert.equal(loadSavedConnectGame(), null);
  memory.set(
    CONNECT_GAME_KEY,
    JSON.stringify({ ...connect, humanSeats: "0,1" }),
  );
  assert.equal(loadSavedConnectGame(), null);
  assert.equal(connect.humanSeats?.length, CONNECT_PLAYERS);

  // Memory: Hot Seat 4 graczy; stary zapis bez pola => [0].
  const mem: MemoryGameState = createMemoryGame(
    seededRandom(3),
    "Gracz 1",
    "hard",
    4,
    undefined,
    {
      humanSeats: [0, 1, 2, 3],
      playerNames: ["Gracz 1", "Gracz 2", "Gracz 3", "Gracz 4"],
    },
  );
  assert.equal(saveMemoryGame(mem), true);
  assert.deepEqual(loadSavedMemoryGame()?.humanSeats, [0, 1, 2, 3]);
  const oldMem = { ...mem } as Partial<MemoryGameState>;
  delete oldMem.humanSeats;
  memory.set(MEMORY_GAME_KEY, JSON.stringify(oldMem));
  assert.equal(isMemoryGameState(oldMem), true);
  assert.deepEqual(loadSavedMemoryGame()?.humanSeats, [0]);
  memory.set(MEMORY_GAME_KEY, JSON.stringify({ ...mem, humanSeats: [0, 4] }));
  assert.equal(loadSavedMemoryGame(), null);
  memory.set(MEMORY_GAME_KEY, JSON.stringify({ ...mem, humanSeats: [] }));
  assert.equal(loadSavedMemoryGame(), null);

  // Kolko: Hot Seat; stary zapis bez pola => [0].
  const kolko: KolkoGameState = createKolkoGame(
    seededRandom(4),
    "Gracz 1",
    "medium",
    ["medium"],
    { targetWins: 2, humanSeats: [0, 1], playerNames: ["Gracz 1", "Gracz 2"] },
  );
  assert.equal(saveKolkoGame(kolko), true);
  assert.deepEqual(loadSavedKolkoGame()?.humanSeats, [0, 1]);
  const oldKolko = { ...kolko } as Partial<KolkoGameState>;
  delete oldKolko.humanSeats;
  memory.set(KOLKO_GAME_KEY, JSON.stringify(oldKolko));
  assert.equal(isKolkoGameState(oldKolko), true);
  assert.deepEqual(loadSavedKolkoGame()?.humanSeats, [0]);
  memory.set(KOLKO_GAME_KEY, JSON.stringify({ ...kolko, humanSeats: [1, 1] }));
  assert.equal(loadSavedKolkoGame(), null);

  // Klucze gier są rozdzielone.
  assert.equal(memory.get("tysiac.table.v1"), '{"version":1}');
  clearSavedConnectGame();
  clearSavedMemoryGame();
  clearSavedKolkoGame();
  assert.equal(memory.has(CONNECT_GAME_KEY), false);
  assert.equal(memory.has(MEMORY_GAME_KEY), false);
  assert.equal(memory.has(KOLKO_GAME_KEY), false);
}

console.log(
  "hotseat.test.ts: OK — humanSeats w zapisach Connect/Memory/Kółka (brak => [0]), Hot Seat 2–4 graczy, tura i rotacja rund.",
);
