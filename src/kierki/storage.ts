/**
 * Zapis gry „Kierki" — osobny klucz `kierki.table.v1`, nigdy nie dotyka
 * zapisów Tysiąca ani Pana.
 */
import {
  NAMES,
  SUITS,
  type Card,
  type Difficulty,
  type Suit,
} from "../game";
import {
  createKierkiGame,
  isKierkiRank,
  KIERKI_HAND_SIZE,
  type KierkiEvent,
  type KierkiGameState,
  type KierkiRoundResult,
} from "./kierki";

export const KIERKI_GAME_KEY = "kierki.table.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCard(value: unknown): value is Card {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    SUITS.includes(value.suit as Suit) &&
    isKierkiRank(value.rank)
  );
}

function isCardArray(value: unknown): value is Card[] {
  return Array.isArray(value) && value.every(isCard);
}

function isPlayer(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) < 4;
}

function isPlayArray(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (play) =>
        isRecord(play) && isPlayer(play.player) && isCard(play.card),
    )
  );
}

function isEvent(value: unknown): value is KierkiEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    ["info", "pass", "play", "trick", "round"].includes(value.kind as string) &&
    typeof value.round === "number" &&
    Number.isFinite(value.round)
  );
}

function isRoundResult(value: unknown): value is KierkiRoundResult {
  return (
    isRecord(value) &&
    Array.isArray(value.points) &&
    value.points.length === 4 &&
    value.points.every((n) => typeof n === "number" && Number.isFinite(n)) &&
    Array.isArray(value.raw) &&
    value.raw.length === 4 &&
    value.raw.every((n) => typeof n === "number" && Number.isFinite(n)) &&
    (value.shot === null || isPlayer(value.shot)) &&
    Array.isArray(value.scores) &&
    value.scores.length === 4 &&
    value.scores.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

export function isKierkiGameState(value: unknown): value is KierkiGameState {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  if (typeof value.gameId !== "string") return false;
  if (value.playerCount !== 4) return false;
  const playerNames = value.playerNames;
  if (
    !Array.isArray(playerNames) ||
    playerNames.length !== 4 ||
    !playerNames.every(
      (name) => typeof name === "string" && name.trim().length > 0,
    )
  ) {
    return false;
  }
  if (
    !["passing", "playing", "roundEnd", "gameOver"].includes(
      value.phase as string,
    )
  ) {
    return false;
  }
  if (
    !Array.isArray(value.hands) ||
    value.hands.length !== 4 ||
    !value.hands.every(
      (hand) => isCardArray(hand) && hand.length <= KIERKI_HAND_SIZE,
    )
  ) {
    return false;
  }
  if (!isPlayArray(value.trick)) return false;
  if (!Array.isArray(value.trick) || value.trick.length > 4) return false;
  if (!isPlayer(value.turn)) return false;
  if (typeof value.heartsBroken !== "boolean") return false;
  if (!Number.isInteger(value.round) || Number(value.round) < 1) return false;
  if (
    !["left", "right", "across", "none"].includes(
      value.passDirection as string,
    )
  ) {
    return false;
  }
  if (
    !Array.isArray(value.passed) ||
    value.passed.length !== 4 ||
    !value.passed.every((flag) => typeof flag === "boolean")
  ) {
    return false;
  }
  if (
    !Array.isArray(value.pendingPass) ||
    value.pendingPass.length !== 4 ||
    !value.pendingPass.every(isCardArray)
  ) {
    return false;
  }
  if (!isPlayer(value.starter)) return false;
  if (
    !Array.isArray(value.scores) ||
    value.scores.length !== 4 ||
    !value.scores.every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    return false;
  }
  if (
    !Array.isArray(value.roundPoints) ||
    value.roundPoints.length !== 4 ||
    !value.roundPoints.every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    return false;
  }
  if (!isPlayArray(value.lastTrick)) return false;
  if (
    value.lastTrickWinner !== null &&
    !isPlayer(value.lastTrickWinner)
  ) {
    return false;
  }
  if (
    typeof value.lastTrickPoints !== "number" ||
    !Number.isFinite(value.lastTrickPoints)
  ) {
    return false;
  }
  if (
    !Number.isInteger(value.tricksPlayed) ||
    Number(value.tricksPlayed) < 0 ||
    Number(value.tricksPlayed) > KIERKI_HAND_SIZE
  ) {
    return false;
  }
  if (!Array.isArray(value.log) || !value.log.every(isEvent)) return false;
  if (
    typeof value.eventId !== "number" ||
    !Number.isFinite(value.eventId)
  ) {
    return false;
  }
  if (value.result !== null && !isRoundResult(value.result)) return false;
  if (value.winner !== null && !isPlayer(value.winner)) return false;
  if (
    !Array.isArray(value.tied) ||
    !value.tied.every((player) => isPlayer(player))
  ) {
    return false;
  }
  return true;
}

export function loadKierkiGame(
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
): KierkiGameState {
  try {
    const raw = localStorage.getItem(KIERKI_GAME_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isKierkiGameState(saved)) return saved;
    }
  } catch {
    /* Uszkodzony zapis Kierków nie może blokować nowej partii. */
  }
  return createKierkiGame(Math.random, playerName, difficulty);
}

export function saveKierkiGame(state: KierkiGameState): boolean {
  try {
    localStorage.setItem(KIERKI_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedKierkiGame(): void {
  try {
    localStorage.removeItem(KIERKI_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
