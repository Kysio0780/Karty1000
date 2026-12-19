/**
 * Zapis gry „Warcaby" — osobny klucz `warcaby.table.v1`, nigdy nie dotyka
 * zapisów innych gier (SPEC 28).
 */
import { NAMES, type Difficulty } from "../game";
import {
  isValidHumanSeats,
  normalizeHumanSeats,
} from "../games/humanSeats";
import {
  createWarcabyGame,
  isWarcabyAiLevel,
  WARCABY_CELLS,
  WARCABY_DRAW_KING_PLIES,
  WARCABY_PLAYERS,
  WARCABY_SIZE,
  warcabyIsPlayable,
  warcabyRowOf,
  type WarcabyEvent,
  type WarcabyEventKind,
  type WarcabyGameState,
  type WarcabyMove,
  type WarcabyPhase,
  type WarcabyWinReason,
} from "./warcaby";

export const WARCABY_GAME_KEY = "warcaby.table.v1";

const PHASES: WarcabyPhase[] = ["playing", "gameOver"];
const WIN_REASONS: WarcabyWinReason[] = [
  "allCaptured",
  "blocked",
  "resigned",
  "abandoned",
  "kingMoves",
  "repetition",
];
const DRAW_REASONS: WarcabyWinReason[] = ["kingMoves", "repetition"];
const EVENT_KINDS: WarcabyEventKind[] = [
  "info",
  "move",
  "capture",
  "promote",
  "win",
  "draw",
  "resign",
];
const DIFFICULTY_VALUES = ["easy", "medium", "hard", "master", "random"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBoardIndex(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    Number(value) >= 0 &&
    Number(value) < WARCABY_CELLS
  );
}

function isPiece(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    (value.seat === 0 || value.seat === 1) && typeof value.king === "boolean"
  );
}

function isMove(value: unknown): value is WarcabyMove {
  if (!isRecord(value)) return false;
  if (!isBoardIndex(value.from) || !isBoardIndex(value.to)) return false;
  if (
    !Array.isArray(value.path) ||
    value.path.length < 2 ||
    value.path.length > WARCABY_CELLS ||
    !value.path.every(isBoardIndex)
  ) {
    return false;
  }
  if (value.path[0] !== value.from) return false;
  if (value.path[value.path.length - 1] !== value.to) return false;
  if (
    !Array.isArray(value.captured) ||
    value.captured.length > WARCABY_CELLS ||
    !value.captured.every(isBoardIndex)
  ) {
    return false;
  }
  return typeof value.promoted === "boolean";
}

function isEvent(value: unknown): value is WarcabyEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    EVENT_KINDS.includes(value.kind as WarcabyEventKind)
  );
}

/**
 * Walidacja zapisu (SPEC 28): rozmiar planszy, bierki tylko na ciemnych
 * polach, liczba pionów ≤ 12 na gracza, piony bez promocji nie leżą na
 * swoim ostatnim rzędzie, spójność fazy/zwycięzcy/powodu, zakresy liczników.
 *
 * Uwaga do SPEC: zapis mówi „damki tylko na skraju planszy", ale lotna
 * damka może legalnie odejść ze skraju, więc reguła ogranicza wyłącznie
 * nieawansowane piony (pion nie może zakończyć ruchu na ostatnim rzędzie).
 */
export function isWarcabyGameState(value: unknown): value is WarcabyGameState {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  if (value.gameId !== "warcaby") return false;
  if (value.playerCount !== WARCABY_PLAYERS) return false;
  const playerNames = value.playerNames;
  if (
    !Array.isArray(playerNames) ||
    playerNames.length !== WARCABY_PLAYERS ||
    !playerNames.every(
      (name) => typeof name === "string" && name.trim().length > 0,
    )
  ) {
    return false;
  }
  if (!PHASES.includes(value.phase as WarcabyPhase)) return false;
  if (value.whiteSeat !== 0 && value.whiteSeat !== 1) return false;
  if (value.turn !== 0 && value.turn !== 1) return false;
  const whiteSeat = value.whiteSeat as 0 | 1;
  if (
    !Array.isArray(value.board) ||
    value.board.length !== WARCABY_CELLS
  ) {
    return false;
  }
  const counts: [number, number] = [0, 0];
  for (let index = 0; index < WARCABY_CELLS; index += 1) {
    const cell = value.board[index];
    if (!warcabyIsPlayable(index)) {
      if (cell !== null) return false;
      continue;
    }
    if (cell === null) continue;
    if (!isPiece(cell)) return false;
    const piece = cell as { seat: 0 | 1; king: boolean };
    counts[piece.seat] += 1;
    if (counts[piece.seat] > 12) return false;
    // Pion nie może zakończyć ruchu na swoim ostatnim rzędzie (tam jest damka).
    if (!piece.king) {
      const promotionRow = piece.seat === whiteSeat ? 0 : WARCABY_SIZE - 1;
      if (warcabyRowOf(index) === promotionRow) return false;
    }
  }
  if (
    !Number.isInteger(value.quietKingPlies) ||
    Number(value.quietKingPlies) < 0 ||
    Number(value.quietKingPlies) > WARCABY_DRAW_KING_PLIES
  ) {
    return false;
  }
  if (!isRecord(value.repetition)) return false;
  for (const [key, count] of Object.entries(value.repetition)) {
    if (key.length === 0) return false;
    if (!Number.isInteger(count) || Number(count) < 1) return false;
  }
  if (
    value.winner !== null &&
    value.winner !== 0 &&
    value.winner !== 1
  ) {
    return false;
  }
  const winReason = value.winReason;
  if (winReason !== null && !WIN_REASONS.includes(winReason as WarcabyWinReason)) {
    return false;
  }
  if (value.phase === "playing") {
    if (value.winner !== null || winReason !== null) return false;
  } else {
    if (winReason === null) return false;
    if (DRAW_REASONS.includes(winReason as WarcabyWinReason)) {
      if (value.winner !== null) return false;
    } else if (value.winner === null) {
      return false;
    }
  }
  if (!Number.isInteger(value.gameNumber) || Number(value.gameNumber) < 1) {
    return false;
  }
  if (value.lastMove !== null && !isMove(value.lastMove)) return false;
  if (
    value.aiLevels !== undefined &&
    (!Array.isArray(value.aiLevels) || !value.aiLevels.every(isWarcabyAiLevel))
  ) {
    return false;
  }
  if (
    value.aiDifficulty !== undefined &&
    !DIFFICULTY_VALUES.includes(value.aiDifficulty as string)
  ) {
    return false;
  }
  if (!isValidHumanSeats(value.humanSeats, WARCABY_PLAYERS)) return false;
  if (
    !Array.isArray(value.log) ||
    value.log.length > 200 ||
    !value.log.every(isEvent)
  ) {
    return false;
  }
  if (typeof value.eventId !== "number" || !Number.isFinite(value.eventId)) {
    return false;
  }
  return true;
}

/** Uzupełnia brakujące pola opcjonalne zapisu bez zmiany zasad. */
export function normalizeWarcabyState(
  saved: WarcabyGameState,
): WarcabyGameState {
  const state: WarcabyGameState = {
    ...saved,
    board: saved.board.map((piece) =>
      piece ? { seat: piece.seat, king: piece.king } : null,
    ),
    lastMove: saved.lastMove
      ? {
          ...saved.lastMove,
          path: [...saved.lastMove.path],
          captured: [...saved.lastMove.captured],
        }
      : null,
    repetition: { ...saved.repetition },
    log: saved.log.map((event) => ({ ...event })),
    humanSeats: normalizeHumanSeats(saved.humanSeats, WARCABY_PLAYERS),
  };
  if (!Array.isArray(state.aiLevels)) state.aiLevels = ["hard"];
  if (state.aiDifficulty === undefined) state.aiDifficulty = "hard";
  return state;
}

/** Zapisana partia Warcabów albo null (brak / uszkodzony zapis). */
export function loadSavedWarcabyGame(): WarcabyGameState | null {
  try {
    const raw = localStorage.getItem(WARCABY_GAME_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isWarcabyGameState(saved)) {
        return normalizeWarcabyState(saved);
      }
    }
  } catch {
    /* Uszkodzony zapis nie może blokować nowej partii. */
  }
  return null;
}

export function loadWarcabyGame(
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
): WarcabyGameState {
  return (
    loadSavedWarcabyGame() ??
    createWarcabyGame(Math.random, playerName, difficulty, undefined)
  );
}

export function saveWarcabyGame(state: WarcabyGameState): boolean {
  try {
    localStorage.setItem(WARCABY_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedWarcabyGame(): void {
  try {
    localStorage.removeItem(WARCABY_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
