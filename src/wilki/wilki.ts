/**
 * Silnik gry „Wilki i owca" (SPEC 29, wilki.table.v1): klasyczny wariant
 * 8×8 z 4 Wilkami i 1 Owcą, gra wyłącznie po ciemnych polach.
 *
 * Plansza: 64-elementowa tablica (indeks = wiersz * 8 + kolumna), wiersz 0
 * to górna krawędź (8. rząd), kolumna 0 to lewa (a). Ciemne pola grywalne
 * spełniają (wiersz + kolumna) % 2 === 1 — tak jak w Warcabach.
 *
 * Ustawienie (jedna orientacja): Wilki stoją na górnej krawędzi na ciemnych
 * polach b8, d8, f8, h8 (wiersz 0) i ruszają się po skosie wyłącznie w dół
 * (wiersz + 1). Owca stoi na dolnym ciemnym polu e1 (wiersz 7, kolumna 4)
 * i chodzi po skosie w każdym z czterech kierunków. Owca zawsze zaczyna.
 * Bić nie ma — pionki są przeszkodą.
 *
 * Zwycięstwo: Owca wygrywa, gdy dotrze do górnej krawędzi (wiersz 0) albo
 * gdy Wilki nie mają legalnego ruchu. Wilki wygrywają, gdy zablokują Owcę
 * (brak legalnego ruchu Owcy w jej turze).
 *
 * Remis: trzykrotne powtórzenie tej samej pozycji (rozmieszczenie + strona
 * do ruchu) albo 40 półruchów z rzędu bez postępu. Postęp (mierzalny):
 *  - Owca wyjdzie za linię Wilków (jest wyżej niż wszystkie Wilki — mniejszy
 *    wiersz niż minimalny wiersz Wilków) albo będąc za nią idzie dalej w górę,
 *  - minimalny wiersz Wilków wzrośnie (najbardziej cofnięty Wilk ruszy w dół),
 *  - liczba legalnych ruchów Owcy zmaleje.
 * Półruch z postępem zeruje `quietPlies`; każdy inny półruch zwiększa go
 * o 1. Remis ogłaszamy przy `quietPlies >= WILKI_DRAW_QUIET_PLIES`.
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

export const WILKI_SIZE = 8;
export const WILKI_CELLS = WILKI_SIZE * WILKI_SIZE;
export const WILKI_PLAYERS = 2;
/** Remis: 40 półruchów z rzędu bez postępu (definicja postępu w nagłówku). */
export const WILKI_DRAW_QUIET_PLIES = 40;
/** Remis: trzykrotne powtórzenie tej samej pozycji z tą samą stroną do ruchu. */
export const WILKI_DRAW_REPETITIONS = 3;
/** Modal wyniku pojawia się po ostatnim ruchu (ms). */
export const WILKI_MODAL_DELAY_MS = 800;
/** To samo przy prefers-reduced-motion (krótka chwila na odczyt). */
export const WILKI_REDUCED_MODAL_DELAY_MS = 300;
/** Opóźnienia ruchu AI zależne od tempa ustawień (ms). */
export const WILKI_AI_DELAY = { slow: 900, normal: 550, fast: 250 } as const;

export const WILKI_AI_LEVELS: AIDifficulty[] = [
  "easy",
  "medium",
  "hard",
  "master",
];

/** Górna krawędź: kolumny ciemnych pól w wierszu 0 (b8, d8, f8, h8). */
export const WILKI_START_WOLF_COLS = [1, 3, 5, 7] as const;
/** Owca startuje na e1: wiersz 7, kolumna 4 (ciemne pole). */
export const WILKI_START_OWCA_ROW = 7;
export const WILKI_START_OWCA_COL = 4;

/** "O" = Owca (jaśniejsza bierka), "W" = Wilki (ciemniejsze bierki). */
export type WilkiRole = "O" | "W";
export type WilkiPiece = "O" | "W";
export type WilkiSeat = 0 | 1;
export type WilkiPhase = "playing" | "gameOver";
export type WilkiWinReason =
  | "edge"
  | "blocked"
  | "wilkiBlocked"
  | "resigned"
  | "abandoned"
  | "repetition"
  | "quiet";
export type WilkiEventKind =
  | "info"
  | "move"
  | "win"
  | "draw"
  | "resign";

export interface WilkiMove {
  from: number;
  to: number;
}

export interface WilkiEvent {
  id: number;
  text: string;
  kind: WilkiEventKind;
}

export interface WilkiGameState {
  version: 1;
  gameId: "wilki";
  playerCount: 2;
  playerNames: [string, string];
  phase: WilkiPhase;
  /** 64 pola: null na jasnych oraz na wolnych ciemnych. */
  board: (WilkiPiece | null)[];
  /** Rola, która wykonuje ruch. Owca ("O") zaczyna zawsze. */
  turn: WilkiRole;
  /** Rola przypisana miejscu (0 = gospodarz/człowiek w Komputerze). */
  seatRoles: [WilkiRole, WilkiRole];
  /** SPEC 25: [0] w trybie z AI, [0, 1] w Hot Seat. */
  humanSeats: number[];
  aiLevels?: AIDifficulty[];
  aiDifficulty?: AIDifficulty;
  lastMove: WilkiMove | null;
  moveHistory: WilkiMove[];
  /** Półruchy z rzędu bez postępu (remis przy 40). */
  quietPlies: number;
  /** Klucz powtórzenia pozycji: rozmieszczenie + strona do ruchu. */
  repetition: Record<string, number>;
  winner: WilkiSeat | null;
  winReason: WilkiWinReason | null;
  /** 1 = partia bieżąca, rośnie przy każdym rewanżu. */
  gameNumber: number;
  log: WilkiEvent[];
  eventId: number;
  updatedAt: number;
}

export type WilkiAction =
  | { type: "MOVE"; seat: number; from: number; to: number }
  | { type: "RESIGN"; seat: number }
  | { type: "ABANDON"; seat: number }
  | { type: "NEXT_GAME" };

const LOG_LIMIT = 80;
const ALL_DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];
const FORWARD_DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [1, -1],
  [1, 1],
];

/** Mapuje poziom ustawień na poziom AI Wilków i Owcy: random/nieznany → hard. */
export function normalizeWilkiDifficulty(
  level: Difficulty | string | undefined | null,
): AIDifficulty {
  if (level === "easy") return "easy";
  if (level === "medium") return "medium";
  if (level === "master") return "master";
  return "hard";
}

export function isWilkiAiLevel(value: unknown): value is AIDifficulty {
  return (
    typeof value === "string" &&
    WILKI_AI_LEVELS.includes(value as AIDifficulty)
  );
}

export function isWilkiRole(value: unknown): value is WilkiRole {
  return value === "O" || value === "W";
}

export function otherWilkiRole(role: WilkiRole): WilkiRole {
  return role === "O" ? "W" : "O";
}

export function wilkiRoleLabel(role: WilkiRole): string {
  return role === "O" ? "Owca" : "Wilki";
}

/** Bierka w dopełniaczu/opisie pola, np. „Owca", „Wilk". */
export function wilkiPieceLabel(piece: WilkiPiece | null): string {
  if (piece === "O") return "Owca";
  if (piece === "W") return "Wilk";
  return "puste";
}

export function wilkiRowOf(index: number): number {
  return Math.floor(index / WILKI_SIZE);
}

export function wilkiColOf(index: number): number {
  return index % WILKI_SIZE;
}

export function wilkiIndex(row: number, col: number): number {
  return row * WILKI_SIZE + col;
}

/** Ciemne pole grywalne: (wiersz + kolumna) nieparzyste (a1 = lewy dolny róg). */
export function wilkiIsPlayable(index: number): boolean {
  return (
    index >= 0 &&
    index < WILKI_CELLS &&
    (wilkiRowOf(index) + wilkiColOf(index)) % 2 === 1
  );
}

/** Nazwa pola w notacji szachowej: a1–h8 (rząd 1 = dolny). */
export function wilkiSquareName(index: number): string {
  const col = wilkiColOf(index);
  const row = wilkiRowOf(index);
  return `${String.fromCharCode(97 + col)}${WILKI_SIZE - row}`;
}

export function wilkiSeatOfRole(
  state: Pick<WilkiGameState, "seatRoles">,
  role: WilkiRole,
): WilkiSeat {
  return state.seatRoles[0] === role ? 0 : 1;
}

export function wilkiRoleOfSeat(
  state: Pick<WilkiGameState, "seatRoles">,
  seat: number,
): WilkiRole {
  return state.seatRoles[seat === 1 ? 1 : 0];
}

/** Miejsce, które wykonuje teraz ruch. */
export function wilkiSeatToMove(
  state: Pick<WilkiGameState, "seatRoles" | "turn">,
): WilkiSeat {
  return wilkiSeatOfRole(state, state.turn);
}

export function wilkiCountPieces(
  board: (WilkiPiece | null)[],
  role: WilkiRole,
): number {
  let count = 0;
  for (const piece of board) {
    if (piece === role) count += 1;
  }
  return count;
}

function inBounds(row: number, col: number): boolean {
  return row >= 0 && row < WILKI_SIZE && col >= 0 && col < WILKI_SIZE;
}

/* ── Generator ruchów ───────────────────────────────────────────────── */

/**
 * Wszystkie legalne ruchy roli `role` z pozycji `board` (bez mutacji).
 * Owca: po jednym skoku po skosie w każdym z 4 kierunków na wolne ciemne
 * pole. Wilki: po jednym skoku po skosie tylko w dół (wiersz + 1).
 */
export function generateWilkiMoves(
  board: (WilkiPiece | null)[],
  role: WilkiRole,
): WilkiMove[] {
  const moves: WilkiMove[] = [];
  if (role !== "O" && role !== "W") return moves;
  const dirs = role === "O" ? ALL_DIRECTIONS : FORWARD_DIRECTIONS;
  for (let index = 0; index < WILKI_CELLS; index += 1) {
    if (board[index] !== role) continue;
    const row = wilkiRowOf(index);
    const col = wilkiColOf(index);
    for (const [dr, dc] of dirs) {
      const r = row + dr;
      const c = col + dc;
      if (!inBounds(r, c)) continue;
      const to = wilkiIndex(r, c);
      if (!wilkiIsPlayable(to)) continue;
      if (board[to] !== null) continue;
      moves.push({ from: index, to });
    }
  }
  return moves;
}

/** Nakłada ruch na kopię planszy (bez mutacji wejścia). */
export function applyWilkiMoveToBoard(
  board: (WilkiPiece | null)[],
  move: WilkiMove,
): (WilkiPiece | null)[] {
  const next = board.slice();
  const piece = next[move.from] ?? null;
  next[move.from] = null;
  next[move.to] = piece;
  return next;
}

/** Klucz powtórzenia pozycji: rozmieszczenie bierek + strona do ruchu. */
export function wilkiPositionKey(
  board: (WilkiPiece | null)[],
  turn: WilkiRole,
): string {
  let key = "";
  for (const piece of board) {
    key += piece === "O" ? "O" : piece === "W" ? "W" : ".";
  }
  return `${key}:${turn}`;
}

/* ── Postęp (reguła 40 półruchów) ───────────────────────────────────── */

export interface WilkiBoardMetrics {
  /** Wiersz Owcy (7 = dół, 0 = górna krawędź), -1 gdy brak Owcy. */
  owcaRow: number;
  /** Minimalny wiersz wśród Wilków (najbardziej cofnięty Wilk), 9 gdy brak. */
  minWilkRow: number;
  /** Liczba legalnych ruchów Owcy w tej pozycji. */
  owcaMoves: number;
}

export function wilkiBoardMetrics(
  board: (WilkiPiece | null)[],
): WilkiBoardMetrics {
  let owcaRow = -1;
  let minWilkRow = WILKI_SIZE + 1;
  for (let index = 0; index < WILKI_CELLS; index += 1) {
    const piece = board[index];
    if (piece === "O") owcaRow = wilkiRowOf(index);
    else if (piece === "W") {
      const row = wilkiRowOf(index);
      if (row < minWilkRow) minWilkRow = row;
    }
  }
  return {
    owcaRow,
    minWilkRow,
    owcaMoves: generateWilkiMoves(board, "O").length,
  };
}

/**
 * Czy półruch (before → after) to postęp? Postęp to dowolny z warunków:
 *  - Owca wyszła za linię Wilków albo będąc za nią poszła dalej w górę,
 *  - najbardziej cofnięty Wilk ruszył w dół (minimalny wiersz Wilków wzrósł),
 *  - liczba legalnych ruchów Owcy zmalała.
 */
export function wilkiMoveIsProgress(
  before: (WilkiPiece | null)[],
  after: (WilkiPiece | null)[],
): boolean {
  const a = wilkiBoardMetrics(before);
  const b = wilkiBoardMetrics(after);
  if (a.owcaRow < 0 || b.owcaRow < 0) return false;
  const behindBefore = a.owcaRow < a.minWilkRow;
  const behindAfter = b.owcaRow < b.minWilkRow;
  const passedBehindLine = behindAfter && !behindBefore;
  const advancedBehindLine = behindAfter && b.owcaRow < a.owcaRow;
  const wilkiLineAdvanced = b.minWilkRow > a.minWilkRow;
  const owcaMobilityDropped = b.owcaMoves < a.owcaMoves;
  return (
    passedBehindLine ||
    advancedBehindLine ||
    wilkiLineAdvanced ||
    owcaMobilityDropped
  );
}

/* ── Zdarzenia i log ────────────────────────────────────────────────── */

function addEvent(
  state: WilkiGameState,
  text: string,
  kind: WilkiEventKind,
): void {
  state.eventId += 1;
  state.log = [...state.log, { id: state.eventId, text, kind }].slice(
    -LOG_LIMIT,
  );
}

function finishGame(
  state: WilkiGameState,
  winner: WilkiSeat | null,
  reason: WilkiWinReason,
  text: string,
): void {
  state.phase = "gameOver";
  state.winner = winner;
  state.winReason = reason;
  addEvent(state, text, winner === null ? "draw" : "win");
}

/* ── Tworzenie partii ───────────────────────────────────────────────── */

function createWilkiPlayerNames(
  playerName: string,
  random: () => number,
): [string, string] {
  const human = playerName.trim().slice(0, 24) || NAMES[0];
  const normalize = (name: string) => name.trim().toLocaleLowerCase("pl");
  const pool = AI_NAMES.filter((name) => normalize(name) !== normalize(human));
  const ai =
    pool.length > 0
      ? pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
      : "AI";
  return [human, ai];
}

/**
 * Pusta plansza z ustawieniem początkowym: 4 Wilki na b8, d8, f8, h8
 * (wiersz 0) i Owca na e1 (wiersz 7, kolumna 4).
 */
export function createWilkiBoard(): (WilkiPiece | null)[] {
  const board = new Array<WilkiPiece | null>(WILKI_CELLS).fill(null);
  for (const col of WILKI_START_WOLF_COLS) {
    board[wilkiIndex(0, col)] = "W";
  }
  board[wilkiIndex(WILKI_START_OWCA_ROW, WILKI_START_OWCA_COL)] = "O";
  return board;
}

/** Losuje role miejsc: "O" dla miejsca 0 z prawdopodobieństwem 1/2. */
export function drawWilkiSeatRoles(
  random: () => number = Math.random,
): [WilkiRole, WilkiRole] {
  const seat0: WilkiRole = random() < 0.5 ? "O" : "W";
  return [seat0, otherWilkiRole(seat0)];
}

export function wilkiAILevel(
  state: Pick<WilkiGameState, "aiLevels" | "aiDifficulty">,
  seat: number,
): AIDifficulty {
  const index = Math.max(0, seat - 1);
  const configured = state.aiLevels?.[index] ?? state.aiDifficulty;
  return normalizeWilkiDifficulty(configured);
}

export function createWilkiGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
  aiLevels?: (Difficulty | undefined)[],
  options: {
    humanSeats?: number[];
    playerNames?: string[];
    /** Wymuszenie roli miejsca 0 (Wi-Fi: rola wybrana przez hosta); brak = losowanie. */
    roleForSeat0?: WilkiRole;
    gameNumber?: number;
  } = {},
): WilkiGameState {
  const fallback = createWilkiPlayerNames(playerName, random);
  const names = resolveHumanSeatNames(
    options.playerNames,
    WILKI_PLAYERS,
    fallback,
  ) as [string, string];
  const seatRoles: [WilkiRole, WilkiRole] = isWilkiRole(options.roleForSeat0)
    ? [options.roleForSeat0, otherWilkiRole(options.roleForSeat0)]
    : drawWilkiSeatRoles(random);
  const board = createWilkiBoard();
  const gameNumber =
    Number.isInteger(options.gameNumber) && (options.gameNumber ?? 0) >= 1
      ? (options.gameNumber as number)
      : 1;
  const configuredLevel = aiLevels?.[0];
  const resolvedLevel = normalizeWilkiDifficulty(
    configuredLevel ?? difficulty,
  );
  const state: WilkiGameState = {
    version: 1,
    gameId: "wilki",
    playerCount: 2,
    playerNames: names,
    phase: "playing",
    board,
    turn: "O",
    seatRoles,
    humanSeats: normalizeHumanSeats(options.humanSeats, WILKI_PLAYERS),
    aiLevels: [resolvedLevel],
    aiDifficulty: resolvedLevel,
    lastMove: null,
    moveHistory: [],
    quietPlies: 0,
    repetition: { [wilkiPositionKey(board, "O")]: 1 },
    winner: null,
    winReason: null,
    gameNumber,
    log: [],
    eventId: 0,
    updatedAt: Date.now(),
  };
  addEvent(
    state,
    `${
      gameNumber > 1 ? `Rewanż nr ${gameNumber}` : "Wilki i owca"
    }: ${
      isWilkiRole(options.roleForSeat0)
        ? "role wybrane przez gospodarza"
        : "role rozlosowane"
    } — ${names[0]} gra jako ${wilkiRoleLabel(
      seatRoles[0],
    )}, ${names[1]} jako ${wilkiRoleLabel(seatRoles[1])}. Owca zaczyna.`,
    "info",
  );
  return state;
}

/* ── Reducer ────────────────────────────────────────────────────────── */

const DRAW_REASONS: WilkiWinReason[] = ["repetition", "quiet"];

export function wilkiWinReasonText(reason: WilkiWinReason | null): string {
  switch (reason) {
    case "edge":
      return "Owca dotarła do górnej krawędzi";
    case "blocked":
      return "Owca zablokowana — nie ma legalnego ruchu";
    case "wilkiBlocked":
      return "Wilki nie mają legalnego ruchu";
    case "resigned":
      return "przeciwnik poddał partię";
    case "abandoned":
      return "przeciwnik opuścił grę";
    case "repetition":
      return "ta sama pozycja powtórzona trzykrotnie";
    case "quiet":
      return `${WILKI_DRAW_QUIET_PLIES} półruchów bez postępu`;
    default:
      return "";
  }
}

export function wilkiIsDrawReason(reason: WilkiWinReason | null): boolean {
  return reason !== null && DRAW_REASONS.includes(reason);
}

export function wilkiReducer(
  previous: WilkiGameState,
  action: WilkiAction,
): WilkiGameState {
  if (!action || typeof action !== "object") return previous;

  if (action.type === "NEXT_GAME") {
    if (previous.phase !== "gameOver") return previous;
    return createWilkiGame(
      Math.random,
      previous.playerNames[0],
      "hard",
      previous.aiLevels,
      {
        humanSeats: previous.humanSeats,
        playerNames: previous.playerNames,
        // Hot Seat: stałe role (gracz 1 Owca, gracz 2 Wilki); offline z AI
        // rewanż losuje role od nowa.
        roleForSeat0:
          previous.humanSeats.length > 1
            ? "O"
            : drawWilkiSeatRoles(Math.random)[0],
        gameNumber: previous.gameNumber + 1,
      },
    );
  }

  if (action.type === "RESIGN" || action.type === "ABANDON") {
    if (previous.phase !== "playing") return previous;
    if (action.seat !== 0 && action.seat !== 1) return previous;
    const seat = action.seat as WilkiSeat;
    const winner = (1 - seat) as WilkiSeat;
    const state: WilkiGameState = structuredClone(previous);
    const loserRole = previous.seatRoles[seat];
    const winnerRole = previous.seatRoles[winner];
    const text =
      action.type === "RESIGN"
        ? `${previous.playerNames[seat]} (${wilkiRoleLabel(
            loserRole,
          )}) poddaje partię — wygrywa ${previous.playerNames[winner]} (${wilkiRoleLabel(
            winnerRole,
          )}).`
        : `${previous.playerNames[seat]} (${wilkiRoleLabel(
            loserRole,
          )}) opuszcza grę — wygrywa ${previous.playerNames[winner]} (${wilkiRoleLabel(
            winnerRole,
          )}).`;
    finishGame(
      state,
      winner,
      action.type === "RESIGN" ? "resigned" : "abandoned",
      text,
    );
    state.updatedAt = Date.now();
    return state;
  }

  if (action.type !== "MOVE") return previous;
  if (previous.phase !== "playing") return previous;
  if (!Number.isInteger(action.from) || !Number.isInteger(action.to)) {
    return previous;
  }
  const seat = wilkiSeatToMove(previous);
  if (action.seat !== seat) return previous;
  const role = previous.turn;
  const move = generateWilkiMoves(previous.board, role).find(
    (candidate) =>
      candidate.from === action.from && candidate.to === action.to,
  );
  if (!move) return previous;

  const state: WilkiGameState = structuredClone(previous);
  const mover = previous.playerNames[seat];
  const movedBoard = applyWilkiMoveToBoard(previous.board, move);
  state.board = movedBoard;
  state.lastMove = move;
  state.moveHistory = [...previous.moveHistory, move];

  const toRow = wilkiRowOf(move.to);
  const fromName = wilkiSquareName(move.from);
  const toName = wilkiSquareName(move.to);
  addEvent(
    state,
    `${mover} (${wilkiRoleLabel(role)}): ${fromName}–${toName}.`,
    "move",
  );

  // Owca na górnej krawędzi (wiersz 0) — natychmiastowa wygrana Owcy.
  if (role === "O" && toRow === 0) {
    finishGame(
      state,
      seat,
      "edge",
      `${mover} (Owca) dociera do górnej krawędzi — wygrywa Owca!`,
    );
    state.updatedAt = Date.now();
    return state;
  }

  const nextRole = otherWilkiRole(role);
  const nextSeat = (1 - seat) as WilkiSeat;
  state.turn = nextRole;

  state.quietPlies = wilkiMoveIsProgress(previous.board, movedBoard)
    ? 0
    : previous.quietPlies + 1;

  const key = wilkiPositionKey(movedBoard, nextRole);
  state.repetition = {
    ...previous.repetition,
    [key]: (previous.repetition[key] ?? 0) + 1,
  };

  const opponentMoves = generateWilkiMoves(movedBoard, nextRole);
  if (opponentMoves.length === 0) {
    if (nextRole === "O") {
      finishGame(
        state,
        seat,
        "blocked",
        `${mover} (Wilki) blokuje Owcę — ${state.playerNames[nextSeat]} nie ma legalnego ruchu. Wygrywają Wilki!`,
      );
    } else {
      finishGame(
        state,
        seat,
        "wilkiBlocked",
        `Wilki nie mają legalnego ruchu — wygrywa ${mover} (Owca)!`,
      );
    }
    state.updatedAt = Date.now();
    return state;
  }

  if ((state.repetition[key] ?? 0) >= WILKI_DRAW_REPETITIONS) {
    finishGame(
      state,
      null,
      "repetition",
      `Remis: ta sama pozycja powtórzyła się ${WILKI_DRAW_REPETITIONS}. raz.`,
    );
    state.updatedAt = Date.now();
    return state;
  }
  if (state.quietPlies >= WILKI_DRAW_QUIET_PLIES) {
    finishGame(
      state,
      null,
      "quiet",
      `Remis: ${WILKI_DRAW_QUIET_PLIES} półruchów z rzędu bez postępu.`,
    );
    state.updatedAt = Date.now();
    return state;
  }

  state.updatedAt = Date.now();
  return state;
}
