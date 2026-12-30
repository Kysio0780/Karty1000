/**
 * Zapis gry „Kapitan" — osobny klucz `kapitan.table.v1`, nigdy nie dotyka
 * zapisów innych gier. Stan jest płaski (bez version/timestamp/config).
 * Uszkodzony lub nieznany wpis jest usuwany, żeby nowa partia startowała
 * czysto.
 */
import { NAMES, type Difficulty } from "../game";
import {
  isValidHumanSeats,
  normalizeHumanSeats,
} from "../games/humanSeats";
import {
  createKapitanGame,
  isKapitanAiLevel,
  KAPITAN_DICE,
  KAPITAN_MAX_ROUNDS,
  KAPITAN_MIN_ROUNDS,
  KAPITAN_QUALIFY_ORDER,
  KAPITAN_ROUNDS,
  normalizeKapitanDifficulty,
  normalizeKapitanPlayerCount,
  type KapitanEvent,
  type KapitanEventKind,
  type KapitanGameState,
  type KapitanPhase,
  type KapitanWinReason,
} from "./kapitan";

export const KAPITAN_GAME_KEY = "kapitan.table.v1";

const PHASES: KapitanPhase[] = ["playing", "gameOver"];
const WIN_REASONS: KapitanWinReason[] = [
  "score",
  "tiebreak",
  "resigned",
  "abandoned",
  "draw",
];
const EVENT_KINDS: KapitanEventKind[] = [
  "info",
  "roll",
  "qualify",
  "score",
  "round",
  "tiebreak",
  "win",
  "draw",
  "resign",
];
const MAX_ROUND = 100;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

function isEvent(value: unknown): value is KapitanEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    EVENT_KINDS.includes(value.kind as KapitanEventKind)
  );
}

function isSeatList(value: unknown, playerCount: number): value is number[] {
  if (!Array.isArray(value)) return false;
  const seen = new Set<number>();
  for (const entry of value) {
    if (!isIntInRange(entry, 0, playerCount - 1)) return false;
    if (seen.has(entry)) return false;
    seen.add(entry);
  }
  return true;
}

export function isKapitanGameState(value: unknown): value is KapitanGameState {
  if (!isRecord(value)) return false;
  if (value.gameId !== "kapitan") return false;
  if (value.playerCount !== 2 && value.playerCount !== 3 && value.playerCount !== 4) {
    return false;
  }
  const playerCount = value.playerCount as 2 | 3 | 4;
  if (
    !Array.isArray(value.playerNames) ||
    value.playerNames.length !== playerCount ||
    !value.playerNames.every(
      (name) => typeof name === "string" && name.trim().length > 0,
    )
  ) {
    return false;
  }
  if (!isValidHumanSeats(value.humanSeats, playerCount)) return false;
  if (!Array.isArray(value.humanSeats) || value.humanSeats.length === 0) {
    return false;
  }
  if (
    !Array.isArray(value.aiLevels) ||
    value.aiLevels.length > 3 ||
    !value.aiLevels.every(isKapitanAiLevel)
  ) {
    return false;
  }
  if (!PHASES.includes(value.phase as KapitanPhase)) return false;
  // Stare zapisy bez totalRounds są tolerowane (normalizacja uzupełnia 5).
  if (
    value.totalRounds !== undefined &&
    !isIntInRange(value.totalRounds, KAPITAN_MIN_ROUNDS, KAPITAN_MAX_ROUNDS)
  ) {
    return false;
  }
  if (!isIntInRange(value.round, 1, MAX_ROUND)) return false;
  if (!isIntInRange(value.turn, 0, playerCount - 1)) return false;

  // scores[seat][runda - 1]: null albo liczba 0..12.
  if (!Array.isArray(value.scores) || value.scores.length !== playerCount) {
    return false;
  }
  for (const row of value.scores) {
    if (!Array.isArray(row) || row.length > MAX_ROUND) return false;
    for (const entry of row) {
      if (entry !== null && !isIntInRange(entry, 0, 12)) return false;
    }
  }

  // kept: prefiks [6] / [6,5] / [6,5,4].
  if (!Array.isArray(value.kept) || value.kept.length > KAPITAN_QUALIFY_ORDER.length) {
    return false;
  }
  for (let index = 0; index < value.kept.length; index += 1) {
    if (value.kept[index] !== KAPITAN_QUALIFY_ORDER[index]) return false;
  }
  // dice: 5 - kept.length kości, każda 1..6.
  if (!Array.isArray(value.dice)) return false;
  if (value.dice.length !== 0 && value.dice.length !== KAPITAN_DICE - value.kept.length) {
    return false;
  }
  if (!value.dice.every((entry) => isIntInRange(entry, 1, 6))) return false;
  if (!isIntInRange(value.rollsLeft, 0, 3)) return false;
  if (!isIntInRange(value.rollSeq, 0, 1_000_000_000)) return false;
  if (value.phase === "playing" && value.rollsLeft === 0) return false;
  if (value.rollsLeft === 3 && value.kept.length !== 0) return false;

  if (!isSeatList(value.suddenDeathSeats, playerCount)) return false;
  if (!isSeatList(value.outSeats, playerCount)) return false;
  if (value.winner !== null && !isIntInRange(value.winner, 0, playerCount - 1)) {
    return false;
  }
  const winReason = value.winReason;
  if (winReason !== null && !WIN_REASONS.includes(winReason as KapitanWinReason)) {
    return false;
  }
  if (value.phase === "playing") {
    if (value.winner !== null || winReason !== null) return false;
    if (value.outSeats.length >= playerCount) return false;
  } else {
    if (winReason === null) return false;
    if (winReason === "draw") {
      if (value.winner !== null) return false;
    } else if (value.winner === null) {
      return false;
    }
  }
  if (
    !Array.isArray(value.events) ||
    value.events.length > 200 ||
    !value.events.every(isEvent)
  ) {
    return false;
  }
  if (typeof value.eventId !== "number" || !Number.isFinite(value.eventId)) {
    return false;
  }
  if (!isIntInRange(value.gameNumber, 1, 1_000_000)) return false;
  return true;
}

/** Uzupełnia brakujące/uszkodzone pola zapisu bez zmiany zasad. */
export function normalizeKapitanState(saved: KapitanGameState): KapitanGameState {
  const playerCount = normalizeKapitanPlayerCount(saved.playerCount);
  const humanSeats = normalizeHumanSeats(saved.humanSeats, playerCount);
  const level = normalizeKapitanDifficulty(saved.aiLevels?.[0] ?? "medium");
  const state: KapitanGameState = {
    ...saved,
    gameId: "kapitan",
    playerCount,
    playerNames: saved.playerNames.slice(0, playerCount),
    humanSeats,
    aiLevels:
      Array.isArray(saved.aiLevels) && saved.aiLevels.length > 0
        ? saved.aiLevels.filter(isKapitanAiLevel)
        : [level],
    totalRounds: isIntInRange(
      saved.totalRounds,
      KAPITAN_MIN_ROUNDS,
      KAPITAN_MAX_ROUNDS,
    )
      ? saved.totalRounds
      : KAPITAN_ROUNDS,
    round: isIntInRange(saved.round, 1, MAX_ROUND) ? saved.round : 1,
    turn: isIntInRange(saved.turn, 0, playerCount - 1) ? saved.turn : 0,
    scores: saved.scores.slice(0, playerCount).map((row) =>
      row.map((entry) =>
        entry === null || isIntInRange(entry, 0, 12) ? entry : null,
      ),
    ),
    kept: saved.kept.filter(
      (entry, index) => entry === KAPITAN_QUALIFY_ORDER[index],
    ),
    dice: saved.dice.filter((entry) => isIntInRange(entry, 1, 6)),
    rollsLeft: isIntInRange(saved.rollsLeft, 0, 3) ? saved.rollsLeft : 3,
    suddenDeathSeats: saved.suddenDeathSeats.filter(
      (seat) => seat >= 0 && seat < playerCount,
    ),
    outSeats: saved.outSeats.filter(
      (seat) => seat >= 0 && seat < playerCount,
    ),
    events: saved.events.map((entry) => ({ ...entry })),
  };
  if (state.aiLevels.length === 0) state.aiLevels = [level];
  return state;
}

/** Zapisana partia Kapitana albo null (brak / uszkodzony zapis). */
export function loadSavedKapitanGame(): KapitanGameState | null {
  try {
    const raw = localStorage.getItem(KAPITAN_GAME_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isKapitanGameState(saved)) {
        return normalizeKapitanState(saved);
      }
      // Nieznany/uszkodzony wpis — czyścimy.
      localStorage.removeItem(KAPITAN_GAME_KEY);
    }
  } catch {
    /* Uszkodzony zapis nie może blokować nowej partii. */
  }
  return null;
}

export function loadKapitanGame(
  playerName: string = NAMES[0],
  difficulty: Difficulty = "medium",
): KapitanGameState {
  return (
    loadSavedKapitanGame() ??
    createKapitanGame(Math.random, playerName, difficulty)
  );
}

export function saveKapitanGame(state: KapitanGameState): boolean {
  try {
    localStorage.setItem(KAPITAN_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedKapitanGame(): void {
  try {
    localStorage.removeItem(KAPITAN_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
