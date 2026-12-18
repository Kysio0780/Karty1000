/**
 * Zapis gry „Kółko i Krzyżyk" — osobny klucz `kolko.table.v1`, nigdy nie
 * dotyka zapisów innych gier.
 */
import { NAMES, type Difficulty } from "../game";
import {
  isValidHumanSeats,
  normalizeHumanSeats,
} from "../games/humanSeats";
import {
  createKolkoGame,
  isKolkoAiLevel,
  KOLKO_CELLS,
  KOLKO_DEFAULT_TARGET,
  KOLKO_MAX_TARGET,
  KOLKO_MIN_TARGET,
  KOLKO_PLAYERS,
  kolkoStarterForRound,
  normalizeKolkoTarget,
  type KolkoCell,
  type KolkoEvent,
  type KolkoGameState,
  type KolkoPhase,
} from "./kolko";

export const KOLKO_GAME_KEY = "kolko.table.v1";

const KOLKO_PHASES: KolkoPhase[] = ["playing", "roundOver", "gameOver"];
const DIFFICULTY_VALUES = ["easy", "medium", "hard", "master", "random"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCell(value: unknown): value is KolkoCell {
  return value === null || value === 0 || value === 1;
}

function isSeatOrNull(value: unknown): boolean {
  return value === null || value === 0 || value === 1;
}

function isEvent(value: unknown): value is KolkoEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    ["info", "move", "round", "roundDraw", "match"].includes(value.kind as string) &&
    typeof value.round === "number" &&
    Number.isFinite(value.round)
  );
}

function isLine(value: unknown): boolean {
  if (!Array.isArray(value)) return false;
  if (value.length !== 0 && value.length !== 3) return false;
  if (
    !value.every(
      (index) =>
        Number.isInteger(index) &&
        Number(index) >= 0 &&
        Number(index) < KOLKO_CELLS,
    )
  ) {
    return false;
  }
  return new Set(value).size === value.length;
}

function isWins(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length === KOLKO_PLAYERS &&
    value.every(
      (entry) =>
        Number.isInteger(entry) &&
        Number(entry) >= 0 &&
        Number(entry) <= KOLKO_MAX_TARGET,
    )
  );
}

export function isKolkoGameState(value: unknown): value is KolkoGameState {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  if (value.gameId !== "kolko") return false;
  if (value.playerCount !== KOLKO_PLAYERS) return false;
  const playerNames = value.playerNames;
  if (
    !Array.isArray(playerNames) ||
    playerNames.length !== KOLKO_PLAYERS ||
    !playerNames.every(
      (name) => typeof name === "string" && name.trim().length > 0,
    )
  ) {
    return false;
  }
  if (!KOLKO_PHASES.includes(value.phase as KolkoPhase)) return false;
  if (
    !Array.isArray(value.board) ||
    value.board.length !== KOLKO_CELLS ||
    !value.board.every(isCell)
  ) {
    return false;
  }
  if (
    value.round !== undefined &&
    (!Number.isInteger(value.round) || Number(value.round) < 1)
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
  if (value.turn !== undefined && value.turn !== 0 && value.turn !== 1) {
    return false;
  }
  if (value.wins !== undefined && !isWins(value.wins)) return false;
  if (
    value.targetWins !== undefined &&
    (!Number.isInteger(value.targetWins) ||
      Number(value.targetWins) < KOLKO_MIN_TARGET ||
      Number(value.targetWins) > KOLKO_MAX_TARGET)
  ) {
    return false;
  }
  if (value.roundWinner !== undefined && !isSeatOrNull(value.roundWinner)) {
    return false;
  }
  if (value.matchWinner !== undefined && !isSeatOrNull(value.matchWinner)) {
    return false;
  }
  if (value.roundDraw !== undefined && typeof value.roundDraw !== "boolean") {
    return false;
  }
  if (value.winningLine !== undefined && !isLine(value.winningLine)) {
    return false;
  }
  if (
    value.moveCount !== undefined &&
    (!Number.isInteger(value.moveCount) ||
      Number(value.moveCount) < 0 ||
      Number(value.moveCount) > KOLKO_CELLS)
  ) {
    return false;
  }
  if (
    value.lastMove !== undefined &&
    value.lastMove !== null &&
    !(
      Number.isInteger(value.lastMove) &&
      Number(value.lastMove) >= 0 &&
      Number(value.lastMove) < KOLKO_CELLS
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
    (!Array.isArray(value.aiLevels) || !value.aiLevels.every(isKolkoAiLevel))
  ) {
    return false;
  }
  if (
    value.aiDifficulty !== undefined &&
    !DIFFICULTY_VALUES.includes(value.aiDifficulty as string)
  ) {
    return false;
  }
  if (!isValidHumanSeats(value.humanSeats, KOLKO_PLAYERS)) return false;
  return true;
}

/** Uzupełnia brakujące pola zapisu (starszy lub częściowy JSON) bez zmiany zasad. */
export function normalizeKolkoState(saved: KolkoGameState): KolkoGameState {
  const state = saved;

  if (!Number.isInteger(state.round) || state.round < 1) state.round = 1;
  if (state.starter !== 0 && state.starter !== 1) {
    state.starter = kolkoStarterForRound(state.round);
  }
  if (state.targetWins === undefined) state.targetWins = KOLKO_DEFAULT_TARGET;
  if (!Array.isArray(state.wins) || state.wins.length !== KOLKO_PLAYERS) {
    state.wins = [0, 0];
  }
  if (!Array.isArray(state.winningLine)) state.winningLine = [];
  if (typeof state.roundDraw !== "boolean") {
    state.roundDraw = state.phase !== "playing" && state.roundWinner === null;
  }
  if (state.roundWinner === undefined) {
    const line = state.winningLine;
    const first = line.length === 3 ? state.board[line[0]] : null;
    state.roundWinner =
      first === 0 || first === 1 ? (first as 0 | 1) : null;
  }
  if (state.matchWinner === undefined) {
    state.matchWinner = state.phase === "gameOver" ? state.roundWinner : null;
  }

  const filled = state.board.reduce<number>(
    (sum, cell) => sum + (cell === null ? 0 : 1),
    0,
  );
  const rawMoveCount = (state as { moveCount?: unknown }).moveCount;
  if (
    !Number.isInteger(rawMoveCount) ||
    Number(rawMoveCount) < 0 ||
    Number(rawMoveCount) > KOLKO_CELLS
  ) {
    state.moveCount = filled;
  }
  if (state.lastMove === undefined) state.lastMove = null;
  if (!Array.isArray(state.log)) state.log = [];
  if (typeof state.eventId !== "number" || !Number.isFinite(state.eventId)) {
    state.eventId = 0;
  }
  if (!Array.isArray(state.aiLevels)) state.aiLevels = [];
  if (state.aiDifficulty === undefined) state.aiDifficulty = "medium";
  // SPEC 25: brak humanSeats w starym zapisie => [0] (jeden człowiek, reszta AI).
  state.humanSeats = normalizeHumanSeats(state.humanSeats, KOLKO_PLAYERS);

  if (state.turn !== 0 && state.turn !== 1) {
    if (state.phase === "playing") {
      state.turn =
        filled % 2 === 0
          ? state.starter
          : (((state.starter + 1) % KOLKO_PLAYERS) as 0 | 1);
    } else {
      state.turn = (state.roundWinner ?? state.starter) as 0 | 1;
    }
  }
  return state;
}

/** Zapisana partia Kółka i Krzyżyka albo null (brak / uszkodzony zapis). */
export function loadSavedKolkoGame(): KolkoGameState | null {
  try {
    const raw = localStorage.getItem(KOLKO_GAME_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isKolkoGameState(saved)) {
        return normalizeKolkoState(saved);
      }
    }
  } catch {
    /* Uszkodzony zapis nie może blokować nowej partii. */
  }
  return null;
}

export function loadKolkoGame(
  playerName: string = NAMES[0],
  difficulty: Difficulty = "medium",
  options: { targetWins?: number } = {},
): KolkoGameState {
  return (
    loadSavedKolkoGame() ??
    createKolkoGame(Math.random, playerName, difficulty, undefined, {
      targetWins: normalizeKolkoTarget(options.targetWins),
    })
  );
}

export function saveKolkoGame(state: KolkoGameState): boolean {
  try {
    localStorage.setItem(KOLKO_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedKolkoGame(): void {
  try {
    localStorage.removeItem(KOLKO_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
