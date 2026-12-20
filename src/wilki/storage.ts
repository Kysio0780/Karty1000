/**
 * Zapis gry „Wilki i owca" — osobny klucz `wilki.table.v1`, nigdy nie dotyka
 * zapisów innych gier (SPEC 29).
 */
import { NAMES, type Difficulty } from "../game";
import {
  isValidHumanSeats,
  normalizeHumanSeats,
} from "../games/humanSeats";
import {
  createWilkiGame,
  isWilkiAiLevel,
  isWilkiRole,
  WILKI_CELLS,
  WILKI_DRAW_QUIET_PLIES,
  WILKI_PLAYERS,
  wilkiIsPlayable,
  type WilkiEvent,
  type WilkiEventKind,
  type WilkiGameState,
  type WilkiMove,
  type WilkiPhase,
  type WilkiWinReason,
} from "./wilki";

export const WILKI_GAME_KEY = "wilki.table.v1";

const PHASES: WilkiPhase[] = ["playing", "gameOver"];
const WIN_REASONS: WilkiWinReason[] = [
  "edge",
  "blocked",
  "wilkiBlocked",
  "resigned",
  "abandoned",
  "repetition",
  "quiet",
];
const DRAW_REASONS: WilkiWinReason[] = ["repetition", "quiet"];
const EVENT_KINDS: WilkiEventKind[] = [
  "info",
  "move",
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
    Number(value) < WILKI_CELLS
  );
}

function isMove(value: unknown): value is WilkiMove {
  if (!isRecord(value)) return false;
  if (!isBoardIndex(value.from) || !isBoardIndex(value.to)) return false;
  return wilkiIsPlayable(value.from) && wilkiIsPlayable(value.to);
}

function isEvent(value: unknown): value is WilkiEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    EVENT_KINDS.includes(value.kind as WilkiEventKind)
  );
}

/**
 * Walidacja zapisu (SPEC 29): plansza 64 pól z bierkami tylko na ciemnych
 * polach, dokładnie 1 Owca i od 0 do 4 Wilków (Wilki nigdy nie schodzą z
 * planszy, ale zapis po poddaniu/opuszczeniu może mieć stan gry), role miejsc
 * różne, spójność fazy/zwycięzcy/powodu i zakresy liczników remisu.
 */
export function isWilkiGameState(value: unknown): value is WilkiGameState {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  if (value.gameId !== "wilki") return false;
  if (value.playerCount !== WILKI_PLAYERS) return false;
  const playerNames = value.playerNames;
  if (
    !Array.isArray(playerNames) ||
    playerNames.length !== WILKI_PLAYERS ||
    !playerNames.every(
      (name) => typeof name === "string" && name.trim().length > 0,
    )
  ) {
    return false;
  }
  if (!PHASES.includes(value.phase as WilkiPhase)) return false;
  if (!isWilkiRole(value.turn)) return false;
  const seatRoles = value.seatRoles;
  if (
    !Array.isArray(seatRoles) ||
    seatRoles.length !== WILKI_PLAYERS ||
    !seatRoles.every(isWilkiRole) ||
    seatRoles[0] === seatRoles[1]
  ) {
    return false;
  }
  if (
    !Array.isArray(value.board) ||
    value.board.length !== WILKI_CELLS
  ) {
    return false;
  }
  let owcaCount = 0;
  let wilkCount = 0;
  for (let index = 0; index < WILKI_CELLS; index += 1) {
    const cell = value.board[index];
    if (!wilkiIsPlayable(index)) {
      if (cell !== null) return false;
      continue;
    }
    if (cell === null) continue;
    if (cell !== "O" && cell !== "W") return false;
    if (cell === "O") owcaCount += 1;
    else wilkCount += 1;
  }
  if (owcaCount !== 1 || wilkCount > 4) return false;
  if (
    !Number.isInteger(value.quietPlies) ||
    Number(value.quietPlies) < 0 ||
    Number(value.quietPlies) > WILKI_DRAW_QUIET_PLIES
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
  if (winReason !== null && !WIN_REASONS.includes(winReason as WilkiWinReason)) {
    return false;
  }
  if (value.phase === "playing") {
    if (value.winner !== null || winReason !== null) return false;
  } else {
    if (winReason === null) return false;
    if (DRAW_REASONS.includes(winReason as WilkiWinReason)) {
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
    !Array.isArray(value.moveHistory) ||
    value.moveHistory.length > 2000 ||
    !value.moveHistory.every(isMove)
  ) {
    return false;
  }
  if (
    value.aiLevels !== undefined &&
    (!Array.isArray(value.aiLevels) || !value.aiLevels.every(isWilkiAiLevel))
  ) {
    return false;
  }
  if (
    value.aiDifficulty !== undefined &&
    !DIFFICULTY_VALUES.includes(value.aiDifficulty as string)
  ) {
    return false;
  }
  if (!isValidHumanSeats(value.humanSeats, WILKI_PLAYERS)) return false;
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
export function normalizeWilkiState(saved: WilkiGameState): WilkiGameState {
  const state: WilkiGameState = {
    ...saved,
    board: saved.board.slice(),
    seatRoles: [saved.seatRoles[0], saved.seatRoles[1]],
    lastMove: saved.lastMove ? { ...saved.lastMove } : null,
    moveHistory: saved.moveHistory.map((move) => ({ ...move })),
    repetition: { ...saved.repetition },
    log: saved.log.map((event) => ({ ...event })),
    humanSeats: normalizeHumanSeats(saved.humanSeats, WILKI_PLAYERS),
  };
  if (!Array.isArray(state.aiLevels)) state.aiLevels = ["hard"];
  if (state.aiDifficulty === undefined) state.aiDifficulty = "hard";
  return state;
}

/** Zapisana partia Wilków i owcy albo null (brak / uszkodzony zapis). */
export function loadSavedWilkiGame(): WilkiGameState | null {
  try {
    const raw = localStorage.getItem(WILKI_GAME_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isWilkiGameState(saved)) {
        return normalizeWilkiState(saved);
      }
      // SPEC 29: nieznana/uszkodzona wersja zapisu — czyścimy wpis.
      localStorage.removeItem(WILKI_GAME_KEY);
    }
  } catch {
    /* Uszkodzony zapis nie może blokować nowej partii. */
  }
  return null;
}

export function loadWilkiGame(
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
): WilkiGameState {
  return (
    loadSavedWilkiGame() ??
    createWilkiGame(Math.random, playerName, difficulty, undefined)
  );
}

export function saveWilkiGame(state: WilkiGameState): boolean {
  try {
    localStorage.setItem(WILKI_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedWilkiGame(): void {
  try {
    localStorage.removeItem(WILKI_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
