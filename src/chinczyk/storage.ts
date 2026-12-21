/**
 * Zapis gry „Chińczyk" — osobny klucz `chinczyk.table.v2` (SPEC 32),
 * nigdy nie dotyka zapisów innych gier. Stary klucz `chinczyk.table.v1`
 * jest cicho usuwany przy wczytaniu i czyszczeniu (bez migracji — stare
 * pozycje51..56 mają inne znaczenie). Uszkodzony lub nieznany wpis v2
 * jest usuwany, żeby nowa partia startowała czysto.
 */
import { NAMES, type Difficulty } from "../game";
import {
  isValidHumanSeats,
  normalizeHumanSeats,
} from "../games/humanSeats";
import {
  chinczykColorForSeat,
  chinczykTrackIndex,
  createChinczykGame,
  isChinczykAiLevel,
  normalizeChinczykEndMode,
  normalizeChinczykPlayerCount,
  CHINCZYK_HOME_LAST,
  CHINCZYK_HOME_FROM,
  CHINCZYK_PAWNS,
  CHINCZYK_TRACK_LAST,
  type ChinczykColor,
  type ChinczykEndMode,
  type ChinczykEvent,
  type ChinczykEventKind,
  type ChinczykGameState,
  type ChinczykMoveRecord,
  type ChinczykPhase,
  type ChinczykSeatState,
  type ChinczykWinReason,
} from "./chinczyk";

export const CHINCZYK_GAME_KEY = "chinczyk.table.v2";
/** Stary klucz (SPEC 31) — usuwany bez migracji. */
export const CHINCZYK_LEGACY_KEYS = ["chinczyk.table.v1"];

const PHASES: ChinczykPhase[] = ["playing", "gameOver"];
const WIN_REASONS: ChinczykWinReason[] = [
  "home",
  "draw",
  "resigned",
  "abandoned",
];
const END_MODES: ChinczykEndMode[] = ["first", "full"];
const EVENT_KINDS: ChinczykEventKind[] = [
  "info",
  "roll",
  "move",
  "capture",
  "home",
  "pass",
  "win",
  "draw",
  "resign",
];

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

function isEvent(value: unknown): value is ChinczykEvent {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isFinite(value.id) &&
    typeof value.text === "string" &&
    EVENT_KINDS.includes(value.kind as ChinczykEventKind)
  );
}

function isMoveRecord(
  value: unknown,
  playerCount: number,
): value is ChinczykMoveRecord {
  if (!isRecord(value)) return false;
  if (!isIntInRange(value.seat, 0, playerCount - 1)) return false;
  if (!isIntInRange(value.pawn, 0, CHINCZYK_PAWNS - 1)) return false;
  // Historia może zawierać pozycje z bieżącej wersji (luźniejszy zakres).
  if (!isIntInRange(value.from, -1, CHINCZYK_HOME_LAST)) return false;
  if (!isIntInRange(value.to, 0, CHINCZYK_HOME_LAST)) return false;
  return (
    Array.isArray(value.captured) &&
    value.captured.length <= CHINCZYK_PAWNS &&
    value.captured.every((entry) =>
      isIntInRange(entry, 0, CHINCZYK_PAWNS - 1),
    )
  );
}

/**
 * Walidacja zapisu Chińczyka (chinczyk.table.v2). Poza zakresami sprawdza
 * niezmiennik „1 pionek na polu": żaden indeks toru (także pola startowe
 * i bramki) ani slot domu nie może mieć dwóch pionków. Stary zapis v1
 * (inna wersja, pozycje 55/56) jest odrzucany.
 */
export function isChinczykGameState(value: unknown): value is ChinczykGameState {
  if (!isRecord(value)) return false;
  if (value.version !== "chinczyk.table.v2") return false;
  if (value.gameId !== "chinczyk") return false;
  if (value.playerCount !== 2 && value.playerCount !== 3 && value.playerCount !== 4) {
    return false;
  }
  const playerCount = value.playerCount as 2 | 3 | 4;
  if (!PHASES.includes(value.phase as ChinczykPhase)) return false;
  if (!END_MODES.includes(value.endMode as ChinczykEndMode)) return false;
  if (typeof value.progressInRound !== "boolean") return false;
  if (!Array.isArray(value.seats) || value.seats.length !== playerCount) {
    return false;
  }
  const seenPlaces = new Set<number>();
  /** Zajęte pola: indeks toru (także start/bramka) albo slot domu koloru. */
  const occupiedTrack = new Set<number>();
  const occupiedHome = new Set<string>();
  for (let index = 0; index < value.seats.length; index += 1) {
    const seat: unknown = value.seats[index];
    if (!isRecord(seat)) return false;
    if (seat.seat !== index) return false;
    if (seat.color !== chinczykColorForSeat(playerCount, index)) return false;
    if (typeof seat.name !== "string" || seat.name.trim().length === 0) {
      return false;
    }
    if (typeof seat.active !== "boolean") return false;
    if (seat.place !== null) {
      if (!isIntInRange(seat.place, 1, playerCount)) return false;
      if (seenPlaces.has(seat.place)) return false;
      seenPlaces.add(seat.place);
    }
    if (!Array.isArray(seat.pawns) || seat.pawns.length !== CHINCZYK_PAWNS) {
      return false;
    }
    const color = seat.color as ChinczykColor;
    for (let pawnIndex = 0; pawnIndex < CHINCZYK_PAWNS; pawnIndex += 1) {
      const pawn: unknown = seat.pawns[pawnIndex];
      if (!isRecord(pawn)) return false;
      if (pawn.index !== pawnIndex) return false;
      if (!isIntInRange(pawn.pos, -1, CHINCZYK_HOME_LAST)) return false;
      const pos = pawn.pos as number;
      if (pos === -1) continue;
      if (seat.active === false) continue; // nieaktywne miejsce: wszystkie -1 (niżej)
      if (pos <= CHINCZYK_TRACK_LAST) {
        const trackIndex = chinczykTrackIndex(color, pos);
        if (occupiedTrack.has(trackIndex)) return false;
        occupiedTrack.add(trackIndex);
      } else {
        const slotKey = `${color}:${pos - CHINCZYK_HOME_FROM}`;
        if (occupiedHome.has(slotKey)) return false;
        occupiedHome.add(slotKey);
      }
    }
    // Nieaktywne miejsce: wszystkie pionki w bazie (-1).
    if (seat.active === false) {
      for (const pawn of seat.pawns as Array<{ pos: unknown }>) {
        if (pawn.pos !== -1) return false;
      }
    }
  }
  if (!isIntInRange(value.turn, 0, playerCount - 1)) return false;
  if (value.phase === "playing") {
    const turnSeat = value.seats[value.turn] as Record<string, unknown>;
    if (turnSeat.active !== true) return false;
  }
  if (value.dice !== null && !isIntInRange(value.dice, 1, 6)) return false;
  if (typeof value.awaitingExtraRoll !== "boolean") return false;
  if (!isIntInRange(value.consecutiveSixes, 0, 3)) return false;
  if (!isIntInRange(value.baseRollsUsed, 0, 3)) return false;
  if (!isValidHumanSeats(value.humanSeats, playerCount)) return false;
  if (
    !Array.isArray(value.aiLevels) ||
    value.aiLevels.length > 3 ||
    !value.aiLevels.every(isChinczykAiLevel)
  ) {
    return false;
  }
  if (!isIntInRange(value.turnsWithoutProgress, 0, 300)) return false;
  if (value.winner !== null && !isIntInRange(value.winner, 0, playerCount - 1)) {
    return false;
  }
  const winReason = value.winReason;
  if (winReason !== null && !WIN_REASONS.includes(winReason as ChinczykWinReason)) {
    return false;
  }
  if (value.phase === "playing") {
    if (value.winner !== null || winReason !== null) return false;
  } else {
    if (winReason === null) return false;
    if (winReason === "draw") {
      if (value.winner !== null) return false;
    } else if (value.winner === null) {
      return false;
    }
  }
  if (value.lastMove !== null && !isMoveRecord(value.lastMove, playerCount)) {
    return false;
  }
  if (
    !Array.isArray(value.moveHistory) ||
    value.moveHistory.length > 5000 ||
    !value.moveHistory.every((entry) => isMoveRecord(entry, playerCount))
  ) {
    return false;
  }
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
  if (!isIntInRange(value.gameNumber, 1, 1_000_000)) return false;
  if (typeof value.updatedAt !== "number" || !Number.isFinite(value.updatedAt)) {
    return false;
  }
  return true;
}

/** Uzupełnia brakujące/usizekodzone pola zapisu bez zmiany zasad. */
export function normalizeChinczykState(
  saved: ChinczykGameState,
): ChinczykGameState {
  const playerCount = normalizeChinczykPlayerCount(saved.playerCount);
  const state: ChinczykGameState = {
    ...saved,
    version: "chinczyk.table.v2",
    playerCount,
    endMode: normalizeChinczykEndMode(saved.endMode),
    seats: saved.seats.slice(0, playerCount).map((entry, index) => ({
      ...entry,
      seat: index,
      color: chinczykColorForSeat(playerCount, index),
      place:
        typeof entry.place === "number" &&
        Number.isInteger(entry.place) &&
        entry.place >= 1 &&
        entry.place <= playerCount
          ? entry.place
          : null,
      pawns: [0, 1, 2, 3].map((pawnIndex) => ({
        index: pawnIndex,
        pos: isIntInRange(entry.pawns[pawnIndex]?.pos, -1, CHINCZYK_HOME_LAST)
          ? entry.pawns[pawnIndex].pos
          : -1,
      })) as ChinczykSeatState["pawns"],
    })),
    dice:
      saved.dice !== null && isIntInRange(saved.dice, 1, 6) ? saved.dice : null,
    awaitingExtraRoll: saved.awaitingExtraRoll === true,
    consecutiveSixes: isIntInRange(saved.consecutiveSixes, 0, 3)
      ? saved.consecutiveSixes
      : 0,
    baseRollsUsed: isIntInRange(saved.baseRollsUsed, 0, 3)
      ? saved.baseRollsUsed
      : 0,
    humanSeats: normalizeHumanSeats(saved.humanSeats, playerCount),
    aiLevels:
      Array.isArray(saved.aiLevels) && saved.aiLevels.length > 0
        ? saved.aiLevels.filter(isChinczykAiLevel)
        : ["medium"],
    turnsWithoutProgress: isIntInRange(saved.turnsWithoutProgress, 0, 300)
      ? saved.turnsWithoutProgress
      : 0,
    progressInRound: saved.progressInRound === true,
    lastMove: saved.lastMove ? { ...saved.lastMove } : null,
    moveHistory: saved.moveHistory.map((entry) => ({ ...entry })),
    log: saved.log.map((entry) => ({ ...entry })),
    gameNumber: isIntInRange(saved.gameNumber, 1, 1_000_000)
      ? saved.gameNumber
      : 1,
  };
  if (state.aiLevels.length === 0) state.aiLevels = ["medium"];
  // Nieaktywne miejsce nie trzyma pionków na planszy.
  for (const entry of state.seats) {
    if (entry.active) continue;
    for (const pawn of entry.pawns) pawn.pos = -1;
  }
  // Tura na miejscu nieaktywnym/ukończonym → następne grywalne miejsce.
  if (state.phase === "playing") {
    const runnable = (index: number): boolean => {
      const entry = state.seats[index];
      if (!entry || !entry.active) return false;
      return !entry.pawns.every(
        (pawn) =>
          pawn.pos >= CHINCZYK_HOME_FROM && pawn.pos <= CHINCZYK_HOME_LAST,
      );
    };
    if (!runnable(state.turn)) {
      for (let step = 1; step <= playerCount; step += 1) {
        const next = (state.turn + step) % playerCount;
        if (runnable(next)) {
          state.turn = next;
          break;
        }
      }
    }
  }
  return state;
}

/** Zapisana partia Chińczyka albo null (brak / uszkodzony zapis). */
export function loadSavedChinczykGame(): ChinczykGameState | null {
  try {
    // Cichy reset starej partii v1 (SPEC 32): stare pozycje mają inne
    // znaczenie, więc klucz znika bez komunikatu.
    for (const legacy of CHINCZYK_LEGACY_KEYS) {
      localStorage.removeItem(legacy);
    }
    const raw = localStorage.getItem(CHINCZYK_GAME_KEY);
    if (raw) {
      const saved: unknown = JSON.parse(raw);
      if (isChinczykGameState(saved)) {
        return normalizeChinczykState(saved);
      }
      // Nieznana/uszkodzona wersja zapisu — czyścimy wpis.
      localStorage.removeItem(CHINCZYK_GAME_KEY);
    }
  } catch {
    /* Uszkodzony zapis nie może blokować nowej partii. */
  }
  return null;
}

export function loadChinczykGame(
  playerName: string = NAMES[0],
  difficulty: Difficulty = "medium",
): ChinczykGameState {
  return (
    loadSavedChinczykGame() ??
    createChinczykGame(Math.random, playerName, difficulty)
  );
}

export function saveChinczykGame(state: ChinczykGameState): boolean {
  try {
    localStorage.setItem(CHINCZYK_GAME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Czyści zapis v2 i usuwa stary klucz v1. */
export function clearSavedChinczykGame(): void {
  try {
    localStorage.removeItem(CHINCZYK_GAME_KEY);
    for (const legacy of CHINCZYK_LEGACY_KEYS) {
      localStorage.removeItem(legacy);
    }
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
