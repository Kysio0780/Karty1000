/**
 * Zapis gry „Pan" — osobny klucz `pan.table.v1`, nigdy nie dotyka zapisu Tysiąca.
 */
import {
  NAMES,
  RANKS,
  SUITS,
  type Card,
  type Difficulty,
  type Rank,
  type Suit,
} from "../game";
import {
  createPanGame,
  PAN_LETTERS,
  PAN_MAX_MOVES_PER_ROUND,
  PAN_MIN_PLAYERS,
  PAN_MAX_PLAYERS,
  type PanEvent,
  type PanGameState,
  type PanRoundResult,
} from "./pan";

export const PAN_GAME_KEY = "pan.table.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCard(value: unknown): value is Card {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    SUITS.includes(value.suit as Suit) &&
    RANKS.includes(value.rank as Rank)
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

function isEvent(value: unknown): value is PanEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    ["info", "play", "take", "letter"].includes(value.kind as string) &&
    typeof value.round === "number" &&
    Number.isFinite(value.round)
  );
}

function isRoundResult(value: unknown, playerCount: number): value is PanRoundResult {
  return (
    isRecord(value) &&
    (value.letter === null || isPlayer(value.letter, playerCount)) &&
    typeof value.letterIndex === "number" &&
    Number.isInteger(value.letterIndex) &&
    value.letterIndex >= -1 &&
    value.letterIndex < PAN_LETTERS.length
  );
}

export function isPanGameState(value: unknown): value is PanGameState {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  if (typeof value.gameId !== "string") return false;
  if (
    !Number.isInteger(value.playerCount) ||
    Number(value.playerCount) < PAN_MIN_PLAYERS ||
    Number(value.playerCount) > PAN_MAX_PLAYERS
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
  if (
    !["playing", "roundEnd", "gameOver"].includes(value.phase as string)
  )
    return false;
  if (
    !Array.isArray(value.hands) ||
    value.hands.length !== playerCount ||
    !value.hands.every(isCardArray)
  )
    return false;
  if (!isCardArray(value.stack) || value.stack.length === 0) return false;
  if (!isPlayer(value.turn, playerCount)) return false;
  if (!isPlayer(value.starter, playerCount)) return false;
  if (
    !Number.isInteger(value.round) ||
    Number(value.round) < 1
  )
    return false;
  // roundMoves: pole dodane z limitem 300 ruchów. Stare zapisy bez tego pola
  // zostają ważne (loadPanGame ustawia wtedy 0); błędna wartość odrzuca zapis.
  if (
    value.roundMoves !== undefined &&
    (!Number.isInteger(value.roundMoves) ||
      Number(value.roundMoves) < 0 ||
      Number(value.roundMoves) > PAN_MAX_MOVES_PER_ROUND)
  )
    return false;
  if (
    !Array.isArray(value.letters) ||
    value.letters.length !== playerCount ||
    !value.letters.every(
      (letters) =>
        Number.isInteger(letters) &&
        Number(letters) >= 0 &&
        Number(letters) <= PAN_LETTERS.length,
    )
  )
    return false;
  if (!Array.isArray(value.log) || !value.log.every(isEvent)) return false;
  if (
    typeof value.eventId !== "number" ||
    !Number.isFinite(value.eventId)
  )
    return false;
  if (
    value.result !== null &&
    !isRoundResult(value.result, playerCount)
  )
    return false;
  if (value.winner !== null && !isPlayer(value.winner, playerCount))
    return false;
  return true;
}

export function loadPanGame(
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
): PanGameState {
  try {
    const raw = localStorage.getItem(PAN_GAME_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isPanGameState(saved)) {
        // Migracja starych zapisów sprzed pola roundMoves (brak = 0 ruchów).
        if (typeof (saved as { roundMoves?: unknown }).roundMoves !== "number") {
          saved.roundMoves = 0;
        }
        return saved;
      }
    }
  } catch {
    /* Uszkodzony zapis Pana nie może blokować nowej partii. */
  }
  return createPanGame(Math.random, playerName, difficulty);
}

export function savePanGame(state: PanGameState): boolean {
  try {
    localStorage.setItem(PAN_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedPanGame(): void {
  try {
    localStorage.removeItem(PAN_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
