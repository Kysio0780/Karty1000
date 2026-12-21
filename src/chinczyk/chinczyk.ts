/**
 * Silnik gry „Chińczyk" (SPEC 31, chinczyk.table.v1): klasyczny Ludo na
 * planszy 15×15 — tor główny 52 pola, 4 bazy 6×6 w narożnikach, 4 kolumny
 * domu po 5 pól i wspólna meta (środkowy kwadrat z czterema trójkątami).
 *
 * Zasady (Wikipedia PL/EN): wyjście z bazy tylko po 6, trzy próby przy
 * pustej bazie, dodatkowy rzut za 6, trzy szóstki z rzędu kończą turę,
 * bicie na polu toru (pola startowe są bezpieczne), blokada z dwóch
 * własnych pionków, dokładny rzut do mety, remis po 300 turach bez
 * postępu. Pionek ma pozycję: -1 = baza, 0–50 = tor (względem własnego
 * startu), 51–55 = kolumna domu, 56 = meta.
 *
 * Decyzje użytkownika 2026-12-21: 4 pionki, wariant klasyczny z blokadami,
 * 3 poziomy AI (Łatwy/Średni/Trudny) oraz wybór końca gry przy starcie
 * (`endMode: "first"` = koniec po wygranej pierwszego, `"full"` = gra do
 * pełnego ukończenia o miejsca).
 */
import {
  AI_NAMES,
  NAMES,
  type AIDifficulty,
  type Difficulty,
} from "../game";
import {
  normalizeHumanSeats,
  resolveHumanSeatNames,
} from "../games/humanSeats";

export type ChinczykColor = "red" | "blue" | "yellow" | "green";
export type ChinczykPhase = "playing" | "gameOver";
export type ChinczykWinReason = "home" | "draw" | "resigned" | "abandoned";
/** Koniec gry wybrany w konfiguracji: po wygranej pierwszego / do ukończenia. */
export type ChinczykEndMode = "first" | "full";
export type ChinczykEventKind =
  | "info"
  | "roll"
  | "move"
  | "capture"
  | "block"
  | "home"
  | "pass"
  | "win"
  | "draw"
  | "resign";

export interface ChinczykCell {
  col: number;
  row: number;
}

export interface ChinczykPawn {
  /** 0–3: numer pionka w obrębie koloru. */
  index: number;
  /** -1 = baza, 0–50 = tor, 51–55 = kolumna domu, 56 = meta. */
  pos: number;
}

export interface ChinczykSeatState {
  seat: number;
  color: ChinczykColor;
  name: string;
  /** false po poddaniu / walkowerze. */
  active: boolean;
  /** Kolejność ukończenia w trybie „do pełnego ukończenia" (null = nie ukończył). */
  place: number | null;
  pawns: [ChinczykPawn, ChinczykPawn, ChinczykPawn, ChinczykPawn];
}

export interface ChinczykEvent {
  id: number;
  text: string;
  kind: ChinczykEventKind;
}

export interface ChinczykMoveRecord {
  seat: number;
  pawn: number;
  from: number;
  to: number;
  captured: number[];
}

export interface ChinczykGameState {
  version: "chinczyk.table.v1";
  gameId: "chinczyk";
  playerCount: 2 | 3 | 4;
  seats: ChinczykSeatState[];
  phase: ChinczykPhase;
  /** Indeks aktywnego miejsca 0–playerCount-1. */
  turn: number;
  dice: 1 | 2 | 3 | 4 | 5 | 6 | null;
  awaitingExtraRoll: boolean;
  consecutiveSixes: number;
  baseRollsUsed: number;
  endMode: ChinczykEndMode;
  humanSeats: number[];
  aiLevels: AIDifficulty[];
  turnsWithoutProgress: number;
  /** Czy w bieżącej rundzie był postęp (bicie albo wejście do domu). */
  progressInRound: boolean;
  winner: number | null;
  winReason: ChinczykWinReason | null;
  lastMove: ChinczykMoveRecord | null;
  moveHistory: ChinczykMoveRecord[];
  log: ChinczykEvent[];
  eventId: number;
  gameNumber: number;
  updatedAt: number;
}

export type ChinczykAction =
  | { type: "ROLL"; seat: number; value: number }
  | { type: "MOVE"; seat: number; pawnId: number }
  | { type: "PASS"; seat: number }
  | { type: "RESIGN"; seat: number }
  | { type: "ABANDON"; seat: number };

export interface ChinczykLegalMove {
  pawnId: number;
  from: number;
  to: number;
  /** Numery pionków zbitych przy lądowaniu (puste = brak bicia). */
  captured: number[];
}

export const CHINCZYK_TRACK_LENGTH = 52;
export const CHINCZYK_PAWNS = 4;
export const CHINCZYK_META_POS = 56;
export const CHINCZYK_HOME_FROM = 51;
export const CHINCZYK_DRAW_LIMIT = 300;
export const CHINCZYK_BASE_ROLLS = 3;
export const CHINCZYK_AI_LEVELS: AIDifficulty[] = ["easy", "medium", "hard"];
export const CHINCZYK_AI_DELAY = { slow: 900, normal: 550, fast: 250 } as const;
/** Automatyczny koniec tury przy braku ruchu (reduced-motion: 250 ms). */
export const CHINCZYK_AUTO_PASS_MS = 900;
export const CHINCZYK_AUTO_PASS_REDUCED_MS = 250;
/** Automatyczny ruch przy jedynym legalnym ruchu (reduced-motion: natychmiast). */
export const CHINCZYK_AUTO_MOVE_MS = 450;
export const CHINCZYK_MODAL_DELAY_MS = 800;
export const CHINCZYK_REDUCED_MODAL_DELAY_MS = 300;

const LOG_LIMIT = 80;

/* ── Geometria planszy (15×15, viewBox 0 0 1500 1500) ────────────────── */

/**
 * 52 pola toru w kolejności ruchu (zgodnie z ruchem wskazówek zegara).
 * Skrajne pola narożne między ramionami łączą się po skosie — tak jak na
 * klasycznej planszy Chińczyka.
 */
export const CHINCZYK_TRACK: ChinczykCell[] = [
  { col: 1, row: 6 },
  { col: 2, row: 6 },
  { col: 3, row: 6 },
  { col: 4, row: 6 },
  { col: 5, row: 6 },
  { col: 6, row: 5 },
  { col: 6, row: 4 },
  { col: 6, row: 3 },
  { col: 6, row: 2 },
  { col: 6, row: 1 },
  { col: 6, row: 0 },
  { col: 7, row: 0 },
  { col: 8, row: 0 },
  { col: 8, row: 1 },
  { col: 8, row: 2 },
  { col: 8, row: 3 },
  { col: 8, row: 4 },
  { col: 8, row: 5 },
  { col: 9, row: 6 },
  { col: 10, row: 6 },
  { col: 11, row: 6 },
  { col: 12, row: 6 },
  { col: 13, row: 6 },
  { col: 14, row: 6 },
  { col: 14, row: 7 },
  { col: 14, row: 8 },
  { col: 13, row: 8 },
  { col: 12, row: 8 },
  { col: 11, row: 8 },
  { col: 10, row: 8 },
  { col: 9, row: 8 },
  { col: 8, row: 9 },
  { col: 8, row: 10 },
  { col: 8, row: 11 },
  { col: 8, row: 12 },
  { col: 8, row: 13 },
  { col: 8, row: 14 },
  { col: 7, row: 14 },
  { col: 6, row: 14 },
  { col: 6, row: 13 },
  { col: 6, row: 12 },
  { col: 6, row: 11 },
  { col: 6, row: 10 },
  { col: 6, row: 9 },
  { col: 5, row: 8 },
  { col: 4, row: 8 },
  { col: 3, row: 8 },
  { col: 2, row: 8 },
  { col: 1, row: 8 },
  { col: 0, row: 8 },
  { col: 0, row: 7 },
  { col: 0, row: 6 },
];

/** Kolumny domu (5 pól od bramki do środka) w kolejności od wejścia. */
export const CHINCZYK_HOME_CELLS: Record<ChinczykColor, ChinczykCell[]> = {
  red: [1, 2, 3, 4, 5].map((col) => ({ col, row: 7 })),
  blue: [13, 12, 11, 10, 9].map((row) => ({ col: 7, row })),
  yellow: [13, 12, 11, 10, 9].map((col) => ({ col, row: 7 })),
  green: [1, 2, 3, 4, 5].map((row) => ({ col: 7, row })),
};

/** Indeks pola startowego (początek toru) każdego koloru. */
export const CHINCZYK_START_INDEX: Record<ChinczykColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

/** Baza 6×6 (lewy górny róg) i sloty 4 pionków w bazie. */
export const CHINCZYK_BASES: Record<ChinczykColor, ChinczykCell> = {
  red: { col: 0, row: 0 },
  blue: { col: 0, row: 9 },
  yellow: { col: 9, row: 9 },
  green: { col: 9, row: 0 },
};

export const CHINCZYK_BASE_SLOTS: Record<ChinczykColor, ChinczykCell[]> = {
  red: [
    { col: 1.5, row: 1.5 },
    { col: 4.5, row: 1.5 },
    { col: 1.5, row: 4.5 },
    { col: 4.5, row: 4.5 },
  ],
  blue: [
    { col: 1.5, row: 10.5 },
    { col: 4.5, row: 10.5 },
    { col: 1.5, row: 13.5 },
    { col: 4.5, row: 13.5 },
  ],
  yellow: [
    { col: 10.5, row: 10.5 },
    { col: 13.5, row: 10.5 },
    { col: 10.5, row: 13.5 },
    { col: 13.5, row: 13.5 },
  ],
  green: [
    { col: 10.5, row: 1.5 },
    { col: 13.5, row: 1.5 },
    { col: 10.5, row: 4.5 },
    { col: 13.5, row: 4.5 },
  ],
};

/** Środki trójkątów mety w środkowym kwadracie (6..8, 6..8). */
export const CHINCZYK_META_CELL: Record<ChinczykColor, ChinczykCell> = {
  red: { col: 6.5, row: 7.5 },
  blue: { col: 7.5, row: 8.5 },
  yellow: { col: 8.5, row: 7.5 },
  green: { col: 7.5, row: 6.5 },
};

/** Kolory według liczby graczy: kolejność tur = kolejność miejsc. */
const SEAT_COLORS: Record<number, ChinczykColor[]> = {
  2: ["red", "yellow"],
  3: ["red", "blue", "yellow"],
  4: ["red", "blue", "yellow", "green"],
};

export function normalizeChinczykPlayerCount(value: unknown): 2 | 3 | 4 {
  if (value === 2 || value === 3 || value === 4) return value;
  if (value === "2") return 2;
  if (value === "3") return 3;
  if (value === "4") return 4;
  return 2;
}

export function normalizeChinczykEndMode(value: unknown): ChinczykEndMode {
  return value === "full" ? "full" : "first";
}

export function isChinczykAiLevel(value: unknown): value is AIDifficulty {
  return (
    typeof value === "string" &&
    CHINCZYK_AI_LEVELS.includes(value as AIDifficulty)
  );
}

/** Ustawienia (easy…master/random) → poziom AI Chińczyka (3 poziomy). */
export function normalizeChinczykDifficulty(
  level: Difficulty | string | undefined | null,
): AIDifficulty {
  if (level === "easy") return "easy";
  if (level === "hard" || level === "master") return "hard";
  return "medium";
}

export function chinczykColorForSeat(
  playerCount: number,
  seat: number,
): ChinczykColor {
  const colors = SEAT_COLORS[normalizeChinczykPlayerCount(playerCount)];
  return colors[seat] ?? colors[colors.length - 1];
}

export function chinczykSeatForColor(
  state: Pick<ChinczykGameState, "seats">,
  color: ChinczykColor,
): number {
  const found = state.seats.find((entry) => entry.color === color);
  return found ? found.seat : 0;
}

export function chinczykColorLabel(color: ChinczykColor): string {
  switch (color) {
    case "red":
      return "Czerwony";
    case "blue":
      return "Niebieski";
    case "yellow":
      return "Żółty";
    default:
      return "Zielony";
  }
}

export function chinczykSeatToMove(
  state: Pick<ChinczykGameState, "turn">,
): number {
  return state.turn;
}

export function chinczykAILevel(
  state: Pick<ChinczykGameState, "aiLevels">,
  seat: number,
): AIDifficulty {
  const index = Math.max(0, seat - 1);
  return normalizeChinczykDifficulty(
    state.aiLevels?.[index] ?? state.aiLevels?.[0] ?? "medium",
  );
}

export function chinczykWinReasonText(
  reason: ChinczykWinReason | null,
): string {
  switch (reason) {
    case "home":
      return "wprowadzenie wszystkich 4 pionków do domu";
    case "draw":
      return `remis po ${CHINCZYK_DRAW_LIMIT} turach bez postępu`;
    case "resigned":
      return "przeciwnik poddał partię";
    case "abandoned":
      return "przeciwnik opuścił grę";
    default:
      return "";
  }
}

/* ── Pozycje pionków na planszy ───────────────────────────────────────── */

export function chinczykTrackIndex(color: ChinczykColor, pos: number): number {
  return (CHINCZYK_START_INDEX[color] + pos) % CHINCZYK_TRACK_LENGTH;
}

/** Czy indeks pola toru jest polem startowym (bezpiecznym, jedno na kolor). */
export function chinczykIsSafeTrackIndex(index: number): boolean {
  return (
    index === CHINCZYK_START_INDEX.red ||
    index === CHINCZYK_START_INDEX.blue ||
    index === CHINCZYK_START_INDEX.yellow ||
    index === CHINCZYK_START_INDEX.green
  );
}

/** Komórka planszy dla pozycji pionka (null = baza, liczy się slot osobno). */
export function chinczykPawnCell(
  color: ChinczykColor,
  pos: number,
): ChinczykCell | null {
  if (pos < 0) return null;
  if (pos <= 50) return CHINCZYK_TRACK[chinczykTrackIndex(color, pos)];
  if (pos <= 55) return CHINCZYK_HOME_CELLS[color][pos - 51];
  return CHINCZYK_META_CELL[color];
}

/** Opis pozycji do logu i etykiet dostępności. */
export function chinczykPosLabel(pos: number): string {
  if (pos < 0) return "baza";
  if (pos <= 50) return `pole ${pos + 1}`;
  if (pos <= 55) return `kolumna domu ${pos - 50}`;
  return "meta";
}

export function chinczykAllHome(
  seat: Pick<ChinczykSeatState, "pawns">,
): boolean {
  return seat.pawns.every((pawn) => pawn.pos === CHINCZYK_META_POS);
}

export function chinczykAllInBase(
  seat: Pick<ChinczykSeatState, "pawns">,
): boolean {
  return seat.pawns.every((pawn) => pawn.pos === -1);
}

/** Czy miejsce może jeszcze wykonać ruch (aktywne i nie ukończone). */
function isRunnable(state: ChinczykGameState, seat: number): boolean {
  const entry = state.seats[seat];
  return !!entry && entry.active && !chinczykAllHome(entry);
}

/* ── Zdarzenia i koniec partii ────────────────────────────────────────── */

function addEvent(
  state: ChinczykGameState,
  text: string,
  kind: ChinczykEventKind,
): void {
  state.eventId += 1;
  state.log = [...state.log, { id: state.eventId, text, kind }].slice(
    -LOG_LIMIT,
  );
}

function finishGame(
  state: ChinczykGameState,
  winner: number | null,
  reason: ChinczykWinReason,
  text: string,
): void {
  state.phase = "gameOver";
  state.winner = winner;
  state.winReason = reason;
  addEvent(state, text, reason === "draw" ? "draw" : "win");
}

function seatLabel(state: ChinczykGameState, seat: number): string {
  const entry = state.seats[seat];
  return `${entry.name} (${chinczykColorLabel(entry.color)})`;
}

/** Przydziela miejsca w trybie „do pełnego ukończenia" nowym finisherom. */
function assignPlaces(state: ChinczykGameState): void {
  if (state.endMode !== "full") return;
  let next = state.seats.filter((entry) => entry.place !== null).length;
  for (const entry of state.seats) {
    if (!entry.active || entry.place !== null || !chinczykAllHome(entry)) {
      continue;
    }
    next += 1;
    entry.place = next;
    addEvent(
      state,
      `${seatLabel(state, entry.seat)} kończy na ${next}. miejscu.`,
      "home",
    );
  }
}

/**
 * Wspólna kontrola końca gry po ruchu, pasie, poddaniu i walkowerze.
 * `removalReason` podawane przy poddaniu/opuszczeniu — wtedy ostatni
 * aktywny gracz wygrywa walkowerem.
 */
function checkEnd(
  state: ChinczykGameState,
  removalReason?: "resigned" | "abandoned",
): void {
  if (state.phase === "gameOver") return;
  if (state.turnsWithoutProgress >= CHINCZYK_DRAW_LIMIT) {
    finishGame(
      state,
      null,
      "draw",
      `Koniec partii — ${CHINCZYK_DRAW_LIMIT} tur bez bicia i wejść do domu. Remis.`,
    );
    return;
  }
  assignPlaces(state);
  const active = state.seats.filter((entry) => entry.active);
  if (active.length === 0) {
    finishGame(state, null, "draw", "Koniec partii — brak aktywnych graczy. Remis.");
    return;
  }
  if (active.length === 1) {
    const last = active[0];
    const reason: ChinczykWinReason =
      removalReason ??
      (chinczykAllHome(last) ? "home" : "resigned");
    finishGame(
      state,
      last.seat,
      reason,
      `${seatLabel(state, last.seat)} zostaje jedynym aktywnym graczem — ${
        reason === "resigned"
          ? "wygrywa walkowerem."
          : reason === "abandoned"
            ? "wygrywa, bo pozostali opuścili grę."
            : "wygrywa."
      }`,
    );
    return;
  }
  if (state.endMode === "first") {
    const finisher = active.find((entry) => chinczykAllHome(entry));
    if (finisher) {
      finishGame(
        state,
        finisher.seat,
        "home",
        `${seatLabel(state, finisher.seat)} wprowadza wszystkie 4 pionki do domu — wygrywa!`,
      );
    }
    return;
  }
  const running = active.filter((entry) => entry.place === null);
  if (running.length === 0) {
    const first = state.seats.find((entry) => entry.place === 1);
    finishGame(
      state,
      first ? first.seat : null,
      "home",
      first
        ? `Koniec partii — ${seatLabel(state, first.seat)} jako pierwszy wprowadził wszystkie pionki i wygrywa.`
        : "Koniec partii — wszyscy ukończyli.",
    );
  }
}

/** Zamyka turę (reset liczników) i szuka następnej miejsc do gry. */
function endTurn(state: ChinczykGameState, from: number): void {
  state.dice = null;
  state.awaitingExtraRoll = false;
  state.consecutiveSixes = 0;
  state.baseRollsUsed = 0;
  advanceTurn(state, from);
}

function advanceTurn(state: ChinczykGameState, from: number): void {
  const count = state.playerCount;
  for (let step = 1; step <= count; step += 1) {
    const next = (from + step) % count;
    if (!isRunnable(state, next)) continue;
    if (next <= from) {
      // Pełna runda bez postępu → licznik remisu rośnie o 1.
      if (!state.progressInRound) {
        state.turnsWithoutProgress = Math.min(
          CHINCZYK_DRAW_LIMIT,
          state.turnsWithoutProgress + 1,
        );
      }
      state.progressInRound = false;
    }
    state.turn = next;
    return;
  }
  // Nikt nie może ruszyć — koniec rozstrzyga checkEnd (remis / ukończenie).
}

/* ── Legalne ruchy ────────────────────────────────────────────────────── */

interface TrackOccupant {
  seat: number;
  pawn: number;
  color: ChinczykColor;
}

function trackOccupants(state: ChinczykGameState, index: number): TrackOccupant[] {
  const out: TrackOccupant[] = [];
  for (const entry of state.seats) {
    for (const pawn of entry.pawns) {
      if (pawn.pos < 0 || pawn.pos > 50) continue;
      if (chinczykTrackIndex(entry.color, pawn.pos) !== index) continue;
      out.push({ seat: entry.seat, pawn: pawn.index, color: entry.color });
    }
  }
  return out;
}

/** Kolor blokady (2+ pionki jednego gracza) na polu toru albo null. */
function blockadeAt(state: ChinczykGameState, index: number): ChinczykColor | null {
  const counts = new Map<ChinczykColor, number>();
  for (const occupant of trackOccupants(state, index)) {
    const next = (counts.get(occupant.color) ?? 0) + 1;
    counts.set(occupant.color, next);
    if (next >= 2) return occupant.color;
  }
  return null;
}

/** Docelowa pozycja przy rzucie `dice` albo null (ruch niemożliwy). */
function targetPos(from: number, dice: number): number | null {
  if (from === CHINCZYK_META_POS) return null;
  if (from === -1) return dice === 6 ? 0 : null;
  const total = from + dice;
  if (total > CHINCZYK_META_POS) return null;
  return total;
}

interface LandResult {
  legal: boolean;
  capture: boolean;
}

function checkLanding(state: ChinczykGameState, seat: number, to: number): LandResult {
  if (to > 50) return { legal: true, capture: false };
  const mover = state.seats[seat];
  const index = chinczykTrackIndex(mover.color, to);
  const blockade = blockadeAt(state, index);
  // Ani własna, ani przeciwna blokada nie przyjmuje lądowania.
  if (blockade !== null) return { legal: false, capture: false };
  const occupants = trackOccupants(state, index);
  const opponents = occupants.filter((entry) => entry.color !== mover.color);
  if (opponents.length > 0) {
    // Pole startowe jest bezpieczne: pionki współistnieją, bez bicia.
    if (chinczykIsSafeTrackIndex(index)) return { legal: true, capture: false };
    return { legal: true, capture: true };
  }
  return { legal: true, capture: false };
}

/** Czy przeciwna blokada leży na ścieżce ruchu (pomiętych pól nie ma). */
function pathBlocked(
  state: ChinczykGameState,
  color: ChinczykColor,
  from: number,
  to: number,
): boolean {
  if (from < 0 || from > 50) return false;
  const last = Math.min(to - 1, 50);
  for (let pos = from + 1; pos <= last; pos += 1) {
    const index = chinczykTrackIndex(color, pos);
    const blockade = blockadeAt(state, index);
    if (blockade !== null && blockade !== color) return true;
  }
  return false;
}

/** Legalne ruchy dla konkretnego rzutu (geometria; tury pilnują wołający). */
export function chinczykMovesForDice(
  state: ChinczykGameState,
  seat: number,
  dice: number,
): ChinczykLegalMove[] {
  const entry = state.seats[seat];
  if (!entry || !entry.active) return [];
  if (!Number.isInteger(dice) || dice < 1 || dice > 6) return [];
  const moves: ChinczykLegalMove[] = [];
  for (const pawn of entry.pawns) {
    const to = targetPos(pawn.pos, dice);
    if (to === null) continue;
    if (pathBlocked(state, entry.color, pawn.pos, to)) continue;
    const landing = checkLanding(state, seat, to);
    if (!landing.legal) continue;
    moves.push({
      pawnId: pawn.index,
      from: pawn.pos,
      to,
      captured: landing.capture ? capturedPawnsAt(state, seat, to) : [],
    });
  }
  return moves;
}

/** Numery pionków przeciwnika stojących na polu lądowania (do bicia). */
function capturedPawnsAt(
  state: ChinczykGameState,
  seat: number,
  to: number,
): number[] {
  if (to > 50) return [];
  const mover = state.seats[seat];
  const index = chinczykTrackIndex(mover.color, to);
  if (chinczykIsSafeTrackIndex(index)) return [];
  const out: number[] = [];
  for (const occupant of trackOccupants(state, index)) {
    if (occupant.color === mover.color) continue;
    out.push(occupant.pawn);
  }
  return out;
}

/** Legalne ruchy bieżącego rzutu (`dice` nie jest null = faza ruchu). */
export function chinczykLegalMoves(
  state: ChinczykGameState,
  seat: number,
): ChinczykLegalMove[] {
  if (state.phase !== "playing" || state.dice === null) return [];
  if (state.turn !== seat) return [];
  return chinczykMovesForDice(state, seat, state.dice);
}

/** Dlaczego pionek nie może się ruszyć — do komunikatu w UI. */
export function chinczykExplainIllegal(
  state: ChinczykGameState,
  seat: number,
  pawnId: number,
): string {
  const entry = state.seats[seat];
  const pawn = entry?.pawns[pawnId];
  if (!entry || !pawn) return "Ten pionek nie może się ruszyć.";
  const dice = state.dice;
  if (dice === null) return "Najpierw rzuć kostką.";
  const to = targetPos(pawn.pos, dice);
  if (to === null) {
    return pawn.pos === CHINCZYK_META_POS
      ? "Ten pionek jest już w domu."
      : pawn.pos === -1
        ? "Z bazy wychodzi się tylko po 6."
        : "Za mało oczek — pionek nie wejdzie do domu.";
  }
  if (pathBlocked(state, entry.color, pawn.pos, to)) {
    return "Blokada — nie możesz przejść.";
  }
  const landing = checkLanding(state, seat, to);
  if (!landing.legal) {
    return "Blokada — nie możesz wylądować na tym polu.";
  }
  return "Ten pionek nie może się ruszyć tym rzutem.";
}

/* ── Tworzenie partii ─────────────────────────────────────────────────── */

function defaultChinczykNames(
  playerName: string,
  count: number,
  random: () => number,
): string[] {
  const human = playerName.trim().slice(0, 24) || NAMES[0];
  const normalize = (name: string) => name.trim().toLocaleLowerCase("pl");
  const pool = AI_NAMES.filter((name) => normalize(name) !== normalize(human));
  const names = [human];
  for (let index = 1; index < count; index += 1) {
    names.push(
      pool.length > 0
        ? pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
        : `AI ${index}`,
    );
  }
  return names;
}

export function createChinczykGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  difficulty: Difficulty = "medium",
  aiLevels?: (Difficulty | undefined)[],
  options: {
    playerCount?: number;
    humanSeats?: number[];
    playerNames?: string[];
    endMode?: ChinczykEndMode;
    gameNumber?: number;
  } = {},
): ChinczykGameState {
  const playerCount = normalizeChinczykPlayerCount(options.playerCount);
  const level = normalizeChinczykDifficulty(aiLevels?.[0] ?? difficulty);
  const fallback = defaultChinczykNames(playerName, playerCount, random);
  const names = resolveHumanSeatNames(
    options.playerNames,
    playerCount,
    fallback,
  );
  const endMode = normalizeChinczykEndMode(options.endMode);
  const gameNumber =
    Number.isInteger(options.gameNumber) && (options.gameNumber ?? 0) >= 1
      ? (options.gameNumber as number)
      : 1;
  const seats: ChinczykSeatState[] = Array.from(
    { length: playerCount },
    (_, seat) => ({
      seat,
      color: chinczykColorForSeat(playerCount, seat),
      name: names[seat],
      active: true,
      place: null,
      pawns: [0, 1, 2, 3].map((index) => ({
        index,
        pos: -1,
      })) as ChinczykSeatState["pawns"],
    }),
  );
  const state: ChinczykGameState = {
    version: "chinczyk.table.v1",
    gameId: "chinczyk",
    playerCount,
    seats,
    phase: "playing",
    turn: 0,
    dice: null,
    awaitingExtraRoll: false,
    consecutiveSixes: 0,
    baseRollsUsed: 0,
    endMode,
    humanSeats: normalizeHumanSeats(options.humanSeats, playerCount),
    aiLevels: Array.from({ length: Math.max(0, playerCount - 1) }, () => level),
    turnsWithoutProgress: 0,
    progressInRound: false,
    winner: null,
    winReason: null,
    lastMove: null,
    moveHistory: [],
    log: [],
    eventId: 0,
    gameNumber,
    updatedAt: Date.now(),
  };
  addEvent(
    state,
    `${gameNumber > 1 ? `Rewanż nr ${gameNumber}` : "Chińczyk"}: ${playerCount} graczy, ${
      endMode === "first"
        ? "koniec po wygranej pierwszego"
        : "gra do pełnego ukończenia o miejsca"
    }. ${seats
      .map((entry) => `${entry.name} gra ${chinczykColorLabel(entry.color)}mi`)
      .join(", ")}. Czerwony zaczyna.`,
    "info",
  );
  return state;
}

/* ── Reducer ──────────────────────────────────────────────────────────── */

function applyMove(
  previous: ChinczykGameState,
  move: ChinczykLegalMove,
): ChinczykGameState {
  const state = structuredClone(previous);
  const seat = state.turn;
  const mover = state.seats[seat];
  const pawn = mover.pawns[move.pawnId];
  pawn.pos = move.to;

  // Bicie: pionki przeciwnika na polu toru (poza polem startowym) wracają.
  const captured: number[] = [];
  let capturedFrom: number | null = null;
  if (move.to <= 50) {
    const index = chinczykTrackIndex(mover.color, move.to);
    if (!chinczykIsSafeTrackIndex(index)) {
      for (const opponent of state.seats) {
        if (opponent.seat === mover.seat) continue;
        for (const other of opponent.pawns) {
          if (other.pos < 0 || other.pos > 50) continue;
          if (chinczykTrackIndex(opponent.color, other.pos) !== index) continue;
          other.pos = -1;
          captured.push(other.index);
          capturedFrom = opponent.seat;
        }
      }
    }
  }

  const record: ChinczykMoveRecord = {
    seat,
    pawn: move.pawnId,
    from: move.from,
    to: move.to,
    captured,
  };
  state.lastMove = record;
  state.moveHistory = [...previous.moveHistory, record];
  state.baseRollsUsed = 0;

  let text = `${seatLabel(state, seat)}: pionek ${move.pawnId + 1}, ${chinczykPosLabel(
    move.from,
  )} → ${chinczykPosLabel(move.to)}.`;
  let kind: ChinczykEventKind = "move";
  if (move.to <= 50 && move.from === -1) {
    text = `${seatLabel(state, seat)}: pionek ${move.pawnId + 1} wychodzi z bazy na pole startowe.`;
  } else if (move.to >= CHINCZYK_HOME_FROM) {
    kind = "home";
    text = `${seatLabel(state, seat)}: pionek ${move.pawnId + 1} ${
      move.to === CHINCZYK_META_POS ? "wchodzi do domu (meta)." : "wchodzi do kolumny domu."
    }`;
  }
  addEvent(state, text, kind);
  if (captured.length > 0 && capturedFrom !== null) {
    const victim = state.seats[capturedFrom];
    addEvent(
      state,
      `Zbity pionek ${chinczykColorLabel(victim.color)} (${victim.name}) wraca do bazy.`,
      "capture",
    );
  }
  // Własna blokada po lądowaniu (dwa pionki na jednym polu).
  if (move.to <= 50) {
    const index = chinczykTrackIndex(mover.color, move.to);
    const own = trackOccupants(state, index).filter(
      (entry) => entry.color === mover.color,
    );
    if (own.length >= 2) {
      addEvent(
        state,
        `Blokada: ${seatLabel(state, seat)} trzyma ${own.length} pionki na jednym polu.`,
        "block",
      );
    }
  }

  if (captured.length > 0 || move.to >= CHINCZYK_HOME_FROM) {
    state.turnsWithoutProgress = 0;
    state.progressInRound = true;
  }
  state.updatedAt = Date.now();
  return state;
}

export function chinczykReducer(
  previous: ChinczykGameState,
  action: ChinczykAction,
): ChinczykGameState {
  if (!action || typeof action !== "object") return previous;

  if (action.type === "RESIGN" || action.type === "ABANDON") {
    if (previous.phase !== "playing") return previous;
    if (!Number.isInteger(action.seat)) return previous;
    const seat = action.seat;
    if (seat < 0 || seat >= previous.playerCount) return previous;
    if (!previous.seats[seat].active) return previous;
    const state = structuredClone(previous);
    const leaver = state.seats[seat];
    leaver.active = false;
    for (const pawn of leaver.pawns) pawn.pos = -1;
    const verb =
      action.type === "RESIGN" ? "poddaje partię" : "opuszcza grę";
    addEvent(
      state,
      `${seatLabel(state, seat)} ${verb}.`,
      "resign",
    );
    const reason = action.type === "RESIGN" ? "resigned" : "abandoned";
    checkEnd(state, reason);
    if (state.phase === "playing" && state.turn === seat) {
      endTurn(state, seat);
      checkEnd(state, reason);
    }
    state.updatedAt = Date.now();
    return state;
  }

  if (action.type === "ROLL") {
    if (previous.phase !== "playing") return previous;
    if (previous.dice !== null) return previous;
    if (!Number.isInteger(action.seat) || action.seat !== previous.turn) {
      return previous;
    }
    if (
      !Number.isInteger(action.value) ||
      action.value < 1 ||
      action.value > 6
    ) {
      return previous;
    }
    const state = structuredClone(previous);
    const mover = state.seats[state.turn];
    const value = action.value as 1 | 2 | 3 | 4 | 5 | 6;
    const six = value === 6;
    state.awaitingExtraRoll = false;
    state.consecutiveSixes = six ? state.consecutiveSixes + 1 : 0;
    addEvent(state, `${seatLabel(state, state.turn)} rzuca ${value}.`, "roll");

    // Trzy szóstki z rzędu: tura kończy się natychmiast, bez ruchu.
    if (six && state.consecutiveSixes >= 3) {
      addEvent(
        state,
        `Trzy szóstki z rzędu — ${mover.name} traci turę.`,
        "pass",
      );
      endTurn(state, state.turn);
      checkEnd(state);
      state.updatedAt = Date.now();
      return state;
    }

    // Trzy próby na wyjście z bazy, gdy pierwsze rzuty nie są szóstką.
    if (!six && chinczykAllInBase(mover)) {
      state.baseRollsUsed += 1;
      if (state.baseRollsUsed >= CHINCZYK_BASE_ROLLS) {
        addEvent(
          state,
          `Trzy próby bez szóstki — ${mover.name} traci turę.`,
          "pass",
        );
        endTurn(state, state.turn);
        checkEnd(state);
      } else {
        addEvent(
          state,
          `Wszystkie pionki w bazie — próba ${state.baseRollsUsed}/${CHINCZYK_BASE_ROLLS}, rzuć jeszcze raz.`,
          "info",
        );
      }
      state.updatedAt = Date.now();
      return state;
    }

    state.dice = value;
    state.updatedAt = Date.now();
    return state;
  }

  if (action.type === "PASS") {
    if (previous.phase !== "playing") return previous;
    if (!Number.isInteger(action.seat) || action.seat !== previous.turn) {
      return previous;
    }
    if (previous.dice === null) return previous;
    if (chinczykMovesForDice(previous, previous.turn, previous.dice).length > 0) {
      return previous;
    }
    const state = structuredClone(previous);
    addEvent(
      state,
      `${seatLabel(state, state.turn)}: brak ruchu — tura przechodzi dalej.`,
      "pass",
    );
    endTurn(state, state.turn);
    checkEnd(state);
    state.updatedAt = Date.now();
    return state;
  }

  if (action.type !== "MOVE") return previous;
  if (previous.phase !== "playing") return previous;
  if (!Number.isInteger(action.seat) || action.seat !== previous.turn) {
    return previous;
  }
  if (previous.dice === null) return previous;
  if (
    !Number.isInteger(action.pawnId) ||
    action.pawnId < 0 ||
    action.pawnId >= CHINCZYK_PAWNS
  ) {
    return previous;
  }
  const legal = chinczykMovesForDice(previous, previous.turn, previous.dice);
  const move = legal.find((entry) => entry.pawnId === action.pawnId);
  if (!move) return previous;

  const state = applyMove(previous, move);
  const mover = state.seats[state.turn];
  checkEnd(state);
  if (state.phase !== "playing") {
    state.updatedAt = Date.now();
    return state;
  }
  // Dodatkowy rzut za 6 — chyba że pionki właśnie weszły do domu.
  if (state.dice === 6 && !chinczykAllHome(mover)) {
    state.dice = null;
    state.awaitingExtraRoll = true;
    state.updatedAt = Date.now();
    return state;
  }
  endTurn(state, state.turn);
  checkEnd(state);
  state.updatedAt = Date.now();
  return state;
}
