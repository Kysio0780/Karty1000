/**
 * Zapis gry „Kropki" — osobny klucz `kropki.table.v1`, nigdy nie dotyka
 * zapisów innych gier (SPEC 30).
 */
import { NAMES, type Difficulty } from "../game";
import {
  isValidHumanSeats,
  normalizeHumanSeats,
} from "../games/humanSeats";
import {
  createKropkiGame,
  isKropkiAiLevel,
  kropkiScoresFromTerritories,
  normalizeKropkiBoardSize,
  normalizeKropkiLinkDistance,
  parseKropkiKey,
  KROPKI_PLAYERS,
  type KropkiBoardSize,
  type KropkiColor,
  type KropkiEvent,
  type KropkiEventKind,
  type KropkiGameState,
  type KropkiMove,
  type KropkiPhase,
  type KropkiTerritory,
  type KropkiWinReason,
} from "./kropki";

export const KROPKI_GAME_KEY = "kropki.table.v1";

const PHASES: KropkiPhase[] = ["playing", "gameOver"];
const WIN_REASONS: KropkiWinReason[] = [
  "score",
  "resigned",
  "abandoned",
  "agreed",
];
const EVENT_KINDS: KropkiEventKind[] = [
  "info",
  "move",
  "capture",
  "win",
  "draw",
  "resign",
];
const DIFFICULTY_VALUES = ["easy", "medium"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isColor(value: unknown): value is KropkiColor {
  return value === "red" || value === "blue";
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

function isPoint(
  value: unknown,
  boardSize: KropkiBoardSize,
): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    isIntInRange(value[0], 0, boardSize - 1) &&
    isIntInRange(value[1], 0, boardSize - 1)
  );
}

function isTerritory(
  value: unknown,
  boardSize: KropkiBoardSize,
  dots: Record<string, KropkiColor>,
): value is KropkiTerritory {
  if (!isRecord(value)) return false;
  if (!isColor(value.owner)) return false;
  if (!Array.isArray(value.path) || !value.path.every((p) => isPoint(p, boardSize))) {
    return false;
  }
  if (!Array.isArray(value.capturedDots) || value.capturedDots.length === 0) {
    return false;
  }
  for (const key of value.capturedDots) {
    if (typeof key !== "string") return false;
    const point = parseKropkiKey(key);
    if (!point || !isPoint(point, boardSize)) return false;
    const dotColor = dots[key];
    if (!isColor(dotColor) || dotColor === value.owner) return false;
  }
  return true;
}

function isMove(value: unknown, boardSize: KropkiBoardSize): value is KropkiMove {
  if (!isRecord(value)) return false;
  if (!isColor(value.color)) return false;
  if (!isIntInRange(value.captured, 0, boardSize * boardSize)) return false;
  if (value.pass === true) return value.x === -1 && value.y === -1;
  return isPoint([value.x, value.y], boardSize);
}

function isEvent(value: unknown): value is KropkiEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    EVENT_KINDS.includes(value.kind as KropkiEventKind)
  );
}

/** Walidacja zapisu Kropki (kropki.table.v1). */
export function isKropkiGameState(value: unknown): value is KropkiGameState {
  if (!isRecord(value)) return false;
  if (value.version !== "kropki.table.v1") return false;
  if (value.gameId !== "kropki") return false;
  if (value.playerCount !== KROPKI_PLAYERS) return false;
  const playerNames = value.playerNames;
  if (
    !Array.isArray(playerNames) ||
    playerNames.length !== KROPKI_PLAYERS ||
    !playerNames.every(
      (name) => typeof name === "string" && name.trim().length > 0,
    )
  ) {
    return false;
  }
  if (!PHASES.includes(value.phase as KropkiPhase)) return false;
  if (value.boardSize !== 15 && value.boardSize !== 20) return false;
  if (value.linkDistance !== 1 && value.linkDistance !== 2) return false;
  const boardSize = value.boardSize as KropkiBoardSize;
  if (!isRecord(value.dots)) return false;
  const dots: Record<string, KropkiColor> = {};
  let dotCount = 0;
  for (const [key, dotColor] of Object.entries(value.dots)) {
    const point = parseKropkiKey(key);
    if (!point || !isPoint(point, boardSize)) return false;
    if (!isColor(dotColor)) return false;
    dots[key] = dotColor;
    dotCount += 1;
  }
  if (dotCount > boardSize * boardSize) return false;
  if (!Array.isArray(value.territories)) return false;
  if (value.territories.length > boardSize * boardSize) return false;
  const seenCaptured = new Set<string>();
  for (const territory of value.territories) {
    if (!isTerritory(territory, boardSize, dots)) return false;
    for (const key of territory.capturedDots) {
      if (seenCaptured.has(key)) return false;
      seenCaptured.add(key);
    }
  }
  if (!isColor(value.turn)) return false;
  if (!isValidHumanSeats(value.humanSeats, KROPKI_PLAYERS)) return false;
  if (
    value.aiLevels !== undefined &&
    (!Array.isArray(value.aiLevels) || !value.aiLevels.every(isKropkiAiLevel))
  ) {
    return false;
  }
  if (
    value.aiDifficulty !== undefined &&
    !DIFFICULTY_VALUES.includes(value.aiDifficulty as string)
  ) {
    return false;
  }
  if (
    !isRecord(value.score) ||
    !isIntInRange(value.score.red, 0, boardSize * boardSize) ||
    !isIntInRange(value.score.blue, 0, boardSize * boardSize)
  ) {
    return false;
  }
  if (
    value.winner !== null &&
    value.winner !== 0 &&
    value.winner !== 1
  ) {
    return false;
  }
  const winReason = value.winReason;
  if (winReason !== null && !WIN_REASONS.includes(winReason as KropkiWinReason)) {
    return false;
  }
  if (value.phase === "playing") {
    if (value.winner !== null || winReason !== null) return false;
  } else {
    if (winReason === null) return false;
    if (
      (winReason === "resigned" || winReason === "abandoned") &&
      value.winner === null
    ) {
      return false;
    }
  }
  if (value.lastMove !== null && !isMove(value.lastMove, boardSize)) {
    return false;
  }
  if (
    !Array.isArray(value.moveHistory) ||
    value.moveHistory.length > 2000 ||
    !value.moveHistory.every((move) => isMove(move, boardSize))
  ) {
    return false;
  }
  if (!isIntInRange(value.consecutivePasses, 0, 2)) return false;
  if (!isIntInRange(value.gameNumber, 1, 1_000_000)) return false;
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
  if (
    typeof value.updatedAt !== "number" ||
    !Number.isFinite(value.updatedAt)
  ) {
    return false;
  }
  return true;
}

/** Uzupełnia brakujące pola opcjonalne zapisu bez zmiany zasad. */
export function normalizeKropkiState(saved: KropkiGameState): KropkiGameState {
  const state: KropkiGameState = {
    ...saved,
    boardSize: normalizeKropkiBoardSize(saved.boardSize),
    linkDistance: normalizeKropkiLinkDistance(saved.linkDistance),
    dots: { ...saved.dots },
    territories: saved.territories.map((territory) => ({
      owner: territory.owner,
      path: territory.path.map((point) => [point[0], point[1]] as [number, number]),
      capturedDots: territory.capturedDots.slice(),
    })),
    score: kropkiScoresFromTerritories(saved.territories),
    lastMove: saved.lastMove ? { ...saved.lastMove } : null,
    moveHistory: saved.moveHistory.map((move) => ({ ...move })),
    log: saved.log.map((event) => ({ ...event })),
    humanSeats: normalizeHumanSeats(saved.humanSeats, KROPKI_PLAYERS),
    consecutivePasses: isIntInRange(saved.consecutivePasses, 0, 2)
      ? saved.consecutivePasses
      : 0,
    gameNumber: isIntInRange(saved.gameNumber, 1, 1_000_000)
      ? saved.gameNumber
      : 1,
  };
  if (!Array.isArray(state.aiLevels) || state.aiLevels.length === 0) {
    state.aiLevels = ["medium"];
  }
  if (state.aiDifficulty === undefined) state.aiDifficulty = "medium";
  return state;
}

/** Zapisana partia Kropek albo null (brak / uszkodzony zapis). */
export function loadSavedKropkiGame(): KropkiGameState | null {
  try {
    const raw = localStorage.getItem(KROPKI_GAME_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isKropkiGameState(saved)) {
        return normalizeKropkiState(saved);
      }
      // Nieznana/uszkodzona wersja zapisu — czyścimy wpis.
      localStorage.removeItem(KROPKI_GAME_KEY);
    }
  } catch {
    /* Uszkodzony zapis nie może blokować nowej partii. */
  }
  return null;
}

export function loadKropkiGame(
  playerName: string = NAMES[0],
  difficulty: Difficulty = "medium",
): KropkiGameState {
  return (
    loadSavedKropkiGame() ??
    createKropkiGame(Math.random, playerName, difficulty)
  );
}

export function saveKropkiGame(state: KropkiGameState): boolean {
  try {
    localStorage.setItem(KROPKI_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedKropkiGame(): void {
  try {
    localStorage.removeItem(KROPKI_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
