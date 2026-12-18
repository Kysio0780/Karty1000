/**
 * Silnik gry „Connect" (Connect Four, connect.table.v1): plansza 7×6,
 * 2 graczy, żetony wrzucane do niepełnej kolumny (spadają na dół).
 * Cztery własne żetony w linii (poziomo, pionowo, diagonalnie) kończą partię
 * wygraną; pełna plansza 42 bez linii to remis.
 *
 * Kolor należy do miejsca: seat 0 = żółty, seat 1 = czerwony.
 * Pierwszy gracz jest losowany przy tworzeniu partii (starter).
 */
import {
  AI_DIFFICULTY_LEVELS,
  AI_NAMES,
  NAMES,
  type AIDifficulty,
  type Difficulty,
} from "../game";
import {
  normalizeHumanSeats,
  resolveHumanSeatNames,
} from "../games/humanSeats";

export const CONNECT_COLS = 7;
export const CONNECT_ROWS = 6;
export const CONNECT_CELLS = CONNECT_COLS * CONNECT_ROWS;
export const CONNECT_WIN_LENGTH = 4;
export const CONNECT_PLAYERS = 2;

export type ConnectColor = "yellow" | "red";
export type ConnectCell = 0 | 1 | null;
export type ConnectPhase = "playing" | "gameOver";

export interface ConnectEvent {
  id: number;
  text: string;
  kind: "info" | "drop" | "win" | "draw";
  move: number;
}

export interface ConnectGameState {
  version: 1;
  gameId: "connect";
  playerCount: 2;
  playerNames: string[];
  phase: ConnectPhase;
  /** 42 komórki w kolejności wiersz po wierszu (0 = górny wiersz). */
  board: ConnectCell[];
  /** Miejsce, które wykonuje następny ruch (0 = żółty, 1 = czerwony). */
  turn: number;
  /** Miejsce, które wylosowało pierwszy ruch w tej partii. */
  starter: number;
  winner: number | null;
  draw: boolean;
  /** Cztery komórki wygrywającej linii (indeksy 0–41) albo pustka. */
  winningLine: number[];
  /** Liczba wrzuconych żetonów (0–42). */
  moveCount: number;
  /** Indeks komórki ostatnio wrzuconego żetonu (do animacji). */
  lastMove: number | null;
  log: ConnectEvent[];
  eventId: number;
  aiLevels?: AIDifficulty[];
  aiDifficulty?: Difficulty;
  /** SPEC 25: miejsca ludzkie (Hot Seat [0, 1] albo [0] w trybie z AI). */
  humanSeats?: number[];
}

export type ConnectAction = { type: "DROP"; seat: number; column: number };

export type ConnectAIAction = { type: "DROP"; seat: number; column: number };

const CONNECT_LOG_LIMIT = 60;

export function connectColorForSeat(seat: number): ConnectColor {
  return seat === 0 ? "yellow" : "red";
}

export function connectColorLabel(color: ConnectColor): string {
  return color === "yellow" ? "żółty" : "czerwony";
}

export function connectRowOf(index: number): number {
  return Math.floor(index / CONNECT_COLS);
}

export function connectColOf(index: number): number {
  return index % CONNECT_COLS;
}

export function connectIndex(row: number, col: number): number {
  return row * CONNECT_COLS + col;
}

/** Najniższy wolny wiersz w kolumnie albo -1, gdy kolumna jest pełna. */
export function connectLandingRow(board: ConnectCell[], column: number): number {
  if (!Number.isInteger(column) || column < 0 || column >= CONNECT_COLS) {
    return -1;
  }
  for (let row = CONNECT_ROWS - 1; row >= 0; row--) {
    if (board[connectIndex(row, column)] === null) return row;
  }
  return -1;
}

export function connectColumnFull(board: ConnectCell[], column: number): boolean {
  return connectLandingRow(board, column) === -1;
}

export function connectLegalColumns(board: ConnectCell[]): number[] {
  const result: number[] = [];
  for (let col = 0; col < CONNECT_COLS; col++) {
    if (connectLandingRow(board, col) >= 0) result.push(col);
  }
  return result;
}

/** Czy wrzut jest legalny (bez zmiany stanu). */
export function connectCanDrop(
  state: ConnectGameState,
  seat: number,
  column: number,
): boolean {
  if (state.phase !== "playing" || state.turn !== seat) return false;
  if (!Number.isInteger(seat) || seat < 0 || seat >= CONNECT_PLAYERS) return false;
  if (!Number.isInteger(column) || column < 0 || column >= CONNECT_COLS) return false;
  return connectLandingRow(state.board, column) >= 0;
}

/** Zwraca 4 komórki linii przechodzącej przez (row, col) albo pustkę. */
export function connectFindLine(
  board: ConnectCell[],
  row: number,
  col: number,
  seat: number,
): number[] {
  const directions: Array<[number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (const [dr, dc] of directions) {
    const cells: number[] = [connectIndex(row, col)];
    // W tył.
    let r = row - dr;
    let c = col - dc;
    while (
      r >= 0 &&
      r < CONNECT_ROWS &&
      c >= 0 &&
      c < CONNECT_COLS &&
      board[connectIndex(r, c)] === seat
    ) {
      cells.unshift(connectIndex(r, c));
      r -= dr;
      c -= dc;
    }
    // W przód.
    r = row + dr;
    c = col + dc;
    while (
      r >= 0 &&
      r < CONNECT_ROWS &&
      c >= 0 &&
      c < CONNECT_COLS &&
      board[connectIndex(r, c)] === seat
    ) {
      cells.push(connectIndex(r, c));
      r += dr;
      c += dc;
    }
    if (cells.length >= CONNECT_WIN_LENGTH) {
      return cells.slice(0, CONNECT_WIN_LENGTH);
    }
  }
  return [];
}

export function connectCountTokens(state: ConnectGameState): [number, number] {
  let yellow = 0;
  let red = 0;
  for (const cell of state.board) {
    if (cell === 0) yellow += 1;
    else if (cell === 1) red += 1;
  }
  return [yellow, red];
}

function addEvent(
  state: ConnectGameState,
  text: string,
  kind: ConnectEvent["kind"],
) {
  state.eventId += 1;
  state.log = [
    ...state.log,
    { id: state.eventId, text, kind, move: state.moveCount },
  ].slice(-CONNECT_LOG_LIMIT);
}

export function connectReducer(
  previous: ConnectGameState,
  action: ConnectAction,
): ConnectGameState {
  if (action.type !== "DROP") return previous;
  if (!connectCanDrop(previous, action.seat, action.column)) return previous;

  const state: ConnectGameState = structuredClone(previous);
  const seat = action.seat;
  const row = connectLandingRow(state.board, action.column);
  if (row < 0) return previous;
  const index = connectIndex(row, action.column);
  state.board[index] = seat as 0 | 1;
  state.lastMove = index;
  state.moveCount += 1;

  const color = connectColorLabel(connectColorForSeat(seat));
  addEvent(
    state,
    `${state.playerNames[seat]} (${color}) wrzuca żeton do kolumny ${action.column + 1}.`,
    "drop",
  );

  const line = connectFindLine(state.board, row, action.column, seat);
  if (line.length >= CONNECT_WIN_LENGTH) {
    state.phase = "gameOver";
    state.winner = seat;
    state.draw = false;
    state.winningLine = line;
    state.turn = seat;
    addEvent(
      state,
      `${state.playerNames[seat]} układa cztery w linii i wygrywa!`,
      "win",
    );
    return state;
  }

  if (state.moveCount >= CONNECT_CELLS) {
    state.phase = "gameOver";
    state.winner = null;
    state.draw = true;
    state.winningLine = [];
    addEvent(state, "Plansza pełna — remis!", "draw");
    return state;
  }

  state.turn = (seat + 1) % CONNECT_PLAYERS;
  return state;
}

function createConnectPlayerNames(playerName: string, random: () => number): string[] {
  const human = playerName.trim().slice(0, 24) || NAMES[0];
  const normalize = (name: string) => name.trim().toLocaleLowerCase("pl");
  const pool = AI_NAMES.filter((name) => normalize(name) !== normalize(human));
  const ai =
    pool.length > 0
      ? pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
      : "AI";
  return [human, ai];
}

/** Poziom AI miejsca 1 (indeks 0); losowy poziom przy „random". */
function resolveConnectAiLevels(
  difficulty: Difficulty,
  random: () => number,
  configured: (Difficulty | undefined)[] = [],
): AIDifficulty[] {
  const level = configured[0];
  if (level && level !== "random") return [level];
  if (level === "random" || difficulty === "random") {
    const picked =
      AI_DIFFICULTY_LEVELS[
        Math.min(
          AI_DIFFICULTY_LEVELS.length - 1,
          Math.floor(random() * AI_DIFFICULTY_LEVELS.length),
        )
      ];
    return [picked];
  }
  return [difficulty];
}

/**
 * Nowa partia Connect. Pierwszy gracz jest losowany (seat 0 albo 1);
 * `forcedStarter` służy testom i salonikowi, gdy starter jest już znany.
 */
export function createConnectGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
  aiLevels?: (Difficulty | undefined)[],
  forcedStarter?: number,
  options: { humanSeats?: number[]; playerNames?: string[] } = {},
): ConnectGameState {
  const playerNames = resolveHumanSeatNames(
    options.playerNames,
    CONNECT_PLAYERS,
    createConnectPlayerNames(playerName, random),
  );
  const starter =
    forcedStarter === 0 || forcedStarter === 1
      ? forcedStarter
      : Math.floor(Math.abs(random()) * CONNECT_PLAYERS) % CONNECT_PLAYERS;
  const state: ConnectGameState = {
    version: 1,
    gameId: "connect",
    playerCount: 2,
    playerNames,
    phase: "playing",
    board: new Array<ConnectCell>(CONNECT_CELLS).fill(null),
    turn: starter,
    starter,
    winner: null,
    draw: false,
    winningLine: [],
    moveCount: 0,
    lastMove: null,
    log: [],
    eventId: 0,
    aiLevels: resolveConnectAiLevels(difficulty, random, aiLevels),
    aiDifficulty: difficulty,
    humanSeats: normalizeHumanSeats(options.humanSeats, CONNECT_PLAYERS),
  };
  addEvent(
    state,
    `Connect: plansza 7×6. Pierwszy ruch losuje ${playerNames[starter]} (${connectColorLabel(connectColorForSeat(starter))}).`,
    "info",
  );
  return state;
}

/* ── AI ─────────────────────────────────────────────────────────────── */

function dropOnCopy(board: ConnectCell[], col: number, seat: 0 | 1): number {
  const row = connectLandingRow(board, col);
  if (row < 0) return -1;
  const index = connectIndex(row, col);
  board[index] = seat;
  return index;
}

function winningColumns(board: ConnectCell[], seat: number): number[] {
  const wins: number[] = [];
  for (const col of connectLegalColumns(board)) {
    const row = connectLandingRow(board, col);
    board[connectIndex(row, col)] = seat as 0 | 1;
    const line = connectFindLine(board, row, col, seat);
    board[connectIndex(row, col)] = null;
    if (line.length >= CONNECT_WIN_LENGTH) wins.push(col);
  }
  return wins;
}

function pick<T>(items: T[], random: () => number): T {
  const index = Math.min(
    items.length - 1,
    Math.max(0, Math.floor(random() * items.length)),
  );
  return items[index];
}

function randomLegalColumn(board: ConnectCell[], random: () => number): number | null {
  const legal = connectLegalColumns(board);
  if (!legal.length) return null;
  return pick(legal, random);
}

function evaluateWindow(cells: ConnectCell[], seat: number): number {
  let mine = 0;
  let theirs = 0;
  let empty = 0;
  for (const cell of cells) {
    if (cell === seat) mine += 1;
    else if (cell === null) empty += 1;
    else theirs += 1;
  }
  if (mine === CONNECT_WIN_LENGTH) return 100000;
  if (theirs === CONNECT_WIN_LENGTH) return -100000;
  if (mine === 3 && empty === 1) return 60;
  if (theirs === 3 && empty === 1) return -70;
  if (mine === 2 && empty === 2) return 12;
  if (theirs === 2 && empty === 2) return -14;
  if (mine === 1 && empty === 3) return 2;
  if (theirs === 1 && empty === 3) return -2;
  return 0;
}

function evaluateBoard(board: ConnectCell[], seat: number): number {
  let score = 0;
  // Preferencja środka.
  for (let row = 0; row < CONNECT_ROWS; row++) {
    const center = board[connectIndex(row, 3)];
    if (center === seat) score += 6;
    else if (center !== null) score -= 6;
  }
  // Poziomo.
  for (let row = 0; row < CONNECT_ROWS; row++) {
    for (let col = 0; col <= CONNECT_COLS - CONNECT_WIN_LENGTH; col++) {
      score += evaluateWindow(
        [0, 1, 2, 3].map((d) => board[connectIndex(row, col + d)]),
        seat,
      );
    }
  }
  // Pionowo.
  for (let col = 0; col < CONNECT_COLS; col++) {
    for (let row = 0; row <= CONNECT_ROWS - CONNECT_WIN_LENGTH; row++) {
      score += evaluateWindow(
        [0, 1, 2, 3].map((d) => board[connectIndex(row + d, col)]),
        seat,
      );
    }
  }
  // Diagonala w dół-prawo.
  for (let row = 0; row <= CONNECT_ROWS - CONNECT_WIN_LENGTH; row++) {
    for (let col = 0; col <= CONNECT_COLS - CONNECT_WIN_LENGTH; col++) {
      score += evaluateWindow(
        [0, 1, 2, 3].map((d) => board[connectIndex(row + d, col + d)]),
        seat,
      );
    }
  }
  // Diagonala w górę-prawo.
  for (let row = CONNECT_WIN_LENGTH - 1; row < CONNECT_ROWS; row++) {
    for (let col = 0; col <= CONNECT_COLS - CONNECT_WIN_LENGTH; col++) {
      score += evaluateWindow(
        [0, 1, 2, 3].map((d) => board[connectIndex(row - d, col + d)]),
        seat,
      );
    }
  }
  return score;
}

const MASTER_COLUMN_ORDER = [3, 2, 4, 1, 5, 0, 6];

function orderedLegalColumns(board: ConnectCell[]): number[] {
  return MASTER_COLUMN_ORDER.filter((col) => connectLandingRow(board, col) >= 0);
}

interface SearchContext {
  nodes: number;
  maxNodes: number;
  aiSeat: 0 | 1;
  humanSeat: 0 | 1;
}

function minimax(
  board: ConnectCell[],
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  lastIndex: number,
  lastSeat: number,
  ctx: SearchContext,
  ply: number,
): number {
  ctx.nodes += 1;
  if (lastIndex >= 0) {
    const row = connectRowOf(lastIndex);
    const col = connectColOf(lastIndex);
    if (connectFindLine(board, row, col, lastSeat).length >= CONNECT_WIN_LENGTH) {
      return lastSeat === ctx.aiSeat ? 200000 - ply : -(200000 - ply);
    }
  }
  const legal = orderedLegalColumns(board);
  if (!legal.length) return 0;
  if (depth <= 0 || ctx.nodes >= ctx.maxNodes) {
    return evaluateBoard(board, ctx.aiSeat);
  }
  if (maximizing) {
    let best = -Infinity;
    for (const col of legal) {
      const boardCopy = [...board] as ConnectCell[];
      const index = dropOnCopy(boardCopy, col, ctx.aiSeat);
      const value = minimax(
        boardCopy,
        depth - 1,
        alpha,
        beta,
        false,
        index,
        ctx.aiSeat,
        ctx,
        ply + 1,
      );
      if (value > best) best = value;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
      if (ctx.nodes >= ctx.maxNodes) break;
    }
    return best;
  }
  let best = Infinity;
  for (const col of legal) {
    const boardCopy = [...board] as ConnectCell[];
    const index = dropOnCopy(boardCopy, col, ctx.humanSeat);
    const value = minimax(
      boardCopy,
      depth - 1,
      alpha,
      beta,
      true,
      index,
      ctx.humanSeat,
      ctx,
      ply + 1,
    );
    if (value < best) best = value;
    if (best < beta) beta = best;
    if (alpha >= beta) break;
    if (ctx.nodes >= ctx.maxNodes) break;
  }
  return best;
}

/**
 * AI Connect (miejsce seat). Poziomy:
 * - easy: losowy legalny ruch,
 * - medium: wygrywa gdy może, blokuje natychmiastową wygraną, inaczej losowo,
 * - hard: jak medium + preferuje środek (i kolumny bliżej środka),
 * - master: minimax z obcinaniem alfa-beta i limitem odwiedzonych węzłów,
 *   z heurystyką okien (trójki, dwójki, środek planszy).
 */
export function chooseConnectAIAction(
  state: ConnectGameState,
  seat: number,
  level: AIDifficulty = "hard",
  random: () => number = Math.random,
): ConnectAIAction | null {
  if (state.phase !== "playing" || state.turn !== seat) return null;
  if (seat !== 0 && seat !== 1) return null;
  const board = state.board;
  const legal = connectLegalColumns(board);
  if (!legal.length) return null;

  const make = (column: number): ConnectAIAction => ({
    type: "DROP",
    seat,
    column,
  });

  if (level === "easy") {
    const col = randomLegalColumn(board, random);
    return col === null ? null : make(col);
  }

  const mine = winningColumns(board, seat);
  if (mine.length) {
    // Preferuj środek, jeśli kilka wygrywa od razu.
    const col = MASTER_COLUMN_ORDER.find((c) => mine.includes(c)) ?? mine[0];
    return make(col);
  }
  const opponent = (1 - seat) as 0 | 1;
  const theirs = winningColumns(board, opponent);
  if (theirs.length) {
    const col = MASTER_COLUMN_ORDER.find((c) => theirs.includes(c)) ?? theirs[0];
    return make(col);
  }

  if (level === "medium") {
    const col = randomLegalColumn(board, random);
    return col === null ? null : make(col);
  }

  if (level === "hard") {
    // Środek, potem kolumny bliżej środka, na końcu losowo spośród dostępnych.
    const ordered = MASTER_COLUMN_ORDER.filter((col) => legal.includes(col));
    const bestDistance = Math.min(
      ...ordered.map((col) => Math.abs(col - 3)),
    );
    const nearest = ordered.filter((col) => Math.abs(col - 3) === bestDistance);
    // Dokładny środek zawsze, gdy wolny.
    if (legal.includes(3)) return make(3);
    return make(pick(nearest.length ? nearest : ordered, random));
  }

  // master: minimax z limitem węzłów.
  const ctx: SearchContext = {
    nodes: 0,
    maxNodes: level === "master" ? 90000 : 40000,
    aiSeat: seat,
    humanSeat: opponent,
  };
  const depth = state.moveCount < 10 ? 5 : state.moveCount < 24 ? 5 : 6;
  let bestCol = legal[0];
  let bestScore = -Infinity;
  const candidates = orderedLegalColumns(board);
  for (const col of candidates) {
    const boardCopy = [...board] as ConnectCell[];
    const index = dropOnCopy(boardCopy, col, seat);
    const value = minimax(
      boardCopy,
      depth - 1,
      -Infinity,
      Infinity,
      false,
      index,
      seat,
      ctx,
      1,
    );
    if (value > bestScore) {
      bestScore = value;
      bestCol = col;
    }
    if (bestScore >= 150000) break;
  }
  return make(bestCol);
}
