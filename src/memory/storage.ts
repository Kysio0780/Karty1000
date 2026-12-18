/**
 * Zapis gry „Memory" — osobny klucz `memory.table.v1`, nigdy nie dotyka
 * zapisów innych gier.
 */
import {
  AI_DIFFICULTY_LEVELS,
  NAMES,
  RANKS,
  SUITS,
  type AIDifficulty,
  type Card,
  type Difficulty,
  type Rank,
  type Suit,
} from "../game";
import {
  isValidHumanSeats,
  normalizeHumanSeats,
} from "../games/humanSeats";
import {
  createMemoryGame,
  MEMORY_CARD_COUNT,
  MEMORY_MAX_PLAYERS,
  MEMORY_MIN_PLAYERS,
  type MemoryCard,
  type MemoryEvent,
  type MemoryGameState,
} from "./memory";

export const MEMORY_GAME_KEY = "memory.table.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCardLike(value: unknown): value is Card {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    SUITS.includes(value.suit as Suit) &&
    RANKS.includes(value.rank as Rank)
  );
}

function isMemoryCard(value: unknown, playerCount: number): value is MemoryCard {
  return (
    isCardLike(value) &&
    typeof (value as MemoryCard).revealed === "boolean" &&
    typeof (value as MemoryCard).matched === "boolean" &&
    ((value as MemoryCard).matchedBy === null ||
      (Number.isInteger((value as MemoryCard).matchedBy) &&
        Number((value as MemoryCard).matchedBy) >= 0 &&
        Number((value as MemoryCard).matchedBy) < playerCount))
  );
}

function isEvent(value: unknown): value is MemoryEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    ["info", "pair", "miss", "game"].includes(value.kind as string) &&
    typeof value.round === "number" &&
    Number.isFinite(value.round)
  );
}

export function isMemoryGameState(value: unknown): value is MemoryGameState {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  if (typeof value.gameId !== "string") return false;
  if (
    !Number.isInteger(value.playerCount) ||
    Number(value.playerCount) < MEMORY_MIN_PLAYERS ||
    Number(value.playerCount) > MEMORY_MAX_PLAYERS
  )
    return false;
  const playerCount = Number(value.playerCount);
  const playerNames = value.playerNames;
  if (
    !Array.isArray(playerNames) ||
    playerNames.length !== playerCount ||
    !playerNames.every(
      (name) => typeof name === "string" && name.trim().length > 0,
    )
  )
    return false;
  if (!["playing", "resolve", "gameOver"].includes(value.phase as string)) {
    return false;
  }
  if (
    !Array.isArray(value.cards) ||
    value.cards.length !== MEMORY_CARD_COUNT ||
    !value.cards.every((card) => isMemoryCard(card, playerCount))
  )
    return false;
  const isSeat = (seat: unknown) =>
    Number.isInteger(seat) && Number(seat) >= 0 && Number(seat) < playerCount;
  if (
    !Array.isArray(value.pairs) ||
    value.pairs.length !== playerCount ||
    !value.pairs.every(
      (pairs) => Number.isInteger(pairs) && Number(pairs) >= 0 && Number(pairs) <= 12,
    )
  )
    return false;
  // attempts: pole wymagane przez UI (solo); stare/uszkodzone wpisy dostają 0.
  if (
    value.attempts !== undefined &&
    (!Array.isArray(value.attempts) ||
      value.attempts.length !== playerCount ||
      !value.attempts.every(
        (attempts) => Number.isInteger(attempts) && Number(attempts) >= 0,
      ))
  )
    return false;
  if (!isSeat(value.turn)) return false;
  if (
    !Array.isArray(value.currentPicks) ||
    value.currentPicks.length > 2 ||
    !value.currentPicks.every(
      (index) =>
        Number.isInteger(index) &&
        Number(index) >= 0 &&
        Number(index) < MEMORY_CARD_COUNT,
    )
  )
    return false;
  if (
    value.seen !== undefined &&
    (!Array.isArray(value.seen) ||
      value.seen.length !== MEMORY_CARD_COUNT ||
      !value.seen.every((flag) => typeof flag === "boolean"))
  )
    return false;
  if (
    value.lastAttempt !== undefined &&
    (!Array.isArray(value.lastAttempt) ||
      value.lastAttempt.length > 2 ||
      !value.lastAttempt.every(
        (index) =>
          Number.isInteger(index) &&
          Number(index) >= 0 &&
          Number(index) < MEMORY_CARD_COUNT,
      ))
  )
    return false;
  if (value.winner !== null && !isSeat(value.winner)) return false;
  if (
    value.tied !== undefined &&
    (!Array.isArray(value.tied) ||
      !value.tied.every((seat) => isSeat(seat)))
  )
    return false;
  if (
    value.log !== undefined &&
    (!Array.isArray(value.log) || !value.log.every(isEvent))
  )
    return false;
  if (
    value.eventId !== undefined &&
    (typeof value.eventId !== "number" || !Number.isFinite(value.eventId))
  )
    return false;
  if (
    value.aiLevels !== undefined &&
    (!Array.isArray(value.aiLevels) ||
      !value.aiLevels.every((level) =>
        AI_DIFFICULTY_LEVELS.includes(level as AIDifficulty),
      ))
  )
    return false;
  if (!isValidHumanSeats(value.humanSeats, playerCount)) return false;
  return true;
}

function normalizeMemoryState(saved: MemoryGameState): MemoryGameState {
  // Tolerancja dla pól dodanych później / brakujących w starym zapisie.
  if (!Array.isArray(saved.attempts)) saved.attempts = saved.playerNames.map(() => 0);
  if (!Array.isArray(saved.seen)) {
    saved.seen = saved.cards.map((card) => card.matched || card.revealed);
  }
  if (!Array.isArray(saved.lastAttempt)) saved.lastAttempt = [];
  if (!Array.isArray(saved.tied)) saved.tied = [];
  if (!Array.isArray(saved.log)) saved.log = [];
  if (typeof saved.eventId !== "number") saved.eventId = 0;
  // SPEC 25: brak humanSeats w starym zapisie => [0] (jeden człowiek, reszta AI).
  saved.humanSeats = normalizeHumanSeats(saved.humanSeats, saved.playerCount);
  return saved;
}

/** Zapisana partia Memory albo null (brak / uszkodzony zapis). */
export function loadSavedMemoryGame(): MemoryGameState | null {
  try {
    const raw = localStorage.getItem(MEMORY_GAME_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isMemoryGameState(saved)) {
        return normalizeMemoryState(saved);
      }
    }
  } catch {
    /* Uszkodzony zapis Memory nie może blokować nowej partii. */
  }
  return null;
}

export function loadMemoryGame(
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
): MemoryGameState {
  return (
    loadSavedMemoryGame() ??
    createMemoryGame(Math.random, playerName, difficulty, 1)
  );
}

export function saveMemoryGame(state: MemoryGameState): boolean {
  try {
    localStorage.setItem(MEMORY_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedMemoryGame(): void {
  try {
    localStorage.removeItem(MEMORY_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
