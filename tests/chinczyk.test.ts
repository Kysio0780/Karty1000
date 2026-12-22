/**
 * Testy gry „Chińczyk" (SPEC 32): rejestr, geometria planszy, silnik
 * (brak blokad,1 pionek na polu, bicie także na starcie i bramce, dom
 *51..54 dokładnym rzutem,3 próby, trzy szóstki, remis, poddanie),
 * AI (3 poziomy), zapis chinczyk.table.v2 (odrzucenie v1 i kolizji)
 * i walidacja configu Wi-Fi.
 */
import assert from "node:assert/strict";
import { chooseChinczykAIAction } from "../src/chinczyk/ai";
import {
  chinczykAILevel,
  chinczykAllHome,
  chinczykColorForSeat,
  chinczykColorLabel,
  chinczykExplainIllegal,
  chinczykGateIndex,
  chinczykIsHomePos,
  chinczykLegalMoves,
  chinczykMovesForDice,
  chinczykPawnPoint,
  chinczykPosLabel,
  chinczykReducer,
  chinczykSeatToMove,
  chinczykTrackIndex,
  chinczykWinReasonText,
  createChinczykGame,
  isChinczykAiLevel,
  normalizeChinczykDifficulty,
  CHINCZYK_DRAW_LIMIT,
  CHINCZYK_HOME_FROM,
  CHINCZYK_HOME_LAST,
  CHINCZYK_HOME_POINTS,
  CHINCZYK_START_INDEX,
  CHINCZYK_TRACK,
  CHINCZYK_BASE_SLOTS,
  type ChinczykAction,
  type ChinczykColor,
  type ChinczykGameState,
} from "../src/chinczyk/chinczyk";
import {
  CHINCZYK_GAME_KEY,
  CHINCZYK_LEGACY_KEYS,
  clearSavedChinczykGame,
  isChinczykGameState,
  loadSavedChinczykGame,
  normalizeChinczykState,
  saveChinczykGame,
} from "../src/chinczyk/storage";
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

/** Stan do testów: ustawia pozycje pionków bez zmiany tury/rzutu. */
function withPos(
  state: ChinczykGameState,
  seat: number,
  positions: number[],
): ChinczykGameState {
  const next = structuredClone(state);
  positions.forEach((pos, index) => {
    next.seats[seat].pawns[index].pos = pos;
  });
  return next;
}

/* ── Rejestr gier (kategoria Planszówki, zapis v2) ───────────────────── */
{
  const entry = getGame("chinczyk");
  assert.equal(entry.id, "chinczyk");
  assert.equal(entry.name, "Chińczyk");
  assert.equal(entry.category, "planszowki");
  assert.equal(entry.status, "gotowa");
  assert.equal(entry.storageKey, CHINCZYK_GAME_KEY);
  assert.equal(entry.storageKey, "chinczyk.table.v2");
  assert.equal(isGameId("chinczyk"), true);
  assert.ok(GAMES.some((game) => game.id === "chinczyk"));
  assert.equal(
    new Set(GAMES.map((game) => game.storageKey)).size,
    GAMES.length,
    "każda gra ma osobny klucz zapisu",
  );
}

/* ── Geometria planszy (bez zmian toru wg SPEC 32) ───────────────────── */
{
  assert.equal(CHINCZYK_TRACK.length, 52, "tor ma52 pola");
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
  // Bramki (pos50) to zwykłe pola toru w podanych rogach.
  assert.deepEqual(CHINCZYK_TRACK[chinczykGateIndex("red")], {
    col: 0,
    row: 7,
  });
  assert.deepEqual(CHINCZYK_TRACK[chinczykGateIndex("blue")], {
    col: 7,
    row: 14,
  });
  assert.deepEqual(CHINCZYK_TRACK[chinczykGateIndex("yellow")], {
    col: 14,
    row: 7,
  });
  assert.deepEqual(CHINCZYK_TRACK[chinczykGateIndex("green")], {
    col: 7,
    row: 0,
  });
  // Dom:4 osobne miejsca na kolor, slot0 od bramki, slot3 przy środku.
  for (const color of ["red", "blue", "yellow", "green"] as ChinczykColor[]) {
    const points = CHINCZYK_HOME_POINTS[color];
    assert.equal(points.length, 4, `${color}:4 miejsca domu`);
  }
  // SPEC 32b B: środki slotów na siatce toru (col*100+50), lustro 750.
  assert.deepEqual(CHINCZYK_HOME_POINTS.red[0], { x: 150, y: 750 });
  assert.deepEqual(CHINCZYK_HOME_POINTS.red[3], { x: 450, y: 750 });
  assert.deepEqual(CHINCZYK_HOME_POINTS.blue[0], { x: 750, y: 1350 });
  assert.deepEqual(CHINCZYK_HOME_POINTS.yellow[3], { x: 1050, y: 750 });
  assert.deepEqual(CHINCZYK_HOME_POINTS.green[0], { x: 750, y: 150 });
  // Pionek: baza wg pawn.index (klaster2×2, rozstaw92), tor, dom.
  assert.deepEqual(chinczykPawnPoint("red", -1, 0), { x: 203, y: 203 });
  assert.deepEqual(chinczykPawnPoint("red", -1, 3), { x: 295, y: 295 });
  assert.deepEqual(chinczykPawnPoint("blue", -1, 1), { x: 305, y: 1195 });
  assert.deepEqual(chinczykPawnPoint("red", 0), { x: 150, y: 650 });
  assert.deepEqual(chinczykPawnPoint("red", CHINCZYK_HOME_FROM), {
    x: 150,
    y: 750,
  });
  assert.deepEqual(chinczykPawnPoint("red", CHINCZYK_HOME_LAST), {
    x: 450,
    y: 750,
  });
  assert.equal(chinczykPawnPoint("red", 55), null, "pozycje55/56 nie istnieją");
  assert.equal(chinczykTrackIndex("red", 0), 0);
  assert.equal(chinczykTrackIndex("yellow", 0), 26);
}

/* ── Kolory, poziomy AI, etykiety, stan początkowy ───────────────────── */
{
  assert.deepEqual(
    [0, 1].map((seat) => chinczykColorForSeat(2, seat)),
    ["red", "yellow"],
  );
  assert.deepEqual(
    [0, 1, 2].map((seat) => chinczykColorForSeat(3, seat)),
    ["red", "blue", "yellow"],
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((seat) => chinczykColorForSeat(4, seat)),
    ["red", "blue", "yellow", "green"],
  );
  assert.equal(chinczykColorLabel("yellow"), "Żółty");
  assert.equal(normalizeChinczykDifficulty("master"), "hard");
  assert.equal(isChinczykAiLevel("hard"), true);
  assert.equal(isChinczykAiLevel("master"), false);
  assert.equal(chinczykPosLabel(-1), "baza");
  assert.equal(chinczykPosLabel(13), "pole 14");
  assert.equal(chinczykPosLabel(CHINCZYK_HOME_FROM), "dom, miejsce 1");
  assert.equal(chinczykPosLabel(CHINCZYK_HOME_LAST), "dom, miejsce 4");
  assert.equal(chinczykIsHomePos(CHINCZYK_HOME_FROM), true);
  assert.equal(chinczykIsHomePos(50), false);

  const state = fresh({ playerCount: 4 });
  assert.equal(state.version, "chinczyk.table.v2");
  assert.equal(state.gameId, "chinczyk");
  assert.equal(state.playerCount, 4);
  assert.equal(state.phase, "playing");
  assert.equal(state.turn, 0);
  assert.equal(chinczykSeatToMove(state), 0);
  assert.equal(state.dice, null);
  assert.equal(state.endMode, "first");
  assert.ok(state.seats.every((seat) => seat.pawns.every((p) => p.pos === -1)));
  assert.ok(state.log.length >= 1);
  assert.equal(state.eventId, state.log.length);
  assert.equal(chinczykAllHome(state.seats[0]), false);
}

/* ── Wyjście z bazy:6, trzy próby, własny/wrogi start ────────────────── */
{
  const start = fresh();

  // Trzy próby przy pustej bazie bez szóstki → koniec tury.
  const attempt1 = chinczykReducer(start, roll(0, 1));
  assert.equal(attempt1.dice, null);
  assert.equal(attempt1.baseRollsUsed, 1);
  assert.equal(attempt1.turn, 0);
  const attempt2 = chinczykReducer(attempt1, roll(0, 2));
  assert.equal(attempt2.baseRollsUsed, 2);
  const attempt3 = chinczykReducer(attempt2, roll(0, 3));
  assert.equal(attempt3.turn, 1, "trzecia nieudana próba kończy turę");
  assert.equal(attempt3.baseRollsUsed, 0);
  assert.ok(attempt3.log.some((event) => event.kind === "pass"));

  // Szóstka:4 pionki mogą wyjść; po ruchu dodatkowy rzut.
  const rolled = chinczykReducer(start, roll(0, 6));
  assert.equal(rolled.dice, 6);
  const exits = chinczykLegalMoves(rolled, 0);
  assert.equal(exits.length, 4);
  assert.ok(exits.every((move) => move.from === -1 && move.to === 0));
  const moved = chinczykReducer(rolled, { type: "MOVE", seat: 0, pawnId: 0 });
  assert.equal(moved.seats[0].pawns[0].pos, 0);
  assert.equal(moved.dice, null, "dodatkowy rzut po szóstce");
  assert.equal(moved.awaitingExtraRoll, true);
  assert.equal(moved.turn, 0);
  assert.equal(moved.consecutiveSixes, 1);

  // Na własnym polu startowym własny pionek blokuje wyjście z bazy,
  // ale pionek ze startu może się ruszyć.
  const ownStart = withPos(start, 0, [0, -1, -1, -1]);
  const ownRolled = chinczykReducer(ownStart, roll(0, 6));
  const ownMoves = chinczykLegalMoves(ownRolled, 0);
  assert.equal(
    ownMoves.length,
    1,
    "własny pionek na starcie blokuje wyjście — zostaje ruch pionka ze startu",
  );
  assert.equal(ownMoves[0].pawnId, 0);
  assert.equal(ownMoves[0].from, 0);
  assert.equal(ownMoves[0].to, 6, "pionek ze startu rusza się o6");

  // Obcy pionek na własnym starcie: wyjście z bazy jest legalne i bije.
  const enemyOnMyStart = withPos(start, 1, [26]); // yellow na indeksie0 (start red)
  const enemyRolled = chinczykReducer(enemyOnMyStart, roll(0, 6));
  const enemyMoves = chinczykLegalMoves(enemyRolled, 0);
  assert.equal(enemyMoves.length, 4, "wyjście na zajęty start jest legalne");
  assert.ok(
    enemyMoves.every((move) => move.captured.length === 1),
    "wyjście z bazy bije pionka przeciwnika na starcie",
  );
  const afterCapture = chinczykReducer(enemyRolled, {
    type: "MOVE",
    seat: 0,
    pawnId: 0,
  });
  assert.equal(afterCapture.seats[1].pawns[0].pos, -1, "zbity wraca do bazy");
  assert.equal(afterCapture.seats[0].pawns[0].pos, 0);
  assert.ok(afterCapture.log.some((event) => event.kind === "capture"));
}

/* ── Brak blokad: przejście nad zajętym polem;1 pionek na polu ────────── */
{
  const start = fresh();
  // Przeciwnik stoi na polu po drodze — pionek przechodzi nad nim.
  const passing = withPos(start, 1, [34]); // yellow na indeksie8 (pole red8)
  const state = withPos(passing, 0, [10]); // red na polu10
  const rolled = chinczykReducer(state, roll(0, 6));
  const moves = chinczykLegalMoves(rolled, 0);
  assert.ok(
    moves.some((move) => move.pawnId === 0 && move.to === 16),
    "pionek przechodzi nad zajętym polem (brak blokad)",
  );
  // Lądowanie na własnym pionku jest nielegalne.
  const ownLanding = withPos(start, 0, [2, 5]);
  const ownRolled = chinczykReducer(ownLanding, roll(0, 3)); //2+3=5, ale pionek1 tam stoi
  const ownMoves = chinczykLegalMoves(ownRolled, 0);
  assert.equal(
    ownMoves.some((move) => move.pawnId === 0),
    false,
    "własny pionek na polu docelowym = ruch nielegalny",
  );
  assert.ok(
    ownMoves.some((move) => move.pawnId === 1),
    "drugi pionek nadal może się ruszyć",
  );
  assert.equal(
    chinczykExplainIllegal(ownRolled, 0, 0),
    "Na tym polu stoi Twój pionek, wybierz inny ruch.",
  );
}

/* ── Bicie: zwykłe pole, pole startowe, bramka ───────────────────────── */
{
  const start = fresh();

  // Zwykłe pole toru: landing bije przeciwnika.
  const capture = withPos(start, 1, [34]); // yellow na indeksie8
  const capState = withPos(capture, 0, [5]); // red idzie z5 o3 na8
  const capRolled = chinczykReducer(capState, roll(0, 3));
  const capMoves = chinczykLegalMoves(capRolled, 0);
  assert.equal(capMoves.length, 1);
  assert.deepEqual(capMoves[0].captured, [0]);
  const capNext = chinczykReducer(capRolled, {
    type: "MOVE",
    seat: 0,
    pawnId: 0,
  });
  assert.equal(capNext.seats[1].pawns[0].pos, -1);
  assert.equal(capNext.seats[0].pawns[0].pos, 8);
  assert.equal(capNext.turnsWithoutProgress, 0, "bicie zeruje licznik remisu");
  assert.ok(capNext.log.some((event) => event.kind === "capture"));

  // Pole startowe NIE chroni: lądowanie na starcie bije.
  const onEnemyStart = withPos(start, 1, [0]); // yellow na swoim starcie (index26)
  const startState = withPos(onEnemyStart, 0, [20]); // red idzie z20 o6 na26
  const startRolled = chinczykReducer(startState, roll(0, 6));
  const startMoves = chinczykLegalMoves(startRolled, 0);
  assert.ok(
    startMoves.some((move) => move.pawnId === 0 && move.captured.length === 1),
    "bicie na polu startowym jest legalne",
  );
  const startNext = chinczykReducer(startRolled, {
    type: "MOVE",
    seat: 0,
    pawnId: 0,
  });
  assert.equal(startNext.seats[1].pawns[0].pos, -1, "start nie chroni");
  assert.equal(startNext.seats[0].pawns[0].pos, 26);

  // Bramka (pos50) to zwykłe pole: można bić i być zbitym.
  const gateState = withPos(start, 1, [11]); // yellow na indeksie37 = bramka blue... nie:
  // bramka red = indeks50 (pos50 red); yellow na indeksie50: pos = (50-26)%52 =24
  const onRedGate = withPos(start, 1, [24]);
  const redGateState = withPos(onRedGate, 0, [47]); // red z47 o3 =50 (bramka)
  const gateRolled = chinczykReducer(redGateState, roll(0, 3));
  const gateMoves = chinczykLegalMoves(gateRolled, 0);
  assert.ok(
    gateMoves.some((move) => move.pawnId === 0 && move.captured.length === 1),
    "bramka jest zwykłym polem — lądowanie bije",
  );
  void gateState;
}

/* ── Dom: dokładny rzut51..54, zajęty slot, nadmiar ──────────────────── */
{
  const start = fresh();

  // pos50 +1 =51 (slot0) — wejście do domu.
  const enter = withPos(start, 0, [50, -1, -1, -1]);
  const enterRolled = chinczykReducer(enter, roll(0, 1));
  const enterMoves = chinczykLegalMoves(enterRolled, 0);
  assert.equal(enterMoves.length, 1);
  assert.equal(enterMoves[0].to, CHINCZYK_HOME_FROM);
  const entered = chinczykReducer(enterRolled, {
    type: "MOVE",
    seat: 0,
    pawnId: 0,
  });
  assert.equal(entered.seats[0].pawns[0].pos, CHINCZYK_HOME_FROM);
  assert.equal(entered.turnsWithoutProgress, 0, "wejście do domu zeruje licznik");
  assert.ok(entered.log.some((event) => event.kind === "home"));
  assert.ok(
    entered.log.some((event) => event.text.includes("miejsce 1")),
    "log podaje numer miejsca domu",
  );

  // Nadmiar oczek: pos50+5 =55 >54 → ten pionek nie rusza się tym rzutem.
  const over = withPos(start, 0, [50, -1, -1, -1]);
  const overRolled = chinczykReducer(over, roll(0, 5));
  assert.equal(
    chinczykLegalMoves(overRolled, 0).length,
    0,
    "pos50+5 =55 >54 = nadmiar niedozwolony",
  );
  assert.equal(
    chinczykExplainIllegal(overRolled, 0, 0),
    "Ten pionek nie może się ruszyć tym rzutem.",
  );
  // pos49+6 =55 — tak samo nadmiar (pionek na49 nie rusza się tym rzutem;
  // pozostałe w bazie wychodzą po6, więc sprawdzamy konkretny pionek).
  const over49 = withPos(start, 0, [49, -1, -1, -1]);
  const over49Rolled = chinczykReducer(over49, roll(0, 6));
  assert.equal(
    chinczykLegalMoves(over49Rolled, 0).some((move) => move.pawnId === 0),
    false,
    "pos49+6 =55 = nadmiar dla tego pionka",
  );

  // Zajęty slot domu = ruch nielegalny (slot z rzutu, bez skakania).
  const takenSlot = withPos(start, 0, [CHINCZYK_HOME_FROM, 50, -1, -1]);
  const takenRolled = chinczykReducer(takenSlot, roll(0, 1)); //50+1 =51 zajęty
  assert.equal(
    chinczykLegalMoves(takenRolled, 0).some((move) => move.pawnId === 1),
    false,
    "zajęty slot domu = ruch nielegalny",
  );
  assert.equal(
    chinczykExplainIllegal(takenRolled, 0, 1),
    "To miejsce domu jest już zajęte, wybierz inny pionek.",
  );
  assert.equal(
    chinczykExplainIllegal(takenRolled, 0, 0),
    "Ten pionek jest już w domu.",
  );

  // Cztery miejsca domu:4 pionki na51..54 → allHome + koniec (first).
  const allFour = withPos(start, 0, [
    CHINCZYK_HOME_FROM,
    CHINCZYK_HOME_FROM + 1,
    CHINCZYK_HOME_FROM + 2,
    CHINCZYK_HOME_LAST,
  ]);
  assert.equal(chinczykAllHome(allFour.seats[0]), true);
  allFour.dice = 3;
  allFour.turn = 0;
  const finished = chinczykReducer(allFour, { type: "PASS", seat: 0 });
  assert.equal(finished.phase, "gameOver");
  assert.equal(finished.winner, 0);
  assert.equal(finished.winReason, "home");

  // pos49+2 =51 — wejście z dwóch pól przed domem też działa.
  const enter49 = withPos(start, 0, [49, -1, -1, -1]);
  const enter49Rolled = chinczykReducer(enter49, roll(0, 2));
  assert.ok(
    chinczykLegalMoves(enter49Rolled, 0).some(
      (move) => move.pawnId === 0 && move.to === CHINCZYK_HOME_FROM,
    ),
    "pos49+2 wchodzi do domu",
  );

  // Pionek w domu nie rusza się i nie jest ruchomy.
  const inHome = withPos(start, 0, [CHINCZYK_HOME_LAST, -1, -1, -1]);
  const inHomeRolled = chinczykReducer(inHome, roll(0, 1));
  assert.equal(
    chinczykLegalMoves(inHomeRolled, 0).some((move) => move.pawnId === 0),
    false,
    "pionek w domu nie ma ruchów",
  );
}

/* ── Pas przy braku ruchu (także po szóstce, bez bonusu) ─────────────── */
{
  const start = fresh();
  // Wszystkie ruchome lądują na własnych pionkach:0 legalnych → PASS.
  const stuck = withPos(start, 0, [
    CHINCZYK_HOME_FROM,
    CHINCZYK_HOME_FROM + 1,
    50,
    -1,
  ]);
  // dice2: pawn na50 →52, ale slot52 zajęty; pawn na51/52 w domu; pawn3 w bazie.
  const stuckRolled = chinczykReducer(stuck, roll(0, 2));
  assert.equal(
    chinczykLegalMoves(stuckRolled, 0).length,
    0,
    "brak legalnych ruchów",
  );
  const passed = chinczykReducer(stuckRolled, { type: "PASS", seat: 0 });
  assert.notEqual(passed, stuckRolled, "PASS kończy turę");
  assert.equal(passed.turn, 1);
  assert.ok(passed.log.some((event) => event.kind === "pass"));

  // PASS przy dostępnych ruchach jest odrzucany.
  const free = chinczykReducer(start, roll(0, 6));
  assert.equal(chinczykReducer(free, { type: "PASS", seat: 0 }), free);
}

/* ── Trzy szóstki z rzędu ────────────────────────────────────────────── */
{
  let state = fresh();
  state = chinczykReducer(state, roll(0, 6));
  state = chinczykReducer(state, { type: "MOVE", seat: 0, pawnId: 0 });
  state = chinczykReducer(state, roll(0, 6));
  // Po6 pionek na starcie blokuje wyjście pozostałych — ruszamy pionek
  // ze startu o6 (drugi ruch za szóstkę).
  state = chinczykReducer(state, { type: "MOVE", seat: 0, pawnId: 0 });
  const third = chinczykReducer(state, roll(0, 6));
  assert.equal(third.turn, 1, "trzecia szóstka kończy turę");
  assert.equal(third.dice, null);
  assert.equal(third.consecutiveSixes, 0);
  assert.equal(third.seats[0].pawns[0].pos, 6, "pionek ruszył się za drugą szóstkę");
  assert.ok(third.log.some((event) => event.text.includes("Trzy szóstki")));
}

/* ── Odrzucenie akcji spoza tury; poddanie i walkower ────────────────── */
{
  const start = fresh();
  assert.equal(chinczykReducer(start, roll(1, 6)), start, "rzut spoza tury");
  assert.equal(
    chinczykReducer(start, { type: "MOVE", seat: 1, pawnId: 0 }),
    start,
    "ruch spoza tury",
  );
  assert.equal(chinczykReducer(start, roll(0, 7)), start, "value poza1–6");
  const rolled = chinczykReducer(start, roll(0, 6));
  assert.equal(
    chinczykReducer(rolled, { type: "MOVE", seat: 0, pawnId: 9 }),
    rolled,
    "nieznany pawnId",
  );

  const resigned = chinczykReducer(start, { type: "RESIGN", seat: 0 });
  assert.equal(resigned.seats[0].active, false);
  assert.ok(resigned.seats[0].pawns.every((pawn) => pawn.pos === -1));
  assert.equal(resigned.phase, "gameOver");
  assert.equal(resigned.winner, 1);
  assert.equal(resigned.winReason, "resigned");
  assert.equal(
    chinczykWinReasonText("resigned"),
    "przeciwnik poddał partię",
  );

  const four = fresh({ playerCount: 4 });
  const abandoned = chinczykReducer(four, { type: "ABANDON", seat: 2 });
  assert.equal(abandoned.seats[2].active, false);
  assert.equal(abandoned.phase, "playing", "pojedynczy walkower nie kończy");
  assert.equal(abandoned.turn, 0);
}

/* ── Koniec gry do pełnego ukończenia (o miejsca) ───────────────────── */
{
  const full = fresh({ playerCount: 2, endMode: "full" });
  for (const seat of full.seats) {
    seat.pawns[0].pos = CHINCZYK_HOME_FROM;
    seat.pawns[1].pos = CHINCZYK_HOME_FROM + 1;
    seat.pawns[2].pos = CHINCZYK_HOME_FROM + 2;
    seat.pawns[3].pos = CHINCZYK_HOME_LAST;
  }
  full.dice = 3;
  full.turn = 0;
  const done = chinczykReducer(full, { type: "PASS", seat: 0 });
  assert.equal(done.phase, "gameOver");
  assert.equal(done.seats[0].place, 1);
  assert.equal(done.seats[1].place, 2);
  assert.equal(done.winner, 0);
  assert.equal(done.winReason, "home");

  // Pojedynczy ukończony nie kończy gry, gdy inni jeszcze grają.
  const partial = fresh({ playerCount: 4, endMode: "full" });
  for (const pawn of partial.seats[0].pawns) {
    pawn.pos = CHINCZYK_HOME_FROM + pawn.index;
  }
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

/* ── Remis:300 rund bez postępu; reset biciem i wejściem do domu ─────── */
{
  const start = fresh();
  const nearDraw = structuredClone(start);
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

  // Bicie zeruje licznik (także na polu startowym).
  const resetByCapture = structuredClone(start);
  resetByCapture.turnsWithoutProgress = CHINCZYK_DRAW_LIMIT - 1;
  resetByCapture.seats[1].pawns[0].pos = 34; // yellow na indeksie8
  resetByCapture.seats[0].pawns[0].pos = 5;
  resetByCapture.dice = 3;
  resetByCapture.turn = 0;
  const afterCap = chinczykReducer(resetByCapture, {
    type: "MOVE",
    seat: 0,
    pawnId: 0,
  });
  assert.equal(afterCap.turnsWithoutProgress, 0, "bicie resetuje licznik");
  assert.equal(afterCap.progressInRound, true);

  // Wejście do domu też zeruje licznik.
  const resetByHome = structuredClone(start);
  resetByHome.turnsWithoutProgress = CHINCZYK_DRAW_LIMIT - 1;
  resetByHome.seats[0].pawns[0].pos = 50;
  resetByHome.dice = 1;
  resetByHome.turn = 0;
  const afterHome = chinczykReducer(resetByHome, {
    type: "MOVE",
    seat: 0,
    pawnId: 0,
  });
  assert.equal(afterHome.turnsWithoutProgress, 0, "wejście do domu resetuje");
}

/* ── AI:3 poziomy pod nowe zasady ────────────────────────────────────── */
{
  const start = fresh();
  const action = chooseChinczykAIAction(start, "medium");
  assert.equal(action?.type, "ROLL", "w fazie rzutu AI rzuca kością");
  if (action?.type === "ROLL") {
    assert.ok(action.value >= 1 && action.value <= 6);
    assert.equal(action.seat, 0);
  }

  // Brak legalnych ruchów → PASS.
  const stuck = withPos(start, 0, [
    CHINCZYK_HOME_FROM,
    CHINCZYK_HOME_FROM + 1,
    50,
    -1,
  ]);
  stuck.dice = 2;
  stuck.turn = 0;
  assert.equal(chinczykMovesForDice(stuck, 0, 2).length, 0);
  assert.equal(chooseChinczykAIAction(stuck, "hard")?.type, "PASS");

  // Bicie ma pierwszeństwo (także na polu startowym — tu zwykłe pole).
  const capture = withPos(start, 0, [5, 20]);
  capture.seats[1].pawns[0].pos = 34;
  capture.dice = 3;
  capture.turn = 0;
  for (const level of ["easy", "medium", "hard"] as const) {
    const random = level === "easy" ? () => 0.1 : () => 0.5;
    const choice = chooseChinczykAIAction(capture, level, random);
    assert.equal(choice?.type, "MOVE", `${level}: wybiera ruch`);
    if (choice?.type === "MOVE") {
      assert.equal(choice.pawnId, 0, `${level}: wybiera bicie`);
    }
  }

  // Wejście do domu preferowane nad zwykłym postępem.
  const toHome = withPos(start, 0, [50, 30]);
  toHome.dice = 1;
  toHome.turn = 0;
  const homeChoice = chooseChinczykAIAction(toHome, "medium", () => 0.5);
  assert.equal(homeChoice?.type, "MOVE");
  if (homeChoice?.type === "MOVE") {
    assert.equal(homeChoice.pawnId, 0, "Średni woli wejście do domu");
  }

  // Każdy wybór AI należy do listy legalnych (nie stanie na własnym pionku).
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

/* ── Zapis chinczyk.table.v2, odrzucenie v1 i kolizji ────────────────── */
{
  const state = fresh({ playerCount: 3 });
  assert.equal(isChinczykGameState(state), true);

  // Stary zapis v1 (inna wersja, pozycje55/56) jest odrzucany.
  const oldVersion = { ...state, version: "chinczyk.table.v1" };
  assert.equal(isChinczykGameState(oldVersion), false, "wersja v1 odrzucona");

  // Pozycje55/56 nie istnieją w v2.
  const pos55 = structuredClone(state);
  pos55.seats[0].pawns[0].pos = 55;
  assert.equal(isChinczykGameState(pos55), false, "pozycja55 odrzucona");
  const pos56 = structuredClone(state);
  pos56.seats[0].pawns[0].pos = 56;
  assert.equal(isChinczykGameState(pos56), false, "pozycja56 odrzucona");

  // Niezmiennik1 pionek na polu: dwa pionki na tym samym indeksie toru
  // (także własne, także pole startowe) = zapis niespójny.
  const ownTrackCollision = structuredClone(state);
  ownTrackCollision.seats[0].pawns[0].pos = 5;
  ownTrackCollision.seats[0].pawns[1].pos = 5;
  assert.equal(
    isChinczykGameState(ownTrackCollision),
    false,
    "dwa własne pionki na jednym polu toru odrzucone",
  );
  const startCollision = structuredClone(state);
  startCollision.seats[0].pawns[0].pos = 0;
  startCollision.seats[1].pawns[0].pos = 13; // blue (start39) na indeksie0 = start red
  assert.equal(
    isChinczykGameState(startCollision),
    false,
    "dwa pionki różnych kolorów na jednym polu odrzucone",
  );
  const okStart = structuredClone(state);
  okStart.seats[0].pawns[0].pos = 26; // red na polu startowym yellow (jeden pionek)
  okStart.seats[1].pawns[0].pos = 0;
  assert.equal(
    isChinczykGameState(okStart),
    true,
    "pionki na różnych polach toru przechodzą",
  );

  // Dwa pionki tego samego koloru na jednym slocie domu = odrzucone.
  const homeCollision = structuredClone(state);
  homeCollision.seats[0].pawns[0].pos = CHINCZYK_HOME_FROM;
  homeCollision.seats[0].pawns[1].pos = CHINCZYK_HOME_FROM;
  assert.equal(
    isChinczykGameState(homeCollision),
    false,
    "dwa własne pionki na jednym slocie domu odrzucone",
  );
  // Nieaktywne miejsce ma wszystkie pionki w bazie.
  const inactive = structuredClone(state);
  inactive.seats[1].active = false;
  inactive.seats[1].pawns[0].pos = 3;
  assert.equal(
    isChinczykGameState(inactive),
    false,
    "nieaktywne miejsce z pionkiem na torze odrzucone",
  );

  const wrongCount = { ...state, playerCount: 5 } as unknown as ChinczykGameState;
  assert.equal(isChinczykGameState(wrongCount), false);
  const wrongTurn = structuredClone(state);
  wrongTurn.turn = 3;
  assert.equal(isChinczykGameState(wrongTurn), false, "turn poza zakresem");

  const normalized = normalizeChinczykState(state);
  assert.equal(normalized.version, "chinczyk.table.v2");
  assert.equal(normalized.endMode, "first");

  // Roundtrip localStorage + cichy reset v1.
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
    assert.equal(loaded.version, "chinczyk.table.v2");
    clearSavedChinczykGame();
    assert.equal(loadSavedChinczykGame(), null);

    // Stary klucz v1 znika przy wczytaniu (cichy reset starej partii).
    target.localStorage = fakeStorage;
    store.set(CHINCZYK_LEGACY_KEYS[0], JSON.stringify({ gameId: "chinczyk" }));
    store.set(CHINCZYK_GAME_KEY, JSON.stringify(state));
    const loadedWithLegacy = loadSavedChinczykGame();
    assert.ok(loadedWithLegacy, "v2 wczytuje się mimo obecności v1");
    assert.equal(
      store.has(CHINCZYK_LEGACY_KEYS[0]),
      false,
      "klucz v1 usuwany przy wczytaniu",
    );

    // Sam v1 (bez v2) → null i usunięty.
    store.delete(CHINCZYK_GAME_KEY);
    store.set(CHINCZYK_LEGACY_KEYS[0], JSON.stringify({ gameId: "chinczyk" }));
    assert.equal(loadSavedChinczykGame(), null);
    assert.equal(store.has(CHINCZYK_LEGACY_KEYS[0]), false);

    // Uszkodzony v2 → null i usunięty.
    target.localStorage = fakeStorage;
    store.set(CHINCZYK_GAME_KEY, "{nie-json");
    assert.equal(loadSavedChinczykGame(), null);
    store.set(CHINCZYK_GAME_KEY, JSON.stringify({ gameId: "chinczyk" }));
    assert.equal(loadSavedChinczykGame(), null);
    assert.equal(store.has(CHINCZYK_GAME_KEY), false);

    // clear usuwa oba klucze.
    store.set(CHINCZYK_GAME_KEY, JSON.stringify(state));
    store.set(CHINCZYK_LEGACY_KEYS[0], "{}");
    clearSavedChinczykGame();
    assert.equal(store.has(CHINCZYK_GAME_KEY), false);
    assert.equal(store.has(CHINCZYK_LEGACY_KEYS[0]), false);
  } finally {
    if (!hadStorage) delete target.localStorage;
  }
}

/* ── Regresja configu Wi-Fi: chinczyk bez zmian ──────────────────────── */
{
  const base = { gameId: "chinczyk", aiLevel: "medium", playerCount: 2 };
  assert.equal(isGameConfig(base), true);
  assert.equal(isGameConfig({ ...base, playerCount: 4 }), true);
  assert.equal(isGameConfig({ ...base, endMode: "full" }), true);
  assert.equal(
    isGameConfig({ ...base, endMode: null, targetWins: null }),
    true,
    "null w polach opcjonalnych przechodzi",
  );
  assert.equal(isGameConfig({ ...base, playerCount: 5 }), false);
  assert.equal(isGameConfig({ ...base, aiLevel: "master" }), false);
}

console.log(
  "chinczyk.test.ts: OK - silnik v2 (1 pionek na polu, dom51..54), AI, geometria i zapis chinczyk.table.v2.",
);
