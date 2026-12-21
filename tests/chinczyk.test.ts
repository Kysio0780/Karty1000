/**
 * Testy gry „Chińczyk" (SPEC 31): rejestr, geometria planszy, silnik
 * (wyjście z bazy, 3 próby, dodatkowy rzut, trzy szóstki, bicie, pola
 * bezpieczne, blokady, dokładna meta, brak ruchu, remis, poddanie,
 * tryb do ukończenia), AI (3 poziomy), zapis chinczyk.table.v1 i walidacja
 * zapisu.
 */
import assert from "node:assert/strict";
import { chooseChinczykAIAction } from "../src/chinczyk/ai";
import {
  chinczykAILevel,
  chinczykColorForSeat,
  chinczykColorLabel,
  chinczykIsSafeTrackIndex,
  chinczykLegalMoves,
  chinczykMovesForDice,
  chinczykPawnCell,
  chinczykPosLabel,
  chinczykReducer,
  chinczykSeatToMove,
  chinczykTrackIndex,
  chinczykWinReasonText,
  createChinczykGame,
  isChinczykAiLevel,
  normalizeChinczykDifficulty,
  CHINCZYK_DRAW_LIMIT,
  CHINCZYK_HOME_CELLS,
  CHINCZYK_META_POS,
  CHINCZYK_START_INDEX,
  CHINCZYK_TRACK,
  type ChinczykAction,
  type ChinczykColor,
  type ChinczykGameState,
} from "../src/chinczyk/chinczyk";
import {
  CHINCZYK_GAME_KEY,
  clearSavedChinczykGame,
  isChinczykGameState,
  loadSavedChinczykGame,
  normalizeChinczykState,
  saveChinczykGame,
} from "../src/chinczyk/storage";
import { GAMES, getGame, isGameId } from "../src/games/registry";

const COLORS: ChinczykColor[] = ["red", "blue", "yellow", "green"];

function fresh(
  options: {
    playerCount?: 2 | 3 | 4;
    humanSeats?: number[];
    endMode?: "first" | "full";
  } = {},
): ChinczykGameState {
  const count = options.playerCount ?? 2;
  return createChinczykGame(
    () => 0.5,
    "Ala",
    "medium",
    ["medium"],
    {
      playerCount: count,
      humanSeats: options.humanSeats ?? [0],
      playerNames: ["Ala", "Bob", "Celina", "Darek"].slice(0, count),
      endMode: options.endMode,
    },
  );
}

const roll = (seat: number, value: number): ChinczykAction => ({
  type: "ROLL",
  seat,
  value,
});

/* ── Rejestr gier (kategoria Planszówki) ─────────────────────────────── */
{
  const entry = getGame("chinczyk");
  assert.equal(entry.id, "chinczyk");
  assert.equal(entry.name, "Chińczyk");
  assert.equal(entry.category, "planszowki");
  assert.equal(entry.status, "gotowa");
  assert.equal(entry.storageKey, CHINCZYK_GAME_KEY);
  assert.equal(entry.storageKey, "chinczyk.table.v1");
  assert.equal(isGameId("chinczyk"), true);
  assert.ok(GAMES.some((game) => game.id === "chinczyk"));
  assert.equal(
    new Set(GAMES.map((game) => game.storageKey)).size,
    GAMES.length,
    "każda gra ma osobny klucz zapisu",
  );
  assert.equal(GAMES[GAMES.length - 1].id, "chinczyk", "Chińczyk na końcu listy");
}

/* ── Geometria planszy 15×15 ─────────────────────────────────────────── */
{
  assert.equal(CHINCZYK_TRACK.length, 52, "tor ma 52 pola");
  assert.deepEqual(CHINCZYK_TRACK[CHINCZYK_START_INDEX.red], {
    col: 1,
    row: 6,
  });
  assert.deepEqual(CHINCZYK_TRACK[CHINCZYK_START_INDEX.green], {
    col: 8,
    row: 1,
  });
  assert.deepEqual(CHINCZYK_TRACK[CHINCZYK_START_INDEX.yellow], {
    col: 13,
    row: 8,
  });
  assert.deepEqual(CHINCZYK_TRACK[CHINCZYK_START_INDEX.blue], {
    col: 6,
    row: 13,
  });
  for (const color of COLORS) {
    assert.equal(CHINCZYK_HOME_CELLS[color].length, 5, `${color}: 5 pól domu`);
    // Pole przed domem (start+50) sąsiaduje z wejściem do kolumny domu.
    const beforeHome = CHINCZYK_TRACK[(CHINCZYK_START_INDEX[color] + 50) % 52];
    const homeEntry = CHINCZYK_HOME_CELLS[color][0];
    const distance =
      Math.abs(beforeHome.col - homeEntry.col) +
      Math.abs(beforeHome.row - homeEntry.row);
    assert.equal(distance, 1, `${color}: wejście do domu przylega do toru`);
    // Indeksy startów są bezpieczne, pozostałe pola toru — nie.
    assert.equal(
      chinczykIsSafeTrackIndex(CHINCZYK_START_INDEX[color]),
      true,
      `${color}: pole startowe jest bezpieczne`,
    );
  }
  assert.equal(chinczykIsSafeTrackIndex(5), false);
  assert.deepEqual(chinczykPawnCell("red", -1), null, "baza nie ma komórki");
  assert.deepEqual(chinczykPawnCell("red", 0), { col: 1, row: 6 });
  assert.deepEqual(chinczykPawnCell("red", 51), { col: 1, row: 7 });
  assert.deepEqual(chinczykPawnCell("red", 55), { col: 5, row: 7 });
  assert.deepEqual(chinczykPawnCell("red", CHINCZYK_META_POS), {
    col: 6.5,
    row: 7.5,
  });
  assert.equal(chinczykTrackIndex("red", 0), 0);
  assert.equal(chinczykTrackIndex("yellow", 0), 26);
  assert.equal(chinczykPosLabel(-1), "baza");
  assert.equal(chinczykPosLabel(13), "pole 14");
  assert.equal(chinczykPosLabel(52), "kolumna domu 2");
  assert.equal(chinczykPosLabel(CHINCZYK_META_POS), "meta");
}

/* ── Kolory, poziomy AI, stan początkowy ─────────────────────────────── */
{
  assert.deepEqual(
    [0, 1].map((seat) => chinczykColorForSeat(2, seat)),
    ["red", "yellow"],
    "2 graczy: Czerwony i Żółty",
  );
  assert.deepEqual(
    [0, 1, 2].map((seat) => chinczykColorForSeat(3, seat)),
    ["red", "blue", "yellow"],
    "3 graczy: Czerwony, Niebieski, Żółty",
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((seat) => chinczykColorForSeat(4, seat)),
    ["red", "blue", "yellow", "green"],
    "4 graczy: dodatkowo Zielony",
  );
  assert.equal(chinczykColorLabel("red"), "Czerwony");
  assert.equal(chinczykColorLabel("blue"), "Niebieski");
  assert.equal(chinczykColorLabel("yellow"), "Żółty");
  assert.equal(chinczykColorLabel("green"), "Zielony");

  assert.equal(normalizeChinczykDifficulty("easy"), "easy");
  assert.equal(normalizeChinczykDifficulty("medium"), "medium");
  assert.equal(normalizeChinczykDifficulty("hard"), "hard");
  assert.equal(normalizeChinczykDifficulty("master"), "hard");
  assert.equal(normalizeChinczykDifficulty("random"), "medium");
  assert.equal(isChinczykAiLevel("hard"), true);
  assert.equal(isChinczykAiLevel("master"), false);

  const state = fresh({ playerCount: 4 });
  assert.equal(state.version, "chinczyk.table.v1");
  assert.equal(state.gameId, "chinczyk");
  assert.equal(state.playerCount, 4);
  assert.equal(state.phase, "playing");
  assert.equal(state.turn, 0);
  assert.equal(chinczykSeatToMove(state), 0);
  assert.equal(state.dice, null);
  assert.equal(state.endMode, "first");
  assert.deepEqual(state.humanSeats, [0]);
  assert.deepEqual(state.aiLevels, ["medium", "medium", "medium"]);
  assert.equal(state.turnsWithoutProgress, 0);
  assert.equal(state.winner, null);
  assert.equal(state.winReason, null);
  assert.equal(state.lastMove, null);
  assert.deepEqual(state.moveHistory, []);
  assert.ok(state.seats.every((seat) => seat.pawns.every((p) => p.pos === -1)));
  assert.ok(state.log.length >= 1);
  assert.equal(state.eventId, state.log.length);
  assert.equal(chinczykAILevel(state, 2), "medium");

  const hot = createChinczykGame(() => 0.5, "Ala", "hard", ["hard"], {
    playerCount: 3,
    humanSeats: [0, 1, 2],
    playerNames: ["Ala", "Bob", "Celina"],
    endMode: "full",
    gameNumber: 3,
  });
  assert.equal(hot.playerCount, 3);
  assert.equal(hot.endMode, "full");
  assert.deepEqual(hot.humanSeats, [0, 1, 2]);
  assert.equal(hot.gameNumber, 3);
  assert.equal(chinczykAILevel(hot, 1), "hard");
}

/* ── Wyjście z bazy: 6, trzy próby, dodatkowy rzut ───────────────────── */
{
  const start = fresh();

  // Pierwszy rzut bez szóstki przy pustej bazie to próba 1/3 — bez zmiany tury.
  const attempt1 = chinczykReducer(start, roll(0, 1));
  assert.notEqual(attempt1, start);
  assert.equal(attempt1.dice, null, "zostajemy w fazie rzutu");
  assert.equal(attempt1.baseRollsUsed, 1);
  assert.equal(attempt1.turn, 0);
  const attempt2 = chinczykReducer(attempt1, roll(0, 2));
  assert.equal(attempt2.baseRollsUsed, 2);
  const attempt3 = chinczykReducer(attempt2, roll(0, 3));
  assert.equal(attempt3.turn, 1, "trzecia nieudana próba kończy turę");
  assert.equal(attempt3.baseRollsUsed, 0, "licznik resetuje się po turze");
  assert.equal(attempt3.dice, null);
  assert.ok(
    attempt3.log.some((event) => event.kind === "pass"),
    "zapis „brak ruchu” w logu",
  );

  // Szóstka: pionek wychodzi z bazy, a gracz rzuca jeszcze raz.
  const rolled = chinczykReducer(start, roll(0, 6));
  assert.equal(rolled.dice, 6);
  const exits = chinczykLegalMoves(rolled, 0);
  assert.equal(exits.length, 4, "wszystkie 4 pionki mogą wyjść po szóstce");
  assert.ok(exits.every((move) => move.from === -1 && move.to === 0));
  const moved = chinczykReducer(rolled, { type: "MOVE", seat: 0, pawnId: 0 });
  assert.equal(moved.seats[0].pawns[0].pos, 0);
  assert.equal(moved.dice, null, "dodatkowy rzut po szóstce");
  assert.equal(moved.awaitingExtraRoll, true);
  assert.equal(moved.turn, 0, "ta sama tura");
  assert.equal(moved.consecutiveSixes, 1);
  assert.equal(moved.baseRollsUsed, 0);
}

/* ── Trzy szóstki z rzędu kończą turę bez ruchu ──────────────────────── */
{
  let state = fresh();
  state = chinczykReducer(state, roll(0, 6));
  state = chinczykReducer(state, { type: "MOVE", seat: 0, pawnId: 0 });
  state = chinczykReducer(state, roll(0, 6));
  state = chinczykReducer(state, { type: "MOVE", seat: 0, pawnId: 1 });
  const third = chinczykReducer(state, roll(0, 6));
  assert.equal(third.turn, 1, "trzecia szóstka kończy turę");
  assert.equal(third.dice, null);
  assert.equal(third.consecutiveSixes, 0, "licznik resetuje się po turze");
  assert.equal(third.seats[0].pawns[0].pos, 0);
  assert.equal(third.seats[0].pawns[1].pos, 0, "trzeci rzut nie dał ruchu");
  assert.ok(
    third.log.some((event) => event.text.includes("Trzy szóstki")),
    "zdarzenie o trzech szóstkach",
  );
}

/* ── Bicie, pola bezpieczne, blokady, dokładna meta ──────────────────── */
{
  // Bicie: ląduję na polu toru przeciwnika i wysyłam jego pionka do bazy.
  const state = fresh();
  const capture = structuredClone(state);
  capture.seats[0].pawns[0].pos = 5; // czerwony na polu (6,4)
  capture.seats[1].pawns[0].pos = 34; // żółty na (6,2) = czerwone pole 8
  capture.dice = 3;
  capture.turn = 0;
  assert.equal(chinczykLegalMoves(capture, 0).length, 1);
  const captured = chinczykReducer(capture, {
    type: "MOVE",
    seat: 0,
    pawnId: 0,
  });
  assert.equal(captured.seats[0].pawns[0].pos, 8);
  assert.equal(captured.seats[1].pawns[0].pos, -1, "zbity pionek wraca do bazy");
  assert.deepEqual(captured.lastMove?.captured, [0]);
  assert.equal(captured.turn, 1, "brak szóstki — następny gracz");
  assert.equal(captured.turnsWithoutProgress, 0, "bicie zeruje licznik remisu");
  assert.ok(
    captured.log.some((event) => event.kind === "capture"),
    "zdarzenie bicia w logu",
  );

  // Pole startowe jest bezpieczne: pionki współistnieją, bez bicia.
  const safe = structuredClone(state);
  safe.seats[0].pawns[0].pos = 23; // czerwony wchodzi na pole startowe żółtego
  safe.seats[1].pawns[0].pos = 0; // żółty na swoim starcie
  safe.dice = 3;
  safe.turn = 0;
  const safeMoved = chinczykReducer(safe, { type: "MOVE", seat: 0, pawnId: 0 });
  assert.equal(safeMoved.seats[0].pawns[0].pos, 26);
  assert.equal(safeMoved.seats[1].pawns[0].pos, 0, "pole startowe nie bije");
  assert.equal(safeMoved.lastMove?.captured.length, 0);
  assert.equal(safeMoved.turn, 1);

  // Blokada: dwa pionki jednego gracza — przeciwnik nie wyląduje i nie przejdzie.
  const blockade = structuredClone(state);
  blockade.seats[0].pawns[0].pos = 36;
  blockade.seats[0].pawns[1].pos = 36; // blokada czerwonych na (8,14)
  blockade.seats[1].pawns[0].pos = 7; // żółty pionek o 3 pól dalej — to samo pole
  blockade.dice = 3;
  blockade.turn = 1;
  assert.equal(
    chinczykLegalMoves(blockade, 1).some((move) => move.pawnId === 0),
    false,
    "nie można wylądować na blokadzie przeciwnika",
  );
  blockade.seats[1].pawns[0].pos = 6; // żółty pionek musi przejść przez blokadę
  blockade.dice = 5;
  assert.equal(
    chinczykLegalMoves(blockade, 1).some((move) => move.pawnId === 0),
    false,
    "nie można przejść przez blokadę przeciwnika",
  );
  // Własna blokada: można przez nią przejść, ale nie wylądować.
  blockade.turn = 0;
  blockade.seats[0].pawns[2].pos = 34;
  blockade.dice = 4;
  assert.ok(
    chinczykLegalMoves(blockade, 0).some((move) => move.pawnId === 2),
    "własna blokada nie blokuje przejścia",
  );
  blockade.dice = 2;
  assert.equal(
    chinczykLegalMoves(blockade, 0).some((move) => move.pawnId === 2),
    false,
    "nie można wylądować na własnej blokadzie",
  );

  // Dokładny rzut do mety: nadmiarowy rzut to brak ruchu, potem pas.
  const meta = structuredClone(state);
  meta.seats[0].pawns[0].pos = 55;
  meta.dice = 2;
  meta.turn = 0;
  assert.equal(
    chinczykLegalMoves(meta, 0).some((move) => move.pawnId === 0),
    false,
    "nadmiarowy rzut do mety jest nielegalny",
  );
  const passed = chinczykReducer(meta, { type: "PASS", seat: 0 });
  assert.notEqual(passed, meta, "pas kończy turę przy braku ruchów");
  assert.equal(passed.turn, 1);
  meta.dice = 1;
  assert.ok(
    chinczykLegalMoves(meta, 0).some(
      (move) => move.pawnId === 0 && move.to === CHINCZYK_META_POS,
    ),
    "dokładny rzut wprowadza pionek na metę",
  );
}

/* ── Poddanie, walkower, odrzucenie akcji spoza tury ─────────────────── */
{
  const start = fresh();
  assert.equal(
    chinczykReducer(start, roll(1, 6)),
    start,
    "rzut spoza tury jest odrzucany",
  );
  assert.equal(
    chinczykReducer(start, { type: "MOVE", seat: 1, pawnId: 0 }),
    start,
    "ruch spoza tury jest odrzucany",
  );
  assert.equal(chinczykReducer(start, roll(0, 7)), start, "value poza 1–6");
  const rolled = chinczykReducer(start, roll(0, 6));
  assert.equal(
    chinczykReducer(rolled, { type: "MOVE", seat: 0, pawnId: 9 }),
    rolled,
    "nieznany pawnId",
  );
  assert.equal(
    chinczykReducer(rolled, { type: "PASS", seat: 0 }),
    rolled,
    "pas przy dostępnych ruchach jest odrzucany",
  );

  const resigned = chinczykReducer(start, { type: "RESIGN", seat: 0 });
  assert.equal(resigned.seats[0].active, false);
  assert.ok(resigned.seats[0].pawns.every((pawn) => pawn.pos === -1));
  assert.equal(resigned.phase, "gameOver");
  assert.equal(resigned.winner, 1, "ostatni aktywny gracz wygrywa");
  assert.equal(resigned.winReason, "resigned");
  assert.equal(chinczykWinReasonText("resigned"), "przeciwnik poddał partię");

  const four = fresh({ playerCount: 4 });
  const abandoned = chinczykReducer(four, { type: "ABANDON", seat: 2 });
  assert.equal(abandoned.seats[2].active, false);
  assert.equal(abandoned.phase, "playing", "pojedynczy walkower nie kończy gry");
  assert.equal(abandoned.turn, 0, "kolejność bez poddanego gracza");
}

/* ── Koniec gry do pełnego ukończenia (o miejsca) ───────────────────── */
{
  const full = fresh({ playerCount: 2, endMode: "full" });
  for (const seat of full.seats) {
    for (const pawn of seat.pawns) pawn.pos = CHINCZYK_META_POS;
  }
  full.dice = 3;
  full.turn = 0;
  const done = chinczykReducer(full, { type: "PASS", seat: 0 });
  assert.equal(done.phase, "gameOver");
  assert.equal(done.seats[0].place, 1, "pierwsze miejsce dla pierwszego");
  assert.equal(done.seats[1].place, 2, "drugie miejsce dla drugiego");
  assert.equal(done.winner, 0, "wygrywa gracz z pierwszym miejscem");
  assert.equal(done.winReason, "home");

  // Pojedynczy ukończony nie kończy gry, gdy inni jeszcze grają.
  const partial = fresh({ playerCount: 4, endMode: "full" });
  for (const pawn of partial.seats[0].pawns) pawn.pos = CHINCZYK_META_POS;
  partial.dice = 3;
  partial.turn = 1;
  partial.seats[1].pawns[0].pos = 10;
  const afterMove = chinczykReducer(partial, {
    type: "MOVE",
    seat: 1,
    pawnId: 0,
  });
  assert.equal(afterMove.phase, "playing");
  assert.equal(afterMove.seats[0].place, 1, "ukończenie daje miejsce");
  assert.equal(afterMove.turn, 2, "ukończone miejsce pomija się w turach");
}

/* ── Remis po 300 turach bez postępu ─────────────────────────────────── */
{
  const state = fresh();
  const nearDraw = structuredClone(state);
  nearDraw.turn = 1;
  nearDraw.dice = 2;
  nearDraw.turnsWithoutProgress = CHINCZYK_DRAW_LIMIT - 1;
  nearDraw.progressInRound = false;
  nearDraw.seats[1].pawns[0].pos = 5;
  const moved = chinczykReducer(nearDraw, {
    type: "MOVE",
    seat: 1,
    pawnId: 0,
  });
  assert.equal(moved.phase, "gameOver");
  assert.equal(moved.winReason, "draw");
  assert.equal(moved.winner, null);
  assert.equal(moved.turnsWithoutProgress, CHINCZYK_DRAW_LIMIT);
  assert.ok(moved.log.some((event) => event.kind === "draw"));
}

/* ── AI: trzy poziomy ────────────────────────────────────────────────── */
{
  const start = fresh();
  const action = chooseChinczykAIAction(start, "medium");
  assert.equal(action?.type, "ROLL", "w fazie rzutu AI rzuca kością");
  if (action?.type === "ROLL") {
    assert.ok(action.value >= 1 && action.value <= 6);
    assert.equal(action.seat, 0);
  }

  // Brak legalnych ruchów → pas.
  const stuck = structuredClone(start);
  stuck.seats[0].pawns[0].pos = 55;
  stuck.dice = 2;
  stuck.turn = 0;
  assert.equal(chinczykMovesForDice(stuck, 0, 2).length, 0);
  assert.equal(chooseChinczykAIAction(stuck, "hard")?.type, "PASS");

  // Bicie ma pierwszeństwo na Średnim i Trudnym.
  const capture = structuredClone(start);
  capture.seats[0].pawns[0].pos = 5;
  capture.seats[0].pawns[1].pos = 20;
  capture.seats[1].pawns[0].pos = 34;
  capture.dice = 3;
  capture.turn = 0;
  const medium = chooseChinczykAIAction(capture, "medium");
  assert.equal(medium?.type, "MOVE");
  if (medium?.type === "MOVE") {
    assert.equal(medium.pawnId, 0, "Średni wybiera bicie");
  }
  const hard = chooseChinczykAIAction(capture, "hard");
  assert.equal(hard?.type, "MOVE");
  if (hard?.type === "MOVE") {
    assert.equal(hard.pawnId, 0, "Trudny wybiera bicie");
  }
  const easy = chooseChinczykAIAction(capture, "easy", () => 0.1);
  assert.equal(easy?.type, "MOVE");
  if (easy?.type === "MOVE") {
    assert.equal(easy.pawnId, 0, "Łatwy wybiera bicie przy małym losie");
  }

  // Każdy wybór AI jest ruchem legalnym.
  const rolled = chinczykReducer(start, roll(0, 6));
  for (const level of ["easy", "medium", "hard"] as const) {
    const choice = chooseChinczykAIAction(rolled, level, () => 0.4);
    assert.equal(choice?.type, "MOVE");
    if (choice?.type === "MOVE") {
      const legal = chinczykLegalMoves(rolled, 0);
      assert.ok(
        legal.some((move) => move.pawnId === choice.pawnId),
        `${level}: wybór należy do listy legalnych`,
      );
    }
  }
}

/* ── Zapis chinczyk.table.v1 i walidacja ─────────────────────────────── */
{
  const state = fresh({ playerCount: 3 });
  assert.equal(isChinczykGameState(state), true);

  const wrongCount = { ...state, playerCount: 5 } as unknown as ChinczykGameState;
  assert.equal(isChinczykGameState(wrongCount), false, "playerCount poza 2–4");

  const wrongColors = structuredClone(state);
  wrongColors.seats[1].color = "red";
  assert.equal(isChinczykGameState(wrongColors), false, "zły kolor miejsca");

  const wrongTurn = structuredClone(state);
  wrongTurn.turn = 3;
  assert.equal(isChinczykGameState(wrongTurn), false, "turn poza zakresem");

  // Pionki różnych kolorów na tym samym polu toru (poza startem) = zapis
  // niespójny; na polu startowym — dozwolone.
  const overlap = structuredClone(state);
  overlap.seats[0].pawns[0].pos = 5; // czerwony: indeks 5
  overlap.seats[1].pawns[0].pos = 18; // niebieski: (39+18)%52 = 5
  assert.equal(
    isChinczykGameState(overlap),
    false,
    "dwa kolory na jednym polu toru są odrzucane",
  );
  const onStart = structuredClone(state);
  onStart.seats[0].pawns[0].pos = 26; // czerwony na polu startowym (indeks 26)
  onStart.seats[1].pawns[0].pos = 39; // niebieski na tym samym polu (indeks 26)
  assert.equal(
    isChinczykGameState(onStart),
    true,
    "pola startowe pozwalają współistnienie",
  );

  const normalized = normalizeChinczykState(state);
  assert.equal(normalized.endMode, "first");
  assert.equal(normalized.progressInRound, false);
  assert.equal(normalized.gameNumber, 1);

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
    assert.equal(saveChinczykGame(state), true);
    const loaded = loadSavedChinczykGame();
    assert.ok(loaded);
    assert.equal(loaded.gameId, "chinczyk");
    assert.equal(loaded.playerCount, 3);
    assert.deepEqual(loaded.humanSeats, [0]);
    clearSavedChinczykGame();
    assert.equal(loadSavedChinczykGame(), null);

    // Uszkodzony wpis (nie-JSON) zwraca null, a niezgodny ze schematem
    // zapis jest dodatkowo usuwany z localStorage.
    target.localStorage = fakeStorage;
    store.set(CHINCZYK_GAME_KEY, "{nie-json");
    assert.equal(loadSavedChinczykGame(), null);
    store.set(CHINCZYK_GAME_KEY, JSON.stringify({ gameId: "chinczyk" }));
    assert.equal(loadSavedChinczykGame(), null);
    assert.equal(store.has(CHINCZYK_GAME_KEY), false);
  } finally {
    if (!hadStorage) delete target.localStorage;
  }
}

console.log(
  "chinczyk.test.ts: OK - silnik, AI, geometria planszy i zapis chinczyk.table.v1.",
);
