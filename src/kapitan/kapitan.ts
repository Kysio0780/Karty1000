/**
 * Silnik gry „Kapitan" (Ship, Captain & Crew) — 5 kości, 2–4 graczy.
 *
 * Zasady (SPEC kapitan-gra-kosci-spec.md §2–§3, decyzje Lead):
 * - Każdy gracz ma maks. 3 rzuty na turę. W jednym rzucie kwalifikują się
 *   kolejno: Kapitan (6), Statek (5), Załoga (4) — zawsze w tej kolejności;
 *   jeśli w rzucie wypadnie 6, 5 i 4 naraz, gracz odkłada wszystkie trzy.
 * - Po zdobyciu 6-5-4 pozostałe 2 kości to Ładunek (suma 2–12 pkt). Gracz
 *   może zatwierdzić wynik albo — jeśli ma jeszcze rzuty — przerzucić obie
 *   kości Ładunku. Brak kompletu po 3 rzutach = 0 pkt.
 * - Partia ma wybraną liczbę rund 1–10 (domyślnie 5; każdy gracz 1 tura na
 *   rundę); kolejność zawsze zgodnie z ruchem wskazówek zegara:
 *   (seat + 1) % playerCount.
 * - Po ostatniej rundzie wygrywa najwyższa SUMA. Remis na szczycie → dogrywka
 *   (sudden death): dodatkowe rundy tylko dla remisujących graczy, po 1
 *   turze każdego z nich; pierwszą osobą w dogrywce jest następne miejsce
 *   po graczu, który ostatni kończył poprzednią rundę. Dogrywka trwa aż
 *   do wyłonienia jednego zwycięzcy (przy każdej rundzie brani są pod
 *   uwagę tylko gracze wciąż remisujący na najwyższym wyniku).
 * - RNG (rzuty kośćmi) należy wyłącznie do silnika (`random`); w Wi-Fi
 *   reducer wykonuje gospodarz.
 *
 * Stan jest płaski (bez version/timestamp/config/kapitanConfig) — zgodnie
 * z decyzją Lead. Liczba rund partii to pole `totalRounds` (1–10).
 */
import {
  AI_NAMES,
  NAMES,
  type AIDifficulty,
  type Difficulty,
} from "../game";
import {
  normalizeHumanSeats,
  resolveHumanSeatNames,
} from "../games/humanSeats";

export type KapitanPhase = "playing" | "gameOver";
export type KapitanWinReason =
  | "score"
  | "tiebreak"
  | "resigned"
  | "abandoned"
  | "draw";
export type KapitanEventKind =
  | "info"
  | "roll"
  | "qualify"
  | "score"
  | "round"
  | "tiebreak"
  | "win"
  | "draw"
  | "resign";

export interface KapitanEvent {
  id: number;
  text: string;
  kind: KapitanEventKind;
}

export interface KapitanGameState {
  gameId: "kapitan";
  playerCount: 2 | 3 | 4;
  playerNames: string[];
  humanSeats: number[];
  /** Poziomy AI dla miejsc 1..playerCount-1 (indeks = seat - 1). */
  aiLevels: AIDifficulty[];
  phase: KapitanPhase;
  /** Liczba rund partii (1–10, domyślnie 5). */
  totalRounds: number;
  /** Numer bieżącej rundy: 1–totalRounds, powyżej = kolejne rundy dogrywki. */
  round: number;
  /** Miejsce gracza, którego jest tura (0..playerCount-1). */
  turn: number;
  /** Wyniki: scores[seat][runda - 1]; brak wpisu = jeszcze nie zagrano. */
  scores: (number | null)[][];
  /** Zakwalifikowane kości w kolejności: [6] → [6,5] → [6,5,4]. */
  kept: number[];
  /** Ścianki kości, które nie są zakwalifikowane (5 - kept.length). */
  dice: number[];
  /** Pozostałe rzuty w turze: 3..0. */
  rollsLeft: number;
  /** Licznik rzutów całej partii — do animacji kości w UI. */
  rollSeq: number;
  /** Puste = zwykłe rundy; w dogrywce lista remisujących miejsc. */
  suddenDeathSeats: number[];
  /** Miejsca, które poddały partię / odeszły (walkower). */
  outSeats: number[];
  winner: number | null;
  winReason: KapitanWinReason | null;
  events: KapitanEvent[];
  eventId: number;
  gameNumber: number;
}

export type KapitanAction =
  | { type: "ROLL"; seat: number }
  | { type: "REROLL_CARGO"; seat: number }
  | { type: "CONFIRM"; seat: number }
  | { type: "RESIGN"; seat: number }
  | { type: "ABANDON"; seat: number };

/** Domyślna liczba rund partii Kapitana. */
export const KAPITAN_ROUNDS = 5;
export const KAPITAN_MIN_ROUNDS = 1;
export const KAPITAN_MAX_ROUNDS = 10;
export const KAPITAN_DICE = 5;
export const KAPITAN_MAX_ROLLS = 3;
export const KAPITAN_AI_LEVELS: AIDifficulty[] = ["easy", "medium", "hard"];
export const KAPITAN_AI_DELAY = { slow: 1000, normal: 650, fast: 300 } as const;
/** Czas animacji rzutu (webp → wynik → final) zanim karta wyniku się pokaże. */
export const KAPITAN_ROLL_ANIM_MS = 1200;
export const KAPITAN_MODAL_DELAY_MS = 900;
export const KAPITAN_REDUCED_MODAL_DELAY_MS = 250;

/** Wartości kwalifikowane w kolejności: Kapitan, Statek, Załoga. */
export const KAPITAN_QUALIFY_ORDER = [6, 5, 4] as const;

const LOG_LIMIT = 100;

/** Liczba rund partii: całkowita 1–10, w przeciwnym razie domyślne 5. */
export function normalizeKapitanRounds(value: unknown): number {
  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= KAPITAN_MIN_ROUNDS &&
    value <= KAPITAN_MAX_ROUNDS
  ) {
    return value;
  }
  return KAPITAN_ROUNDS;
}

export function normalizeKapitanPlayerCount(value: unknown): 2 | 3 | 4 {
  if (value === 2 || value === 3 || value === 4) return value;
  if (value === "2") return 2;
  if (value === "3") return 3;
  if (value === "4") return 4;
  return 2;
}

export function isKapitanAiLevel(value: unknown): value is AIDifficulty {
  return (
    typeof value === "string" &&
    KAPITAN_AI_LEVELS.includes(value as AIDifficulty)
  );
}

/** Ustawienia (easy…master/random) → poziom AI Kapitana (3 poziomy). */
export function normalizeKapitanDifficulty(
  level: Difficulty | string | undefined | null,
): AIDifficulty {
  if (level === "easy") return "easy";
  if (level === "hard" || level === "master") return "hard";
  return "medium";
}

export function kapitanAILevel(
  state: Pick<KapitanGameState, "aiLevels">,
  seat: number,
): AIDifficulty {
  const index = Math.max(0, seat - 1);
  return normalizeKapitanDifficulty(
    state.aiLevels?.[index] ?? state.aiLevels?.[0] ?? "medium",
  );
}

export function kapitanSeatToMove(
  state: Pick<KapitanGameState, "turn">,
): number {
  return state.turn;
}

/** Suma punktów gracza (wszystkie rundy, w tym dogrywka). */
export function kapitanTotal(
  state: Pick<KapitanGameState, "scores">,
  seat: number,
): number {
  return (state.scores[seat] ?? []).reduce<number>(
    (sum, value) => sum + (typeof value === "number" ? value : 0),
    0,
  );
}

/** Liczba ukończonych rund (najdłuższy wiersz wyników). */
export function kapitanRoundsPlayed(
  state: Pick<KapitanGameState, "scores">,
): number {
  return state.scores.reduce((max, row) => Math.max(max, row.length), 0);
}

/** Czy w bieżącej turze gracz może przerzucić ładunek (ma komplet i rzuty). */
export function kapitanCanRerollCargo(
  state: Pick<KapitanGameState, "phase" | "kept" | "rollsLeft">,
): boolean {
  return (
    state.phase === "playing" &&
    state.kept.length === KAPITAN_QUALIFY_ORDER.length &&
    state.rollsLeft > 0
  );
}

/** Czy w bieżącej turze można zatwierdzić ładunek (komplet 6-5-4). */
export function kapitanCanConfirm(
  state: Pick<KapitanGameState, "phase" | "kept">,
): boolean {
  return (
    state.phase === "playing" &&
    state.kept.length === KAPITAN_QUALIFY_ORDER.length
  );
}

/** Czy gracz może teraz rzucić (początek tury albo niepełny komplet). */
export function kapitanCanRoll(
  state: Pick<KapitanGameState, "phase" | "kept" | "rollsLeft">,
): boolean {
  return (
    state.phase === "playing" &&
    state.rollsLeft > 0 &&
    state.kept.length < KAPITAN_QUALIFY_ORDER.length
  );
}

/** Bieżąca suma ładunku (0, gdy brak kompletu 6-5-4). */
export function kapitanCargoSum(
  state: Pick<KapitanGameState, "kept" | "dice">,
): number {
  if (state.kept.length < KAPITAN_QUALIFY_ORDER.length) return 0;
  return state.dice.reduce((sum, value) => sum + value, 0);
}

function activeSeats(state: Pick<KapitanGameState, "playerCount" | "outSeats">): number[] {
  const out: number[] = [];
  for (let seat = 0; seat < state.playerCount; seat += 1) {
    if (!state.outSeats.includes(seat)) out.push(seat);
  }
  return out;
}

/** Uczestnicy bieżącej rundy: w dogrywce tylko remisujący, inaczej aktywni. */
function roundParticipants(state: KapitanGameState): number[] {
  if (state.suddenDeathSeats.length > 0) {
    return state.suddenDeathSeats.filter(
      (seat) => !state.outSeats.includes(seat),
    );
  }
  return activeSeats(state);
}

function addEvent(
  state: KapitanGameState,
  text: string,
  kind: KapitanEventKind,
): void {
  state.eventId += 1;
  state.events = [...state.events, { id: state.eventId, text, kind }].slice(
    -LOG_LIMIT,
  );
}

function seatName(state: KapitanGameState, seat: number): string {
  return state.playerNames[seat] ?? `Gracz ${seat + 1}`;
}

function resetTurn(state: KapitanGameState, seat: number): void {
  state.turn = seat;
  state.kept = [];
  state.dice = [];
  state.rollsLeft = KAPITAN_MAX_ROLLS;
}

/**
 * Kończy turę gracza: zapisuje wynik do karty, a potem wyznacza następny
 * krok (kolejny gracz, następna runda, dogrywka albo koniec partii).
 */
function finalizeTurn(state: KapitanGameState, score: number): void {
  const seat = state.turn;
  const index = state.round - 1;
  const row = [...(state.scores[seat] ?? [])];
  while (row.length <= index) row.push(null);
  row[index] = score;
  state.scores = state.scores.map((entry, i) => (i === seat ? row : entry));
  if (state.kept.length === KAPITAN_QUALIFY_ORDER.length) {
    addEvent(
      state,
      `${seatName(state, seat)}: Ładunek ${score} pkt.`,
      "score",
    );
  } else {
    addEvent(
      state,
      `${seatName(state, seat)}: brak kompletu 6-5-4 — 0 pkt.`,
      "score",
    );
  }
  advanceAfterTurn(state, seat);
}

function finishGame(
  state: KapitanGameState,
  winner: number | null,
  reason: KapitanWinReason,
  text: string,
): void {
  state.phase = "gameOver";
  state.winner = winner;
  state.winReason = reason;
  state.suddenDeathSeats = [];
  addEvent(state, text, winner === null ? "draw" : "win");
}

/**
 * Wybiera następcę po `lastSeat` zgodnie z ruchem wskazówek zegara; jeśli
 * nikt nie został wśród uczestników — zwraca null.
 */
function nextInRound(
  participants: number[],
  lastSeat: number,
  playerCount: number,
): number | null {
  for (let step = 1; step <= playerCount; step += 1) {
    const candidate = (lastSeat + step) % playerCount;
    if (participants.includes(candidate)) return candidate;
  }
  return null;
}

/** Sprawdza, kto jeszcze w bieżącej rundzie nie ma wpisanego wyniku. */
function pendingInRound(state: KapitanGameState, participants: number[]): number[] {
  const index = state.round - 1;
  return participants.filter((seat) => {
    const value = state.scores[seat]?.[index];
    return value === null || value === undefined;
  });
}

function advanceAfterTurn(state: KapitanGameState, lastSeat: number): void {
  if (state.phase === "gameOver") return;
  const active = activeSeats(state);
  if (active.length === 0) {
    finishGame(state, null, "draw", "Koniec partii — brak graczy. Remis.");
    return;
  }
  if (active.length === 1) {
    const only = active[0];
    finishGame(
      state,
      only,
      "resigned",
      `${seatName(state, only)} zostaje jedynym graczem — wygrywa!`,
    );
    return;
  }
  // Dogrywka: jeśli wśród remisujących został tylko jeden gracz — wygrywa.
  if (state.suddenDeathSeats.length > 0) {
    const remaining = roundParticipants(state);
    if (remaining.length === 1) {
      const only = remaining[0];
      finishGame(
        state,
        only,
        "tiebreak",
        `Koniec partii — wygrywa ${seatName(state, only)} po dogrywce (${kapitanTotal(state, only)} pkt).`,
      );
      return;
    }
  }
  const participants = roundParticipants(state);
  const pending = pendingInRound(state, participants);
  if (pending.length > 0) {
    const next = nextInRound(participants, lastSeat, state.playerCount);
    const target = next !== null && pending.includes(next) ? next : pending[0];
    resetTurn(state, target);
    return;
  }
  // Runda zakończona.
  const totalRounds = normalizeKapitanRounds(state.totalRounds);
  if (state.suddenDeathSeats.length === 0 && state.round < totalRounds) {
    state.round += 1;
    resetTurn(state, participants[0] ?? 0);
    addEvent(
      state,
      `Runda ${state.round}. Zaczyna ${seatName(state, state.turn)}.`,
      "round",
    );
    return;
  }
  evaluateEnd(state, lastSeat);
}

/** Ocena po zakończonej rundzie (ostatniej rundzie partii albo rundzie dogrywki). */
function evaluateEnd(state: KapitanGameState, lastSeat: number): void {
  const totalRounds = normalizeKapitanRounds(state.totalRounds);
  const active = activeSeats(state);
  if (active.length === 0) {
    finishGame(state, null, "draw", "Koniec partii — brak graczy. Remis.");
    return;
  }
  const pool =
    state.suddenDeathSeats.length > 0
      ? state.suddenDeathSeats.filter((seat) => active.includes(seat))
      : active;
  if (pool.length === 0) {
    finishGame(state, null, "draw", "Koniec partii — remis.");
    return;
  }
  const totals = pool.map((seat) => ({ seat, total: kapitanTotal(state, seat) }));
  const best = Math.max(...totals.map((entry) => entry.total));
  const tied = totals
    .filter((entry) => entry.total === best)
    .map((entry) => entry.seat);
  const inSuddenDeath = state.round > totalRounds;
  if (tied.length === 1) {
    const winner = tied[0];
    const total = kapitanTotal(state, winner);
    finishGame(
      state,
      winner,
      inSuddenDeath ? "tiebreak" : "score",
      inSuddenDeath
        ? `Koniec partii — wygrywa ${seatName(state, winner)} po dogrywce (${total} pkt).`
        : `Koniec partii — wygrywa ${seatName(state, winner)} (${total} pkt).`,
    );
    return;
  }
  // Remis na szczycie → kolejna runda dogrywki dla wciąż remisujących.
  state.suddenDeathSeats = tied;
  state.round += 1;
  const first = nextInRound(tied, lastSeat, state.playerCount) ?? tied[0];
  resetTurn(state, first);
  addEvent(
    state,
    `Dogrywka — runda ${state.round - totalRounds}. Grają: ${tied
      .map((seat) => seatName(state, seat))
      .join(", ")}. Zaczyna ${seatName(state, first)}.`,
    "tiebreak",
  );
}

function rollCount(state: KapitanGameState): number {
  return KAPITAN_MAX_ROLLS - state.rollsLeft;
}

/** Wykonuje rzut kośćmi (akcja ROLL albo REROLL_CARGO). */
function performRoll(state: KapitanGameState, random: () => number): void {
  const seat = state.turn;
  const keepBefore = state.kept.length;
  state.rollsLeft -= 1;
  state.rollSeq += 1;
  const diceCount = KAPITAN_DICE - state.kept.length;
  const values: number[] = [];
  for (let i = 0; i < diceCount; i += 1) {
    const raw = Math.floor(random() * 6);
    values.push(1 + Math.min(5, Math.max(0, raw)));
  }
  state.dice = values;
  addEvent(
    state,
    `${seatName(state, seat)}: rzut ${rollCount(state)}/${KAPITAN_MAX_ROLLS} — ${values.join(", ")}.`,
    "roll",
  );
  // Kolejna kwalifikacja: 6 → 5 → 4 (po jednej kości każdej wartości).
  const remaining = [...values];
  while (state.kept.length < KAPITAN_QUALIFY_ORDER.length) {
    const need = KAPITAN_QUALIFY_ORDER[state.kept.length];
    const index = remaining.indexOf(need);
    if (index < 0) break;
    remaining.splice(index, 1);
    state.kept = [...state.kept, need];
  }
  state.dice = remaining;
  if (state.kept.length > keepBefore) {
    const names = ["Kapitan (6)", "Statek (5)", "Załoga (4)"].slice(
      keepBefore,
      state.kept.length,
    );
    addEvent(
      state,
      `${seatName(state, seat)} odkłada: ${names.join(", ")}.`,
      "qualify",
    );
  }
  if (state.kept.length === KAPITAN_QUALIFY_ORDER.length) {
    if (state.rollsLeft === 0) {
      // Komplet zdobyty w ostatnim rzucie — ładunek zatwierdza się sam.
      finalizeTurn(state, kapitanCargoSum(state));
    }
    return;
  }
  if (state.rollsLeft === 0) {
    // Brak kompletu po 3 rzutach = 0 pkt.
    finalizeTurn(state, 0);
  }
}

function removeOutSeat(state: KapitanGameState, seat: number): void {
  state.suddenDeathSeats = state.suddenDeathSeats.filter(
    (entry) => entry !== seat,
  );
}

export function kapitanReducer(
  previous: KapitanGameState,
  action: KapitanAction,
  random: () => number = Math.random,
): KapitanGameState {
  if (!action || typeof action !== "object") return previous;
  if (previous.phase !== "playing") return previous;
  if (!Number.isInteger(action.seat)) return previous;
  if (action.seat < 0 || action.seat >= previous.playerCount) return previous;

  if (action.type === "RESIGN" || action.type === "ABANDON") {
    if (previous.outSeats.includes(action.seat)) return previous;
    const state = structuredClone(previous);
    const seat = action.seat;
    const wasSuddenDeath = previous.suddenDeathSeats.length > 0;
    state.outSeats = [...state.outSeats, seat];
    addEvent(
      state,
      `${seatName(state, seat)} ${action.type === "RESIGN" ? "poddaje partię" : "opuszcza grę"}.`,
      "resign",
    );
    removeOutSeat(state, seat);
    const active = activeSeats(state);
    if (active.length === 0) {
      finishGame(state, null, "draw", "Koniec partii — brak graczy. Remis.");
      return state;
    }
    if (active.length === 1) {
      const only = active[0];
      finishGame(
        state,
        only,
        action.type === "RESIGN" ? "resigned" : "abandoned",
        action.type === "RESIGN"
          ? `${seatName(state, only)} wygrywa walkowerem — przeciwnik poddał partię.`
          : `${seatName(state, only)} wygrywa — przeciwnik opuścił grę.`,
      );
      return state;
    }
    if (state.suddenDeathSeats.length === 1) {
      const only = state.suddenDeathSeats[0];
      finishGame(
        state,
        only,
        "tiebreak",
        `Koniec partii — wygrywa ${seatName(state, only)} po dogrywce (${kapitanTotal(state, only)} pkt).`,
      );
      return state;
    }
    if (wasSuddenDeath && state.suddenDeathSeats.length === 0) {
      // Wszyscy finaliści dogrywki odeszli — wygrywa najlepszy z pozostałych.
      const totals = active.map((entry) => ({
        entry,
        total: kapitanTotal(state, entry),
      }));
      const best = Math.max(...totals.map((item) => item.total));
      const tied = totals.filter((item) => item.total === best);
      if (tied.length === 1) {
        finishGame(
          state,
          tied[0].entry,
          "tiebreak",
          `Koniec partii — wygrywa ${seatName(state, tied[0].entry)} po dogrywce (${best} pkt).`,
        );
      } else {
        finishGame(state, null, "draw", "Koniec partii — remis.");
      }
      return state;
    }
    if (
      state.suddenDeathSeats.length === 0 &&
      state.round <= normalizeKapitanRounds(state.totalRounds)
    ) {
      // Zwykła runda: jeśli właśnie odszedł gracz, którego była tura, przekaż turę.
      if (state.turn === seat) {
        const participants = roundParticipants(state);
        const pending = pendingInRound(state, participants);
        if (pending.length === 0) {
          advanceAfterTurn(state, seat);
        } else {
          const next = nextInRound(participants, seat, state.playerCount);
          resetTurn(
            state,
            next !== null && pending.includes(next) ? next : pending[0],
          );
        }
      }
    } else if (state.turn === seat) {
      const participants = roundParticipants(state);
      const pending = pendingInRound(state, participants);
      if (pending.length === 0) {
        advanceAfterTurn(state, seat);
      } else {
        const next = nextInRound(participants, seat, state.playerCount);
        resetTurn(
          state,
          next !== null && pending.includes(next) ? next : pending[0],
        );
      }
    }
    return state;
  }

  if (action.seat !== previous.turn) return previous;
  if (previous.outSeats.includes(action.seat)) return previous;

  if (action.type === "ROLL") {
    if (!kapitanCanRoll(previous)) return previous;
    const state = structuredClone(previous);
    performRoll(state, random);
    return state;
  }

  if (action.type === "REROLL_CARGO") {
    if (!kapitanCanRerollCargo(previous)) return previous;
    if (previous.dice.length !== KAPITAN_DICE - previous.kept.length) {
      return previous;
    }
    const state = structuredClone(previous);
    // Przerzucamy OBYDWIE kości ładunku (nie kwalifikujemy ich ponownie).
    state.rollsLeft -= 1;
    state.rollSeq += 1;
    const values: number[] = [];
    for (let i = 0; i < 2; i += 1) {
      const raw = Math.floor(random() * 6);
      values.push(1 + Math.min(5, Math.max(0, raw)));
    }
    state.dice = values;
    addEvent(
      state,
      `${seatName(state, state.turn)}: rzut ${rollCount(state)}/${KAPITAN_MAX_ROLLS} — ${values.join(", ")}.`,
      "roll",
    );
    if (state.rollsLeft === 0) {
      finalizeTurn(state, kapitanCargoSum(state));
    }
    return state;
  }

  if (action.type === "CONFIRM") {
    if (!kapitanCanConfirm(previous)) return previous;
    if (previous.dice.length !== KAPITAN_DICE - previous.kept.length) {
      return previous;
    }
    const state = structuredClone(previous);
    finalizeTurn(state, kapitanCargoSum(state));
    return state;
  }

  return previous;
}

function defaultKapitanNames(
  playerName: string,
  count: number,
  random: () => number,
): string[] {
  const human = playerName.trim().slice(0, 24) || NAMES[0];
  const normalize = (name: string) => name.trim().toLocaleLowerCase("pl");
  const pool = AI_NAMES.filter((name) => normalize(name) !== normalize(human));
  const names = [human];
  for (let index = 1; index < count; index += 1) {
    names.push(
      pool.length > 0
        ? pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
        : `AI ${index}`,
    );
  }
  return names;
}

export function createKapitanGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  difficulty: Difficulty = "medium",
  aiLevels?: (Difficulty | undefined)[],
  options: {
    playerCount?: number;
    humanSeats?: number[];
    playerNames?: string[];
    gameNumber?: number;
    totalRounds?: number;
  } = {},
): KapitanGameState {
  const playerCount = normalizeKapitanPlayerCount(options.playerCount);
  const totalRounds = normalizeKapitanRounds(options.totalRounds);
  const fallback = defaultKapitanNames(playerName, playerCount, random);
  const names = resolveHumanSeatNames(
    options.playerNames,
    playerCount,
    fallback,
  );
  const gameNumber =
    Number.isInteger(options.gameNumber) && (options.gameNumber ?? 0) >= 1
      ? (options.gameNumber as number)
      : 1;
  const levels: AIDifficulty[] = Array.from(
    { length: Math.max(0, playerCount - 1) },
    (_, index) =>
      normalizeKapitanDifficulty(
        aiLevels?.[index] ?? aiLevels?.[0] ?? difficulty,
      ),
  );
  const state: KapitanGameState = {
    gameId: "kapitan",
    playerCount,
    playerNames: names,
    humanSeats: normalizeHumanSeats(options.humanSeats, playerCount),
    aiLevels: levels,
    phase: "playing",
    totalRounds,
    round: 1,
    turn: 0,
    scores: Array.from({ length: playerCount }, () => []),
    kept: [],
    dice: [],
    rollsLeft: KAPITAN_MAX_ROLLS,
    rollSeq: 0,
    suddenDeathSeats: [],
    outSeats: [],
    winner: null,
    winReason: null,
    events: [],
    eventId: 0,
    gameNumber,
  };
  addEvent(
    state,
    `${gameNumber > 1 ? `Rewanż nr ${gameNumber}: ` : ""}Kapitan — ${playerCount} graczy, ${totalRounds} rund. Zaczyna ${names[0]}.`,
    "info",
  );
  return state;
}
