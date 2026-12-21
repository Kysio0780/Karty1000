/**
 * Zapis gry „Chińczyk" — osobny klucz `chinczyk.table.v1`, nigdy nie dotyka
 * zapisów innych gier (SPEC 31). Uszkodzony lub nieznany wpis jest usuwany
 * przy wczytaniu, żeby nowa partia startowała czysto.
 */
import { NAMES, type Difficulty } from "../game";
import {
  isValidHumanSeats,
  normalizeHumanSeats,
} from "../games/humanSeats";
import {
  chinczykColorForSeat,
  chinczykIsSafeTrackIndex,
  chinczykTrackIndex,
  createChinczykGame,
  isChinczykAiLevel,
  normalizeChinczykEndMode,
  normalizeChinczykPlayerCount,
  CHINCZYK_META_POS,
  CHINCZYK_PAWNS,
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

export const CHINCZYK_GAME_KEY = "chinczyk.table.v1";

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
  "block",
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
  if (!isIntInRange(value.from, -1, CHINCZYK_META_POS)) return false;
  if (!isIntInRange(value.to, 0, CHINCZYK_META_POS)) return false;
  return (
    Array.isArray(value.captured) &&
    value.captured.every((entry) =>
      isIntInRange(entry, 0, CHINCZYK_PAWNS - 1),
    )
  );
}

/**
 * Walidacja zapisu Chińczyka (chinczyk.table.v1). Poza zakresami sprawdza
 * spójność kolorów ze `playerCount` i to, żeby pionki różnych kolorów nie
 * stały na tym samym polu toru (dozwolone tylko na polach startowych).
 */
export function isChinczykGameState(value: unknown): value is ChinczykGameState {
  if (!isRecord(value)) return false;
  if (value.version !== "chinczyk.table.v1") return false;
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
    for (let pawnIndex = 0; pawnIndex < CHINCZYK_PAWNS; pawnIndex += 1) {
      const pawn: unknown = seat.pawns[pawnIndex];
      if (!isRecord(pawn)) return false;
      if (pawn.index !== pawnIndex) return false;
      if (!isIntInRange(pawn.pos, -1, CHINCZYK_META_POS)) return false;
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
  // Pionki różnych kolorów nie mogą stać na tym samym polu toru — poza
  // polami startowymi (tam kolory współistnieją bez bicia).
  const trackColors = new Map<number, Set<ChinczykColor>>();
  for (const seat of value.seats as ChinczykSeatState[]) {
    for (const pawn of seat.pawns) {
      if (pawn.pos < 0 || pawn.pos > 50) continue;
      const index = chinczykTrackIndex(seat.color, pawn.pos);
      const colors = trackColors.get(index) ?? new Set<ChinczykColor>();
      colors.add(seat.color);
      trackColors.set(index, colors);
    }
  }
  for (const [index, colors] of trackColors) {
    if (colors.size > 1 && !chinczykIsSafeTrackIndex(index)) return false;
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
        pos: isIntInRange(entry.pawns[pawnIndex]?.pos, -1, CHINCZYK_META_POS)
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
      return !entry.pawns.every((pawn) => pawn.pos === CHINCZYK_META_POS);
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

export function clearSavedChinczykGame(): void {
  try {
    localStorage.removeItem(CHINCZYK_GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
