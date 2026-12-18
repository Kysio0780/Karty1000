import assert from "node:assert/strict";
import {
  chooseKolkoAIAction,
  createKolkoGame,
  KOLKO_AI_LEVELS,
  KOLKO_CELLS,
  KOLKO_DEFAULT_TARGET,
  KOLKO_LINES,
  kolkoAILevel,
  kolkoFindLine,
  kolkoMarkForSeat,
  kolkoReducer,
  normalizeKolkoDifficulty,
  normalizeKolkoTarget,
  type KolkoAction,
  type KolkoGameState,
} from "../src/kolko/kolko";
import {
  clearSavedKolkoGame,
  isKolkoGameState,
  KOLKO_GAME_KEY,
  loadKolkoGame,
  loadSavedKolkoGame,
  normalizeKolkoState,
  saveKolkoGame,
} from "../src/kolko/storage";
import { GAMES, getGame, isGameId } from "../src/games/registry";

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const place = (seat: number, index: number): KolkoAction => ({
  type: "PLACE",
  seat,
  index,
});

function fresh(targetWins = 3): KolkoGameState {
  return createKolkoGame(seededRandom(7), "Ala", "medium", ["medium"], {
    targetWins,
  });
}

/** Rozgrywa rundę, w której `seat` (0/1) wygrywa linią `line`. */
function playRoundWin(
  state: KolkoGameState,
  seat: 0 | 1,
  line: number[],
): KolkoGameState {
  const other = (1 - seat) as 0 | 1;
  assert.equal(state.phase, "playing");
  assert.equal(state.turn, state.starter);
  // Wypełniacze drugiego gracza: spoza wygrywającej linii i takie, żeby
  // same nie ułożyły linii trzech (inaczej drugi gracz wygrałby wcześniej).
  const fillers: number[] = [];
  for (const candidate of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
    if (line.includes(candidate)) continue;
    const next = [...fillers, candidate];
    if (
      next.length === 3 &&
      KOLKO_LINES.some((cells) => next.every((index) => cells.includes(index)))
    ) {
      continue;
    }
    fillers.push(candidate);
    if (fillers.length === 3) break;
  }
  assert.equal(fillers.length, 3, "muszą istnieć 3 bezpieczne wypełniacze");
  const moves: Array<[0 | 1, number]> = [];
  if (state.turn === seat) {
    // Zaczynający stawia znak jako pierwszy i jako trzeci w linii.
    moves.push(
      [seat, line[0]],
      [other, fillers[0]],
      [seat, line[1]],
      [other, fillers[1]],
      [seat, line[2]],
    );
  } else {
    // Drugi gracz stawia trzeci znak w linii w szóstym ruchu rundy.
    moves.push(
      [other, fillers[0]],
      [seat, line[0]],
      [other, fillers[1]],
      [seat, line[1]],
      [other, fillers[2]],
      [seat, line[2]],
    );
  }
  let next = state;
  for (const [moveSeat, index] of moves) {
    next = kolkoReducer(next, place(moveSeat, index));
  }
  return next;
}

// ── Rejestr gier (kategoria Inne) ───────────────────────────────────────────
const kolkoEntry = getGame("kolko");
assert.equal(kolkoEntry.id, "kolko");
assert.equal(kolkoEntry.category, "inne");
assert.equal(kolkoEntry.status, "gotowa");
assert.equal(kolkoEntry.storageKey, KOLKO_GAME_KEY);
assert.equal(kolkoEntry.storageKey, "kolko.table.v1");
assert.equal(isGameId("kolko"), true);
assert.ok(GAMES.some((entry) => entry.id === "kolko"));
assert.equal(
  new Set(GAMES.map((entry) => entry.storageKey)).size,
  GAMES.length,
  "każda gra ma osobny klucz zapisu",
);

// ── Stan początkowy, znaki i rola zaczynającego ─────────────────────────────
{
  const state = fresh();
  assert.equal(state.gameId, "kolko");
  assert.equal(state.playerCount, 2);
  assert.equal(state.phase, "playing");
  assert.equal(state.round, 1);
  assert.equal(state.starter, 0);
  assert.equal(state.turn, 0);
  assert.deepEqual(state.wins, [0, 0]);
  assert.equal(state.targetWins, KOLKO_DEFAULT_TARGET);
  assert.equal(state.targetWins, 3);
  assert.equal(state.board.length, KOLKO_CELLS);
  assert.ok(state.board.every((cell) => cell === null));
  assert.equal(kolkoMarkForSeat(state, 0), "X");
  assert.equal(kolkoMarkForSeat(state, 1), "O");
  assert.equal(state.playerNames.length, 2);
}

// ── 8 układów wygranej (3 poziome, 3 pionowe, 2 przekątne) ──────────────────
assert.equal(KOLKO_LINES.length, 8);
const expectedLines = [
  "0,1,2",
  "3,4,5",
  "6,7,8",
  "0,3,6",
  "1,4,7",
  "2,5,8",
  "0,4,8",
  "2,4,6",
];
assert.deepEqual(KOLKO_LINES.map((line) => line.join(",")), expectedLines);
for (const line of KOLKO_LINES) {
  let state = fresh(3);
  state = playRoundWin(state, 0, line);
  assert.equal(state.phase, "roundOver", `linia ${line.join(",")} kończy rundę`);
  assert.equal(state.roundWinner, 0);
  assert.equal(state.roundDraw, false);
  assert.deepEqual(state.wins, [1, 0]);
  assert.equal(state.matchWinner, null);
  assert.deepEqual([...state.winningLine].sort((a, b) => a - b), [...line].sort((a, b) => a - b));
  assert.ok(line.every((index) => state.board[index] === 0));
  assert.equal(kolkoFindLine(state.board, line[0], 0).length, 3);
  assert.equal(kolkoFindLine(state.board, line[0], 1).length, 0);
  assert.equal(state.log[state.log.length - 1]?.kind, "round");
}
// Wygrana drugiego gracza (O) w rundzie 2 — po pięciu ruchach rundy.
{
  let round2 = fresh(3);
  round2 = playRoundWin(round2, 0, [0, 1, 2]);
  round2 = kolkoReducer(round2, { type: "NEXT_ROUND" });
  assert.equal(round2.starter, 1);
  assert.equal(kolkoMarkForSeat(round2, 1), "X");
  round2 = playRoundWin(round2, 1, [3, 4, 5]);
  assert.equal(round2.phase, "roundOver");
  assert.equal(round2.roundWinner, 1);
  assert.deepEqual(round2.wins, [1, 1]);
}

// ── Remis: pełna plansza bez linii, bez punktu, nowa runda ──────────────────
{
  let state = fresh(3);
  const draws: Array<[number, number]> = [
    [0, 0],
    [1, 1],
    [0, 2],
    [1, 4],
    [0, 3],
    [1, 5],
    [0, 8],
    [1, 6],
    [0, 7],
  ];
  for (const [seat, index] of draws) {
    assert.equal(state.phase, "playing");
    state = kolkoReducer(state, place(seat, index));
  }
  assert.equal(state.phase, "roundOver");
  assert.equal(state.roundDraw, true);
  assert.equal(state.roundWinner, null);
  assert.equal(state.matchWinner, null);
  assert.deepEqual(state.wins, [0, 0], "remis nie daje punktu");
  assert.deepEqual(state.winningLine, []);
  assert.equal(state.moveCount, 9);
  assert.ok(state.board.every((cell) => cell !== null));
  assert.equal(state.log[state.log.length - 1]?.kind, "roundDraw");
  for (const seat of [0, 1]) {
    for (const line of KOLKO_LINES) {
      assert.equal(kolkoFindLine(state.board, line[0], seat).length, 0);
    }
  }
  const next = kolkoReducer(state, { type: "NEXT_ROUND" });
  assert.equal(next.phase, "playing");
  assert.equal(next.round, 2);
  assert.equal(next.starter, 1);
  assert.equal(next.turn, 1);
  assert.equal(kolkoMarkForSeat(next, 1), "X");
  assert.equal(kolkoMarkForSeat(next, 0), "O");
  assert.deepEqual(next.wins, [0, 0], "wynik serii bez zmian");
  assert.ok(next.board.every((cell) => cell === null));
  assert.deepEqual(next.winningLine, []);
  assert.equal(next.moveCount, 0);
  assert.equal(next.lastMove, null);
  assert.equal(next.roundWinner, null);
  assert.equal(next.roundDraw, false);
}

// ── Rotacja znaków i zaczynającego po każdej rundzie ────────────────────────
{
  let state = fresh(4);
  // Runda 1: miejsce 0 = X zaczyna i wygrywa.
  state = playRoundWin(state, 0, [0, 4, 8]);
  assert.equal(state.round, 1);
  assert.equal(kolkoMarkForSeat(state, 0), "X");
  state = kolkoReducer(state, { type: "NEXT_ROUND" });
  // Runda 2: miejsce 1 = X zaczyna; miejsce 0 = O.
  assert.equal(state.round, 2);
  assert.equal(state.starter, 1);
  assert.equal(state.turn, 1);
  assert.equal(kolkoMarkForSeat(state, 1), "X");
  assert.equal(kolkoMarkForSeat(state, 0), "O");
  // Miejsce 0 nie może teraz zacząć ruchu jako pierwsze.
  assert.equal(kolkoReducer(state, place(0, 0)), state);
  state = playRoundWin(state, 1, [0, 1, 2]);
  assert.equal(state.roundWinner, 1);
  assert.deepEqual(state.wins, [1, 1]);
  state = kolkoReducer(state, { type: "NEXT_ROUND" });
  // Runda 3: znowu miejsce 0 = X zaczyna; miejsce 1 = O.
  assert.equal(state.round, 3);
  assert.equal(state.starter, 0);
  assert.equal(state.turn, 0);
  assert.equal(kolkoMarkForSeat(state, 0), "X");
  assert.equal(kolkoMarkForSeat(state, 1), "O");
  // Remis w rundzie 3 też rotuje zaczynającego (runda 4: miejsce 1 = X).
  const draws: Array<[number, number]> = [
    [0, 0],
    [1, 1],
    [0, 2],
    [1, 4],
    [0, 3],
    [1, 5],
    [0, 8],
    [1, 6],
    [0, 7],
  ];
  for (const [seat, index] of draws) state = kolkoReducer(state, place(seat, index));
  assert.equal(state.roundDraw, true);
  state = kolkoReducer(state, { type: "NEXT_ROUND" });
  assert.equal(state.round, 4);
  assert.equal(state.starter, 1);
  assert.equal(state.turn, 1);
  assert.equal(kolkoMarkForSeat(state, 1), "X");
  assert.deepEqual(state.wins, [1, 1]);
}

// ── Ruchy nielegalne nie zmieniają stanu (czystość reducera) ───────────────
{
  const state = fresh(2);
  const before = JSON.stringify(state);
  assert.equal(kolkoReducer(state, place(1, 0)), state, "nie swoja tura");
  assert.equal(kolkoReducer(state, place(0, 9)), state, "poza planszą");
  assert.equal(kolkoReducer(state, place(0, -1)), state, "poza planszą");
  assert.equal(kolkoReducer(state, place(0, 1.5)), state, "niecałkowite pole");
  assert.equal(kolkoReducer(state, { type: "NEXT_ROUND" }), state, "NEXT_ROUND tylko po rundzie");
  assert.equal(JSON.stringify(state), before);
  const afterMove = kolkoReducer(state, place(0, 4));
  assert.notEqual(afterMove, state);
  assert.equal(afterMove.board[4], 0);
  assert.equal(afterMove.turn, 1);
  assert.equal(afterMove.lastMove, 4);
  assert.equal(state.board[4], null, "poprzedni stan bez zmian");
  assert.equal(kolkoReducer(afterMove, place(1, 4)), afterMove, "zajęte pole");
  assert.equal(kolkoReducer(afterMove, place(0, 0)), afterMove, "nie swoja tura");
}

// ── Seria N dla N = 1..5: koniec dokładnie po N-tej wygranej ───────────────
for (const target of [1, 2, 3, 4, 5]) {
  let state = fresh(target);
  assert.equal(state.targetWins, target);
  let roundWins = 0;
  let guard = 0;
  while (state.phase !== "gameOver") {
    assert.ok(guard++ < 20, "mecz musi się skończyć");
    assert.equal(state.phase, "playing");
    // Miejsce 0 wygrywa każdą rundę (niezależnie od tego, kto zaczyna).
    state = playRoundWin(state, 0, [0, 1, 2]);
    roundWins += 1;
    assert.deepEqual(state.wins, [roundWins, 0]);
    assert.equal(state.roundWinner, 0);
    if (roundWins < target) {
      assert.equal(state.phase, "roundOver", `N=${target}: jeszcze nie koniec`);
      assert.equal(state.matchWinner, null);
      state = kolkoReducer(state, { type: "NEXT_ROUND" });
      assert.equal(state.phase, "playing");
    } else {
      assert.equal(state.phase, "gameOver", `N=${target}: koniec po N-tej wygranej`);
      assert.equal(state.matchWinner, 0);
      assert.equal(roundWins, target);
      assert.deepEqual(state.wins, [target, 0]);
      assert.equal(state.log[state.log.length - 1]?.kind, "match");
      // Po końcu meczu nie ma kolejnej rundy ani ruchów.
      assert.equal(kolkoReducer(state, { type: "NEXT_ROUND" }), state);
      assert.equal(kolkoReducer(state, place(0, 4)), state);
    }
  }
  assert.equal(roundWins, target);
}

// Domyślne i normalizowane wartości serii.
assert.deepEqual([...KOLKO_AI_LEVELS].sort(), ["easy", "master", "medium"].sort());
assert.equal(normalizeKolkoTarget(undefined), 3);
assert.equal(normalizeKolkoTarget(null), 3);
assert.equal(normalizeKolkoTarget("4"), 4);
assert.equal(normalizeKolkoTarget(0), 1);
assert.equal(normalizeKolkoTarget(-3), 1);
assert.equal(normalizeKolkoTarget(9), 5);
assert.equal(normalizeKolkoTarget(Number.NaN), 3);
assert.equal(normalizeKolkoDifficulty("easy"), "easy");
assert.equal(normalizeKolkoDifficulty("medium"), "medium");
assert.equal(normalizeKolkoDifficulty("hard"), "medium");
assert.equal(normalizeKolkoDifficulty("master"), "master");
assert.equal(normalizeKolkoDifficulty("random"), "medium");
assert.equal(normalizeKolkoDifficulty(undefined), "medium");
assert.equal(kolkoAILevel(fresh(), 1), "medium");
assert.ok(!KOLKO_AI_LEVELS.includes("hard"), "bez poziomu Trudny");

// ── AI: Łatwy (losowy, legalny) ─────────────────────────────────────────────
{
  const state = fresh(3);
  const actionLow = chooseKolkoAIAction(state, 0, "easy", () => 0);
  assert.deepEqual(actionLow, { type: "PLACE", seat: 0, index: 0 });
  const actionHigh = chooseKolkoAIAction(state, 0, "easy", () => 0.999999);
  assert.deepEqual(actionHigh, { type: "PLACE", seat: 0, index: 8 });
  // AI nie może grać poza swoją turą ani po końcu rundy.
  assert.equal(chooseKolkoAIAction(state, 1, "easy"), null);
  assert.equal(chooseKolkoAIAction(state, 5, "easy"), null);
  let progressed = state;
  for (let move = 0; move < 9; move++) {
    const seat = progressed.turn;
    const action = chooseKolkoAIAction(progressed, seat, "easy", seededRandom(move + 3));
    assert.ok(action);
    assert.equal(action.type, "PLACE");
    assert.equal(action.seat, seat);
    assert.equal(progressed.board[action.index], null);
    progressed = kolkoReducer(progressed, action);
    if (progressed.phase !== "playing") break;
  }
  assert.notEqual(progressed.phase, "playing");
  assert.equal(chooseKolkoAIAction(progressed, progressed.turn, "medium"), null);
}

// ── AI: Średni wygrywa gdy może i blokuje natychmiastową wygraną ────────────
{
  // Miejsce 1 (O) ma 3,4 i może wygrać od razu na 5; X zagrał 0,1,8 (grozi 2).
  let state = fresh(3);
  for (const [seat, index] of [
    [0, 0],
    [1, 3],
    [0, 1],
    [1, 4],
    [0, 8],
  ] as const) {
    state = kolkoReducer(state, place(seat, index));
  }
  assert.equal(state.turn, 1);
  const win = chooseKolkoAIAction(state, 1, "medium");
  assert.ok(win);
  assert.equal(win.index, 5, "Średni wygrywa, gdy może");
  // Po wygrywającym ruchu runda kończy się dla miejsca 1.
  const finished = kolkoReducer(state, win);
  assert.equal(finished.roundWinner, 1);
  assert.equal(finished.phase, "roundOver");

  // Miejsce 1 (O) nie ma wygranej, a X grozi wygraną na 2 (X: 0,1,8; O: 4,7).
  let blockState = fresh(3);
  for (const [seat, index] of [
    [0, 0],
    [1, 4],
    [0, 1],
    [1, 7],
    [0, 8],
  ] as const) {
    blockState = kolkoReducer(blockState, place(seat, index));
  }
  assert.equal(blockState.turn, 1);
  const block = chooseKolkoAIAction(blockState, 1, "medium");
  assert.ok(block);
  assert.equal(block.index, 2, "Średni blokuje wygraną przeciwnika");
  // Gdy nie ma wygranej ani blokady, Średni wybiera legalny wolny ruch.
  let quiet = fresh(3);
  quiet = kolkoReducer(quiet, place(0, 0)); // X: 0; O (AI) do ruchu
  for (let i = 0; i < 20; i++) {
    const action = chooseKolkoAIAction(quiet, 1, "medium", seededRandom(i + 1));
    assert.ok(action);
    assert.equal(action.type, "PLACE");
    assert.equal(action.seat, 1);
    assert.equal(quiet.board[action.index], null);
  }
}

// ── AI: Mistrz (minimax) nie przegrywa z żadnym ruchem człowieka ─────────────
function humanVsMaster(humanSeat: 0 | 1): {
  wins: number;
  losses: number;
  draws: number;
  nodes: number;
} {
  const aiSeat = (1 - humanSeat) as 0 | 1;
  const results = { wins: 0, losses: 0, draws: 0, nodes: 0 };
  const root = createKolkoGame(seededRandom(9), "Ala", "master", ["master"], {
    targetWins: 3,
  });
  const explore = (state: KolkoGameState) => {
    results.nodes += 1;
    assert.ok(results.nodes < 500000, "drzewo powinno być małe");
    if (state.phase !== "playing") {
      if (state.roundWinner === aiSeat) results.wins += 1;
      else if (state.roundWinner === humanSeat) results.losses += 1;
      else results.draws += 1;
      return;
    }
    if (state.turn === aiSeat) {
      const action = chooseKolkoAIAction(state, aiSeat, "master");
      assert.ok(action, "Mistrz zawsze ma ruch, gdy gra się toczy");
      assert.equal(action.type, "PLACE");
      assert.equal(action.seat, aiSeat);
      assert.equal(state.board[action.index], null);
      explore(kolkoReducer(state, action));
      return;
    }
    for (let index = 0; index < KOLKO_CELLS; index++) {
      if (state.board[index] !== null) continue;
      explore(kolkoReducer(state, place(humanSeat, index)));
    }
  };
  explore(root);
  return results;
}
{
  // Człowiek zaczyna (miejsce 0), AI jest drugie.
  const humanFirst = humanVsMaster(0);
  assert.equal(humanFirst.losses, 0, "Mistrz nie przegrywa, gdy człowiek zaczyna");
  assert.ok(humanFirst.wins > 0, "Mistrz wygrywa, gdy człowiek popełni błąd");
  assert.ok(humanFirst.draws > 0, "Mistrz remisuje z poprawną grą");
  // AI zaczyna (miejsce 0), człowiek jest drugi.
  const aiFirst = humanVsMaster(1);
  assert.equal(aiFirst.losses, 0, "Mistrz nie przegrywa, gdy sam zaczyna");
  assert.ok(aiFirst.wins > 0);
  assert.ok(aiFirst.draws > 0);
  console.log(
    `kolko.test.ts: minimax — człowiek zaczyna: ${humanFirst.wins}W/${humanFirst.draws}R/${humanFirst.losses}P (${humanFirst.nodes} pozycji); AI zaczyna: ${aiFirst.wins}W/${aiFirst.draws}R/${aiFirst.losses}P (${aiFirst.nodes} pozycji)`,
  );
}
// Mistrz kontra Mistrz = gra doskonała (remis).
{
  let state = createKolkoGame(seededRandom(3), "Ala", "master", ["master"], {
    targetWins: 3,
  });
  let steps = 0;
  while (state.phase === "playing") {
    const action = chooseKolkoAIAction(state, state.turn, "master");
    assert.ok(action);
    state = kolkoReducer(state, action);
    assert.ok(steps++ < 9);
  }
  assert.equal(state.phase, "roundOver");
  assert.equal(state.roundDraw, true);
  assert.equal(state.roundWinner, null);
  assert.deepEqual(state.wins, [0, 0]);
}

// ── Zapis: walidator, normalizacja, osobny klucz ────────────────────────────
{
  const valid = createKolkoGame(seededRandom(11), "Ala", "master", ["master"], {
    targetWins: 4,
  });
  assert.equal(isKolkoGameState(valid), true);
  assert.equal(isKolkoGameState(null), false);
  assert.equal(isKolkoGameState("kolko"), false);
  assert.equal(isKolkoGameState({ ...valid, version: 2 }), false);
  assert.equal(isKolkoGameState({ ...valid, gameId: "connect" }), false);
  assert.equal(isKolkoGameState({ ...valid, playerCount: 3 }), false);
  assert.equal(isKolkoGameState({ ...valid, playerNames: ["Ala"] }), false);
  assert.equal(isKolkoGameState({ ...valid, playerNames: ["", "AI"] }), false);
  assert.equal(isKolkoGameState({ ...valid, phase: "paused" }), false);
  assert.equal(isKolkoGameState({ ...valid, board: valid.board.slice(0, 8) }), false);
  assert.equal(isKolkoGameState({ ...valid, board: [2, null, null, null, null, null, null, null, null] }), false);
  assert.equal(isKolkoGameState({ ...valid, round: 0 }), false);
  assert.equal(isKolkoGameState({ ...valid, starter: 2 }), false);
  assert.equal(isKolkoGameState({ ...valid, turn: 3 }), false);
  assert.equal(isKolkoGameState({ ...valid, wins: [1] }), false);
  assert.equal(isKolkoGameState({ ...valid, wins: [1, 6] }), false);
  assert.equal(isKolkoGameState({ ...valid, targetWins: 6 }), false);
  assert.equal(isKolkoGameState({ ...valid, targetWins: 0 }), false);
  assert.equal(isKolkoGameState({ ...valid, roundWinner: 2 }), false);
  assert.equal(isKolkoGameState({ ...valid, matchWinner: 2 }), false);
  assert.equal(isKolkoGameState({ ...valid, roundDraw: "tak" }), false);
  assert.equal(isKolkoGameState({ ...valid, winningLine: [0, 0, 1] }), false);
  assert.equal(isKolkoGameState({ ...valid, winningLine: [0, 1] }), false);
  assert.equal(isKolkoGameState({ ...valid, winningLine: [0, 1, 9] }), false);
  assert.equal(isKolkoGameState({ ...valid, moveCount: 10 }), false);
  assert.equal(isKolkoGameState({ ...valid, lastMove: 9 }), false);
  assert.equal(isKolkoGameState({ ...valid, log: "x" }), false);
  assert.equal(
    isKolkoGameState({ ...valid, log: [{ id: 1, text: "x", kind: "move", round: 1 }] }),
    true,
  );
  assert.equal(
    isKolkoGameState({ ...valid, log: [{ id: 1, text: "x", kind: "other", round: 1 }] }),
    false,
  );
  assert.equal(isKolkoGameState({ ...valid, eventId: "1" }), false);
  assert.equal(isKolkoGameState({ ...valid, aiLevels: ["hard"] }), false);
  assert.equal(isKolkoGameState({ ...valid, aiLevels: ["easy", "master"] }), true);
  assert.equal(isKolkoGameState({ ...valid, aiLevels: "master" }), false);
  assert.equal(isKolkoGameState({ ...valid, aiDifficulty: "trudny" }), false);
  assert.equal(isKolkoGameState({ ...valid, aiDifficulty: "hard" }), true);

  // Normalizacja częściowego zapisu (brak pól opcjonalnych).
  const partial = {
    version: 1,
    gameId: "kolko",
    playerCount: 2,
    playerNames: ["Ala", "Marek"],
    phase: "playing",
    board: [0, 1, 0, null, null, null, null, null, null],
    round: 1,
    targetWins: 4,
  };
  assert.equal(isKolkoGameState(partial), true);
  const normalized = normalizeKolkoState(partial as unknown as KolkoGameState);
  assert.equal(normalized.starter, 0);
  assert.equal(normalized.turn, 1, "po 3 znakach ruch ma O");
  assert.deepEqual(normalized.wins, [0, 0]);
  assert.deepEqual(normalized.winningLine, []);
  assert.equal(normalized.roundDraw, false);
  assert.equal(normalized.roundWinner, null);
  assert.equal(normalized.matchWinner, null);
  assert.equal(normalized.moveCount, 3);
  assert.equal(normalized.lastMove, null);
  assert.deepEqual(normalized.log, []);
  assert.equal(normalized.eventId, 0);
  assert.deepEqual(normalized.aiLevels, []);
  assert.equal(normalized.aiDifficulty, "medium");
  assert.equal(normalized.targetWins, 4);
  assert.equal(isKolkoGameState(normalized), true);

  // Normalizacja zapisu po wygranej rundzie bez pól pochodnych.
  const wonRound = normalizeKolkoState({
    version: 1,
    gameId: "kolko",
    playerCount: 2,
    playerNames: ["Ala", "Marek"],
    phase: "roundOver",
    board: [0, 0, 0, 1, 1, null, null, null, null],
    round: 1,
    starter: 0,
    targetWins: 3,
    winningLine: [0, 1, 2],
  } as unknown as KolkoGameState);
  assert.equal(wonRound.roundWinner, 0);
  assert.equal(wonRound.roundDraw, false);
  assert.equal(wonRound.matchWinner, null);
  assert.equal(wonRound.moveCount, 5);
  assert.equal(wonRound.turn, 0);
}

// Zapis do localStorage: osobny klucz, odporność na uszkodzony JSON.
{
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
  const valid = createKolkoGame(seededRandom(5), "Ala", "master", ["master"], {
    targetWins: 2,
  });
  memory.set("tysiac.table.v1", '{"version":1}');
  memory.set("connect.table.v1", '{"version":1}');
  assert.equal(saveKolkoGame(valid), true);
  assert.equal(memory.get(KOLKO_GAME_KEY), JSON.stringify(valid));
  const loaded = loadKolkoGame("Ala", "easy");
  assert.equal(loaded.gameId, "kolko");
  assert.equal(loaded.targetWins, 2);
  assert.equal(kolkoAILevel(loaded, 1), "master");
  assert.equal(loadSavedKolkoGame()?.targetWins, 2);
  assert.equal(memory.get("tysiac.table.v1"), '{"version":1}');
  assert.equal(memory.get("connect.table.v1"), '{"version":1}');

  memory.set(KOLKO_GAME_KEY, "{broken");
  assert.equal(loadSavedKolkoGame(), null);
  const fallback = loadKolkoGame("Ala", "easy", { targetWins: 5 });
  assert.equal(fallback.gameId, "kolko");
  assert.equal(fallback.targetWins, 5);
  assert.equal(kolkoAILevel(fallback, 1), "easy");
  assert.equal(
    loadKolkoGame("Ala", "hard").targetWins,
    KOLKO_DEFAULT_TARGET,
  );

  memory.set(KOLKO_GAME_KEY, JSON.stringify({ ...valid, version: 99 }));
  assert.equal(loadSavedKolkoGame(), null);

  // Zapis częściowy wczytuje się znormalizowany.
  memory.set(
    KOLKO_GAME_KEY,
    JSON.stringify({
      version: 1,
      gameId: "kolko",
      playerCount: 2,
      playerNames: ["Ala", "Marek"],
      phase: "playing",
      board: [0, null, null, null, null, null, null, null, null],
      round: 1,
      targetWins: 3,
    }),
  );
  const restored = loadSavedKolkoGame();
  assert.ok(restored);
  assert.equal(restored.turn, 1);
  assert.equal(restored.moveCount, 1);

  clearSavedKolkoGame();
  assert.equal(memory.has(KOLKO_GAME_KEY), false);
  assert.equal(memory.get("tysiac.table.v1"), '{"version":1}');
  assert.equal(memory.get("connect.table.v1"), '{"version":1}');
}

console.log(
  "kolko.test.ts: OK — rejestr, 8 linii wygranej, remis, rotacja znaków, serie 1–5, AI (Łatwy/Średni/Mistrz) i zapis.",
);
