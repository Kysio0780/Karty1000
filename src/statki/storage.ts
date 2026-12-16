/**
 * Zapis gry „Statki" — osobny klucz `statki.table.v1`, nigdy nie dotyka
 * zapisów innych gier. Zapis niesie wariant floty i cały stan kolejki
 * (trafienie = ten sam gracz strzela dalej). Kontynuacja tylko fazy
 * `playing` z co najmniej jednym strzałem; faza `setup` zaczyna nową partię.
 */
import {
  AI_DIFFICULTY_LEVELS,
  NAMES,
  type AIDifficulty,
  type Difficulty,
} from "../game";
import {
  STATKI_CELLS,
  STATKI_DEFAULT_VARIANT,
  STATKI_PLAYERS,
  STATKI_SIZE,
  createStatkiGame,
  type StatkiEvent,
  type StatkiFleet,
  type StatkiFleetVariant,
  type StatkiGameState,
  type StatkiShip,
  type StatkiShot,
} from "./statki";

export const STATKI_GAME_KEY = "statki.table.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isShip(value: unknown): value is StatkiShip {
  if (!isRecord(value)) return false;
  if (typeof value.id !== "string" || typeof value.name !== "string") return false;
  if (!Number.isInteger(value.length) || Number(value.length) < 1) return false;
  // `cells: []` to state floty przeciwnika po filtrze saloniku (pozycje ukryte).
  if (
    !Array.isArray(value.cells) ||
    (value.cells.length !== 0 && value.cells.length !== value.length) ||
    !value.cells.every(
      (cell) =>
        Number.isInteger(cell) && Number(cell) >= 0 && Number(cell) < STATKI_CELLS,
    )
  ) {
    return false;
  }
  if (typeof value.sunk !== "boolean") return false;
  return true;
}

function isFleet(value: unknown): value is StatkiFleet {
  return (
    isRecord(value) &&
    Array.isArray(value.ships) &&
    value.ships.every(isShip) &&
    typeof value.ready === "boolean"
  );
}

function isShot(value: unknown): value is StatkiShot {
  return (
    isRecord(value) &&
    Number.isInteger(value.index) &&
    Number(value.index) >= 0 &&
    Number(value.index) < STATKI_CELLS &&
    (value.seat === 0 || value.seat === 1) &&
    typeof value.hit === "boolean" &&
    (value.shipId === null || typeof value.shipId === "string") &&
    (value.shipName === null || typeof value.shipName === "string") &&
    typeof value.sunk === "boolean"
  );
}

function isEvent(value: unknown): value is StatkiEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    ["info", "shot", "sunk", "ready", "win"].includes(value.kind as string) &&
    typeof value.move === "number" &&
    Number.isFinite(value.move)
  );
}

export function isStatkiFleetVariant(value: unknown): value is StatkiFleetVariant {
  return value === "classic" || value === "shapes";
}

export function isStatkiGameState(value: unknown): value is StatkiGameState {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  if (value.gameId !== "statki") return false;
  if (value.playerCount !== STATKI_PLAYERS) return false;
  if (value.boardSize !== STATKI_SIZE) return false;
  if (
    !Array.isArray(value.playerNames) ||
    value.playerNames.length !== STATKI_PLAYERS ||
    !value.playerNames.every(
      (name) => typeof name === "string" && name.trim().length > 0,
    )
  ) {
    return false;
  }
  if (!isStatkiFleetVariant(value.variant)) return false;
  if (!["setup", "playing", "gameOver"].includes(value.phase as string)) {
    return false;
  }
  if (
    !Array.isArray(value.fleets) ||
    value.fleets.length !== STATKI_PLAYERS ||
    !value.fleets.every(isFleet)
  ) {
    return false;
  }
  if (value.turn !== 0 && value.turn !== 1) return false;
  if (value.starter !== 0 && value.starter !== 1) return false;
  if (value.winner !== null && value.winner !== 0 && value.winner !== 1) {
    return false;
  }
  if (!Array.isArray(value.shots) || !value.shots.every(isShot)) return false;
  // Każdy gracz ma własną planszę 10×10, więc obaj mogą łącznie oddać do
  // 2 × 100 strzałów (to samo pole bywa strzelane na obu planszach).
  if (
    !Number.isInteger(value.moveCount) ||
    Number(value.moveCount) < 0 ||
    Number(value.moveCount) > STATKI_CELLS * STATKI_PLAYERS
  ) {
    return false;
  }
  if (value.lastShot !== null && !isShot(value.lastShot)) return false;
  if (!Array.isArray(value.log) || !value.log.every(isEvent)) return false;
  if (typeof value.eventId !== "number" || !Number.isFinite(value.eventId)) {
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
  return true;
}

function normalizeStatkiState(saved: StatkiGameState): StatkiGameState {
  if (!Array.isArray(saved.shots)) saved.shots = [];
  saved.moveCount = saved.shots.length;
  if (!Array.isArray(saved.log)) saved.log = [];
  if (typeof saved.eventId !== "number") saved.eventId = 0;
  if (!Array.isArray(saved.aiLevels)) saved.aiLevels = [];
  if (!saved.lastShot) {
    saved.lastShot = saved.shots[saved.shots.length - 1] ?? null;
  }
  return saved;
}

/** Zapisana partia Statków do kontynuacji albo null (nowa partia). */
export function loadSavedStatkiGame(): StatkiGameState | null {
  try {
    const raw = localStorage.getItem(STATKI_GAME_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isRecord(parsed) && parsed.variant === undefined) {
        parsed.variant = STATKI_DEFAULT_VARIANT;
      }
      if (isStatkiGameState(parsed) && parsed.phase === "playing") {
        if (parsed.shots.length < 1) return null;
        return normalizeStatkiState(parsed);
      }
    }
  } catch {
    /* Uszkodzony zapis Statków nie może blokować nowej partii. */
  }
  return null;
}

export function loadStatkiGame(
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
): StatkiGameState {
  return (
    loadSavedStatkiGame() ??
    createStatkiGame(Math.random, playerName, difficulty)
  );
}

export function saveStatkiGame(state: StatkiGameState): boolean {
  try {
    localStorage.setItem(STATKI_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedStatkiGame(): void {
  try {
    localStorage.removeItem(STATKI_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}

/* Re-eksporty pomocnicze dla walidacji kształtów w UI (jeden import). */
