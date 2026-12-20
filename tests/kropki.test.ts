/**
 * Testy gry „Kropki" (SPEC 30): rejestr, silnik (bazy, zakazy, wyniki),
 * AI easy/medium, zapis kropki.table.v1 i walidacja configu Wi-Fi.
 */
import assert from "node:assert/strict";
import {
  chooseKropkiAIAction,
} from "../src/kropki/ai";
import {
  createKropkiGame,
  isKropkiAiLevel,
  kropkiApplyPlacement,
  kropkiCapturedSet,
  kropkiColorForSeat,
  kropkiIsForbiddenPoint,
  kropkiKey,
  kropkiLegalPlacements,
  kropkiReducer,
  kropkiSeatToMove,
  normalizeKropkiBoardSize,
  normalizeKropkiDifficulty,
  normalizeKropkiLinkDistance,
  type KropkiAction,
  type KropkiColor,
  type KropkiGameState,
} from "../src/kropki/kropki";
import {
  clearSavedKropkiGame,
  isKropkiGameState,
  KROPKI_GAME_KEY,
  loadSavedKropkiGame,
  normalizeKropkiState,
  saveKropkiGame,
} from "../src/kropki/storage";
import { GAMES, getGame, isGameId } from "../src/games/registry";
import { isGameConfig } from "../src/network/lobbySession";

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function fresh(
  options: {
    boardSize?: 15 | 20;
    linkDistance?: 1 | 2;
    humanSeats?: number[];
  } = {},
): KropkiGameState {
  return createKropkiGame(
    () => 0.5,
    "Ala",
    "medium",
    ["medium"],
    {
      boardSize: options.boardSize ?? 15,
      linkDistance: options.linkDistance ?? 1,
      playerNames: ["Ala", "Bob"],
      humanSeats: options.humanSeats ?? [0],
    },
  );
}

function withDots(
  state: KropkiGameState,
  entries: Array<[number, number, KropkiColor]>,
  turn: KropkiColor,
): KropkiGameState {
  const next: KropkiGameState = structuredClone(state);
  for (const [x, y, color] of entries) {
    next.dots[kropkiKey(x, y)] = color;
  }
  next.turn = turn;
  return next;
}

const place = (seat: number, x: number, y: number): KropkiAction => ({
  type: "PLACE",
  seat,
  x,
  y,
});

/* ── Rejestr gier (kategoria Inne) ──────────────────────────────────── */
{
  const entry = getGame("kropki");
  assert.equal(entry.id, "kropki");
  assert.equal(entry.name, "Kropki");
  assert.equal(entry.category, "inne");
  assert.equal(entry.status, "gotowa");
  assert.equal(entry.storageKey, KROPKI_GAME_KEY);
  assert.equal(entry.storageKey, "kropki.table.v1");
  assert.equal(isGameId("kropki"), true);
  assert.ok(GAMES.some((game) => game.id === "kropki"));
  assert.equal(
    new Set(GAMES.map((game) => game.storageKey)).size,
    GAMES.length,
    "każda gra ma osobny klucz zapisu",
  );
}

/* ── Stan początkowy i normalizacja ustawień ────────────────────────── */
{
  const state = fresh();
  assert.equal(state.version, "kropki.table.v1");
  assert.equal(state.gameId, "kropki");
  assert.equal(state.playerCount, 2);
  assert.equal(state.phase, "playing");
  assert.deepEqual(state.playerNames, ["Ala", "Bob"]);
  assert.equal(state.boardSize, 15);
  assert.equal(state.linkDistance, 1);
  assert.equal(state.turn, "red");
  assert.equal(kropkiSeatToMove(state), 0);
  assert.deepEqual(state.dots, {});
  assert.deepEqual(state.territories, []);
  assert.deepEqual(state.score, { red: 0, blue: 0 });
  assert.equal(state.winner, null);
  assert.equal(state.winReason, null);
  assert.equal(state.lastMove, null);
  assert.deepEqual(state.moveHistory, []);
  assert.deepEqual(state.humanSeats, [0]);
  assert.deepEqual(state.aiLevels, ["medium"]);
  assert.ok(state.log.length >= 1);
  assert.equal(state.eventId, state.log.length);

  const defaults = createKropkiGame(Math.random, "Ala", "hard");
  assert.equal(defaults.boardSize, 20, "domyślna plansza 20×20");
  assert.equal(defaults.linkDistance, 1, "domyślne łączenie na 1 kratkę");
  assert.equal(defaults.aiLevels?.[0], "medium", "hard → medium");

  const hot = createKropkiGame(Math.random, "Ala", "easy", ["easy"], {
    humanSeats: [0, 1],
    playerNames: ["Ala", "Bob"],
    boardSize: 15,
    linkDistance: 2,
    gameNumber: 2,
  });
  assert.equal(hot.boardSize, 15);
  assert.equal(hot.linkDistance, 2);
  assert.deepEqual(hot.humanSeats, [0, 1]);
  assert.equal(hot.gameNumber, 2);
  assert.equal(hot.aiLevels?.[0], "easy");

  assert.equal(normalizeKropkiDifficulty("easy"), "easy");
  assert.equal(normalizeKropkiDifficulty("medium"), "medium");
  assert.equal(normalizeKropkiDifficulty("master"), "medium");
  assert.equal(normalizeKropkiDifficulty("random"), "medium");
  assert.equal(isKropkiAiLevel("easy"), true);
  assert.equal(isKropkiAiLevel("hard"), false);
  assert.equal(normalizeKropkiBoardSize(15), 15);
  assert.equal(normalizeKropkiBoardSize(20), 20);
  assert.equal(normalizeKropkiBoardSize(undefined), 20);
  assert.equal(normalizeKropkiLinkDistance(2), 2);
  assert.equal(normalizeKropkiLinkDistance(undefined), 1);
  assert.equal(kropkiColorForSeat(0), "red");
  assert.equal(kropkiColorForSeat(1), "blue");
}

/* ── Podstawowe ruchu: tura, zajęte pole, zły gracz ─────────────────── */
{
  const start = fresh();
  const wrongSeat = kropkiReducer(start, place(1, 0, 0));
  assert.equal(wrongSeat, start, "ruch gracza, który nie ma tury, jest odrzucany");

  const afterRed = kropkiReducer(start, place(0, 3, 4));
  assert.notEqual(afterRed, start);
  assert.equal(afterRed.dots["3,4"], "red");
  assert.equal(afterRed.turn, "blue");
  assert.equal(afterRed.lastMove?.x, 3);
  assert.equal(afterRed.lastMove?.y, 4);
  assert.equal(afterRed.moveHistory.length, 1);

  const occupied = kropkiReducer(afterRed, place(1, 3, 4));
  assert.equal(occupied, afterRed, "zajęte skrzyżowanie jest odrzucane");

  const afterBlue = kropkiReducer(afterRed, place(1, 0, 0));
  assert.equal(afterBlue.dots["0,0"], "blue");
  assert.equal(afterBlue.turn, "red");

  assert.equal(kropkiReducer(start, place(0, -1, 0)), start);
  assert.equal(kropkiReducer(start, place(0, 15, 0)), start);
  assert.equal(kropkiReducer(start, place(0, 1.5, 0)), start);
}

/* ── Otaczanie: zamknięta pętla wokół kropek przeciwnika ────────────── */
{
  // Prostokątna baza wokół kropek (5,5) i (6,6). Środek (6,5) i (5,6)
  // pozostaje pusty, ale leży wewnątrz bazy — nie wolno tam stawiać.
  const ring: Array<[number, number, KropkiColor]> = [
    [4, 4, "red"],
    [5, 4, "red"],
    [6, 4, "red"],
    [7, 4, "red"],
    [7, 5, "red"],
    [7, 6, "red"],
    [7, 7, "red"],
    [6, 7, "red"],
    [5, 7, "red"],
    [4, 7, "red"],
    [4, 6, "red"],
    [5, 5, "blue"],
    [6, 6, "blue"],
  ];
  const pre = withDots(fresh(), ring, "red");
  assert.equal(pre.territories.length, 0);
  assert.equal(kropkiIsForbiddenPoint(pre, 6, 5), false);

  const closed = kropkiReducer(pre, place(0, 4, 5));
  assert.notEqual(closed, pre);
  assert.equal(closed.territories.length, 1);
  const territory = closed.territories[0];
  assert.equal(territory.owner, "red");
  assert.deepEqual(territory.capturedDots, ["5,5", "6,6"]);
  assert.ok(territory.path.length >= 8, "obrys bazy to pętla własnych kropek");
  assert.deepEqual(closed.score, { red: 2, blue: 0 });
  assert.equal(closed.lastMove?.captured, 2, "ruch zapisuje liczbę otoczonych");
  assert.equal(closed.turn, "blue");
  assert.equal(closed.dots["5,5"], "blue", "otoczone kropki zostają na planszy");
  assert.equal(closed.dots["6,6"], "blue");
  assert.deepEqual([...kropkiCapturedSet(closed)].sort(), ["5,5", "6,6"]);

  // Wnętrze bazy (puste skrzyżowania) jest zablokowane dla obu graczy.
  assert.equal(kropkiIsForbiddenPoint(closed, 6, 5), true);
  assert.equal(kropkiIsForbiddenPoint(closed, 5, 6), true);
  const legal = kropkiLegalPlacements(closed);
  assert.equal(
    legal.some((move) => (move.x === 6 && move.y === 5) || (move.x === 5 && move.y === 6)),
    false,
    "puste skrzyżowania wewnątrz bazy nie są legalne",
  );
  assert.equal(
    legal.some((move) => move.x === 5 && move.y === 5),
    false,
    "zajęte skrzyżowania nie są legalne",
  );
  assert.equal(
    kropkiReducer(closed, place(1, 6, 5)),
    closed,
    "próba postawienia kropki wewnątrz bazy jest odrzucana",
  );
  const blueOutside = kropkiReducer(closed, place(1, 0, 0));
  assert.equal(blueOutside.dots["0,0"], "blue");
  assert.equal(blueOutside.turn, "red");
  assert.equal(blueOutside.territories.length, 1);

  // Otoczona kropka (5,5) jest zamrożona (w zbiorze otoczonych), a jej
  // wnętrze bazy pozostaje zablokowane także dla właściciela bazy.
  assert.equal(kropkiCapturedSet(closed).has("5,5"), true);
  assert.equal(kropkiIsForbiddenPoint(closed, 5, 5), true);
  const blueTry = kropkiReducer(closed, place(1, 6, 5));
  assert.equal(blueTry, closed, "wewnątrz bazy nie wolno stawiać kropek");
  assert.equal(blueTry.score.blue, 0);
}

/* ── Link distance 1 vs 2 ───────────────────────────────────────────── */
{
  const corners: Array<[number, number, KropkiColor]> = [
    [4, 4, "red"],
    [6, 4, "red"],
    [6, 6, "red"],
    [5, 5, "blue"],
  ];
  const pre1 = withDots(fresh({ linkDistance: 1 }), corners, "red");
  const closed1 = kropkiReducer(pre1, place(0, 4, 6));
  assert.equal(closed1.territories.length, 0, "przy 1 kratce rogi co 2 nie tworzą bazy");
  assert.deepEqual(closed1.score, { red: 0, blue: 0 });

  const pre2 = withDots(fresh({ linkDistance: 2 }), corners, "red");
  const closed2 = kropkiReducer(pre2, place(0, 4, 6));
  assert.equal(closed2.territories.length, 1, "przy 2 kratkach pętla się domyka");
  assert.deepEqual(closed2.territories[0].capturedDots, ["5,5"]);
  assert.deepEqual(closed2.score, { red: 1, blue: 0 });
}

/* ── Krawędź planszy nie domyka obwodu ──────────────────────────────── */
{
  // Linia czerwonych kropek od krawędzi do krawędzi z niebieską kropką
  // przy górnej krawędzi nie tworzy bazy — trzeba własnej zamkniętej pętli.
  const line: Array<[number, number, KropkiColor]> = [
    [0, 2, "red"],
    [1, 2, "red"],
    [2, 2, "red"],
    [3, 2, "red"],
    [4, 2, "red"],
    [2, 0, "blue"],
  ];
  const pre = withDots(fresh(), line, "red");
  const after = kropkiReducer(pre, place(0, 5, 2));
  assert.equal(after.territories.length, 0);
  assert.equal(after.score.red, 0);

  // Zamknięta pętla przy samej krawędzi (własne kropki) działa normalnie.
  const edgeLoop: Array<[number, number, KropkiColor]> = [
    [0, 0, "red"],
    [1, 0, "red"],
    [2, 0, "red"],
    [2, 1, "red"],
    [1, 2, "red"],
    [0, 2, "red"],
    [0, 1, "red"],
    [1, 1, "blue"],
  ];
  const edgePre = withDots(fresh(), edgeLoop, "red");
  const edgeAfter = kropkiReducer(edgePre, place(0, 2, 2));
  assert.equal(edgeAfter.territories.length, 1);
  assert.deepEqual(edgeAfter.territories[0].capturedDots, ["1,1"]);
}

/* ── Poddanie, opuszczenie i pas ────────────────────────────────────── */
{
  const start = fresh();
  const resigned = kropkiReducer(start, { type: "RESIGN", seat: 0 });
  assert.equal(resigned.phase, "gameOver");
  assert.equal(resigned.winner, 1);
  assert.equal(resigned.winReason, "resigned");
  assert.match(resigned.log[resigned.log.length - 1].text, /poddaje partię/);

  const abandoned = kropkiReducer(start, { type: "ABANDON", seat: 1 });
  assert.equal(abandoned.phase, "gameOver");
  assert.equal(abandoned.winner, 0);
  assert.equal(abandoned.winReason, "abandoned");
  assert.match(abandoned.log[abandoned.log.length - 1].text, /opuszcza grę/);

  assert.equal(kropkiReducer(start, { type: "RESIGN", seat: 5 }), start);
  const afterOver = kropkiReducer(resigned, place(0, 1, 1));
  assert.equal(afterOver, resigned, "po końcu partii ruch jest odrzucany");

  const pass1 = kropkiReducer(start, { type: "PASS", seat: 0 });
  assert.equal(pass1.phase, "playing");
  assert.equal(pass1.turn, "blue");
  assert.equal(pass1.consecutivePasses, 1);
  assert.equal(pass1.lastMove?.pass, true);
  assert.equal(kropkiReducer(start, { type: "PASS", seat: 1 }), start, "pas nie w swojej turze odrzucony");

  const pass2 = kropkiReducer(pass1, { type: "PASS", seat: 1 });
  assert.equal(pass2.phase, "gameOver");
  assert.equal(pass2.winReason, "agreed");
  assert.equal(pass2.winner, null, "0:0 po dwóch pasach to remis");
}

/* ── AI easy/medium ─────────────────────────────────────────────────── */
{
  // Baza 3×3 wokół niebieskiej kropki (5,5): brakuje jednego rogu (4,5).
  const ring: Array<[number, number, KropkiColor]> = [
    [4, 4, "red"],
    [5, 4, "red"],
    [6, 4, "red"],
    [6, 5, "red"],
    [6, 6, "red"],
    [5, 6, "red"],
    [4, 6, "red"],
    [5, 5, "blue"],
  ];
  const pre = withDots(fresh(), ring, "red");
  const medium = chooseKropkiAIAction(pre, "medium", seededRandom(7));
  assert.ok(medium && medium.type === "PLACE");
  assert.equal(medium.seat, 0);
  assert.equal(medium.x, 4);
  assert.equal(medium.y, 5, "medium domyka pętlę i otacza kropkę");
  const afterMedium = kropkiReducer(pre, medium);
  assert.equal(afterMedium.score.red, 1);

  const easy = chooseKropkiAIAction(pre, "easy", seededRandom(1));
  assert.ok(easy && easy.type === "PLACE");
  const afterEasy = kropkiReducer(pre, easy);
  assert.notEqual(afterEasy, pre, "easy wybiera legalny ruch");

  // Symulacja kilku pełnych tur AI na obu poziomach (plansza 15×15).
  for (const level of ["easy", "medium"] as const) {
    let state = fresh();
    const random = seededRandom(level === "easy" ? 11 : 23);
    for (let ply = 0; ply < 6 && state.phase === "playing"; ply += 1) {
      const action = chooseKropkiAIAction(state, level, random);
      assert.ok(action, "AI zwraca akcję w trakcie partii");
      assert.equal(action.type, "PLACE");
      assert.equal(action.seat, kropkiSeatToMove(state));
      const next = kropkiReducer(state, action);
      assert.notEqual(next, state, "akcja AI jest legalna");
      assert.equal(next.phase, "playing");
      state = next;
    }
    assert.equal(state.moveHistory.length, 6);
  }

  // Koniec partii → AI nie wymyśla ruchu.
  const over = kropkiReducer(fresh(), { type: "RESIGN", seat: 0 });
  assert.equal(chooseKropkiAIAction(over, "medium", seededRandom(1)), null);
}

/* ── Zapis kropki.table.v1, walidacja i normalizacja ────────────────── */
{
  const start = fresh();
  assert.equal(isKropkiGameState(start), true);
  assert.equal(isKropkiGameState(null), false);
  assert.equal(isKropkiGameState("kropki"), false);
  assert.equal(isKropkiGameState({ ...start, version: 2 }), false);
  assert.equal(isKropkiGameState({ ...start, gameId: "wilki" }), false);
  assert.equal(isKropkiGameState({ ...start, playerCount: 3 }), false);
  assert.equal(isKropkiGameState({ ...start, playerNames: ["Ala"] }), false);
  assert.equal(isKropkiGameState({ ...start, phase: "paused" }), false);
  assert.equal(isKropkiGameState({ ...start, boardSize: 10 }), false);
  assert.equal(isKropkiGameState({ ...start, linkDistance: 3 }), false);
  assert.equal(
    isKropkiGameState({ ...start, dots: { "99,0": "red" } }),
    false,
  );
  assert.equal(
    isKropkiGameState({ ...start, dots: { "0,0": "green" } }),
    false,
  );
  assert.equal(
    isKropkiGameState({
      ...start,
      territories: [
        { owner: "red", path: [[0, 0]], capturedDots: ["5,5"] },
      ],
    }),
    false,
    "baza nie może wskazywać nieistniejącej kropki",
  );
  assert.equal(isKropkiGameState({ ...start, turn: "green" }), false);
  assert.equal(isKropkiGameState({ ...start, winner: 2 }), false);
  assert.equal(
    isKropkiGameState({ ...start, phase: "gameOver", winner: 0, winReason: "resigned" }),
    true,
  );
  assert.equal(
    isKropkiGameState({ ...start, phase: "gameOver", winner: null, winReason: null }),
    false,
  );

  // Stan po zamknięciu bazy przechodzi walidację zapisu.
  const ring: Array<[number, number, KropkiColor]> = [
    [4, 4, "red"],
    [5, 4, "red"],
    [6, 4, "red"],
    [6, 5, "red"],
    [6, 6, "red"],
    [5, 6, "red"],
    [4, 6, "red"],
    [5, 5, "blue"],
  ];
  const pre = withDots(fresh(), ring, "red");
  const closed = kropkiReducer(pre, place(0, 4, 5));
  assert.equal(isKropkiGameState(closed), true);
  const normalized = normalizeKropkiState(closed);
  assert.deepEqual(normalized.territories[0].capturedDots, ["5,5"]);
  assert.deepEqual(normalized.score, { red: 1, blue: 0 });

  // Odrzucenie uszkodzonej bazy (kropka właściciela zamiast przeciwnika).
  assert.equal(
    isKropkiGameState({
      ...closed,
      territories: [
        {
          ...closed.territories[0],
          capturedDots: ["4,5"],
        },
      ],
    }),
    false,
  );

  // Roundtrip localStorage (minimalny stub, jeśli środowisko go nie ma).
  const store = new Map<string, string>();
  const fakeStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
  const target = globalThis as { localStorage?: unknown };
  const hadStorage = typeof target.localStorage !== "undefined";
  if (!hadStorage) target.localStorage = fakeStorage;
  try {
    assert.equal(saveKropkiGame(closed), true);
    const loaded = loadSavedKropkiGame();
    assert.ok(loaded);
    assert.equal(loaded.gameId, "kropki");
    assert.deepEqual(loaded.score, { red: 1, blue: 0 });
    assert.equal(loaded.dots["5,5"], "blue");
    clearSavedKropkiGame();
    assert.equal(loadSavedKropkiGame(), null);

    // Uszkodzony wpis (nie-JSON) zwraca null, a niezgodny ze schematem
    // zapis jest dodatkowo usuwany z localStorage.
    target.localStorage = fakeStorage;
    store.set(KROPKI_GAME_KEY, "{nie-json");
    assert.equal(loadSavedKropkiGame(), null);
    store.set(KROPKI_GAME_KEY, JSON.stringify({ gameId: "kropki" }));
    assert.equal(loadSavedKropkiGame(), null);
    assert.equal(store.has(KROPKI_GAME_KEY), false);
  } finally {
    if (!hadStorage) delete target.localStorage;
  }
}

/* ── Regresja configu Wi-Fi: kropki z polami null/undefined ─────────── */
{
  const base = { gameId: "kropki", aiLevel: "medium", playerCount: 2 };
  assert.equal(
    isGameConfig(base),
    true,
    "kropki bez boardSize/linkDistance przechodzi walidację",
  );
  assert.equal(
    isGameConfig({
      ...base,
      boardSize: null,
      linkDistance: null,
    }),
    true,
    "null w boardSize/linkDistance po serializacji przechodzi",
  );
  assert.equal(
    isGameConfig({
      ...base,
      boardSize: undefined,
      linkDistance: undefined,
    }),
    true,
    "undefined w boardSize/linkDistance przechodzi",
  );
  assert.equal(
    isGameConfig({
      ...base,
      boardSize: 15,
      linkDistance: 2,
    }),
    true,
    "kropki z boardSize 15 i linkDistance 2 przechodzą",
  );
  assert.equal(
    isGameConfig({ ...base, boardSize: 20, linkDistance: 1 }),
    true,
  );
  assert.equal(
    isGameConfig({ ...base, boardSize: 10 }),
    false,
    "nieznany boardSize jest odrzucany",
  );
  assert.equal(
    isGameConfig({ ...base, linkDistance: 3 }),
    false,
    "nieznany linkDistance jest odrzucany",
  );
}

/* ── Pomocnicza spójność applyPlacement ─────────────────────────────── */
{
  const start = fresh();
  const viaApply = kropkiApplyPlacement(start, 2, 2);
  const viaReducer = kropkiReducer(start, place(0, 2, 2));
  assert.equal(viaApply.dots["2,2"], viaReducer.dots["2,2"]);
  assert.equal(viaApply.turn, viaReducer.turn);
  assert.equal(viaApply.lastMove?.captured, 0);
}

console.log(
  "kropki.test.ts: OK — rejestr, silnik baz, linkDistance 1/2, AI, zapis i config Wi-Fi.",
);
