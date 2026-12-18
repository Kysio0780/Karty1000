/**
 * Silnik gry „Kółko i Krzyżyk" (kolko.table.v1, SPEC 24): plansza 3×3,
 * 2 graczy, seria do N wygranych rund (N = 1–5, domyślnie 3).
 *
 * Zasady:
 * - Gracze naprzemiennie stawiają swój znak (X albo O) na wolnym polu.
 * - Trzy znaki w jednej linii (wiersz, kolumna, przekątna) wygrywają rundę.
 * - Pełna plansza bez linii to remis — nikt nie dostaje punktu.
 * - Pierwszy gracz z N wygranymi rund wygrywa cały mecz.
 * - Po każdej rundzie (także po remisie) zmienia się zaczynający i znaki:
 *   zaczynający gra X, drugi gra O. W rundzie 1 zaczyna miejsce 0 jako X.
 *
 * Kolor/znak należy do miejsca w danej rundzie: `starter` gra X, drugie
 * miejsce gra O. Na planszy zapisujemy miejsce (0/1), a znak wyliczamy
 * z `starter` — dzięki temu rotacja znaków jest jednym źródłem prawdy.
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

export const KOLKO_SIZE = 3;
export const KOLKO_CELLS = KOLKO_SIZE * KOLKO_SIZE;
export const KOLKO_PLAYERS = 2;
export const KOLKO_WIN_LENGTH = 3;
export const KOLKO_MIN_TARGET = 1;
export const KOLKO_MAX_TARGET = 5;
export const KOLKO_DEFAULT_TARGET = 3;
export const KOLKO_TARGETS = [1, 2, 3, 4, 5] as const;

/** Poziomy AI w Kółku i Krzyżyku — bez „Trudny" (SPEC 24). */
export const KOLKO_AI_LEVELS: AIDifficulty[] = ["easy", "medium", "master"];

/** Kolejka oceny pól dla AI: środek, rogi, krawędzie. */
export const KOLKO_MASTER_ORDER = [4, 0, 2, 6, 8, 1, 3, 5, 7];

/** Wszystkie 8 wygrywających linii (indeksy komórek 0–8, wiersz po wierszu). */
export const KOLKO_LINES: number[][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

/**
 * Przerwa między końcem rundy a początkiem kolejnej (ms): 0,5 s rysowania
 * linii + 0,9 s przerwy. Wspólna dla offline i saloniku (host), żeby nowa
 * runda startowała w tym samym momencie u obu graczy.
 */
export const KOLKO_NEXT_ROUND_MS = 1500;
/** Modal końca meczu dopiero po animacji linii (0,5 s) i 0,9 s przerwy. */
export const KOLKO_MODAL_DELAY_MS = 1500;
/** To samo przy prefers-reduced-motion (bez animacji, krótka chwila na odczyt). */
export const KOLKO_REDUCED_PAUSE_MS = 500;

export type KolkoMark = "X" | "O";
export type KolkoCell = 0 | 1 | null;
export type KolkoPhase = "playing" | "roundOver" | "gameOver";

export interface KolkoEvent {
  id: number;
  text: string;
  kind: "info" | "move" | "round" | "roundDraw" | "match";
  round: number;
}

export interface KolkoGameState {
  version: 1;
  gameId: "kolko";
  playerCount: 2;
  playerNames: string[];
  phase: KolkoPhase;
  /** 9 komórek w kolejności wiersz po wierszu (0 = lewy górny róg). */
  board: KolkoCell[];
  /** Numer bieżącej (lub ostatnio rozegranej) rundy, od 1. */
  round: number;
  /** Miejsce, które zaczyna bieżącą rundę i gra X. */
  starter: number;
  /** Miejsce, które wykonuje następny ruch (0/1). */
  turn: number;
  /** Wygrane rundy miejsc 0 i 1. */
  wins: [number, number];
  /** Cel serii: 1–5 wygranych rund. */
  targetWins: number;
  /** Zwycięzca zakończonej rundy (phase roundOver/gameOver) albo null. */
  roundWinner: number | null;
  /** Zwycięzca całego meczu (phase gameOver) albo null. */
  matchWinner: number | null;
  /** Czy zakończona runda była remisem. */
  roundDraw: boolean;
  /** Trzy komórki wygrywającej linii (indeksy 0–8) albo pustka. */
  winningLine: number[];
  /** Liczba znaków na planszy (0–9). */
  moveCount: number;
  /** Indeks pola ostatnio postawionego znaku. */
  lastMove: number | null;
  log: KolkoEvent[];
  eventId: number;
  aiLevels?: AIDifficulty[];
  aiDifficulty?: Difficulty;
  /** SPEC 25: miejsca ludzkie (Hot Seat [0, 1] albo [0] w trybie z AI). */
  humanSeats?: number[];
}

export type KolkoAction =
  | { type: "PLACE"; seat: number; index: number }
  | { type: "NEXT_ROUND" };

export type KolkoAIAction = { type: "PLACE"; seat: number; index: number };

const KOLKO_LOG_LIMIT = 60;

/** Normalizuje cel serii do liczby całkowitej 1–5 (domyślnie 3). */
export function normalizeKolkoTarget(value: unknown): number {
  if (value === null || value === undefined || value === "") {
    return KOLKO_DEFAULT_TARGET;
  }
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return KOLKO_DEFAULT_TARGET;
  return Math.min(
    KOLKO_MAX_TARGET,
    Math.max(KOLKO_MIN_TARGET, Math.round(numeric)),
  );
}

/** Mapuje poziom trudności ustawień na poziomy Kółka i Krzyżyka (bez „Trudny"). */
export function normalizeKolkoDifficulty(
  level: Difficulty | string | undefined | null,
): AIDifficulty {
  if (level === "easy") return "easy";
  if (level === "master") return "master";
  return "medium";
}

/** Miejsce zaczynające rundę: runda 1 → 0, runda 2 → 1, runda 3 → 0… */
export function kolkoStarterForRound(round: number): 0 | 1 {
  const normalized = Number.isFinite(round) ? Math.max(1, Math.round(round)) : 1;
  return ((normalized - 1) % KOLKO_PLAYERS) as 0 | 1;
}

/** Znak miejsca w rundzie: zaczynający gra X, drugi gra O. */
export function kolkoMarkForSeatInRound(
  round: number,
  seat: number,
): KolkoMark {
  return seat === kolkoStarterForRound(round) ? "X" : "O";
}

/** Znak miejsca w bieżącej (lub ostatnio rozegranej) rundzie. */
export function kolkoMarkForSeat(
  state: Pick<KolkoGameState, "starter">,
  seat: number,
): KolkoMark {
  return seat === state.starter ? "X" : "O";
}

export function kolkoRowOf(index: number): number {
  return Math.floor(index / KOLKO_SIZE);
}

export function kolkoColOf(index: number): number {
  return index % KOLKO_SIZE;
}

export function kolkoIndex(row: number, col: number): number {
  return row * KOLKO_SIZE + col;
}

export function kolkoEmptyCells(board: KolkoCell[]): number[] {
  const result: number[] = [];
  for (let index = 0; index < KOLKO_CELLS; index++) {
    if (board[index] === null) result.push(index);
  }
  return result;
}

/** Czy stawienie znaku jest legalne (bez zmiany stanu). */
export function kolkoCanPlace(
  state: KolkoGameState,
  seat: number,
  index: number,
): boolean {
  if (state.phase !== "playing" || state.turn !== seat) return false;
  if (!Number.isInteger(seat) || seat < 0 || seat >= KOLKO_PLAYERS) return false;
  if (!Number.isInteger(index) || index < 0 || index >= KOLKO_CELLS) {
    return false;
  }
  return state.board[index] === null;
}

/** Zwraca 3 komórki linii przechodzącej przez (row, col) albo pustkę. */
export function kolkoFindLine(
  board: KolkoCell[],
  index: number,
  seat: number,
): number[] {
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= KOLKO_CELLS ||
    board[index] !== seat
  ) {
    return [];
  }
  const row = kolkoRowOf(index);
  const col = kolkoColOf(index);
  const directions: Array<[number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (const [dr, dc] of directions) {
    const cells: number[] = [index];
    let r = row - dr;
    let c = col - dc;
    while (
      r >= 0 &&
      r < KOLKO_SIZE &&
      c >= 0 &&
      c < KOLKO_SIZE &&
      board[kolkoIndex(r, c)] === seat
    ) {
      cells.unshift(kolkoIndex(r, c));
      r -= dr;
      c -= dc;
    }
    r = row + dr;
    c = col + dc;
    while (
      r >= 0 &&
      r < KOLKO_SIZE &&
      c >= 0 &&
      c < KOLKO_SIZE &&
      board[kolkoIndex(r, c)] === seat
    ) {
      cells.push(kolkoIndex(r, c));
      r += dr;
      c += dc;
    }
    if (cells.length >= KOLKO_WIN_LENGTH) {
      return cells.slice(0, KOLKO_WIN_LENGTH);
    }
  }
  return [];
}

function addEvent(
  state: KolkoGameState,
  text: string,
  kind: KolkoEvent["kind"],
) {
  state.eventId += 1;
  state.log = [
    ...state.log,
    { id: state.eventId, text, kind, round: state.round },
  ].slice(-KOLKO_LOG_LIMIT);
}

export function kolkoReducer(
  previous: KolkoGameState,
  action: KolkoAction,
): KolkoGameState {
  if (action.type === "NEXT_ROUND") {
    if (previous.phase !== "roundOver") return previous;
    const state: KolkoGameState = structuredClone(previous);
    state.round = previous.round + 1;
    state.starter = kolkoStarterForRound(state.round);
    state.turn = state.starter;
    state.board = new Array<KolkoCell>(KOLKO_CELLS).fill(null);
    state.winningLine = [];
    state.lastMove = null;
    state.moveCount = 0;
    state.roundWinner = null;
    state.matchWinner = null;
    state.roundDraw = false;
    state.phase = "playing";
    const startMark = kolkoMarkForSeat(state, state.starter);
    addEvent(
      state,
      `Runda ${state.round}: zaczyna ${state.playerNames[state.starter]} (${startMark}).`,
      "info",
    );
    return state;
  }

  if (action.type !== "PLACE") return previous;
  if (!kolkoCanPlace(previous, action.seat, action.index)) return previous;

  const state: KolkoGameState = structuredClone(previous);
  const seat = action.seat;
  const index = action.index;
  const mark = kolkoMarkForSeat(state, seat);
  state.board[index] = seat as 0 | 1;
  state.lastMove = index;
  state.moveCount += 1;

  addEvent(
    state,
    `${state.playerNames[seat]} (${mark}) stawia znak na polu ${kolkoRowOf(index) + 1}×${kolkoColOf(index) + 1}.`,
    "move",
  );

  const line = kolkoFindLine(state.board, index, seat);
  if (line.length >= KOLKO_WIN_LENGTH) {
    const wins: [number, number] = [state.wins[0], state.wins[1]];
    wins[seat] = (wins[seat] ?? 0) + 1;
    state.wins = wins;
    state.winningLine = line;
    state.roundWinner = seat;
    state.matchWinner = null;
    state.roundDraw = false;
    state.turn = seat;
    if (wins[seat] >= state.targetWins) {
      state.phase = "gameOver";
      state.matchWinner = seat;
      addEvent(
        state,
        `${state.playerNames[seat]} wygrywa rundę ${state.round} i cały mecz ${wins[0]} : ${wins[1]}!`,
        "match",
      );
    } else {
      state.phase = "roundOver";
      addEvent(
        state,
        `${state.playerNames[seat]} układa trzy w linii i wygrywa rundę ${state.round} (${wins[0]} : ${wins[1]}).`,
        "round",
      );
    }
    return state;
  }

  if (state.moveCount >= KOLKO_CELLS) {
    state.phase = "roundOver";
    state.roundWinner = null;
    state.matchWinner = null;
    state.roundDraw = true;
    state.winningLine = [];
    state.turn = seat;
    addEvent(state, "Plansza pełna — remis. Wynik bez zmian.", "roundDraw");
    return state;
  }

  state.turn = (seat + 1) % KOLKO_PLAYERS;
  return state;
}

function createKolkoPlayerNames(
  playerName: string,
  random: () => number,
): string[] {
  const human = playerName.trim().slice(0, 24) || NAMES[0];
  const normalize = (name: string) => name.trim().toLocaleLowerCase("pl");
  const pool = AI_NAMES.filter((name) => normalize(name) !== normalize(human));
  const ai =
    pool.length > 0
      ? pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
      : "AI";
  return [human, ai];
}

function resolveKolkoAiLevels(
  difficulty: Difficulty,
  random: () => number,
  configured: (Difficulty | undefined)[] = [],
): AIDifficulty[] {
  const configuredLevel = configured[0];
  if (configuredLevel && configuredLevel !== "random") {
    return [normalizeKolkoDifficulty(configuredLevel)];
  }
  if (configuredLevel === "random" || difficulty === "random") {
    const index = Math.min(
      KOLKO_AI_LEVELS.length - 1,
      Math.max(0, Math.floor(random() * KOLKO_AI_LEVELS.length)),
    );
    return [KOLKO_AI_LEVELS[index]];
  }
  return [normalizeKolkoDifficulty(difficulty)];
}

/** Poziom AI dla miejsca (0/1) w zapisanym stanie. */
export function kolkoAILevel(
  state: Pick<KolkoGameState, "aiLevels" | "aiDifficulty">,
  seat: number,
): AIDifficulty {
  const configured =
    state.aiLevels?.[Math.max(0, seat - 1)] ?? state.aiDifficulty;
  return normalizeKolkoDifficulty(configured);
}

/**
 * Nowa partia Kółka i Krzyżyka. Runda 1 zaczyna się zawsze od miejsca 0
 * (człowiek/gospodarz) jako X — `starter` jest wyliczany z numeru rundy.
 */
export function createKolkoGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  difficulty: Difficulty = "medium",
  aiLevels?: (Difficulty | undefined)[],
  options: {
    targetWins?: number;
    humanSeats?: number[];
    playerNames?: string[];
  } = {},
): KolkoGameState {
  const playerNames = resolveHumanSeatNames(
    options.playerNames,
    KOLKO_PLAYERS,
    createKolkoPlayerNames(playerName, random),
  );
  const targetWins = normalizeKolkoTarget(options.targetWins);
  const resolvedDifficulty: Difficulty =
    difficulty === "random" ? "random" : normalizeKolkoDifficulty(difficulty);
  const state: KolkoGameState = {
    version: 1,
    gameId: "kolko",
    playerCount: 2,
    playerNames,
    phase: "playing",
    board: new Array<KolkoCell>(KOLKO_CELLS).fill(null),
    round: 1,
    starter: 0,
    turn: 0,
    wins: [0, 0],
    targetWins,
    roundWinner: null,
    matchWinner: null,
    roundDraw: false,
    winningLine: [],
    moveCount: 0,
    lastMove: null,
    log: [],
    eventId: 0,
    aiLevels: resolveKolkoAiLevels(difficulty, random, aiLevels),
    aiDifficulty: resolvedDifficulty,
    humanSeats: normalizeHumanSeats(options.humanSeats, KOLKO_PLAYERS),
  };
  addEvent(
    state,
    `Kółko i Krzyżyk: seria do ${targetWins} ${targetWins === 1 ? "wygranej" : "wygranych"}. Rundę 1 zaczyna ${playerNames[0]} (X).`,
    "info",
  );
  return state;
}

/* ── AI ─────────────────────────────────────────────────────────────── */

function pick<T>(items: T[], random: () => number): T {
  const index = Math.min(
    items.length - 1,
    Math.max(0, Math.floor(Math.abs(random()) * items.length)),
  );
  return items[index];
}

function kolkoHasLine(board: KolkoCell[], seat: number): boolean {
  return KOLKO_LINES.some((line) => line.every((index) => board[index] === seat));
}

/** Pola, na których `seat` wygrywa od razu (2 znaki + 1 wolne pole w linii). */
export function kolkoWinningMoves(board: KolkoCell[], seat: number): number[] {
  const result: number[] = [];
  for (const line of KOLKO_LINES) {
    let mine = 0;
    let empty = -1;
    let emptyCount = 0;
    for (const index of line) {
      const cell = board[index];
      if (cell === seat) mine += 1;
      else if (cell === null) {
        empty = index;
        emptyCount += 1;
      }
    }
    if (mine === 2 && emptyCount === 1 && empty >= 0 && !result.includes(empty)) {
      result.push(empty);
    }
  }
  return result;
}

/**
 * Minimax bez obcinania głębokości (plansza 3×3 ma najwyżej 9 pól, więc
 * pełne drzewo jest tanie). Wartość: wygrana AI = 10 − ply (szybsza wygrana
 * lepsza), przegrana = −(10 − ply), remis = 0. Alpha-beta tylko przyspiesza.
 */
function kolkoMinimax(
  board: KolkoCell[],
  turn: 0 | 1,
  aiSeat: 0 | 1,
  ply: number,
  alpha: number,
  beta: number,
): number {
  const empties = KOLKO_MASTER_ORDER.filter((index) => board[index] === null);
  if (empties.length === 0) return 0;
  const maximizing = turn === aiSeat;
  let best = maximizing ? -Infinity : Infinity;
  for (const index of empties) {
    board[index] = turn;
    let value: number;
    if (kolkoHasLine(board, turn)) {
      value = turn === aiSeat ? 10 - ply : -(10 - ply);
    } else {
      value = kolkoMinimax(
        board,
        (turn === 0 ? 1 : 0) as 0 | 1,
        aiSeat,
        ply + 1,
        alpha,
        beta,
      );
    }
    board[index] = null;
    if (maximizing) {
      if (value > best) best = value;
      if (best > alpha) alpha = best;
    } else {
      if (value < best) best = value;
      if (best < beta) beta = best;
    }
    if (alpha >= beta) break;
  }
  return best;
}

/** Najlepszy ruch Mistrza: pełny minimax, remisowe ruchy w kolejności środka i rogów. */
function kolkoMasterIndex(board: KolkoCell[], seat: 0 | 1): number | null {
  const empties = KOLKO_MASTER_ORDER.filter((index) => board[index] === null);
  if (empties.length === 0) return null;
  const opponent = (seat === 0 ? 1 : 0) as 0 | 1;
  let bestIndex = empties[0];
  let bestScore = -Infinity;
  let alpha = -Infinity;
  for (const index of empties) {
    board[index] = seat;
    let score: number;
    if (kolkoHasLine(board, seat)) {
      score = 10;
    } else {
      score = kolkoMinimax(board, opponent, seat, 1, alpha, Infinity);
    }
    board[index] = null;
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
    if (score > alpha) alpha = score;
    if (bestScore >= 10) break;
  }
  return bestIndex;
}

/**
 * AI Kółka i Krzyżyka (miejsce seat). Poziomy:
 * - easy: losowy wolny ruch (nic nie blokuje, nie „kopiuje" wygranej),
 * - medium: wygrywa, gdy może; blokuje natychmiastową wygraną przeciwnika;
 *   inaczej losowy wolny ruch,
 * - master: pełny minimax (bezbłędna gra — nie przegrywa z żadnym ruchem).
 */
export function chooseKolkoAIAction(
  state: KolkoGameState,
  seat: number,
  level: AIDifficulty = "medium",
  random: () => number = Math.random,
): KolkoAIAction | null {
  if (state.phase !== "playing" || state.turn !== seat) return null;
  if (seat !== 0 && seat !== 1) return null;
  const board = state.board;
  const legal = kolkoEmptyCells(board);
  if (!legal.length) return null;

  const make = (index: number): KolkoAIAction => ({
    type: "PLACE",
    seat,
    index,
  });

  if (level === "easy") {
    return make(pick(legal, random));
  }

  const opponent = (seat === 0 ? 1 : 0) as 0 | 1;
  if (level === "medium") {
    const mine = kolkoWinningMoves(board, seat);
    if (mine.length) {
      const ordered = KOLKO_MASTER_ORDER.filter((index) => mine.includes(index));
      return make(ordered[0] ?? mine[0]);
    }
    const theirs = kolkoWinningMoves(board, opponent);
    if (theirs.length) {
      const ordered = KOLKO_MASTER_ORDER.filter((index) =>
        theirs.includes(index),
      );
      return make(ordered[0] ?? theirs[0]);
    }
    return make(pick(legal, random));
  }

  // master (oraz każdy nieznany poziom): bezbłędny minimax.
  if (level === "master") {
    const index = kolkoMasterIndex(board, seat as 0 | 1);
    return index === null ? null : make(index);
  }

  // „hard" nie jest poziomem Kółka i Krzyżyka — traktujemy jak Średni.
  const mine = kolkoWinningMoves(board, seat);
  if (mine.length) {
    const ordered = KOLKO_MASTER_ORDER.filter((index) => mine.includes(index));
    return make(ordered[0] ?? mine[0]);
  }
  const theirs = kolkoWinningMoves(board, opponent);
  if (theirs.length) {
    const ordered = KOLKO_MASTER_ORDER.filter((index) =>
      theirs.includes(index),
    );
    return make(ordered[0] ?? theirs[0]);
  }
  return make(pick(legal, random));
}

/** Czy poziom mieści się w liście poziomów Kółka i Krzyżyka (walidator zapisu). */
export function isKolkoAiLevel(value: unknown): value is AIDifficulty {
  return (
    typeof value === "string" &&
    KOLKO_AI_LEVELS.includes(value as AIDifficulty)
  );
}
