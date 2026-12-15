/**
 * Zapis gry „Wojna" — osobny klucz `wojna.table.v1`, nigdy nie dotyka zapisów
 * Tysiąca, Pana ani Kierków.
 */
import {
  NAMES,
  SUITS,
  type Card,
  type Rank,
  type Suit,
} from "../game";
import {
  buildWojnaDeck,
  createWojnaGame,
  WOJNA_MAX_BATTLES,
  WOJNA_MAX_PLAYERS,
  WOJNA_MIN_PLAYERS,
  WOJNA_RANK_ORDER,
  WOJNA_VARIANTS,
  type WojnaBattle,
  type WojnaBattleEntry,
  type WojnaEvent,
  type WojnaGameState,
  type WojnaVariant,
} from "./wojna";

export const WOJNA_GAME_KEY = "wojna.table.v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isCard(value: unknown): value is Card {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    SUITS.includes(value.suit as Suit) &&
    WOJNA_RANK_ORDER.includes(value.rank as Rank)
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

function isEvent(value: unknown): value is WojnaEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    ["info", "battle", "war", "end"].includes(value.kind as string)
  );
}

function isBattleEntry(value: unknown, playerCount: number): value is WojnaBattleEntry {
  return (
    isRecord(value) &&
    isPlayer(value.player, playerCount) &&
    (value.card === null || isCard(value.card)) &&
    Number.isInteger(value.faceDown) &&
    Number(value.faceDown) >= 0 &&
    typeof value.inWar === "boolean" &&
    typeof value.winner === "boolean" &&
    typeof value.out === "boolean"
  );
}

function isBattle(value: unknown, playerCount: number): value is WojnaBattle {
  return (
    isRecord(value) &&
    Number.isInteger(value.number) &&
    Number(value.number) >= 1 &&
    Number(value.number) <= WOJNA_MAX_BATTLES &&
    typeof value.war === "boolean" &&
    Array.isArray(value.entries) &&
    value.entries.every((entry) => isBattleEntry(entry, playerCount)) &&
    Number.isInteger(value.potCount) &&
    Number(value.potCount) >= 0
  );
}

export function isWojnaGameState(value: unknown): value is WojnaGameState {
  if (!isRecord(value)) return false;
  if (value.version !== 1) return false;
  if (typeof value.gameId !== "string") return false;
  if (!WOJNA_VARIANTS.includes(value.variant as WojnaVariant)) return false;
  const variant = value.variant as WojnaVariant;
  if (
    !Number.isInteger(value.playerCount) ||
    Number(value.playerCount) < WOJNA_MIN_PLAYERS ||
    Number(value.playerCount) > WOJNA_MAX_PLAYERS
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
  if (value.phase !== "playing" && value.phase !== "gameOver") return false;
  if (
    !Array.isArray(value.hands) ||
    value.hands.length !== playerCount ||
    !value.hands.every(isCardArray)
  )
    return false;
  // Talia jest stała dla wariantu: suma kart w stosach zawsze = 24 albo 52.
  const totalCards = value.hands.reduce(
    (sum: number, hand: Card[]) => sum + hand.length,
    0,
  );
  if (totalCards !== buildWojnaDeck(variant).length) return false;
  if (
    !Number.isInteger(value.battlesDone) ||
    Number(value.battlesDone) < 0 ||
    Number(value.battlesDone) > WOJNA_MAX_BATTLES
  )
    return false;
  if (value.winner !== null && !isPlayer(value.winner, playerCount))
    return false;
  if (
    !Array.isArray(value.tied) ||
    !value.tied.every((player) => isPlayer(player, playerCount))
  )
    return false;
  if (
    value.endReason !== null &&
    !["cards", "limit", "tie"].includes(value.endReason as string)
  )
    return false;
  if (value.phase === "playing" && value.endReason !== null) return false;
  if (value.phase === "gameOver" && value.endReason === null) return false;
  if (value.battle !== null && !isBattle(value.battle, playerCount))
    return false;
  if (!Array.isArray(value.log) || !value.log.every(isEvent)) return false;
  if (
    typeof value.eventId !== "number" ||
    !Number.isFinite(value.eventId)
  )
    return false;
  return true;
}

export function loadWojnaGame(
  playerName: string = NAMES[0],
  playerCount: number = WOJNA_MIN_PLAYERS,
  variant: WojnaVariant = "standard",
): WojnaGameState {
  try {
    const raw = localStorage.getItem(WOJNA_GAME_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isWojnaGameState(saved)) return saved;
    }
  } catch {
    /* Uszkodzony zapis Wojny nie może blokować nowej partii. */
  }
  return createWojnaGame(Math.random, playerName, playerCount, variant);
}

export function saveWojnaGame(state: WojnaGameState): boolean {
  try {
    localStorage.setItem(WOJNA_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedWojnaGame(): void {
  try {
    localStorage.removeItem(WOJNA_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
