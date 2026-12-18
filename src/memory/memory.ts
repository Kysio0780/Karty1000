/**
 * Silnik gry „Memory" (memory.table.v1): 1–4 graczy, talia 24 kart
 * (9, 10, J, Q, K, A × 4 kolory) i 12 par.
 *
 * Parę tworzą dwie karty tej samej rangi i tego samego koloru:
 * czerwone (kiery, karo) albo czarne (piki, trefle).
 * Gracz odkrywa dwie karty: trafiona para zostaje przygaszona i należy do
 * gracza (ten sam gracz odkrywa dalej), chybienie przechodzi w fazę `resolve`
 * (obie karty jawne), a po `RESOLVE` karty się zakrywają i tura przechodzi
 * do następnego miejsca (w solo zawsze do jedynego gracza).
 * Solo liczy pary i próby (każda próba to jedna para odkryć).
 */
import {
  AI_DIFFICULTY_LEVELS,
  AI_NAMES,
  cardLabel,
  NAMES,
  type AIDifficulty,
  type Card,
  type Difficulty,
  type Rank,
  type Suit,
} from "../game";
import {
  normalizeHumanSeats,
  resolveHumanSeatNames,
} from "../games/humanSeats";

export const MEMORY_CARD_COUNT = 24;
export const MEMORY_PAIR_COUNT = 12;
export const MEMORY_MIN_PLAYERS = 1;
export const MEMORY_MAX_PLAYERS = 4;
export const MEMORY_RANKS: Rank[] = ["9", "10", "J", "Q", "K", "A"];
export const MEMORY_SUITS: Suit[] = ["hearts", "diamonds", "clubs", "spades"];
const MEMORY_LOG_LIMIT = 120;

export type MemoryPairColor = "red" | "black";
export type MemoryPhase = "playing" | "resolve" | "gameOver";

export interface MemoryCard extends Card {
  revealed: boolean;
  matched: boolean;
  matchedBy: number | null;
}

export interface MemoryEvent {
  id: number;
  text: string;
  kind: "info" | "pair" | "miss" | "game";
  round: number;
}

export interface MemoryGameState {
  version: 1;
  gameId: string;
  playerCount: number;
  playerNames: string[];
  phase: MemoryPhase;
  /** 24 karty w kolejności pozycji na siatce (indeks 0–23). */
  cards: MemoryCard[];
  /** Pary zebrane przez każdego gracza. */
  pairs: number[];
  /** Próby (odkrycie dwóch kart) wykonane przez każdego gracza. */
  attempts: number[];
  turn: number;
  /** Indeksy kart odkrytych w bieżącej próbie (0–2). */
  currentPicks: number[];
  /** Karty, które były już jawne (publiczna pamięć stołu; używają jej AI). */
  seen: boolean[];
  /** Ostatnia zakończona próba — z niej korzysta najłatwiejsze AI. */
  lastAttempt: number[];
  winner: number | null;
  tied: number[];
  log: MemoryEvent[];
  eventId: number;
  aiLevels?: AIDifficulty[];
  aiDifficulty?: Difficulty;
  /** SPEC 25: miejsca ludzkie (Hot Seat 0..N-1 albo [0] w trybie z AI / solo). */
  humanSeats?: number[];
}

export type MemoryAction =
  | { type: "FLIP"; seat: number; index: number }
  | { type: "RESOLVE" };

export function memoryCardColor(suit: Suit): MemoryPairColor {
  return suit === "hearts" || suit === "diamonds" ? "red" : "black";
}

/** Klucz pary: ranga + kolor (czerwone: kiery/karo, czarne: piki/trefle). */
export function memoryPairKey(card: Card): string {
  return `${card.rank}-${memoryCardColor(card.suit)}`;
}

export function memoryCardsMatch(a: Card, b: Card): boolean {
  return memoryPairKey(a) === memoryPairKey(b);
}

/** Talia Memory: 6 rang × 4 kolory = 24 karty (bez tworzenia talii Tysiąca). */
export function createMemoryDeck(): Card[] {
  return MEMORY_SUITS.flatMap((suit) =>
    MEMORY_RANKS.map((rank) => ({
      id: `${suit}-${rank}`,
      suit,
      rank,
    })),
  );
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createMemoryPlayerNames(
  playerName: string,
  playerCount: number,
  random: () => number,
): string[] {
  const human = playerName.trim().slice(0, 24) || NAMES[0];
  const normalize = (name: string) => name.trim().toLocaleLowerCase("pl");
  const pool = shuffle(
    AI_NAMES.filter((name) => normalize(name) !== normalize(human)),
    random,
  );
  const names = [human];
  for (let i = 1; i < playerCount; i++) {
    names.push(pool[(i - 1) % pool.length] ?? `Gracz ${i + 1}`);
  }
  return names;
}

/** Poziomy AI dla miejsc 1..3 (indeks 0 = miejsce 1); w solo lista jest pusta. */
function resolveMemoryAiLevels(
  difficulty: Difficulty,
  playerCount: number,
  random: () => number,
  configured: (Difficulty | undefined)[] = [],
): AIDifficulty[] {
  const pick = () =>
    AI_DIFFICULTY_LEVELS[
      Math.min(
        AI_DIFFICULTY_LEVELS.length - 1,
        Math.floor(random() * AI_DIFFICULTY_LEVELS.length),
      )
    ];
  return Array.from({ length: Math.max(0, playerCount - 1) }, (_, seat) => {
    const level = configured[seat];
    if (level && level !== "random") return level;
    if (level === "random" || difficulty === "random") return pick();
    return difficulty;
  });
}

function addEvent(
  state: MemoryGameState,
  text: string,
  kind: MemoryEvent["kind"] = "info",
) {
  state.eventId += 1;
  state.log = [
    ...state.log,
    { id: state.eventId, text, kind, round: 1 },
  ].slice(-MEMORY_LOG_LIMIT);
}

export function memoryMatchedCount(state: MemoryGameState): number {
  return state.cards.reduce((sum, card) => sum + (card.matched ? 1 : 0), 0) / 2;
}

/** Czy akcja FLIP jest legalna w bieżącym stanie (bez zmiany stanu). */
export function memoryCanFlip(
  state: MemoryGameState,
  seat: number,
  index: number,
): boolean {
  if (state.phase !== "playing" || state.turn !== seat) return false;
  if (!Number.isInteger(seat) || seat < 0 || seat >= state.playerCount) {
    return false;
  }
  if (!Number.isInteger(index) || index < 0 || index >= state.cards.length) {
    return false;
  }
  const card = state.cards[index];
  if (!card || card.matched || card.revealed) return false;
  if (state.currentPicks.includes(index)) return false;
  return true;
}

function finishGame(state: MemoryGameState): MemoryGameState {
  state.phase = "gameOver";
  state.currentPicks = [];
  let max = -1;
  for (const pairs of state.pairs) max = Math.max(max, pairs);
  const winners = state.pairs
    .map((pairs, seat) => ({ pairs, seat }))
    .filter((entry) => entry.pairs === max)
    .map((entry) => entry.seat);
  if (winners.length === 1) {
    state.winner = winners[0];
    state.tied = [];
    addEvent(
      state,
      `${state.playerNames[winners[0]]} wygrywa Memory! (${max} par)`,
      "game",
    );
  } else {
    state.winner = null;
    state.tied = winners;
    addEvent(
      state,
      `Remis! ${winners.map((seat) => state.playerNames[seat]).join(", ")} — po ${max} par.`,
      "game",
    );
  }
  return state;
}

export function memoryReducer(
  previous: MemoryGameState,
  action: MemoryAction,
): MemoryGameState {
  const state: MemoryGameState = structuredClone(previous);

  if (action.type === "RESOLVE") {
    if (state.phase !== "resolve") return previous;
    for (const index of state.currentPicks) {
      const card = state.cards[index];
      if (card && !card.matched) card.revealed = false;
    }
    state.currentPicks = [];
    state.phase = "playing";
    state.turn =
      state.playerCount <= 1 ? 0 : (state.turn + 1) % state.playerCount;
    return state;
  }

  if (action.type !== "FLIP") return previous;
  if (!memoryCanFlip(state, action.seat, action.index)) return previous;

  const seat = action.seat;
  const card = state.cards[action.index];
  card.revealed = true;
  state.seen[action.index] = true;
  state.currentPicks = [...state.currentPicks, action.index];

  if (state.currentPicks.length < 2) return state;

  const [firstIndex, secondIndex] = state.currentPicks;
  const first = state.cards[firstIndex];
  const second = state.cards[secondIndex];
  state.attempts[seat] = (state.attempts[seat] ?? 0) + 1;
  state.lastAttempt = [firstIndex, secondIndex];

  if (memoryCardsMatch(first, second)) {
    first.matched = true;
    first.matchedBy = seat;
    second.matched = true;
    second.matchedBy = seat;
    state.pairs[seat] = (state.pairs[seat] ?? 0) + 1;
    state.currentPicks = [];
    addEvent(
      state,
      `${state.playerNames[seat]}: para ${cardLabel(first)} i ${cardLabel(second)}.`,
      "pair",
    );
    if (memoryMatchedCount(state) >= MEMORY_PAIR_COUNT) {
      return finishGame(state);
    }
    return state;
  }

  state.phase = "resolve";
  addEvent(
    state,
    `${state.playerNames[seat]}: ${cardLabel(first)} i ${cardLabel(second)} — to nie para.`,
    "miss",
  );
  return state;
}

export function createMemoryGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
  playerCount: number = 1,
  aiLevels?: (Difficulty | undefined)[],
  options: { humanSeats?: number[]; playerNames?: string[] } = {},
): MemoryGameState {
  const count = Math.min(
    MEMORY_MAX_PLAYERS,
    Math.max(MEMORY_MIN_PLAYERS, Math.round(playerCount)),
  );
  const playerNames = resolveHumanSeatNames(
    options.playerNames,
    count,
    createMemoryPlayerNames(playerName, count, random),
  );
  const deck = shuffle(createMemoryDeck(), random);
  const cards: MemoryCard[] = deck.map((card) => ({
    ...card,
    revealed: false,
    matched: false,
    matchedBy: null,
  }));
  const state: MemoryGameState = {
    version: 1,
    gameId: "memory",
    playerCount: count,
    playerNames,
    phase: "playing",
    cards,
    pairs: new Array(count).fill(0),
    attempts: new Array(count).fill(0),
    turn: 0,
    currentPicks: [],
    seen: new Array(MEMORY_CARD_COUNT).fill(false),
    lastAttempt: [],
    winner: null,
    tied: [],
    log: [],
    eventId: 0,
    aiLevels: resolveMemoryAiLevels(difficulty, count, random, aiLevels),
    aiDifficulty: difficulty,
    humanSeats: normalizeHumanSeats(options.humanSeats, count),
  };
  addEvent(
    state,
    count === 1
      ? `Memory: 12 par na stole. Tryb solo — odkrywaj pary i licz próby.`
      : `Memory: 12 par na stole. Gra ${count} ${count < 5 ? "osoby" : "osób"}. Zaczyna ${playerNames[0]}.`,
  );
  return state;
}

function indicesWith(
  cards: MemoryCard[],
  predicate: (card: MemoryCard, index: number) => boolean,
): number[] {
  const result: number[] = [];
  for (let index = 0; index < cards.length; index++) {
    if (predicate(cards[index], index)) result.push(index);
  }
  return result;
}

function pickRandom<T>(items: T[], random: () => number): T | undefined {
  if (!items.length) return undefined;
  const index = Math.min(
    items.length - 1,
    Math.max(0, Math.floor(random() * items.length)),
  );
  return items[index];
}

/**
 * AI Memory. Nie zna talii poza kartami, które były już jawne (`state.seen`)
 * oraz bieżącą próbą. Poziomy różnią się pamięcią i strategią:
 * - easy: pamięta tylko ostatnią próbę, często zgaduje losowo,
 * - medium: pamięta wszystkie widziane karty, bierze znaną parę, inaczej losuje,
 * - hard: pamięta wszystko, najpierw odkrywa nieznaną kartę i dobiera do niej
 *   znaną drugą kartę (albo kolejną nieznaną), żeby zbierać informacje,
 * - master: pamięć doskonała + dedukcja (gdy w puli nieznanych została jedna
 *   karta, musi to być partner znanej karty).
 */
export function chooseMemoryAIAction(
  state: MemoryGameState,
  seat: number,
  level: AIDifficulty = "hard",
  random: () => number = Math.random,
): MemoryAction | null {
  if (state.phase === "resolve") return { type: "RESOLVE" };
  if (state.phase !== "playing" || state.turn !== seat) return null;

  const hidden = indicesWith(
    state.cards,
    (card, index) =>
      !card.matched && !card.revealed && !state.currentPicks.includes(index),
  );
  if (!hidden.length) return null;

  const seenHidden = hidden.filter((index) => state.seen[index]);
  const unseen = hidden.filter((index) => !state.seen[index]);

  const knownPairs = new Map<string, number[]>();
  for (const index of seenHidden) {
    const key = memoryPairKey(state.cards[index]);
    const list = knownPairs.get(key) ?? [];
    list.push(index);
    knownPairs.set(key, list);
  }
  const completePair = [...knownPairs.values()].find((list) => list.length >= 2);

  const partnerOf = (index: number, pool: number[]): number | undefined => {
    const key = memoryPairKey(state.cards[index]);
    return pool.find(
      (candidate) =>
        candidate !== index && memoryPairKey(state.cards[candidate]) === key,
    );
  };

  const flip = (index: number): MemoryAction => ({
    type: "FLIP",
    seat,
    index,
  });

  // Druga karta w próbie.
  if (state.currentPicks.length === 1) {
    const first = state.currentPicks[0];
    if (level === "easy") {
      const remembered = state.lastAttempt.find(
        (index) =>
          hidden.includes(index) && memoryCardsMatch(state.cards[index], state.cards[first]),
      );
      if (remembered !== undefined && random() < 0.5) return flip(remembered);
      return flip(pickRandom(hidden, random) ?? hidden[0]);
    }
    const knownPartner = partnerOf(first, seenHidden);
    if (knownPartner !== undefined) return flip(knownPartner);
    if (level === "medium") {
      return flip(pickRandom(hidden, random) ?? hidden[0]);
    }
    // hard / master: najpierw nieznane karty (więcej informacji).
    if (level === "master") {
      const deduced = partnerOf(first, unseen);
      if (unseen.length === 1 && deduced !== undefined) return flip(deduced);
    }
    if (unseen.length) {
      // Preferuj kartę, której partner jest już znany w rękach (pewna para),
      // a dopiero potem dowolną nieznaną.
      const withKnownPartner = unseen.find(
        (index) => partnerOf(index, seenHidden) !== undefined,
      );
      if (withKnownPartner !== undefined && level === "master") {
        return flip(withKnownPartner);
      }
      return flip(pickRandom(unseen, random) ?? unseen[0]);
    }
    const fallback = pickRandom(hidden, random) ?? hidden[0];
    return flip(fallback);
  }

  // Pierwsza karta w próbie.
  if (level === "easy") {
    const remembered = state.lastAttempt.filter((index) =>
      hidden.includes(index),
    );
    if (remembered.length && random() < 0.45) {
      const pairInMemory = remembered.find(
        (index) => partnerOf(index, remembered) !== undefined,
      );
      return flip(pairInMemory ?? remembered[0]);
    }
    return flip(pickRandom(hidden, random) ?? hidden[0]);
  }

  if (completePair) {
    if (level === "medium") return flip(pickRandom(completePair, random) ?? completePair[0]);
    // hard / master: od razu biorą znaną parę.
    return flip(completePair[0]);
  }

  if (level === "medium") {
    return flip(pickRandom(hidden, random) ?? hidden[0]);
  }

  // hard / master: odkryj nieznaną kartę; gdy nie ma nieznanych — losowa znana.
  if (unseen.length) {
    // Master: jeśli jedna karta została nieznana, a wśród znanych jest jej
    // partner (jedna znana pojedyncza karta), to nieznana musi być partnerem.
    if (level === "master") {
      const singles = [...knownPairs.values()].filter((list) => list.length === 1);
      if (unseen.length === 1 && singles.length === 1) {
        return flip(singles[0][0]);
      }
    }
    return flip(pickRandom(unseen, random) ?? unseen[0]);
  }
  return flip(pickRandom(hidden, random) ?? hidden[0]);
}
