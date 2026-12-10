/**
 * Zapis gry „Makao" — osobny klucz `makao.table.v2`. Nowy klucz, brak migracji:
 * zapis v1 (inna tożsamość Jokera) jest ignorowany, partie startują od nowa.
 */
import {
  AI_DIFFICULTY_LEVELS,
  MAKAO_RANKS,
  NAMES,
  SUITS,
  type AIDifficulty,
  type Card,
  type Difficulty,
  type Rank,
  type Suit,
} from "../game";
import {
  createMakaoGame,
  MAKAO_MAX_PLAYERS,
  MAKAO_MIN_PLAYERS,
  type MakaoEvent,
  type MakaoGameState,
  type MakaoPlayerType,
} from "./makao";

export const MAKAO_GAME_KEY = "makao.table.v2";
/** Stary klucz (v1) — czyszczony przy nowej partii, nigdy nie wczytywany. */
export const MAKAO_LEGACY_GAME_KEY = "makao.table.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCard(value: unknown): value is Card {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    SUITS.includes(value.suit as Suit) &&
    (value.rank === "Joker" || MAKAO_RANKS.includes(value.rank as Rank))
  );
}

function isCardArray(value: unknown): value is Card[] {
  return Array.isArray(value) && value.every(isCard);
}

function isPlayer(value: unknown, playerCount: number): value is number {
  return (
    Number.isInteger(value) && Number(value) >= 0 && Number(value) < playerCount
  );
}

function isEvent(value: unknown): value is MakaoEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    ["info", "play", "draw", "penalty", "win"].includes(value.kind as string)
  );
}

function isPlayerType(value: unknown): value is MakaoPlayerType {
  return value === "human" || value === "ai" || value === "remote";
}

function isDifficulty(value: unknown): value is AIDifficulty {
  return AI_DIFFICULTY_LEVELS.includes(value as AIDifficulty);
}

export function isMakaoGameState(value: unknown): value is MakaoGameState {
  if (!isRecord(value)) return false;
  if (value.version !== 2) return false;
  if (value.gameId !== "makao") return false;
  if (
    !Number.isInteger(value.playerCount) ||
    Number(value.playerCount) < MAKAO_MIN_PLAYERS ||
    Number(value.playerCount) > MAKAO_MAX_PLAYERS
  ) {
    return false;
  }
  const playerCount = Number(value.playerCount);
  const names = value.playerNames;
  if (
    !Array.isArray(names) ||
    names.length !== playerCount ||
    !names.every((name) => typeof name === "string" && name.trim().length > 0)
  ) {
    return false;
  }
  if (
    !Array.isArray(value.playerTypes) ||
    value.playerTypes.length !== playerCount ||
    !value.playerTypes.every(isPlayerType) ||
    value.playerTypes.filter((type) => type === "human").length !== 1
  ) {
    return false;
  }
  if (value.phase !== "playing" && value.phase !== "gameOver") return false;
  if (
    !Array.isArray(value.hands) ||
    value.hands.length !== playerCount ||
    !value.hands.every(isCardArray)
  ) {
    return false;
  }
  if (!isCardArray(value.drawPile)) return false;
  if (!isCardArray(value.discard) || value.discard.length === 0) return false;
  if (!MAKAO_RANKS.includes(value.topRank as Rank)) return false;
  if (!SUITS.includes(value.topSuit as Suit)) return false;
  if (value.activeSuit !== null && !SUITS.includes(value.activeSuit as Suit)) {
    return false;
  }
  if (value.requestedRank !== null && !MAKAO_RANKS.includes(value.requestedRank as Rank)) {
    return false;
  }
  if (
    typeof value.drawPenalty !== "number" ||
    !Number.isInteger(value.drawPenalty) ||
    value.drawPenalty < 0
  ) {
    return false;
  }
  if (typeof value.skipTurn !== "boolean") return false;
  if (!isPlayer(value.turn, playerCount)) return false;
  if (
    !Array.isArray(value.makaoDeclared) ||
    value.makaoDeclared.length !== playerCount ||
    !value.makaoDeclared.every((declared) => typeof declared === "boolean")
  ) {
    return false;
  }
  if (value.winner !== null && !isPlayer(value.winner, playerCount)) {
    return false;
  }
  if (
    !Array.isArray(value.difficulty) ||
    value.difficulty.length !== playerCount ||
    !value.difficulty.every(isDifficulty)
  ) {
    return false;
  }
  if (!Array.isArray(value.log) || !value.log.every(isEvent)) return false;
  if (typeof value.eventId !== "number" || !Number.isFinite(value.eventId)) {
    return false;
  }
  return true;
}

export function loadMakaoGame(
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
  playerCount: number = 3,
  opponentTypes: ("ai" | "remote")[] = [],
  opponentLevels: AIDifficulty[] = [],
): MakaoGameState {
  try {
    const raw = localStorage.getItem(MAKAO_GAME_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isMakaoGameState(saved)) return saved;
    }
  } catch {
    /* Uszkodzony zapis Makao nie może blokować nowej partii. */
  }
  return createMakaoGame(
    Math.random,
    playerName,
    difficulty,
    playerCount,
    opponentTypes,
    opponentLevels,
  );
}

export function saveMakaoGame(state: MakaoGameState): boolean {
  try {
    localStorage.setItem(MAKAO_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedMakaoGame(): void {
  try {
    localStorage.removeItem(MAKAO_GAME_KEY);
    localStorage.removeItem(MAKAO_LEGACY_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
