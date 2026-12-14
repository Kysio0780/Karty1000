/**
 * Silnik gry „Kierki" (Hearts, wariant grecki) — SPEC 16.
 *
 * Zasady:
 * - Talia 52 kart (2..A w 4 kolorach), zawsze 4 graczy po 13 kart.
 * - Po rozdaniu każdy wybiera 3 karty do przekazania; kierunek rotuje co
 *   rozdanie: lewo → prawo → przeciwko → brak.
 * - Lewę zaczyna gracz z 2♣ (po przekazaniu). Obowiązek koloru; kto nie ma
 *   koloru wyjściowego, może zrzucić dowolną kartę.
 * - Punktowane: każdy kier = 1 pkt, D♠ = 13 pkt (razem 26 pkt za rozdanie).
 * - Premia: zdobywca wszystkich 26 pkt dostaje 0, pozostali po 26 pkt.
 * - Partia kończy się, gdy po rozdziale ktoś ma >= 100 pkt; wygrywa najmniej
 *   punktów (remis przy równej najmniejszej liczbie).
 * - Zasady dodatkowe (Z8): w pierwszej lewie nie wolno zagrać karty
 *   punktowanej, jeśli ma się inną legalną; K♥ nie może rozpoczynać lewy,
 *   dopóki nie został wcześniej zrzucony (chyba że to jedyna legalna karta);
 *   D♠ musi zostać zrzucona przy pierwszej okazji bez wzięcia lewy.
 * - Kiery można rozpocząć dopiero, gdy ktoś zrzucił kier (albo gdy w ręce są
 *   same kiery).
 */
import {
  AI_DIFFICULTY_LEVELS,
  AI_NAMES,
  NAMES,
  SUITS,
  cardLabel,
  type AIDifficulty,
  type Card,
  type Difficulty,
  type Play,
  type Rank,
} from "../game";

export const KIERKI_RANK_ORDER: Rank[] = [
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
  "A",
];
export const KIERKI_PLAYER_COUNT = 4;
export const KIERKI_HAND_SIZE = 13;
export const KIERKI_PASS_COUNT = 3;
export const KIERKI_LIMIT = 100;
export const KIERKI_HEARTS_POINTS = 1;
export const KIERKI_QUEEN_POINTS = 13;
export const KIERKI_TOTAL_POINTS = 26;
export const KIERKI_TWO_OF_CLUBS = "clubs-2";
export const KIERKI_QUEEN_OF_SPADES = "spades-Q";
export const KIERKI_KING_OF_HEARTS = "hearts-K";
export const KIERKI_PASS_DIRECTIONS: KierkiPassDirection[] = [
  "left",
  "right",
  "across",
  "none",
];
const KIERKI_LOG_LIMIT = 100;

export type KierkiPhase = "passing" | "playing" | "roundEnd" | "gameOver";
export type KierkiPassDirection = "left" | "right" | "across" | "none";

export interface KierkiEvent {
  id: number;
  text: string;
  kind: "info" | "pass" | "play" | "trick" | "round";
  round: number;
}

export interface KierkiRoundResult {
  /** Punkty dopisane w tym rozdziale (z premią). */
  points: number[];
  /** Surowe punkty zebrane z lew (przed premią). */
  raw: number[];
  /** Gracz, który zebrał wszystkie 26 pkt (premia); null = brak. */
  shot: number | null;
  /** Suma punktów po tym rozdziale. */
  scores: number[];
}

export interface KierkiGameState {
  version: 1;
  gameId: string;
  playerCount: 4;
  playerNames: string[];
  phase: KierkiPhase;
  /** 4 ręce; po przekazaniu po 13 kart. */
  hands: Card[][];
  /** Bieżąca lewa (0–4 karty). */
  trick: Play[];
  turn: number;
  heartsBroken: boolean;
  round: number;
  passDirection: KierkiPassDirection;
  /** Kto już wybrał karty do przekazania w tym rozdaniu. */
  passed: boolean[];
  /** Karty wybrane do przekazania (w drodze); po rozdaniu opróżniane. */
  pendingPass: Card[][];
  starter: number;
  scores: number[];
  roundPoints: number[];
  lastTrick: Play[];
  lastTrickWinner: number | null;
  lastTrickPoints: number;
  /** Liczba zakończonych lew w tym rozdaniu (0–13). */
  tricksPlayed: number;
  log: KierkiEvent[];
  eventId: number;
  result: KierkiRoundResult | null;
  /** Zwycięzca partii; null przy remisie (patrz tied). */
  winner: number | null;
  /** Gracze z minimalną liczbą punktów przy remisie (length >= 2). */
  tied: number[];
  aiLevels?: AIDifficulty[];
  aiDifficulty?: Difficulty;
}

export type KierkiAction =
  | { type: "PASS"; player: number; cardIds: string[] }
  | { type: "PLAY"; player: number; cardId: string }
  | { type: "NEXT_ROUND" };

export function kierkiRankValue(rank: Rank): number {
  return KIERKI_RANK_ORDER.indexOf(rank);
}

export function isKierkiRank(value: unknown): value is Rank {
  return KIERKI_RANK_ORDER.includes(value as Rank);
}

export function createKierkiDeck(): Card[] {
  return SUITS.flatMap((suit) =>
    KIERKI_RANK_ORDER.map((rank) => ({ id: `${suit}-${rank}`, suit, rank })),
  );
}

export function kierkiCardPoints(card: Card): number {
  if (card.suit === "hearts") return KIERKI_HEARTS_POINTS;
  if (card.id === KIERKI_QUEEN_OF_SPADES) return KIERKI_QUEEN_POINTS;
  return 0;
}

export function isKierkiPointCard(card: Card): boolean {
  return card.suit === "hearts" || card.id === KIERKI_QUEEN_OF_SPADES;
}

export function passDirectionForRound(round: number): KierkiPassDirection {
  const index = ((Math.max(1, round) - 1) % KIERKI_PASS_DIRECTIONS.length);
  return KIERKI_PASS_DIRECTIONS[index];
}

/** Miejsce, do którego trafiają karty gracza przy danym kierunku. */
export function kierkiPassTarget(
  player: number,
  direction: KierkiPassDirection,
): number {
  switch (direction) {
    case "left":
      return (player + 1) % KIERKI_PLAYER_COUNT;
    case "right":
      return (player + KIERKI_PLAYER_COUNT - 1) % KIERKI_PLAYER_COUNT;
    case "across":
      return (player + 2) % KIERKI_PLAYER_COUNT;
    default:
      return player;
  }
}

export function kierkiPassDirectionLabel(
  direction: KierkiPassDirection,
): string {
  switch (direction) {
    case "left":
      return "w lewo";
    case "right":
      return "w prawo";
    case "across":
      return "przeciwko";
    default:
      return "bez przekazywania";
  }
}

function sortKierkiHand(cards: Card[]): Card[] {
  return [...cards].sort(
    (a, b) =>
      SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) ||
      kierkiRankValue(a.rank) - kierkiRankValue(b.rank),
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

function createKierkiPlayerNames(
  playerName: string,
  random: () => number,
): string[] {
  const human = playerName.trim().slice(0, 24) || NAMES[0];
  const normalize = (name: string) => name.trim().toLocaleLowerCase("pl");
  const pool = shuffle(
    AI_NAMES.filter((name) => normalize(name) !== normalize(human)),
    random,
  );
  return [human, pool[0], pool[1], pool[2]];
}

/** Poziomy AI dla miejsc 1..3 (indeks 0 = miejsce 1), jak w Panie. */
export function resolveKierkiAiLevels(
  difficulty: Difficulty,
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
  return [0, 1, 2].map((seat) => {
    const level = configured[seat];
    if (level && level !== "random") return level;
    if (level === "random" || difficulty === "random") return pick();
    return difficulty;
  });
}

function addEvent(
  state: KierkiGameState,
  text: string,
  kind: KierkiEvent["kind"] = "info",
) {
  state.eventId += 1;
  state.log = [
    ...state.log,
    { id: state.eventId, text, kind, round: state.round },
  ].slice(-KIERKI_LOG_LIMIT);
}

/** Indeks zagrania w lewie, które aktualnie wygrywa (kolor wyjściowy). */
function winningIndex(trick: Play[]): number {
  const ledSuit = trick[0].card.suit;
  let best = 0;
  for (let i = 1; i < trick.length; i++) {
    if (
      trick[i].card.suit === ledSuit &&
      kierkiRankValue(trick[i].card.rank) >
        kierkiRankValue(trick[best].card.rank)
    ) {
      best = i;
    }
  }
  return best;
}

/** Zwycięzca pełnej lewy (4 karty). */
export function kierkiTrickWinner(trick: Play[]): number {
  return trick[winningIndex(trick)].player;
}

/** Czy zagranie D♠ przez gracza w bieżącej lewie dałoby mu lewę? */
function queenWouldWin(state: KierkiGameState, queen: Card): boolean {
  const trick = state.trick;
  if (!trick.length) return true;
  const ledSuit = trick[0].card.suit;
  if (ledSuit !== queen.suit) return false;
  const best = trick[winningIndex(trick)];
  return kierkiRankValue(queen.rank) > kierkiRankValue(best.card.rank);
}

/**
 * Legalne karty gracza w fazie gry (obowiązek koloru, kiery, pierwsza lewa,
 * D♠ i K♥ wg Z8). Pusta lista, gdy to nie jest tura gracza.
 */
export function kierkiLegalCards(
  state: KierkiGameState,
  player: number,
): Card[] {
  if (state.phase !== "playing" || state.turn !== player) return [];
  if (
    !Number.isInteger(player) ||
    player < 0 ||
    player >= KIERKI_PLAYER_COUNT
  ) {
    return [];
  }
  const hand = state.hands[player] ?? [];
  if (!hand.length) return [];
  const lead = state.trick[0];

  if (!lead) {
    // Wyjście: pierwsza lewa musi zacząć się od 2♣.
    if (state.tricksPlayed === 0) {
      const two = hand.find((card) => card.id === KIERKI_TWO_OF_CLUBS);
      if (two) return [two];
    }
    const onlyHearts = hand.every((card) => card.suit === "hearts");
    let candidates = hand.filter(
      (card) =>
        card.suit !== "hearts" || state.heartsBroken || onlyHearts,
    );
    if (!candidates.length) candidates = [...hand];
    // K♥ nie może rozpoczynać lewy, dopóki nie był zrzucony (a jeśli jest
    // w ręce, to nie był) — chyba że nie ma innej legalnej karty.
    const withoutKing = candidates.filter(
      (card) => card.id !== KIERKI_KING_OF_HEARTS,
    );
    if (withoutKing.length) candidates = withoutKing;
    return candidates;
  }

  const ledSuit = lead.card.suit;
  const following = hand.filter((card) => card.suit === ledSuit);
  let candidates = following.length ? following : [...hand];

  // D♠: obowiązkowa, gdy można ją zrzucić bez wzięcia lewy (poza 1. lewą).
  if (state.tricksPlayed > 0) {
    const queen = hand.find((card) => card.id === KIERKI_QUEEN_OF_SPADES);
    if (
      queen &&
      candidates.some((card) => card.id === queen.id) &&
      !queenWouldWin(state, queen)
    ) {
      return [queen];
    }
  }

  // Pierwsza lewa: zakaz kart punktowanych, gdy jest inna legalna karta.
  if (state.tricksPlayed === 0) {
    const safe = candidates.filter((card) => !isKierkiPointCard(card));
    if (safe.length) candidates = safe;
  }
  return candidates;
}

function finalizeRound(state: KierkiGameState) {
  const raw = [...state.roundPoints];
  const shot = raw.findIndex((points) => points === KIERKI_TOTAL_POINTS);
  let points = [...raw];
  if (shot >= 0) {
    points = raw.map((_, player) =>
      player === shot ? 0 : KIERKI_TOTAL_POINTS,
    );
    addEvent(
      state,
      `${state.playerNames[shot]} bierze wszystkie punktowane karty — premia: 0 pkt, pozostali po ${KIERKI_TOTAL_POINTS} pkt.`,
      "round",
    );
  }
  state.roundPoints = points;
  state.scores = state.scores.map((score, player) => score + points[player]);
  state.result = {
    points: [...points],
    raw,
    shot: shot >= 0 ? shot : null,
    scores: [...state.scores],
  };
  addEvent(
    state,
    `Wynik rozdania ${state.round}: ${state.playerNames
      .map((name, player) => `${name} +${points[player]} (razem ${state.scores[player]})`)
      .join(", ")}.`,
    "round",
  );
  const limitReached = state.scores.some((score) => score >= KIERKI_LIMIT);
  if (limitReached) {
    state.phase = "gameOver";
    const lowest = Math.min(...state.scores);
    const winners = state.scores
      .map((score, player) => ({ score, player }))
      .filter((entry) => entry.score === lowest)
      .map((entry) => entry.player);
    state.winner = winners.length === 1 ? winners[0] : null;
    state.tied = winners.length > 1 ? winners : [];
    addEvent(
      state,
      winners.length === 1
        ? `${state.playerNames[winners[0]]} wygrywa partię z ${lowest} pkt.`
        : `Remis: ${winners.map((player) => state.playerNames[player]).join(", ")} po ${lowest} pkt.`,
      "round",
    );
    return;
  }
  state.phase = "roundEnd";
}

export function kierkiReducer(
  previous: KierkiGameState,
  action: KierkiAction,
  random: () => number = Math.random,
): KierkiGameState {
  if (action.type === "NEXT_ROUND") {
    if (previous.phase !== "roundEnd") return previous;
    const next = dealKierkiRound(
      previous.round + 1,
      previous.scores,
      previous.playerNames,
      previous.gameId,
      previous.aiLevels,
      previous.aiDifficulty,
      random,
    );
    next.log = [
      ...previous.log,
      ...next.log.map((event) => ({
        ...event,
        id: event.id + previous.eventId,
      })),
    ].slice(-KIERKI_LOG_LIMIT);
    next.eventId += previous.eventId;
    return next;
  }

  if (
    !Number.isInteger(action.player) ||
    action.player < 0 ||
    action.player >= KIERKI_PLAYER_COUNT
  ) {
    return previous;
  }

  if (action.type === "PASS") {
    if (previous.phase !== "passing") return previous;
    if (previous.passed[action.player]) return previous;
    if (
      !Array.isArray(action.cardIds) ||
      action.cardIds.length !== KIERKI_PASS_COUNT ||
      new Set(action.cardIds).size !== KIERKI_PASS_COUNT
    ) {
      return previous;
    }
    const hand = previous.hands[action.player];
    const chosen = action.cardIds.map((id) =>
      hand.find((card) => card.id === id),
    );
    if (chosen.some((card) => !card)) return previous;
    const state: KierkiGameState = structuredClone(previous);
    const chosenIds = new Set(action.cardIds);
    state.hands[action.player] = state.hands[action.player].filter(
      (card) => !chosenIds.has(card.id),
    );
    state.pendingPass[action.player] = sortKierkiHand(
      chosen as Card[],
    );
    state.passed[action.player] = true;
    addEvent(
      state,
      `${state.playerNames[action.player]} wybiera ${KIERKI_PASS_COUNT} karty do przekazania.`,
      "pass",
    );
    if (state.passed.every(Boolean)) {
      for (let player = 0; player < KIERKI_PLAYER_COUNT; player++) {
        const target = kierkiPassTarget(player, state.passDirection);
        state.hands[target] = sortKierkiHand([
          ...state.hands[target],
          ...state.pendingPass[player],
        ]);
      }
      state.pendingPass = [[], [], [], []];
      state.phase = "playing";
      state.trick = [];
      state.tricksPlayed = 0;
      state.heartsBroken = false;
      const starter = state.hands.findIndex((cards) =>
        cards.some((card) => card.id === KIERKI_TWO_OF_CLUBS),
      );
      state.starter = starter >= 0 ? starter : 0;
      state.turn = state.starter;
      addEvent(
        state,
        `Karty przekazane ${kierkiPassDirectionLabel(state.passDirection)}. ${state.playerNames[state.starter]} ma 2♣ i zaczyna.`,
        "pass",
      );
    }
    return state;
  }

  // PLAY
  if (previous.phase !== "playing" || previous.turn !== action.player) {
    return previous;
  }
  const legal = kierkiLegalCards(previous, action.player);
  const card = previous.hands[action.player].find(
    (candidate) => candidate.id === action.cardId,
  );
  if (!card || !legal.some((candidate) => candidate.id === card.id)) {
    return previous;
  }
  const state: KierkiGameState = structuredClone(previous);
  state.hands[action.player] = state.hands[action.player].filter(
    (candidate) => candidate.id !== card.id,
  );
  state.trick = [...state.trick, { player: action.player, card }];
  if (card.suit === "hearts") state.heartsBroken = true;
  addEvent(
    state,
    action.player === 0
      ? `Kładziesz ${cardLabel(card)}.`
      : `${state.playerNames[action.player]} kładzie ${cardLabel(card)}.`,
    "play",
  );
  if (state.trick.length === KIERKI_PLAYER_COUNT) {
    const winner = kierkiTrickWinner(state.trick);
    const points = state.trick.reduce(
      (sum, play) => sum + kierkiCardPoints(play.card),
      0,
    );
    state.roundPoints[winner] += points;
    state.lastTrick = state.trick;
    state.lastTrickWinner = winner;
    state.lastTrickPoints = points;
    state.trick = [];
    state.tricksPlayed += 1;
    addEvent(
      state,
      `Lewę ${state.tricksPlayed} bierze ${state.playerNames[winner]}${points ? ` (+${points} pkt)` : ""}.`,
      "trick",
    );
    if (state.tricksPlayed >= KIERKI_HAND_SIZE) {
      finalizeRound(state);
    } else {
      state.turn = winner;
    }
  } else {
    state.turn = (action.player + 1) % KIERKI_PLAYER_COUNT;
  }
  return state;
}

function dealKierkiRound(
  round: number,
  scores: number[],
  playerNames: string[],
  gameId: string,
  aiLevels: AIDifficulty[] | undefined,
  aiDifficulty: Difficulty | undefined,
  random: () => number,
): KierkiGameState {
  const deck = shuffle(createKierkiDeck(), random);
  const hands = Array.from({ length: KIERKI_PLAYER_COUNT }, (_, player) =>
    sortKierkiHand(
      deck.slice(
        player * KIERKI_HAND_SIZE,
        (player + 1) * KIERKI_HAND_SIZE,
      ),
    ),
  );
  const direction = passDirectionForRound(round);
  const starter = Math.max(
    0,
    hands.findIndex((hand) =>
      hand.some((card) => card.id === KIERKI_TWO_OF_CLUBS),
    ),
  );
  const state: KierkiGameState = {
    version: 1,
    gameId,
    playerCount: KIERKI_PLAYER_COUNT,
    playerNames: [...playerNames],
    phase: direction === "none" ? "playing" : "passing",
    hands,
    trick: [],
    turn: starter,
    heartsBroken: false,
    round,
    passDirection: direction,
    passed: [false, false, false, false],
    pendingPass: [[], [], [], []],
    starter,
    scores: [...scores],
    roundPoints: [0, 0, 0, 0],
    lastTrick: [],
    lastTrickWinner: null,
    lastTrickPoints: 0,
    tricksPlayed: 0,
    log: [],
    eventId: 0,
    result: null,
    winner: null,
    tied: [],
    aiLevels,
    aiDifficulty,
  };
  addEvent(
    state,
    `Rozdanie ${round}. Każdy dostaje ${KIERKI_HAND_SIZE} kart z talii 52.`,
  );
  if (direction === "none") {
    addEvent(state, "W tym rozdaniu nie ma przekazywania kart.");
    addEvent(
      state,
      `${playerNames[starter]} ma 2♣ i zaczyna lewę.`,
    );
  } else {
    addEvent(
      state,
      `Przekazywanie ${kierkiPassDirectionLabel(direction)}: każdy wybiera ${KIERKI_PASS_COUNT} karty.`,
      "pass",
    );
  }
  return state;
}

export function createKierkiGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
  aiLevels?: (Difficulty | undefined)[],
): KierkiGameState {
  const playerNames = createKierkiPlayerNames(playerName, random);
  return dealKierkiRound(
    1,
    [0, 0, 0, 0],
    playerNames,
    `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    resolveKierkiAiLevels(difficulty, random, aiLevels),
    difficulty,
    random,
  );
}

export function isKierkiRoundOver(state: KierkiGameState): boolean {
  return state.phase === "roundEnd" || state.phase === "gameOver";
}

/* ── AI ─────────────────────────────────────────────────────────────── */

/** „Niebezpieczeństwo" karty przy przekazywaniu — wyższe = chętniej oddajemy. */
function passDanger(card: Card, hand: Card[]): number {
  if (card.id === KIERKI_QUEEN_OF_SPADES) return 100;
  if (card.suit === "hearts") {
    return 10 + kierkiRankValue(card.rank) * 3.2;
  }
  const sameSuit = hand.filter((other) => other.suit === card.suit).length;
  const shortSuitBonus = sameSuit <= 2 ? 6 : 0;
  const value = kierkiRankValue(card.rank);
  let base: number;
  if (card.suit === "spades") {
    // A♠ i K♠ są cenne, dopóki D♠ nie jest nasza (chronią przed wzięciem damy),
    // alesame w sobie są wysokimi kartami.
    base = 14 + value * 3;
  } else {
    base = value * 3;
  }
  return base + shortSuitBonus;
}

/** Wybór 3 kart do przekazania przez AI. */
export function chooseKierkiPass(
  state: KierkiGameState,
  player: number,
  level: AIDifficulty = "hard",
  random: () => number = Math.random,
): KierkiAction | null {
  if (state.phase !== "passing" || state.passed[player]) return null;
  const hand = state.hands[player] ?? [];
  if (hand.length < KIERKI_PASS_COUNT) return null;
  let chosen: Card[];
  if (level === "easy") {
    chosen = shuffle(hand, random).slice(0, KIERKI_PASS_COUNT);
  } else {
    const ranked = hand
      .map((card) => ({ card, danger: passDanger(card, hand) }))
      .sort((a, b) => b.danger - a.danger);
    if (level === "medium") {
      // Średni wybiera z szerokiej czołówki (top 6), z nutą przypadku.
      const pool = ranked.slice(0, Math.min(6, ranked.length));
      chosen = shuffle(pool, random)
        .slice(0, KIERKI_PASS_COUNT)
        .map((entry) => entry.card);
    } else {
      chosen = ranked.slice(0, KIERKI_PASS_COUNT).map((entry) => entry.card);
    }
  }
  return {
    type: "PASS",
    player,
    cardIds: chosen.map((card) => card.id),
  };
}

/**
 * Ocena zagrania (im niżej, tym lepiej): unikanie punktowanych kart i lew,
 * zrzucanie wysokich kart bezpiecznie, rozsądne wyjścia.
 */
function ratePlay(
  state: KierkiGameState,
  player: number,
  card: Card,
  level: AIDifficulty,
): number {
  const trick = state.trick;
  const value = kierkiRankValue(card.rank);
  const master = level === "master";
  const pointsInTrick =
    trick.reduce((sum, play) => sum + kierkiCardPoints(play.card), 0) +
    kierkiCardPoints(card);

  if (!trick.length) {
    // Wyjście z ręki.
    if (card.id === KIERKI_QUEEN_OF_SPADES) return 70 - value * 0.5;
    if (card.suit === "hearts") {
      // Kiery wychodzimy tylko, gdy są zbite (albo same kiery w ręce).
      return 16 + value * 0.6;
    }
    let cost = value * 0.55 + 2;
    if (master) {
      // Mistrz: niskie karty z długiego koloru są bezpieczniejszym wyjściem,
      // a opróżnianie krótkiego koloru (poza pikami) tworzy zrzutki na kiery.
      const sameSuit = state.hands[player].filter(
        (other) => other.suit === card.suit,
      ).length;
      if (sameSuit >= 3) cost -= 1.5;
      if (sameSuit <= 2 && card.suit !== "spades") cost -= 0.9;
    }
    return cost;
  }

  const ledSuit = trick[0].card.suit;
  const currentBest = trick[winningIndex(trick)];
  const following = card.suit === ledSuit;

  if (!following) {
    // Zrzut poza kolor: nie da się wziąć lewy. Pozbywamy się wysokich kart.
    if (card.id === KIERKI_QUEEN_OF_SPADES) return -50;
    if (card.suit === "hearts") return 2 - value * 0.6;
    return 8 - value * 0.5;
  }

  const winsNow = value > kierkiRankValue(currentBest.card.rank);
  const last = trick.length === KIERKI_PLAYER_COUNT - 1;
  if (!winsNow) {
    // Bezpieczne dołożenie pod wyższą kartę — zrzucamy najwyższą z bezpiecznych.
    return 12 - value * 0.65;
  }
  // Wygralibyśmy lewę (o ile nikt nas później nie przebije).
  if (pointsInTrick > 0) {
    // Punktowa lewa: unikamy jak ognia, im więcej punktów, tym mocniej.
    const risk = last ? 2.2 : 1.4;
    return 45 + pointsInTrick * 7 * risk + value * 0.4;
  }
  // Czysta lewa: jeśli nie jesteśmy ostatni, ktoś może nas przebić; i tak
  // wolimy wygrać nisko niż wysoko (wyjątek: mistrz chętnie bierze czystą
  // lewę pod koniec rozdania, żeby kontrolować wyjścia).
  let cost = 14 + value * 0.55;
  if (master) {
    // Mistrz nie bierze czystych lew bez potrzeby: wygrana daje wyjście,
    // które często kończy się wzięciem punktowanej lewy w kolejnej rundzie.
    const remaining = state.hands[player].length;
    cost += 1.2;
    if (remaining <= 4) cost -= 1.5;
  }
  return cost;
}

/** Wybór karty przez AI w fazie gry. */
export function chooseKierkiAIAction(
  state: KierkiGameState,
  player: number,
  level: AIDifficulty = "hard",
  random: () => number = Math.random,
): KierkiAction | null {
  if (state.phase !== "playing" || state.turn !== player) return null;
  const legal = kierkiLegalCards(state, player);
  if (!legal.length) return null;
  const pick = (card: Card): KierkiAction => ({
    type: "PLAY",
    player,
    cardId: card.id,
  });
  if (level === "easy") {
    return pick(legal[Math.floor(random() * legal.length)]);
  }
  const rated = legal
    .map((card) => ({
      card,
      cost: ratePlay(state, player, card, level),
    }))
    .sort(
      (a, b) =>
        a.cost - b.cost ||
        kierkiRankValue(a.card.rank) - kierkiRankValue(b.card.rank),
    );
  if (level === "medium") {
    // Kilka najlepszych opcji z szumem: czasem wybierze drugą/trzecią.
    const pool = rated.slice(0, Math.min(3, rated.length));
    const index =
      random() < 0.3
        ? Math.floor(random() * pool.length)
        : random() < 0.5 && pool.length > 1
          ? 1
          : 0;
    return pick(pool[index].card);
  }
  return pick(rated[0].card);
}

/** Stan Kierków dla jednego miejsca: własna ręka jawna, reszta ukryta. */
export function filterKierkiForSeat(
  state: KierkiGameState,
  seat: number,
): KierkiGameState {
  const filtered: KierkiGameState = structuredClone(state);
  const hideHand = (hand: Card[], prefix: string): Card[] =>
    hand.map(
      (_card, index) =>
        ({
          id: `hidden-${prefix}-${index}`,
          suit: "spades",
          rank: "9",
          hidden: true,
        }) as Card,
    );
  filtered.hands = filtered.hands.map((hand, index) =>
    index === seat ? hand : hideHand(hand, `h${index}`),
  );
  filtered.pendingPass = filtered.pendingPass.map((hand, index) =>
    index === seat ? hand : hideHand(hand, `p${index}`),
  );
  return filtered;
}
