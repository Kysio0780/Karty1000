/**
 * Zapis gry „Connect" — osobny klucz `connect.table.v1`, nigdy nie dotyka
 * zapisów innych gier.
 */
import {
  AI_DIFFICULTY_LEVELS,
  NAMES,
  type AIDifficulty,
  type Difficulty,
} from "../game";
import {
  isValidHumanSeats,
  normalizeHumanSeats,
} from "../games/humanSeats";
import {
  CONNECT_CELLS,
  CONNECT_PLAYERS,
  createConnectGame,
  type ConnectCell,
  type ConnectEvent,
  type ConnectGameState,
} from "./connect";

export const CONNECT_GAME_KEY = "connect.table.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCell(value: unknown): value is ConnectCell {
  return value === null || value === 0 || value === 1;
}

function isEvent(value: unknown): value is ConnectEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    ["info", "drop", "win", "draw"].includes(value.kind as string) &&
    typeof value.move === "number" &&
    Number.isFinite(value.move)
  );
}

export function isConnectGameState(value: unknown): value is ConnectGameState {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  if (typeof value.gameId !== "string") return false;
  if (value.playerCount !== CONNECT_PLAYERS) return false;
  const playerNames = value.playerNames;
  if (
    !Array.isArray(playerNames) ||
    playerNames.length !== CONNECT_PLAYERS ||
    !playerNames.every(
      (name) => typeof name === "string" && name.trim().length > 0,
    )
  ) {
    return false;
  }
  if (!["playing", "gameOver"].includes(value.phase as string)) return false;
  if (
    !Array.isArray(value.board) ||
    value.board.length !== CONNECT_CELLS ||
    !value.board.every(isCell)
  ) {
    return false;
  }
  // turn: pole wymagane przez UI; tolerujemy brak (wyliczane z ruchów).
  if (
    value.turn !== undefined &&
    value.turn !== 0 &&
    value.turn !== 1
  ) {
    return false;
  }
  if (
    value.starter !== undefined &&
    value.starter !== 0 &&
    value.starter !== 1
  ) {
    return false;
  }
  if (value.winner !== null && value.winner !== 0 && value.winner !== 1) {
    return false;
  }
  if (value.draw !== undefined && typeof value.draw !== "boolean") return false;
  if (
    value.winningLine !== undefined &&
    (!Array.isArray(value.winningLine) ||
      value.winningLine.length > CONNECT_CELLS ||
      !value.winningLine.every(
        (index) =>
          Number.isInteger(index) &&
          Number(index) >= 0 &&
          Number(index) < CONNECT_CELLS,
      ))
  ) {
    return false;
  }
  if (
    value.moveCount !== undefined &&
    (!Number.isInteger(value.moveCount) ||
      Number(value.moveCount) < 0 ||
      Number(value.moveCount) > CONNECT_CELLS)
  ) {
    return false;
  }
  if (
    value.lastMove !== undefined &&
    value.lastMove !== null &&
    !(
      Number.isInteger(value.lastMove) &&
      Number(value.lastMove) >= 0 &&
      Number(value.lastMove) < CONNECT_CELLS
    )
  ) {
    return false;
  }
  if (
    value.log !== undefined &&
    (!Array.isArray(value.log) || !value.log.every(isEvent))
  ) {
    return false;
  }
  if (
    value.eventId !== undefined &&
    (typeof value.eventId !== "number" || !Number.isFinite(value.eventId))
  ) {
    return false;
  }
  if (
    value.aiLevels !== undefined &&
    (!Array.isArray(value.aiLevels) ||
      !value.aiLevels.every((level) =>
        AI_DIFFICULTY_LEVELS.includes(level as AIDifficulty),
      ))
  ) {
    return false;
  }
  if (!isValidHumanSeats(value.humanSeats, CONNECT_PLAYERS)) return false;
  return true;
}

function normalizeConnectState(saved: ConnectGameState): ConnectGameState {
  // Tolerancja dla pól dodanych później / brakujących w starym zapisie.
  const tokens = saved.board.reduce<number>(
    (sum, cell) => sum + (cell === null ? 0 : 1),
    0,
  );
  const countSeat = (seat: 0 | 1) =>
    saved.board.reduce<number>(
      (sum, cell) => sum + (cell === seat ? 1 : 0),
      0,
    );
  const rawMoveCount = (saved as { moveCount?: unknown }).moveCount;
  if (
    !Number.isInteger(rawMoveCount) ||
    Number(rawMoveCount) < 0 ||
    Number(rawMoveCount) > CONNECT_CELLS
  ) {
    saved.moveCount = tokens;
  }
  const rawStarter = (saved as { starter?: unknown }).starter;
  if (rawStarter !== 0 && rawStarter !== 1) {
    // Bez zapisanego startera: żółty zaczynał, gdy ma tyle samo lub więcej żetonów.
    saved.starter = countSeat(0) >= countSeat(1) ? 0 : 1;
  }
  const rawTurn = (saved as { turn?: unknown }).turn;
  if (rawTurn !== 0 && rawTurn !== 1) {
    saved.turn =
      tokens % 2 === 0
        ? saved.starter
        : ((saved.starter + 1) % CONNECT_PLAYERS) as 0 | 1;
  }
  if (typeof saved.draw !== "boolean") {
    saved.draw = saved.phase === "gameOver" && saved.winner === null;
  }
  if (!Array.isArray(saved.winningLine)) saved.winningLine = [];
  if (saved.lastMove === undefined) saved.lastMove = null;
  if (!Array.isArray(saved.log)) saved.log = [];
  if (typeof saved.eventId !== "number") saved.eventId = 0;
  if (!Array.isArray(saved.aiLevels)) saved.aiLevels = [];
  // SPEC 25: brak humanSeats w starym zapisie => [0] (jeden człowiek, reszta AI).
  saved.humanSeats = normalizeHumanSeats(saved.humanSeats, CONNECT_PLAYERS);
  return saved;
}

/** Zapisana partia Connect albo null (brak / uszkodzony zapis). */
export function loadSavedConnectGame(): ConnectGameState | null {
  try {
    const raw = localStorage.getItem(CONNECT_GAME_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isConnectGameState(saved)) {
        return normalizeConnectState(saved);
      }
    }
  } catch {
    /* Uszkodzony zapis Connect nie może blokować nowej partii. */
  }
  return null;
}

export function loadConnectGame(
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
): ConnectGameState {
  return (
    loadSavedConnectGame() ??
    createConnectGame(Math.random, playerName, difficulty)
  );
}

export function saveConnectGame(state: ConnectGameState): boolean {
  try {
    localStorage.setItem(CONNECT_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedConnectGame(): void {
  try {
    localStorage.removeItem(CONNECT_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
