/**
 * Silnik gry „Warcaby" (SPEC 28, warcaby.table.v1): warcaby klasyczne 8×8,
 * 2 graczy, bicie obowiązkowe i maksymalne (przy równej liczbie bić
 * pierwszeństwo ma damka), lotna damka, promocja tylko po zakończeniu
 * całego ruchu na ostatnim rzędzie.
 *
 * Plansza: 64-elementowa tablica (indeks = wiersz * 8 + kolumna), wiersz 0
 * to górna krawędź (8. rząd), kolumna 0 to lewa (a). Ciemne pola grywalne
 * spełniają (wiersz + kolumna) % 2 === 1 — lewy dolny róg (a1) jest ciemny.
 * Bierka: { seat: 0 | 1, king: boolean }. „Białe" należą do miejsca
 * `whiteSeat` (partia 1: miejsce 0; rewanż zamienia kolory).
 *
 * Ruch jest atomowy: pełna sekwencja bić (path = kolejne pola lądowania,
 * captured = pola zbitych bierek) jest jednym działaniem MOVE; stan
 * pośredni nigdy nie trafia do zapisu.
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

export const WARCABY_SIZE = 8;
export const WARCABY_CELLS = WARCABY_SIZE * WARCABY_SIZE;
export const WARCABY_PLAYERS = 2;
/** Remis: 30 półruchów damkami bez bicia i bez ruchu piona (15 każdego gracza). */
export const WARCABY_DRAW_KING_PLIES = 30;
/** Remis: trzykrotne powtórzenie tej samej pozycji z tą samą stroną do ruchu. */
export const WARCABY_DRAW_REPETITIONS = 3;
/** Modal wyniku pojawia się po ostatnim ruchu (ms). */
export const WARCABY_MODAL_DELAY_MS = 800;
/** To samo przy prefers-reduced-motion (krótka chwila na odczyt). */
export const WARCABY_REDUCED_MODAL_DELAY_MS = 300;
/** Opóźnienia ruchu AI zależne od tempa ustawień (ms). */
export const WARCABY_AI_DELAY = { slow: 900, normal: 550, fast: 250 } as const;

export const WARCABY_AI_LEVELS: AIDifficulty[] = [
  "easy",
  "medium",
  "hard",
  "master",
];

export type WarcabySeat = 0 | 1;
export type WarcabyPhase = "playing" | "gameOver";
export type WarcabyWinReason =
  | "allCaptured"
  | "blocked"
  | "resigned"
  | "abandoned"
  | "kingMoves"
  | "repetition";
export type WarcabyEventKind =
  | "info"
  | "move"
  | "capture"
  | "promote"
  | "win"
  | "draw"
  | "resign";

export interface WarcabyPiece {
  seat: WarcabySeat;
  king: boolean;
}

export interface WarcabyMove {
  from: number;
  to: number;
  /** Kolejne pola: [od, lądowanie 1, lądowanie 2, ...]. */
  path: number[];
  /** Pola zbitych bierek (w kolejności bicia). */
  captured: number[];
  promoted: boolean;
}

export interface WarcabyEvent {
  id: number;
  text: string;
  kind: WarcabyEventKind;
}

export interface WarcabyGameState {
  version: 1;
  gameId: "warcaby";
  playerCount: 2;
  playerNames: [string, string];
  phase: WarcabyPhase;
  /** 64 pola: null na jasnych oraz na wolnych ciemnych. */
  board: (WarcabyPiece | null)[];
  /** Strona, która wykonuje ruch (0 = białe, 1 = czarne). */
  turn: WarcabySeat;
  /** Miejsce grające białymi; białe zaczynają partię. */
  whiteSeat: WarcabySeat;
  lastMove: WarcabyMove | null;
  /** Licznik półruchów damkami bez bicia i bez ruchu piona (remis przy 30). */
  quietKingPlies: number;
  /** Licznik powtórzeń pozycji: klucz = bierki + strona do ruchu. */
  repetition: Record<string, number>;
  winner: WarcabySeat | null;
  winReason: WarcabyWinReason | null;
  /** 1 = partia bieżąca, rośnie przy każdym rewanżu. */
  gameNumber: number;
  aiLevels?: Difficulty[];
  aiDifficulty?: Difficulty;
  /** SPEC 25: [0] w trybie z AI, [0, 1] w Hot Seat. */
  humanSeats?: number[];
  log: WarcabyEvent[];
  eventId: number;
}

export type WarcabyAction =
  | {
      type: "MOVE";
      seat: number;
      from: number;
      to: number;
      path: number[];
    }
  | { type: "RESIGN"; seat: number }
  | { type: "ABANDON"; seat: number }
  | { type: "NEXT_GAME" };

const WARCABY_LOG_LIMIT = 80;
const DIRECTIONS: Array<[number, number]> = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

/** Mapuje poziom ustawień na poziom AI Warcabów: random/nieznany → hard. */
export function normalizeWarcabyDifficulty(
  level: Difficulty | string | undefined | null,
): AIDifficulty {
  if (level === "easy") return "easy";
  if (level === "medium") return "medium";
  if (level === "master") return "master";
  return "hard";
}

export function isWarcabyAiLevel(value: unknown): value is AIDifficulty {
  return (
    typeof value === "string" &&
    WARCABY_AI_LEVELS.includes(value as AIDifficulty)
  );
}

export function warcabyRowOf(index: number): number {
  return Math.floor(index / WARCABY_SIZE);
}

export function warcabyColOf(index: number): number {
  return index % WARCABY_SIZE;
}

export function warcabyIndex(row: number, col: number): number {
  return row * WARCABY_SIZE + col;
}

/** Ciemne pole grywalne: (wiersz + kolumna) nieparzyste (a1 = lewy dolny róg). */
export function warcabyIsPlayable(index: number): boolean {
  return (
    index >= 0 &&
    index < WARCABY_CELLS &&
    (warcabyRowOf(index) + warcabyColOf(index)) % 2 === 1
  );
}

/** Nazwa pola w notacji warcabowej: a1–h8 (rząd 1 = dolny). */
export function warcabySquareName(index: number): string {
  const col = warcabyColOf(index);
  const row = warcabyRowOf(index);
  const letter = String.fromCharCode(97 + col);
  return `${letter}${WARCABY_SIZE - row}`;
}

export function warcabyColorForSeat(
  state: Pick<WarcabyGameState, "whiteSeat">,
  seat: number,
): "white" | "black" {
  return seat === state.whiteSeat ? "white" : "black";
}

export function warcabyColorLabel(color: "white" | "black"): string {
  return color === "white" ? "białe" : "czarne";
}

/** Krótki opis bierki po polsku, np. „biały pion", „czarna damka". */
export function warcabyPieceLabel(
  white: boolean,
  king: boolean,
): string {
  if (white) return king ? "biała damka" : "biały pion";
  return king ? "czarna damka" : "czarny pion";
}

function promotionRow(seat: WarcabySeat, whiteSeat: WarcabySeat): number {
  return seat === whiteSeat ? 0 : WARCABY_SIZE - 1;
}

/** Liczba bierek i damek danego miejsca. */
export function warcabyCountPieces(
  board: (WarcabyPiece | null)[],
  seat: number,
): { pieces: number; kings: number } {
  let pieces = 0;
  let kings = 0;
  for (const piece of board) {
    if (piece && piece.seat === seat) {
      pieces += 1;
      if (piece.king) kings += 1;
    }
  }
  return { pieces, kings };
}

function cloneBoard(board: (WarcabyPiece | null)[]): (WarcabyPiece | null)[] {
  return board.map((piece) =>
    piece ? { seat: piece.seat, king: piece.king } : null,
  );
}

function inBounds(row: number, col: number): boolean {
  return row >= 0 && row < WARCABY_SIZE && col >= 0 && col < WARCABY_SIZE;
}

/** Klucz powtórzenia pozycji: rozmieszczenie bierek + strona do ruchu. */
export function warcabyPositionKey(
  board: (WarcabyPiece | null)[],
  turn: WarcabySeat,
): string {
  let key = "";
  for (const piece of board) {
    if (!piece) key += ".";
    else if (piece.seat === 0) key += piece.king ? "W" : "w";
    else key += piece.king ? "B" : "b";
  }
  return `${key}:${turn}`;
}

function movePathKey(path: number[]): string {
  return path.join("-");
}

/* ── Generator ruchów ───────────────────────────────────────────────── */

interface RawCapture {
  path: number[];
  captured: number[];
}

function manCaptureDfs(
  board: (WarcabyPiece | null)[],
  pos: number,
  seat: WarcabySeat,
  path: number[],
  captured: number[],
  out: RawCapture[],
): void {
  const row = warcabyRowOf(pos);
  const col = warcabyColOf(pos);
  let anyJump = false;
  for (const [dr, dc] of DIRECTIONS) {
    const midRow = row + dr;
    const midCol = col + dc;
    const landRow = row + 2 * dr;
    const landCol = col + 2 * dc;
    if (!inBounds(landRow, landCol)) continue;
    const mid = warcabyIndex(midRow, midCol);
    const land = warcabyIndex(landRow, landCol);
    const victim = board[mid];
    if (!victim || victim.seat === seat) continue;
    if (board[land] !== null) continue;
    const moving = board[pos]!;
    board[pos] = null;
    board[mid] = null;
    board[land] = moving;
    path.push(land);
    captured.push(mid);
    anyJump = true;
    manCaptureDfs(board, land, seat, path, captured, out);
    captured.pop();
    path.pop();
    board[land] = null;
    board[mid] = victim;
    board[pos] = moving;
  }
  if (!anyJump && captured.length > 0) {
    out.push({ path: [...path], captured: [...captured] });
  }
}

function kingCaptureDfs(
  board: (WarcabyPiece | null)[],
  pos: number,
  seat: WarcabySeat,
  path: number[],
  captured: number[],
  out: RawCapture[],
): void {
  const row = warcabyRowOf(pos);
  const col = warcabyColOf(pos);
  let anyJump = false;
  for (const [dr, dc] of DIRECTIONS) {
    let r = row + dr;
    let c = col + dc;
    let victim = -1;
    let victimRow = 0;
    let victimCol = 0;
    while (inBounds(r, c)) {
      const index = warcabyIndex(r, c);
      const piece = board[index];
      if (piece) {
        if (piece.seat === seat) break;
        victim = index;
        victimRow = r;
        victimCol = c;
        break;
      }
      r += dr;
      c += dc;
    }
    if (victim < 0) continue;
    const victimPiece = board[victim];
    let landRow = victimRow + dr;
    let landCol = victimCol + dc;
    while (inBounds(landRow, landCol)) {
      const land = warcabyIndex(landRow, landCol);
      if (board[land] !== null) break;
      const moving = board[pos]!;
      board[pos] = null;
      board[victim] = null;
      board[land] = moving;
      path.push(land);
      captured.push(victim);
      anyJump = true;
      kingCaptureDfs(board, land, seat, path, captured, out);
      captured.pop();
      path.pop();
      board[land] = null;
      board[victim] = victimPiece;
      board[pos] = moving;
      landRow += dr;
      landCol += dc;
    }
  }
  if (!anyJump && captured.length > 0) {
    out.push({ path: [...path], captured: [...captured] });
  }
}

/**
 * Wszystkie legalne ruchy strony `turn` z pozycji `board`. Jeśli istnieje
 * choć jedno bicie, zwykłe ruchy są pomijane, a z bić zostają wyłącznie
 * najdłuższe; przy równej długości pierwszeństwo ma bicie damką.
 */
export function generateLegalMoves(
  board: (WarcabyPiece | null)[],
  turn: number,
  whiteSeat: number,
): WarcabyMove[] {
  if (turn !== 0 && turn !== 1) return [];
  if (whiteSeat !== 0 && whiteSeat !== 1) return [];
  const seat = turn as WarcabySeat;
  const white = whiteSeat as WarcabySeat;

  const captures: WarcabyMove[] = [];
  for (let index = 0; index < WARCABY_CELLS; index += 1) {
    const piece = board[index];
    if (!piece || piece.seat !== seat) continue;
    const sim = cloneBoard(board);
    const raw: RawCapture[] = [];
    if (piece.king) {
      kingCaptureDfs(sim, index, seat, [index], [], raw);
    } else {
      manCaptureDfs(sim, index, seat, [index], [], raw);
    }
    for (const entry of raw) {
      const to = entry.path[entry.path.length - 1];
      captures.push({
        from: index,
        to,
        path: entry.path,
        captured: entry.captured,
        promoted: !piece.king && warcabyRowOf(to) === promotionRow(seat, white),
      });
    }
  }
  if (captures.length > 0) {
    const maxCaptured = captures.reduce(
      (best, move) => Math.max(best, move.captured.length),
      0,
    );
    let best = captures.filter(
      (move) => move.captured.length === maxCaptured,
    );
    const isKingCapture = (move: WarcabyMove) => !!board[move.from]?.king;
    if (best.some(isKingCapture)) {
      best = best.filter(isKingCapture);
    }
    return best;
  }

  const simple: WarcabyMove[] = [];
  const forward = seat === white ? -1 : 1;
  for (let index = 0; index < WARCABY_CELLS; index += 1) {
    const piece = board[index];
    if (!piece || piece.seat !== seat) continue;
    const row = warcabyRowOf(index);
    const col = warcabyColOf(index);
    const dirs: Array<[number, number]> = piece.king
      ? DIRECTIONS
      : [
          [forward, -1],
          [forward, 1],
        ];
    for (const [dr, dc] of dirs) {
      let r = row + dr;
      let c = col + dc;
      while (inBounds(r, c)) {
        const target = warcabyIndex(r, c);
        if (board[target] !== null) break;
        simple.push({
          from: index,
          to: target,
          path: [index, target],
          captured: [],
          promoted:
            !piece.king && warcabyRowOf(target) === promotionRow(seat, white),
        });
        if (!piece.king) break;
        r += dr;
        c += dc;
      }
    }
  }
  return simple;
}

/** Nakłada pełny ruch na kopię planszy (zbite bierki znikają, promocja na końcu). */
export function applyWarcabyMoveToBoard(
  board: (WarcabyPiece | null)[],
  move: Pick<WarcabyMove, "from" | "to" | "captured">,
  seat: WarcabySeat,
  whiteSeat: WarcabySeat,
): { board: (WarcabyPiece | null)[]; promoted: boolean } {
  const next = cloneBoard(board);
  for (const cell of move.captured) {
    if (cell >= 0 && cell < WARCABY_CELLS) next[cell] = null;
  }
  const piece = next[move.from];
  next[move.from] = null;
  const wasKing = !!piece?.king;
  const promoted =
    !wasKing && warcabyRowOf(move.to) === promotionRow(seat, whiteSeat);
  next[move.to] = { seat, king: wasKing || promoted };
  return { board: next, promoted };
}

/* ── Zdarzenia i log ────────────────────────────────────────────────── */

function addEvent(
  state: WarcabyGameState,
  text: string,
  kind: WarcabyEventKind,
): void {
  state.eventId += 1;
  state.log = [...state.log, { id: state.eventId, text, kind }].slice(
    -WARCABY_LOG_LIMIT,
  );
}

/* ── Tworzenie partii i rewanż ──────────────────────────────────────── */

function createWarcabyPlayerNames(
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

export function warcabyAILevel(
  state: Pick<WarcabyGameState, "aiLevels" | "aiDifficulty">,
  seat: number,
): AIDifficulty {
  const configured =
    state.aiLevels?.[Math.max(0, seat - 1)] ?? state.aiDifficulty;
  return normalizeWarcabyDifficulty(configured);
}

/** Pusta plansza z ustawieniem początkowym: 12 białych i 12 czarnych bierek. */
export function createWarcabyBoard(whiteSeat: WarcabySeat): (WarcabyPiece | null)[] {
  const board = new Array<WarcabyPiece | null>(WARCABY_CELLS).fill(null);
  const blackSeat = (1 - whiteSeat) as WarcabySeat;
  for (let row = 0; row < WARCABY_SIZE; row += 1) {
    for (let col = 0; col < WARCABY_SIZE; col += 1) {
      const index = warcabyIndex(row, col);
      if (!warcabyIsPlayable(index)) continue;
      if (row <= 2) board[index] = { seat: blackSeat, king: false };
      else if (row >= 5) board[index] = { seat: whiteSeat, king: false };
    }
  }
  return board;
}

export function createWarcabyGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
  aiLevels?: (Difficulty | undefined)[],
  options: {
    humanSeats?: number[];
    playerNames?: string[];
    whiteSeat?: WarcabySeat;
    gameNumber?: number;
  } = {},
): WarcabyGameState {
  const fallback = createWarcabyPlayerNames(playerName, random);
  const names = resolveHumanSeatNames(
    options.playerNames,
    WARCABY_PLAYERS,
    fallback,
  ) as [string, string];
  const whiteSeat: WarcabySeat = options.whiteSeat === 1 ? 1 : 0;
  const blackSeat = (1 - whiteSeat) as WarcabySeat;
  const turn = whiteSeat;
  const board = createWarcabyBoard(whiteSeat);
  const gameNumber =
    Number.isInteger(options.gameNumber) && (options.gameNumber ?? 0) >= 1
      ? (options.gameNumber as number)
      : 1;
  const configuredLevel = aiLevels?.[0];
  const resolvedLevel = normalizeWarcabyDifficulty(
    configuredLevel ?? difficulty,
  );
  const state: WarcabyGameState = {
    version: 1,
    gameId: "warcaby",
    playerCount: 2,
    playerNames: names,
    phase: "playing",
    board,
    turn,
    whiteSeat,
    lastMove: null,
    quietKingPlies: 0,
    repetition: { [warcabyPositionKey(board, turn)]: 1 },
    winner: null,
    winReason: null,
    gameNumber,
    aiLevels: [resolvedLevel],
    aiDifficulty: resolvedLevel,
    humanSeats: normalizeHumanSeats(options.humanSeats, WARCABY_PLAYERS),
    log: [],
    eventId: 0,
  };
  addEvent(
    state,
    gameNumber > 1
      ? `Rewanż nr ${gameNumber}: kolory zamienione — białe (${names[whiteSeat]}) zaczynają.`
      : `Warcaby: partię zaczynają białe — ${names[whiteSeat]} kontra ${names[blackSeat]} (czarne).`,
    "info",
  );
  return state;
}

/* ── Reducer ────────────────────────────────────────────────────────── */

function samePath(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function finishGame(
  state: WarcabyGameState,
  winner: WarcabySeat | null,
  reason: WarcabyWinReason,
  text: string,
): void {
  state.phase = "gameOver";
  state.winner = winner;
  state.winReason = reason;
  addEvent(state, text, winner === null ? "draw" : "win");
}

export function warcabyReducer(
  previous: WarcabyGameState,
  action: WarcabyAction,
): WarcabyGameState {
  if (!action || typeof action !== "object") return previous;

  if (action.type === "NEXT_GAME") {
    if (previous.phase !== "gameOver") return previous;
    const fallbackNames = previous.playerNames;
    return createWarcabyGame(Math.random, fallbackNames[0], "hard", previous.aiLevels, {
      humanSeats: previous.humanSeats,
      playerNames: fallbackNames,
      whiteSeat: (1 - previous.whiteSeat) as WarcabySeat,
      gameNumber: previous.gameNumber + 1,
    });
  }

  if (action.type === "RESIGN" || action.type === "ABANDON") {
    if (previous.phase !== "playing") return previous;
    if (action.seat !== 0 && action.seat !== 1) return previous;
    const seat = action.seat as WarcabySeat;
    const state: WarcabyGameState = structuredClone(previous);
    const winner = (1 - seat) as WarcabySeat;
    const text =
      action.type === "RESIGN"
        ? `${previous.playerNames[seat]} poddaje partię — wygrywa ${previous.playerNames[winner]}.`
        : `${previous.playerNames[seat]} opuszcza grę — wygrywa ${previous.playerNames[winner]}.`;
    finishGame(
      state,
      winner,
      action.type === "RESIGN" ? "resigned" : "abandoned",
      text,
    );
    return state;
  }

  if (action.type !== "MOVE") return previous;
  if (previous.phase !== "playing") return previous;
  if (action.seat !== previous.turn) return previous;
  if (
    !Number.isInteger(action.from) ||
    !Number.isInteger(action.to) ||
    !Array.isArray(action.path) ||
    action.path.length < 2
  ) {
    return previous;
  }

  const legal = generateLegalMoves(
    previous.board,
    previous.turn,
    previous.whiteSeat,
  );
  const move = legal.find(
    (candidate) =>
      candidate.from === action.from &&
      candidate.to === action.to &&
      samePath(candidate.path, action.path),
  );
  if (!move) return previous;

  const state: WarcabyGameState = structuredClone(previous);
  const seat = previous.turn;
  const mover = previous.playerNames[seat];
  const color = warcabyColorLabel(warcabyColorForSeat(previous, seat));
  const piece = previous.board[move.from];
  const applied = applyWarcabyMoveToBoard(
    previous.board,
    move,
    seat,
    previous.whiteSeat,
  );
  state.board = applied.board;
  state.lastMove = move;

  const fromName = warcabySquareName(move.from);
  const toName = warcabySquareName(move.to);
  if (move.captured.length > 0) {
    addEvent(
      state,
      `${mover} (${color}): bicie ${move.captured.length} ${
        move.captured.length === 1 ? "bierki" : "bierek"
      } ${fromName}–${toName}.`,
      "capture",
    );
  } else {
    addEvent(state, `${mover} (${color}): ${fromName}–${toName}.`, "move");
  }
  if (applied.promoted) {
    addEvent(
      state,
      `${mover}: pion kończy ruch na ostatnim rzędzie i zostaje damką.`,
      "promote",
    );
  }

  const nextTurn = (1 - seat) as WarcabySeat;
  state.turn = nextTurn;
  state.quietKingPlies =
    piece?.king && move.captured.length === 0
      ? previous.quietKingPlies + 1
      : 0;

  const key = warcabyPositionKey(state.board, nextTurn);
  state.repetition = {
    ...previous.repetition,
    [key]: (previous.repetition[key] ?? 0) + 1,
  };

  const opponentPieces = warcabyCountPieces(state.board, nextTurn).pieces;
  if (opponentPieces === 0) {
    finishGame(
      state,
      seat,
      "allCaptured",
      `${mover} zbija wszystkie bierki przeciwnika i wygrywa partię.`,
    );
    return state;
  }
  const opponentMoves = generateLegalMoves(
    state.board,
    nextTurn,
    state.whiteSeat,
  );
  if (opponentMoves.length === 0) {
    finishGame(
      state,
      seat,
      "blocked",
      `${mover} blokuje przeciwnika — ${state.playerNames[nextTurn]} nie ma legalnego ruchu.`,
    );
    return state;
  }
  if (state.quietKingPlies >= WARCABY_DRAW_KING_PLIES) {
    finishGame(
      state,
      null,
      "kingMoves",
      `Remis: ${WARCABY_DRAW_KING_PLIES} półruchów damkami bez bicia i bez ruchu piona.`,
    );
    return state;
  }
  if ((state.repetition[key] ?? 0) >= WARCABY_DRAW_REPETITIONS) {
    finishGame(
      state,
      null,
      "repetition",
      "Remis: ta sama pozycja powtórzyła się trzeci raz.",
    );
    return state;
  }
  return state;
}

/** Opis przyczyny zakończenia partii (do okna wyniku i plakietek). */
export function warcabyWinReasonText(
  reason: WarcabyWinReason | null,
): string {
  switch (reason) {
    case "allCaptured":
      return "zbite wszystkie piony";
    case "blocked":
      return "przeciwnik zablokowany";
    case "resigned":
      return "przeciwnik poddał partię";
    case "abandoned":
      return "przeciwnik opuścił grę";
    case "kingMoves":
      return "15 ruchów damkami bez bicia";
    case "repetition":
      return "powtórzenie pozycji";
    default:
      return "";
  }
}

/** Pomocniczo dla UI: czy dany ruch jest biciem. */
export function warcabyMoveIsCapture(move: Pick<WarcabyMove, "captured">): boolean {
  return move.captured.length > 0;
}

/** Klucz ścieżki dla porównywania prefiksów w UI. */
export function warcabyPathKey(path: number[]): string {
  return movePathKey(path);
}

/** Bezpieczna kopia ruchu do wysłania w akcji MOVE. */
export function warcabyActionForMove(
  move: WarcabyMove,
  seat: number,
): WarcabyAction {
  return {
    type: "MOVE",
    seat,
    from: move.from,
    to: move.to,
    path: [...move.path],
  };
}
