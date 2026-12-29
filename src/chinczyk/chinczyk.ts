/**
 * Silnik gry „Chińczyk" (SPEC 32, chinczyk.table.v2): tor główny 52 pola
 * na planszy 15×15, 4 bazy narożne, 4 osobne miejsca domu na kolor.
 *
 * Zasady wg SPEC 32 (decyzje Lead 2026-12-21):
 * - brak blokad i pól bezpiecznych — pionki przeskakują nad zajętymi polami;
 * - 1 pionek na polu (tor, start, dom); lądowanie na własnym pionku =
 *   ruch nielegalny; lądowanie na pionku przeciwnika = bicie (także na
 *   polu startowym i bramce);
 * - dom = 4 osobne miejsca `51..54`, wejście TYLKO dokładnym rzutem
 *   (Wariant B): `pos + dice` musi wypaść w `51..54`, cel = `pos + dice`,
 *   zajęty slot = ruch nielegalny, nadmiar (> 54) = pionek nie rusza się;
 * - pionek w domu nie rusza się i nie może być zbity;
 * - bez zmian: wyjście z bazy po 6, trzy próby przy pustej bazie,
 *   dodatkowy rzut za 6, trzy szóstki z rzędu, remis po 300 rundach bez
 *   postępu (postęp = bicie albo wejście do domu), poddanie/walkower,
 *   `endMode` first/full, auto-pas 900 ms i auto-ruch 450 ms.
 *
 * Pozycja pionka: -1 = baza, 0–50 = tor (względem własnego startu),
 * 51–54 = dom (slot = pos - 51). Wersja zapisu: chinczyk.table.v2.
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
  | "home"
  | "pass"
  | "win"
  | "draw"
  | "resign";

/** Komórka siatki logicznej 15×15 (kafel toru). */
export interface ChinczykCell {
  col: number;
  row: number;
}

/** Punkt w jednostkach SVG (viewBox 0 0 1500 1500). */
export interface ChinczykPoint {
  x: number;
  y: number;
}

export interface ChinczykPawn {
  /** 0–3: numer pionka w obrębie koloru. */
  index: number;
  /** -1 = baza, 0–50 = tor, 51–54 = dom (slot = pos - 51). */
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
  /** -1..50 (pionek z domu nigdy nie wychodzi); walidator dopuszcza do 54. */
  from: number;
  /** 0..54: tor albo slot domu. */
  to: number;
  /** Numery pionków zbitych przy lądowaniu (0 albo 1 —1 pionek na polu). */
  captured: number[];
}

export interface ChinczykGameState {
  version: "chinczyk.table.v2";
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
/** Ostatnie pole toru. */
export const CHINCZYK_TRACK_LAST = 50;
/** Pierwsze miejsce domu. */
export const CHINCZYK_HOME_FROM = 51;
/** Liczba miejsc domu (51..54). */
export const CHINCZYK_HOME_SLOTS = 4;
/** Ostatnie miejsce domu. */
export const CHINCZYK_HOME_LAST = 54;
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
 * klasycznej planszy Chińczyka. Bez zmian wg SPEC 32.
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

/** Indeks pola startowego (początek toru) każdego koloru. */
export const CHINCZYK_START_INDEX: Record<ChinczykColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

/** Baza: bok 450, narożnik z marginesem 24 (lewy górny róg w jednostkach SVG). */
export const CHINCZYK_BASE_SIZE = 450;
/** Płyta wewnętrzna bazy. */
export const CHINCZYK_BASE_INNER = 390;

export const CHINCZYK_BASES: Record<ChinczykColor, ChinczykPoint> = {
  red: { x: 24, y: 24 },
  green: { x: 1026, y: 24 },
  blue: { x: 24, y: 1026 },
  yellow: { x: 1026, y: 1026 },
};

/** Sloty pionków w bazie (środki): 2×2, rozstaw 92, przypisane do pawn.index. */
export const CHINCZYK_BASE_SLOTS: Record<ChinczykColor, ChinczykPoint[]> = {
  red: [
    { x: 203, y: 203 },
    { x: 295, y: 203 },
    { x: 203, y: 295 },
    { x: 295, y: 295 },
  ],
  blue: [
    { x: 203, y: 1195 },
    { x: 305, y: 1195 },
    { x: 203, y: 1287 },
    { x: 305, y: 1287 },
  ],
  yellow: [
    { x: 1195, y: 1195 },
    { x: 1287, y: 1195 },
    { x: 1195, y: 1287 },
    { x: 1287, y: 1287 },
  ],
  green: [
    { x: 1195, y: 213 },
    { x: 1287, y: 213 },
    { x: 1195, y: 305 },
    { x: 1287, y: 305 },
  ],
};

/**
 * Miejsca domu (środki pól 96×96) na siatce toru: środek slotu =
 * col/row × 100 + 50 (SPEC 32b B), więc prostokąty slotów leżą dokładnie
 * na granicach kafli toru. Slot 0 od bramki, slot 3 najbliżej środka
 * planszy. Rozstaw 100 — bez szwów między domem a rzędem kafli.
 */
export const CHINCZYK_HOME_POINTS: Record<ChinczykColor, ChinczykPoint[]> = {
  red: [
    { x: 150, y: 750 },
    { x: 250, y: 750 },
    { x: 350, y: 750 },
    { x: 450, y: 750 },
  ],
  blue: [
    { x: 750, y: 1350 },
    { x: 750, y: 1250 },
    { x: 750, y: 1150 },
    { x: 750, y: 1050 },
  ],
  yellow: [
    { x: 1350, y: 750 },
    { x: 1250, y: 750 },
    { x: 1150, y: 750 },
    { x: 1050, y: 750 },
  ],
  green: [
    { x: 750, y: 150 },
    { x: 750, y: 250 },
    { x: 750, y: 350 },
    { x: 750, y: 450 },
  ],
};

/** Kolory według liczby graczy: kolejność tur zgodna ze wskazówkami
 *  zegara od czerwonego (lewy górny róg): czerwony → zielony (górny
 *  prawy) → żółty (dolny prawy) → niebieski (dolny lewy). */
const SEAT_COLORS: Record<number, ChinczykColor[]> = {
  2: ["red", "yellow"],
  3: ["red", "yellow", "blue"],
  4: ["red", "green", "yellow", "blue"],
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

/** Indeks pola bramki (pos 50) danego koloru — zwykłe pole toru. */
export function chinczykGateIndex(color: ChinczykColor): number {
  return chinczykTrackIndex(color, CHINCZYK_TRACK_LAST);
}

/**
 * Punkt SVG pionka (jednostki viewBox): tor ze środka kafelka, dom ze
 * slotu, baza z gniazda przypisanego do pawn.index.
 */
export function chinczykPawnPoint(
  color: ChinczykColor,
  pos: number,
  pawnIndex = 0,
): ChinczykPoint | null {
  if (pos < 0) {
    const slot = CHINCZYK_BASE_SLOTS[color][pawnIndex];
    return slot ? { ...slot } : null;
  }
  if (pos <= CHINCZYK_TRACK_LAST) {
    const cell = CHINCZYK_TRACK[chinczykTrackIndex(color, pos)];
    return { x: cell.col * 100 + 50, y: cell.row * 100 + 50 };
  }
  if (pos <= CHINCZYK_HOME_LAST) {
    const point = CHINCZYK_HOME_POINTS[color][pos - CHINCZYK_HOME_FROM];
    return point ? { ...point } : null;
  }
  return null;
}

/** Opis pozycji do logu i etykiet dostępności. */
export function chinczykPosLabel(pos: number): string {
  if (pos < 0) return "baza";
  if (pos <= CHINCZYK_TRACK_LAST) return `pole ${pos + 1}`;
  if (pos <= CHINCZYK_HOME_LAST) return `dom, miejsce ${pos - CHINCZYK_HOME_FROM + 1}`;
  return "dom";
}

export function chinczykAllHome(
  seat: Pick<ChinczykSeatState, "pawns">,
): boolean {
  return seat.pawns.every((pawn) => chinczykIsHomePos(pawn.pos));
}

/** Czy pozycja to miejsce domu (51..54). */
export function chinczykIsHomePos(pos: number): boolean {
  return pos >= CHINCZYK_HOME_FROM && pos <= CHINCZYK_HOME_LAST;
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

/* ── Legalne ruchy (SPEC 32: brak blokad, 1 pionek na polu) ──────────── */

/** Pionki stojące na danym indeksie toru (max 1 dzięki niezmiennikowi). */
function trackOccupants(state: ChinczykGameState, index: number): TrackOccupant[] {
  const out: TrackOccupant[] = [];
  for (const entry of state.seats) {
    for (const pawn of entry.pawns) {
      if (pawn.pos < 0 || pawn.pos > CHINCZYK_TRACK_LAST) continue;
      if (chinczykTrackIndex(entry.color, pawn.pos) !== index) continue;
      out.push({ seat: entry.seat, pawn: pawn.index, color: entry.color });
    }
  }
  return out;
}

interface TrackOccupant {
  seat: number;
  pawn: number;
  color: ChinczykColor;
}

interface TargetPos {
  /** null = pionek nie może się ruszyć tym rzutem. */
  to: number | null;
}

/**
 * Cel dla rzutu `dice` (Wariant B SPEC 32): tor gdy `from + dice <= 50`,
 * dom gdy `51 <= from + dice <= 54`, nadmiar (> 54) i pionek w domu =
 * null. Z bazy tylko po 6 na pole startowe.
 */
function targetPos(from: number, dice: number): TargetPos {
  if (from >= CHINCZYK_HOME_FROM) return { to: null };
  if (from === -1) return { to: dice === 6 ? 0 : null };
  const total = from + dice;
  if (total > CHINCZYK_HOME_LAST) return { to: null };
  return { to: total };
}

interface LandResult {
  legal: boolean;
  /** Numery pionków przeciwnika zbitych lądowaniem (max 1). */
  captured: number[];
}

/**
 * Lądowanie na torze (`to <= 50`): własny pionek na polu = nielegalne,
 * pionek przeciwnika = bicie (także na starcie i bramce), puste = legalne.
 * Lądowanie w domu: slot musi być wolny (brak własnego pionka na `to`).
 */
function checkLanding(
  state: ChinczykGameState,
  seat: number,
  to: number,
): LandResult {
  const mover = state.seats[seat];
  if (to >= CHINCZYK_HOME_FROM) {
    // Slot domu jest zajęty, jeśli inny pionek tego koloru już go ma
    // (ruch jest z toru, więc sam pionek jeszcze nie stoi na `to`).
    const slotTaken = mover.pawns.some((pawn) => pawn.pos === to);
    return { legal: !slotTaken, captured: [] };
  }
  const index = chinczykTrackIndex(mover.color, to);
  const occupants = trackOccupants(state, index);
  const own = occupants.filter((entry) => entry.color === mover.color);
  if (own.length > 0) return { legal: false, captured: [] };
  const opponents = occupants.filter((entry) => entry.color !== mover.color);
  return { legal: true, captured: opponents.map((entry) => entry.pawn) };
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
    const { to } = targetPos(pawn.pos, dice);
    if (to === null) continue;
    const landing = checkLanding(state, seat, to);
    if (!landing.legal) continue;
    moves.push({
      pawnId: pawn.index,
      from: pawn.pos,
      to,
      captured: landing.captured,
    });
  }
  return moves;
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
  if (pawn.pos >= CHINCZYK_HOME_FROM) return "Ten pionek jest już w domu.";
  if (pawn.pos === -1 && dice !== 6) return "Z bazy wychodzi się tylko po 6.";
  const { to } = targetPos(pawn.pos, dice);
  if (to === null) return "Ten pionek nie może się ruszyć tym rzutem.";
  if (to <= CHINCZYK_TRACK_LAST) {
    const index = chinczykTrackIndex(entry.color, to);
    const occupants = trackOccupants(state, index);
    if (occupants.some((o) => o.color === entry.color)) {
      return "Na tym polu stoi Twój pionek, wybierz inny ruch.";
    }
  } else if (
    entry.pawns.some((other) => other.index !== pawn.index && other.pos === to)
  ) {
    return "To miejsce domu jest już zajęte, wybierz inny pionek.";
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
    version: "chinczyk.table.v2",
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

  // Bicie: pionki przeciwnika na polu toru (także start, bramka) → baza.
  const captured: number[] = [];
  let capturedFrom: number | null = null;
  if (move.to <= CHINCZYK_TRACK_LAST) {
    const index = chinczykTrackIndex(mover.color, move.to);
    for (const opponent of state.seats) {
      if (opponent.seat === mover.seat) continue;
      for (const other of opponent.pawns) {
        if (other.pos < 0 || other.pos > CHINCZYK_TRACK_LAST) continue;
        if (chinczykTrackIndex(opponent.color, other.pos) !== index) continue;
        other.pos = -1;
        captured.push(other.index);
        capturedFrom = opponent.seat;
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
  if (move.from === -1) {
    text = `${seatLabel(state, seat)}: pionek ${move.pawnId + 1} wychodzi z bazy na pole startowe.`;
  } else if (move.to >= CHINCZYK_HOME_FROM) {
    kind = "home";
    text = `${seatLabel(state, seat)}: pionek ${move.pawnId + 1} wchodzi do domu, miejsce ${
      move.to - CHINCZYK_HOME_FROM + 1
    }.`;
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

  // Postęp licznika remisu: bicie albo wejście pionka do domu.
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
      `${seatLabel(state, state.turn)}: brak ruchu, tura przechodzi dalej.`,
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
  // Dodatkowy rzut za 6 — chyba że wszyscy pionki są już w domu.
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
