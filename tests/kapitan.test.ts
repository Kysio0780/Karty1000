/**
 * Testy jednostkowe gry „Kapitan": liczba rund partii (totalRounds 1–10,
 * domyślnie 5), koniec partii po ostatniej rundzie, dogrywka po ostatniej
 * rundzie oraz tolerancja starych zapisów bez totalRounds.
 */
import assert from "node:assert/strict";
import {
  kapitanReducer,
  kapitanSeatToMove,
  kapitanTotal,
  KAPITAN_ROUNDS,
  normalizeKapitanRounds,
  createKapitanGame,
  type KapitanAction,
  type KapitanGameState,
} from "../src/kapitan/kapitan";
import {
  isKapitanGameState,
  normalizeKapitanState,
} from "../src/kapitan/storage";

/** Deterministyczne RNG: kolejne wartości ze skryptu (1..6) jako wyniki kości. */
function scriptedRandom(values: number[]): () => number {
  let index = 0;
  return () => {
    const value = values[index] ?? 1;
    index += 1;
    return (value - 1) / 6 + 0.01;
  };
}

/** Tura: jeden rzut [6,5,4,cargo1,cargo2] → komplet 6-5-4, potem CONFIRM. */
function playOneRollTurn(
  state: KapitanGameState,
  random: () => number,
): KapitanGameState {
  const seat = kapitanSeatToMove(state);
  const afterRoll = kapitanReducer(state, { type: "ROLL", seat }, random);
  assert.deepEqual(afterRoll.kept, [6, 5, 4], "rzut daje komplet 6-5-4");
  return kapitanReducer(afterRoll, { type: "CONFIRM", seat }, random);
}

/** Pełna partia 2 graczy: co rundę seat 0 ma wskazany ładunek, seat 1 drugi. */
function playTwoPlayerGame(
  options: { totalRounds?: number },
  cargo: (seat: number) => [number, number],
  roundsToPlay: number,
): KapitanGameState {
  let state = createKapitanGame(
    scriptedRandom([]),
    "Ala",
    "medium",
    ["medium"],
    { playerCount: 2, humanSeats: [0], ...options },
  );
  for (let turn = 0; turn < roundsToPlay * 2; turn += 1) {
    const seat = kapitanSeatToMove(state);
    const [a, b] = cargo(seat);
    state = playOneRollTurn(state, scriptedRandom([6, 5, 4, a, b]));
  }
  return state;
}

// ── normalizeKapitanRounds ────────────────────────────────────────────────
assert.equal(KAPITAN_ROUNDS, 5, "domyślna liczba rund to 5");
for (let rounds = 1; rounds <= 10; rounds += 1) {
  assert.equal(normalizeKapitanRounds(rounds), rounds, `runda ${rounds} jest poprawna`);
}
for (const bad of [undefined, null, 0, 11, -1, 2.5, "5", Number.NaN, Infinity, {}]) {
  assert.equal(
    normalizeKapitanRounds(bad),
    KAPITAN_ROUNDS,
    `niepoprawne rounds (${String(bad)}) → domyślne 5`,
  );
}

// ── Domyślne 5 rund: partia kończy się po 5. rundzie ─────────────────────
{
  const state = playTwoPlayerGame({}, (seat) => (seat === 0 ? [5, 6] : [1, 2]), 5);
  assert.equal(state.phase, "gameOver", "po 5 rundach partia się kończy");
  assert.equal(state.round, 5, "ostatnia rozegrana runda to 5");
  assert.equal(state.totalRounds, 5, "stan ma domyślne totalRounds = 5");
  assert.equal(state.winner, 0, "wygrywa gracz z wyższą sumą");
  assert.equal(state.winReason, "score", "powód: najwyższa suma");
  assert.equal(kapitanTotal(state, 0), 55, "5 rund × 11 pkt");
  assert.equal(kapitanTotal(state, 1), 15, "5 rund × 3 pkt");
  assert.deepEqual(state.scores[0].length, 5, "karta wyników ma 5 wpisów");
  assert.equal(state.suddenDeathSeats.length, 0, "brak dogrywki");
}

// ── Inna liczba rund: totalRounds = 3 ────────────────────────────────────
{
  const state = playTwoPlayerGame({ totalRounds: 3 }, (seat) => (seat === 0 ? [5, 6] : [1, 2]), 3);
  assert.equal(state.phase, "gameOver", "po 3 rundach partia się kończy");
  assert.equal(state.totalRounds, 3, "stan pamięta totalRounds = 3");
  assert.equal(state.round, 3, "nie ma 4. rundy zwykłej");
  assert.equal(state.winner, 0, "zwycięzca po 3 rundach");
  assert.equal(state.winReason, "score", "powód: najwyższa suma");
  assert.equal(kapitanTotal(state, 0), 33, "3 rundy × 11 pkt");
  assert.equal(kapitanTotal(state, 1), 9, "3 rundy × 3 pkt");
  assert.equal(state.scores[0].length, 3, "karta wyników ma 3 wpisy");
}

// ── totalRounds = 1: partia trwa jedną rundę ─────────────────────────────
{
  const state = playTwoPlayerGame({ totalRounds: 1 }, (seat) => (seat === 0 ? [1, 2] : [5, 6]), 1);
  assert.equal(state.phase, "gameOver", "po 1 rundzie partia się kończy");
  assert.equal(state.round, 1, "runda 1 jest ostatnia");
  assert.equal(state.winner, 1, "wygrywa gracz 1");
  assert.equal(state.scores[0].length, 1, "karta wyników ma 1 wpis");
}

// ── Dogrywka po ostatniej rundzie (totalRounds = 3, remis 30:30) ─────────
{
  // Oba miejsca mają po 11 pkt w każdej rundzie → 33:33 po 3 rundach.
  const equal = (): [number, number] => [5, 6];
  let state = playTwoPlayerGame({ totalRounds: 3 }, equal, 3);
  assert.equal(state.phase, "playing", "remis po 3 rundach → partia trwa");
  assert.equal(state.round, 4, "dogrywka to runda 4 (pierwsza ponad totalRounds)");
  assert.deepEqual(state.suddenDeathSeats, [0, 1], "dogrywkę grają remisujący");
  assert.equal(kapitanSeatToMove(state), 0, "dogrywkę zaczyna następny po ostatnim w rundzie 3");
  assert.ok(
    state.events.some((event) => event.text.startsWith("Dogrywka — runda 1.")),
    "dziennik: dogrywka liczona względem totalRounds",
  );
  assert.equal(kapitanTotal(state, 0), 33);
  assert.equal(kapitanTotal(state, 1), 33);
  // Dogrywka: seat 0 zbiera 11, seat 1 zbiera 3 → koniec partii.
  state = playOneRollTurn(state, scriptedRandom([6, 5, 4, 5, 6]));
  assert.equal(state.phase, "playing", "po pierwszym graczu dogrywka trwa");
  state = playOneRollTurn(state, scriptedRandom([6, 5, 4, 1, 2]));
  assert.equal(state.phase, "gameOver", "po dogrywce partia się kończy");
  assert.equal(state.winner, 0, "zwycięzca dogrywki");
  assert.equal(state.winReason, "tiebreak", "powód: wygrana po dogrywce");
  assert.equal(kapitanTotal(state, 0), 44, "33 + 11");
  assert.equal(kapitanTotal(state, 1), 36, "33 + 3");
  assert.equal(state.scores[0].length, 4, "wynik dogrywki dopisany do karty");
  assert.ok(
    state.events.some((event) => event.text.includes("po dogrywce (44 pkt)")),
    "dziennik: wygrana po dogrywce",
  );
}

// ── Dogrywka po domyślnych 5 rundach (remis 55:55) ────────────────────────
{
  let state = playTwoPlayerGame({}, () => [5, 6], 5);
  assert.equal(state.phase, "playing", "remis po 5 rundach → dogrywka");
  assert.equal(state.round, 6, "dogrywka po 5 rundach to runda 6");
  assert.deepEqual(state.suddenDeathSeats, [0, 1]);
  assert.ok(state.events.some((event) => event.text.startsWith("Dogrywka — runda 1.")));
  state = playOneRollTurn(state, scriptedRandom([6, 5, 4, 1, 2]));
  state = playOneRollTurn(state, scriptedRandom([6, 5, 4, 5, 6]));
  assert.equal(state.phase, "gameOver");
  assert.equal(state.winner, 1);
  assert.equal(state.winReason, "tiebreak");
}

// ── createKapitanGame: normalizacja totalRounds ───────────────────────────
{
  const custom = createKapitanGame(scriptedRandom([]), "Ala", "medium", ["medium"], {
    playerCount: 2,
    totalRounds: 8,
  });
  assert.equal(custom.totalRounds, 8, "createKapitanGame przyjmuje totalRounds 1–10");
  const invalid = createKapitanGame(scriptedRandom([]), "Ala", "medium", ["medium"], {
    playerCount: 2,
    totalRounds: 99,
  });
  assert.equal(invalid.totalRounds, 5, "spoza zakresu → domyślne 5");
  const missing = createKapitanGame(scriptedRandom([]), "Ala", "medium", ["medium"], {
    playerCount: 2,
  });
  assert.equal(missing.totalRounds, 5, "brak → domyślne 5");
}

// ── storage: stare zapisy bez totalRounds i walidacja pola ────────────────
{
  const fresh = createKapitanGame(scriptedRandom([]), "Ala", "medium", ["medium"], {
    playerCount: 2,
    totalRounds: 7,
  });
  assert.equal(isKapitanGameState(fresh), true, "nowy stan z totalRounds jest poprawny");

  const legacy: Record<string, unknown> = { ...fresh };
  delete legacy.totalRounds;
  assert.equal(
    isKapitanGameState(legacy),
    true,
    "stary zapis bez totalRounds przechodzi walidację (nie kasujemy zapisu)",
  );
  const normalizedLegacy = normalizeKapitanState(legacy as unknown as KapitanGameState);
  assert.equal(normalizedLegacy.totalRounds, 5, "normalizacja uzupełnia stare zapisy o 5");

  assert.equal(
    isKapitanGameState({ ...fresh, totalRounds: 0 }),
    false,
    "totalRounds 0 jest odrzucane",
  );
  assert.equal(
    isKapitanGameState({ ...fresh, totalRounds: 11 }),
    false,
    "totalRounds 11 jest odrzucane",
  );
  assert.equal(
    isKapitanGameState({ ...fresh, totalRounds: 2.5 }),
    false,
    "ułamkowy totalRounds jest odrzucany",
  );
  assert.equal(
    isKapitanGameState({ ...fresh, totalRounds: null }),
    false,
    "null w totalRounds jest odrzucany (uszkodzony zapis)",
  );
  assert.equal(
    isKapitanGameState({ ...fresh, totalRounds: 1 }),
    true,
    "totalRounds 1 jest poprawne",
  );
  assert.equal(
    isKapitanGameState({ ...fresh, totalRounds: 10 }),
    true,
    "totalRounds 10 jest poprawne",
  );
  const normalizedBad = normalizeKapitanState({ ...fresh, totalRounds: 11 });
  assert.equal(normalizedBad.totalRounds, 5, "normalizacja spoza zakresu → 5");
  assert.equal(normalizedBad.round, fresh.round, "normalizacja nie zmienia rundy");
}

// ── reducer: akcja poza kolejnością nie zmienia stanu ─────────────────────
{
  const state = createKapitanGame(scriptedRandom([]), "Ala", "medium", ["medium"], {
    playerCount: 2,
    totalRounds: 2,
  });
  const action: KapitanAction = { type: "ROLL", seat: 1 };
  assert.equal(kapitanReducer(state, action, scriptedRandom([6])), state);
}

console.log("kapitan.test.ts: OK - liczba rund 1–10, dogrywka po ostatniej rundzie, stare zapisy.");
