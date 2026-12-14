export type Suit = "spades" | "hearts" | "clubs" | "diamonds";
export type Rank =
  | "2"
  | "3"
  | "4"
  | "5"
  | "6"
  | "7"
  | "8"
  | "9"
  | "J"
  | "Q"
  | "K"
  | "10"
  | "A"
  | "Joker";
export type Phase =
  | "bidding"
  | "talon"
  | "exchange"
  | "contract"
  | "playing"
  | "trickEnd"
  | "roundEnd"
  | "gameOver";

export type AIDifficulty = "easy" | "medium" | "hard" | "master";
export type Difficulty = AIDifficulty | "random";

export const AI_DIFFICULTY_LEVELS: AIDifficulty[] = [
  "easy",
  "medium",
  "hard",
  "master",
];

export const AI_DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: "Łatwy",
  medium: "Średni",
  hard: "Trudny",
  master: "Mistrz",
  random: "Losowo",
};

// 1-4 gwiazdki przy ikonie robota, "?" dla losowego poziomu.
export function aiDifficultyStars(difficulty: Difficulty): string {
  if (difficulty === "random") return "?";
  return "★".repeat(AI_DIFFICULTY_LEVELS.indexOf(difficulty) + 1);
}

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
}

export interface Play {
  player: number;
  card: Card;
}

export interface GameEvent {
  id: number;
  text: string;
  kind: "info" | "bid" | "meld" | "trick";
  round: number;
}

export interface RoundResult {
  points: number[];
  changes: number[];
  fulfilled: boolean;
  bombed?: boolean;
}

export interface GameState {
  version: 1;
  gameId: string;
  playerNames: string[];
  phase: Phase;
  hands: Card[][];
  talon: Card[];
  revealedTalon: Card[];
  dealer: number;
  turn: number;
  bidder: number;
  bid: number;
  passed: boolean[];
  trump: Suit | null;
  trumpPlayer: number | null;
  melded: Suit[][];
  trick: Play[];
  lastTrick: Play[];
  trickWinner: number | null;
  roundPoints: number[];
  tricksWon: number[];
  scores: number[];
  round: number;
  log: GameEvent[];
  eventId: number;
  result: RoundResult | null;
  winner: number | null;
  bombsUsed: number;
  // Poziom przeciwników wybrany przy tworzeniu partii (po graczu 0).
  aiLevels?: AIDifficulty[];
  aiDifficulty?: Difficulty;
}

/** Odbiorca karty w wymianie: przeciwnik (0-2) albo „hand" = karta wraca do ręki. */
export type ExchangeRecipient = number | "hand";

export type GameAction =
  | { type: "BID"; player: number; amount: number }
  | { type: "PASS"; player: number }
  | { type: "TAKE_TALON"; player: number }
  | {
      type: "EXCHANGE";
      player: number;
      cards: string[];
      /** Odbiorca per karta (zgodny z kolejnością cards); brak = dawny rozdział po jednej. */
      recipients?: ExchangeRecipient[];
    }
  | { type: "DECLARE"; player: number; amount: number }
  | { type: "PLAY"; player: number; cardId: string }
  | { type: "COLLECT" }
  | { type: "NEXT_ROUND" }
  | { type: "BOMB"; player: number };

export const SUITS: Suit[] = ["spades", "hearts", "clubs", "diamonds"];
export const RANKS: Rank[] = ["9", "J", "Q", "K", "10", "A"];
export const NAMES = ["Ty", "Marek", "Anna"];
export const AI_NAMES = [
  "Marek",
  "Anna",
  "Kuba",
  "Zofia",
  "Piotr",
  "Ewa",
  "Tomek",
  "Alicja",
  "Bartek",
  "Magda",
  "Paweł",
  "Julia",
];

function createPlayerNames(playerName: string, random: () => number): string[] {
  const humanName = playerName.trim().slice(0, 24) || NAMES[0];
  const normalize = (name: string) => name.trim().toLocaleLowerCase("pl");
  const available = AI_NAMES.filter(
    (name) => normalize(name) !== normalize(humanName),
  );
  for (let i = available.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [available[i], available[j]] = [available[j], available[i]];
  }
  return [humanName, available[0], available[1]];
}

export const SUIT_NAMES: Record<Suit, string> = {
  spades: "pik",
  hearts: "kier",
  clubs: "trefl",
  diamonds: "karo",
};
export const RANK_NAMES: Record<Rank, string> = {
  "2": "Dwa",
  "3": "Trzy",
  "4": "Cztery",
  "5": "Pięć",
  "6": "Sześć",
  "7": "Sięć",
  "8": "Osiem",
  "9": "Dziewiątka",
  J: "Walet",
  Q: "Dama",
  K: "Król",
  "10": "Dziesiątka",
  A: "As",
  Joker: "Joker",
};
export const CARD_POINTS: Record<Rank, number> = {
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 0,
  J: 2,
  Q: 3,
  K: 4,
  "10": 10,
  A: 11,
  Joker: 0,
};
export const MELD_POINTS: Record<Suit, number> = {
  spades: 40,
  clubs: 60,
  diamonds: 80,
  hearts: 100,
};

export function cardLabel(card: Card) {
  return `${RANK_NAMES[card.rank]} ${SUIT_NAMES[card.suit]}`;
}

const RANK_IMAGE_NAMES: Record<Exclude<Rank, "Joker">, string> = {
  A: "ace",
  K: "king",
  Q: "queen",
  J: "jack",
  "10": "10",
  "9": "9",
  "8": "8",
  "7": "7",
  "6": "6",
  "5": "5",
  "4": "4",
  "3": "3",
  "2": "2",
};

export function cardImage(card: Card) {
  if (card.rank === "Joker") {
    return `${import.meta.env.BASE_URL}cards/joker.webp`;
  }
  const rank = RANK_IMAGE_NAMES[card.rank];
  return `${import.meta.env.BASE_URL}cards/${rank}_of_${card.suit}.webp`;
}

export function createDeck(): Card[] {
  return SUITS.flatMap((suit) =>
    RANKS.map((rank) => ({ id: `${suit}-${rank}`, suit, rank })),
  );
}

export function sortHand(cards: Card[]): Card[] {
  return [...cards].sort(
    (a, b) =>
      SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) ||
      RANKS.indexOf(b.rank) - RANKS.indexOf(a.rank),
  );
}

export function marriages(hand: Card[]): Suit[] {
  return SUITS.filter(
    (suit) =>
      hand.some((c) => c.suit === suit && c.rank === "K") &&
      hand.some((c) => c.suit === suit && c.rank === "Q"),
  );
}

export function maxBid(hand: Card[]): number {
  return Math.min(
    360,
    120 + marriages(hand).reduce((total, suit) => total + MELD_POINTS[suit], 0),
  );
}

function addEvent(
  state: GameState,
  text: string,
  kind: GameEvent["kind"] = "info",
) {
  state.eventId += 1;
  state.log = [
    ...state.log,
    { id: state.eventId, text, kind, round: state.round },
  ].slice(-100);
}

function deal(
  round: number,
  dealer: number,
  scores: number[],
  gameId: string,
  playerNames: string[],
  random = Math.random,
): GameState {
  const deck = createDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const first = (dealer + 1) % 3;
  const state: GameState = {
    version: 1,
    gameId,
    playerNames: [...playerNames],
    phase: "bidding",
    hands: [
      sortHand(deck.slice(0, 7)),
      sortHand(deck.slice(7, 14)),
      sortHand(deck.slice(14, 21)),
    ],
    talon: deck.slice(21),
    revealedTalon: [],
    dealer,
    turn: (first + 1) % 3,
    bidder: first,
    bid: 100,
    passed: [false, false, false],
    trump: null,
    trumpPlayer: null,
    melded: [[], [], []],
    trick: [],
    lastTrick: [],
    trickWinner: null,
    roundPoints: [0, 0, 0],
    tricksWon: [0, 0, 0],
    scores: [...scores],
    round,
    log: [],
    eventId: 0,
    result: null,
    winner: null,
    bombsUsed: 0,
  };
  addEvent(state, `Rozdanie ${round}. Każdy otrzymuje 7 kart.`);
  addEvent(state, `${state.playerNames[first]}: obowiązkowe 100 pkt.`, "bid");
  return state;
}

function resolveAiLevels(
  difficulty: Difficulty,
  random: () => number,
): AIDifficulty[] {
  if (difficulty !== "random") return [difficulty, difficulty, difficulty];
  const pick = () =>
    AI_DIFFICULTY_LEVELS[
      Math.min(
        AI_DIFFICULTY_LEVELS.length - 1,
        Math.floor(random() * AI_DIFFICULTY_LEVELS.length),
      )
    ];
  return [pick(), pick(), pick()];
}

export function createGame(
  random = Math.random,
  playerName = NAMES[0],
  difficulty: Difficulty = "hard",
): GameState {
  const game = deal(
    1,
    1,
    [0, 0, 0],
    `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createPlayerNames(playerName, random),
    random,
  );
  game.aiLevels = resolveAiLevels(difficulty, random);
  game.aiDifficulty = difficulty;
  return game;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPlayer(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 2;
}

function isCard(value: unknown): value is Card {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    SUITS.includes(value.suit as Suit) &&
    RANKS.includes(value.rank as Rank)
  );
}

function isPlay(value: unknown): value is Play {
  return isRecord(value) && isPlayer(value.player) && isCard(value.card);
}

function isCardArray(value: unknown): value is Card[] {
  return Array.isArray(value) && value.every(isCard);
}

function isScoreArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((score) => typeof score === "number" && Number.isFinite(score))
  );
}

export function isGameState(value: unknown): value is GameState {
  if (!isRecord(value)) return false;
  const validResult =
    value.result === null ||
    (isRecord(value.result) &&
      isScoreArray(value.result.points) &&
      isScoreArray(value.result.changes) &&
      typeof value.result.fulfilled === "boolean" &&
      (value.result.bombed === undefined ||
        typeof value.result.bombed === "boolean"));
  return (
    value.version === 1 &&
    typeof value.gameId === "string" &&
    Array.isArray(value.playerNames) &&
    value.playerNames.length === 3 &&
    value.playerNames.every(
      (name) => typeof name === "string" && name.trim().length > 0,
    ) &&
    [
      "bidding",
      "talon",
      "exchange",
      "contract",
      "playing",
      "trickEnd",
      "roundEnd",
      "gameOver",
    ].includes(value.phase as string) &&
    Array.isArray(value.hands) &&
    value.hands.length === 3 &&
    value.hands.every(isCardArray) &&
    isCardArray(value.talon) &&
    isCardArray(value.revealedTalon) &&
    isPlayer(value.dealer) &&
    isPlayer(value.turn) &&
    isPlayer(value.bidder) &&
    typeof value.bid === "number" &&
    Number.isFinite(value.bid) &&
    Array.isArray(value.passed) &&
    value.passed.length === 3 &&
    value.passed.every((passed) => typeof passed === "boolean") &&
    (value.trump === null || SUITS.includes(value.trump as Suit)) &&
    (value.trumpPlayer === null || isPlayer(value.trumpPlayer)) &&
    Array.isArray(value.melded) &&
    value.melded.length === 3 &&
    value.melded.every(
      (suits) =>
        Array.isArray(suits) &&
        suits.every((suit) => SUITS.includes(suit as Suit)),
    ) &&
    Array.isArray(value.trick) &&
    value.trick.every(isPlay) &&
    Array.isArray(value.lastTrick) &&
    value.lastTrick.every(isPlay) &&
    (value.trickWinner === null || isPlayer(value.trickWinner)) &&
    isScoreArray(value.roundPoints) &&
    isScoreArray(value.tricksWon) &&
    isScoreArray(value.scores) &&
    Number.isInteger(value.round) &&
    Number(value.round) >= 1 &&
    Array.isArray(value.log) &&
    value.log.every(
      (event) =>
        isRecord(event) &&
        typeof event.id === "number" &&
        Number.isFinite(event.id) &&
        typeof event.text === "string" &&
        ["info", "bid", "meld", "trick"].includes(event.kind as string) &&
        typeof event.round === "number" &&
        Number.isFinite(event.round),
    ) &&
    typeof value.eventId === "number" &&
    Number.isFinite(value.eventId) &&
    validResult &&
    (value.winner === null || isPlayer(value.winner)) &&
    typeof value.bombsUsed === "number" &&
    Number.isFinite(value.bombsUsed)
  );
}

export function beats(
  card: Card,
  other: Card,
  lead: Suit,
  trump: Suit | null,
): boolean {
  if (card.suit === other.suit)
    return RANKS.indexOf(card.rank) > RANKS.indexOf(other.rank);
  if (card.suit === trump) return true;
  if (other.suit === trump) return false;
  return card.suit === lead && other.suit !== lead;
}

export function winningPlay(trick: Play[], trump: Suit | null): Play | null {
  if (!trick.length) return null;
  const lead = trick[0].card.suit;
  return trick.reduce((winner, play) =>
    beats(play.card, winner.card, lead, trump) ? play : winner,
  );
}

export function legalCards(state: GameState, player: number): Card[] {
  const hand = state.hands[player];
  if (!state.trick.length) return hand;
  const lead = state.trick[0].card.suit;
  const sameSuit = hand.filter((card) => card.suit === lead);
  const trumps = hand.filter((card) => card.suit === state.trump);
  const candidates = sameSuit.length ? sameSuit : trumps.length ? trumps : hand;
  const winner = winningPlay(state.trick, state.trump)!;
  const higher = candidates.filter((card) =>
    beats(card, winner.card, lead, state.trump),
  );
  return higher.length ? higher : candidates;
}

function advanceAuction(state: GameState) {
  if (state.passed.filter((passed) => !passed).length === 1) {
    state.phase = "talon";
    state.turn = state.bidder;
    state.revealedTalon = [...state.talon];
    addEvent(
      state,
      `${state.bidder === 0 ? "Wygrywasz licytację" : `${state.playerNames[state.bidder]} wygrywa licytację`}: ${state.bid} pkt.`,
    );
    return;
  }
  do {
    state.turn = (state.turn + 1) % 3;
  } while (state.passed[state.turn]);
}

function finishRound(state: GameState) {
  const fulfilled = state.roundPoints[state.bidder] >= state.bid;
  const changes = state.roundPoints.map((points, player) => {
    if (player === state.bidder) return fulfilled ? state.bid : -state.bid;
    return state.scores[player] >= 800 ? 0 : Math.round(points / 10) * 10;
  });
  state.scores = state.scores.map((score, player) => score + changes[player]);
  state.result = { points: [...state.roundPoints], changes, fulfilled };
  const contenders = [0, 1, 2].filter((player) => state.scores[player] >= 1000);
  state.winner = contenders.includes(state.bidder)
    ? state.bidder
    : (contenders.sort((a, b) => state.scores[b] - state.scores[a])[0] ?? null);
  state.phase = state.winner === null ? "roundEnd" : "gameOver";
  addEvent(
    state,
    `${state.playerNames[state.bidder]}: ${fulfilled ? "kontrakt wykonany" : "kontrakt niewykonany"} (${state.roundPoints[state.bidder]}/${state.bid} pkt).`,
  );
}

export function gameReducer(
  previous: GameState,
  action: GameAction,
): GameState {
  // A cloned snapshot keeps reducer updates and persisted games fully independent.
  const state: GameState = structuredClone(previous);
  if ("player" in action && state.turn !== action.player) return previous;

  switch (action.type) {
    case "BID": {
      if (
        state.phase !== "bidding" ||
        !Number.isFinite(action.amount) ||
        action.amount < state.bid + 10 ||
        action.amount % 10 ||
        action.amount > maxBid(state.hands[action.player])
      )
        return previous;
      state.bid = action.amount;
      state.bidder = action.player;
      addEvent(state, `${state.playerNames[action.player]}: ${action.amount} pkt.`, "bid");
      advanceAuction(state);
      return state;
    }
    case "PASS": {
      if (
        state.phase !== "bidding" ||
        state.passed[action.player] ||
        action.player === state.bidder
      )
        return previous;
      state.passed[action.player] = true;
      addEvent(state, `${state.playerNames[action.player]}: pas.`, "bid");
      advanceAuction(state);
      return state;
    }
    case "TAKE_TALON": {
      if (state.phase !== "talon" || action.player !== state.bidder)
        return previous;
      state.hands[action.player] = sortHand([
        ...state.hands[action.player],
        ...state.talon,
      ]);
      state.talon = [];
      state.phase = "exchange";
      addEvent(
        state,
        action.player === 0
          ? "Zabierasz musik."
          : `${state.playerNames[action.player]} zabiera musik.`,
      );
      return state;
    }
    case "EXCHANGE": {
      if (
        state.phase !== "exchange" ||
        action.cards.length > 2 ||
        new Set(action.cards).size !== action.cards.length
      )
        return previous;
      if (
        !action.cards.every((id) =>
          state.hands[action.player].some((card) => card.id === id),
        )
      )
        return previous;
      const planned: ExchangeRecipient[] = action.recipients
        ? [...action.recipients]
        : action.cards.map((_, index) => (action.player + index + 1) % 3);
      if (planned.length !== action.cards.length) return previous;
      const opponents = new Set<number>();
      for (const recipient of planned) {
        if (recipient === "hand") continue;
        if (
          !Number.isInteger(recipient) ||
          recipient < 0 ||
          recipient > 2 ||
          recipient === action.player ||
          opponents.has(recipient)
        )
          return previous;
        opponents.add(recipient);
      }
      let kept = 0;
      action.cards.forEach((id, index) => {
        const recipient = planned[index];
        if (recipient === "hand") {
          kept += 1;
          return;
        }
        const card = state.hands[action.player].find((card) => card.id === id)!;
        state.hands[recipient] = sortHand([...state.hands[recipient], card]);
        state.hands[action.player] = state.hands[action.player].filter(
          (c) => c.id !== id,
        );
      });
      state.phase = "contract";
      if (state.hands.every((hand) => hand.length === 8)) {
        addEvent(state, "Każdy gracz ma teraz po 8 kart.");
      } else if (kept === 2) {
        addEvent(state, "Obie karty zostają w ręce.");
      } else if (kept === 1) {
        addEvent(state, "Jedna karta zostaje w ręce.");
      } else if (action.cards.length === 0) {
        addEvent(state, "Bez przekazywania kart.");
      }
      return state;
    }
    case "DECLARE": {
      if (
        state.phase !== "contract" ||
        !Number.isFinite(action.amount) ||
        action.amount < state.bid ||
        action.amount % 10 ||
        action.amount > Math.max(state.bid, maxBid(state.hands[action.player]))
      )
        return previous;
      state.bid = action.amount;
      state.phase = "playing";
      addEvent(
        state,
        `${state.playerNames[action.player]}: gram za ${action.amount} pkt.`,
        "bid",
      );
      return state;
    }
    case "PLAY": {
      if (
        state.phase !== "playing" ||
        !legalCards(state, action.player).some(
          (card) => card.id === action.cardId,
        )
      )
        return previous;
      const card = state.hands[action.player].find(
        (card) => card.id === action.cardId,
      )!;
      const canMeld =
        !state.trick.length &&
        (card.rank === "K" || card.rank === "Q") &&
        marriages(state.hands[action.player]).includes(card.suit) &&
        !state.melded[action.player].includes(card.suit);
      if (canMeld) {
        state.melded[action.player].push(card.suit);
        state.trump = card.suit;
        state.trumpPlayer = action.player;
        state.roundPoints[action.player] += MELD_POINTS[card.suit];
        addEvent(
          state,
          `${state.playerNames[action.player]}: meldunek ${SUIT_NAMES[card.suit]}! +${MELD_POINTS[card.suit]} pkt.`,
          "meld",
        );
      }
      state.hands[action.player] = state.hands[action.player].filter(
        (c) => c.id !== card.id,
      );
      state.trick.push({ card, player: action.player });
      if (state.trick.length === 3) {
        state.trickWinner = winningPlay(state.trick, state.trump)!.player;
        state.phase = "trickEnd";
        const points = state.trick.reduce(
          (total, play) => total + CARD_POINTS[play.card.rank],
          0,
        );
        addEvent(
          state,
          `${state.playerNames[state.trickWinner]}: lewa za ${points} pkt.`,
          "trick",
        );
      } else {
        state.turn = (state.turn + 1) % 3;
      }
      return state;
    }
    case "COLLECT": {
      if (state.phase !== "trickEnd" || state.trickWinner === null)
        return previous;
      state.roundPoints[state.trickWinner] += state.trick.reduce(
        (sum, play) => sum + CARD_POINTS[play.card.rank],
        0,
      );
      state.tricksWon[state.trickWinner] += 1;
      state.turn = state.trickWinner;
      state.lastTrick = [...state.trick];
      state.trick = [];
      state.trickWinner = null;
      if (state.hands.every((hand) => !hand.length)) finishRound(state);
      else state.phase = "playing";
      return state;
    }
    case "BOMB": {
      if (
        !["talon", "exchange", "contract"].includes(state.phase) ||
        action.player !== state.bidder
      )
        return previous;
      state.bombsUsed += 1;
      const firstBomb = state.bombsUsed === 1;
      const changes = [0, 0, 0];
      if (!firstBomb) changes[action.player] = -state.bid;
      state.scores = state.scores.map(
        (score, player) => score + changes[player],
      );
      state.result = {
        points: [...state.roundPoints],
        changes,
        fulfilled: false,
        bombed: true,
      };
      const contenders = [0, 1, 2].filter(
        (player) => state.scores[player] >= 1000,
      );
      state.winner = contenders.includes(state.bidder)
        ? state.bidder
        : (contenders.sort((a, b) => state.scores[b] - state.scores[a])[0] ??
          null);
      state.phase = state.winner === null ? "roundEnd" : "gameOver";
      addEvent(
        state,
        firstBomb
          ? `${state.playerNames[action.player]} rzuca bombę: rozdanie kończy się bez punktów.`
          : `${state.playerNames[action.player]} rzuca bombę: kara -${state.bid} pkt, przeciwnicy 0 pkt.`,
      );
      return state;
    }
    case "NEXT_ROUND": {
      if (state.phase !== "roundEnd") return previous;
      const next = deal(
        state.round + 1,
        (state.dealer + 1) % 3,
        state.scores,
        state.gameId,
        state.playerNames,
      );
      next.log = [
        ...state.log,
        ...next.log.map((event) => ({
          ...event,
          id: event.id + state.eventId,
        })),
      ].slice(-100);
      next.eventId += state.eventId;
      next.bombsUsed = state.bombsUsed;
      next.aiLevels = state.aiLevels;
      next.aiDifficulty = state.aiDifficulty;
      return next;
    }
  }
}

// Bazowy ("trudny") silnik AI — zachowanie bez zmian, zero losowości.
function chooseAIActionHard(state: GameState): GameAction | null {
  const player = state.turn;
  const hand = state.hands[player];
  const bombReady =
    state.bidder === player &&
    state.bombsUsed < 2 &&
    (state.phase === "talon" ||
      state.phase === "exchange" ||
      state.phase === "contract");
  // Realna siła ręki vs zadeklarowany kontrakt: przed talonem bazujemy na
  // 7 kartach (wzór jak przy licytacji), po talonie na 10 kartach bez puli musiku.
  const handStrength = (() => {
    const points = hand.reduce((total, card) => total + CARD_POINTS[card.rank], 0);
    const meld = marriages(hand).reduce((total, suit) => total + MELD_POINTS[suit], 0);
    const aces = hand.filter((card) => card.rank === "A").length;
    const estimate =
      hand.length >= 10
        ? 40 + points * 0.75 + aces * 8 + meld * 0.8
        : 75 + points * 0.55 + aces * 9 + meld * 0.72;
    return Math.floor(estimate / 10) * 10;
  })();
  const shouldBomb = bombReady && handStrength + 20 < state.bid;
  switch (state.phase) {
    case "bidding": {
      const points = hand.reduce(
        (total, card) => total + CARD_POINTS[card.rank],
        0,
      );
      const meld = marriages(hand).reduce(
        (total, suit) => total + MELD_POINTS[suit],
        0,
      );
      const aces = hand.filter((card) => card.rank === "A").length;
      const ceiling = Math.min(
        maxBid(hand),
        Math.floor((75 + points * 0.55 + aces * 9 + meld * 0.72) / 10) * 10,
      );
      return state.bid + 10 <= ceiling
        ? { type: "BID", player, amount: state.bid + 10 }
        : { type: "PASS", player };
    }
    case "talon":
      return shouldBomb ? { type: "BOMB", player } : { type: "TAKE_TALON", player };
    case "exchange": {
      if (shouldBomb) return { type: "BOMB", player };
      const pairs = marriages(hand);
      const weight = (card: Card) =>
        CARD_POINTS[card.rank] +
        (card.rank === "A" ? 20 : card.rank === "10" ? 14 : 0) +
        (pairs.includes(card.suit) && ["Q", "K"].includes(card.rank) ? 70 : 0);
      const cards = [...hand]
        .sort((a, b) => weight(a) - weight(b))
        .slice(0, 2)
        .map((card) => card.id);
      // AI jak dotąd: po jednej karcie do każdego z przeciwników.
      const recipients: ExchangeRecipient[] = cards.map(
        (_, index) => (player + index + 1) % 3,
      );
      return { type: "EXCHANGE", player, cards, recipients };
    }
    case "contract":
      return shouldBomb
        ? { type: "BOMB", player }
        : { type: "DECLARE", player, amount: state.bid };
    case "playing": {
      const cards = legalCards(state, player);
      if (!cards.length) return null;
      if (!state.trick.length) {
        const pairs = marriages(hand)
          .filter((suit) => !state.melded[player].includes(suit))
          .sort((a, b) => MELD_POINTS[b] - MELD_POINTS[a]);
        const meld = cards.find(
          (card) => card.suit === pairs[0] && card.rank === "Q",
        );
        if (meld) return { type: "PLAY", player, cardId: meld.id };
        const ace = cards.find((card) => card.rank === "A");
        if (ace) return { type: "PLAY", player, cardId: ace.id };
      }
      const card = [...cards].sort(
        (a, b) => CARD_POINTS[a.rank] - CARD_POINTS[b.rank],
      )[0];
      return { type: "PLAY", player, cardId: card.id };
    }
    default:
      return null;
  }
}

interface AIProfile {
  // Korekta oceny ręki przy licytacji (punkty, może być ujemna).
  bidBoost: number;
  // Premia za karty kontrolne (as/10) w ocenie ręki przy licytacji.
  bidControl: number;
  // Jednostronny szum licytacji (0 = brak losowości).
  bidSpread: number;
  // Szansa na całkiem losową kartę w fazie rozgrywki.
  sloppyChance: number;
  // Bomba, gdy ocena ręki + margines < stawka (im wyżej, tym rzadziej).
  bombMargin: number;
  // Ocena siły licząca też gwarantowane meldy/lewy (mistrz) — zamiast prostej sumy punktów.
  smartBomb: boolean;
  // Pamięć rozegranych kart: bezpieczne wyjścia, ochrona meldunków, licytacja.
  remembersCards: boolean;
  // Zdejmowanie lew najtańszą bijącą kartą zamiast oddawania najniższej.
  winsTricks: boolean;
  // Oddawanie najcenniejszej karty, gdy lewy nie da się wziąć (słabszy gracz).
  dumpsPoints: boolean;
}

export const AI_PROFILES: Record<AIDifficulty, AIProfile> = {
  easy: {
    bidBoost: 0,
    bidControl: 0,
    bidSpread: 55,
    sloppyChance: 0.35,
    bombMargin: 70,
    smartBomb: false,
    remembersCards: false,
    winsTricks: false,
    dumpsPoints: true,
  },
  medium: {
    bidBoost: 0,
    bidControl: 0,
    bidSpread: 18,
    sloppyChance: 0.12,
    bombMargin: 20,
    smartBomb: false,
    remembersCards: false,
    winsTricks: false,
    dumpsPoints: false,
  },
  hard: {
    bidBoost: 0,
    bidControl: 0,
    bidSpread: 0,
    sloppyChance: 0,
    bombMargin: 20,
    smartBomb: false,
    remembersCards: false,
    winsTricks: false,
    dumpsPoints: false,
  },
  master: {
    // Licytuje tylko tyle, ile naprawdę udźwignie (ocena z zapasem).
    bidBoost: -10,
    // Asy i dziesiątki to pewniejsze punkty niż średnia karta, ale premia
    // w licytacji podnosiła stawki bez poprawy wykonania (test: 56% → 46%
    // kontraktów) — mistrz liczy je dopiero po talonie (masterHandStrength).
    bidControl: 0,
    bidSpread: 0,
    sloppyChance: 0,
    // Margines bomby w punktach realnych: 10 = bije tylko, gdy ręka realnie
    // nie wyrabia progu (ocena siły liczy meldy i lewy, nie samą sumę oczek).
    bombMargin: 10,
    smartBomb: true,
    remembersCards: true,
    winsTricks: true,
    dumpsPoints: false,
  },
};

// Identyfikatory kart, które zeszły już ze stołu (poza rękami, lewą i muskiem).
function playedCardIds(state: GameState): Set<string> {
  const known = new Set<string>();
  state.hands.forEach((hand) => hand.forEach((card) => known.add(card.id)));
  state.trick.forEach((play) => known.add(play.card.id));
  state.lastTrick.forEach((play) => known.add(play.card.id));
  state.talon.forEach((card) => known.add(card.id));
  state.revealedTalon.forEach((card) => known.add(card.id));
  return new Set(
    createDeck()
      .filter((card) => !known.has(card.id))
      .map((card) => card.id),
  );
}

function lowestByPoints(cards: Card[]): Card {
  return [...cards].sort(
    (a, b) => CARD_POINTS[a.rank] - CARD_POINTS[b.rank],
  )[0];
}

/**
 * Ocena realnego dorobku punktowego ręki mistrza (kalibrowana na 400
 * rozdaniach: korelacja 0,84 z realnymi punktami, regresja realne ≈ 1,09·s − 31).
 * Liczy meldy jako punkty prawie pewne (0,9), asy i dziesiątki jako lewy.
 */
function masterHandStrength(hand: Card[]): number {
  const points = hand.reduce((total, card) => total + CARD_POINTS[card.rank], 0);
  const meld = marriages(hand).reduce(
    (total, suit) => total + MELD_POINTS[suit],
    0,
  );
  const aces = hand.filter((card) => card.rank === "A").length;
  const tens = hand.filter((card) => card.rank === "10").length;
  const raw = points + meld * 0.9 + aces * 14 + tens * 5;
  return Math.round((raw * 1.09 - 31) / 10) * 10;
}

/** Ręka po wzięciu musiku: zostawiamy 10 najlepszych kart (2 idą do przeciwników). */
function bestTen(hand: Card[], talon: Card[] = []): Card[] {
  const value = (card: Card) =>
    CARD_POINTS[card.rank] +
    (card.rank === "A" ? 14 : card.rank === "10" ? 5 : 0);
  const target = Math.min(10, hand.length + talon.length);
  return [...hand, ...talon]
    .sort((a, b) => value(b) - value(a))
    .slice(0, Math.max(1, target));
}

function chooseAIActionTuned(
  state: GameState,
  profile: AIProfile,
  random: () => number,
): GameAction | null {
  const player = state.turn;
  const hand = state.hands[player];
  const bombReady =
    state.bidder === player &&
    state.bombsUsed < 2 &&
    (state.phase === "talon" ||
      state.phase === "exchange" ||
      state.phase === "contract");
  const strength = (() => {
    if (profile.smartBomb) {
      return masterHandStrength(
        bestTen(hand, state.phase === "talon" ? state.revealedTalon : []),
      );
    }
    const points = hand.reduce(
      (total, card) => total + CARD_POINTS[card.rank],
      0,
    );
    const meld = marriages(hand).reduce(
      (total, suit) => total + MELD_POINTS[suit],
      0,
    );
    const aces = hand.filter((card) => card.rank === "A").length;
    const estimate =
      hand.length >= 10
        ? 40 + points * 0.75 + aces * 8 + meld * 0.8
        : 75 + points * 0.55 + aces * 9 + meld * 0.72;
    return Math.floor(estimate / 10) * 10;
  })();
  // Faza talon: ocena opiera się na 7 kartach + widocznym musiku, a po wymianie
  // zostaje 8 kart — realny dorobek bywa wyższy niż sama ocena (test 3×1000),
  // dlatego przy bombie wymagamy zapasu względem ocenionej siły.
  const bombEstimate =
    profile.smartBomb ? Math.round((strength * 1.35) / 10) * 10 : strength;
  const shouldBomb = bombReady && bombEstimate + profile.bombMargin < state.bid;
  switch (state.phase) {
    case "bidding": {
      const points = hand.reduce(
        (total, card) => total + CARD_POINTS[card.rank],
        0,
      );
      const meld = marriages(hand).reduce(
        (total, suit) => total + MELD_POINTS[suit],
        0,
      );
      const aces = hand.filter((card) => card.rank === "A").length;
      // Mistrz wycenia też karty kontrolne (as/10) — ostrzejsza ocena siły ręki.
      const control =
        hand.filter((card) => card.rank === "A" || card.rank === "10").length *
        profile.bidControl;
      const estimate =
        75 + points * 0.55 + aces * 9 + meld * 0.72 + profile.bidBoost + control;
      const noise =
        profile.bidSpread > 0 ? (random() * 2 - 1) * profile.bidSpread : 0;
      const ceiling = Math.min(
        maxBid(hand),
        Math.floor((estimate + noise) / 10) * 10,
      );
      return state.bid + 10 <= ceiling
        ? { type: "BID", player, amount: state.bid + 10 }
        : { type: "PASS", player };
    }
    case "talon":
      return shouldBomb
        ? { type: "BOMB", player }
        : { type: "TAKE_TALON", player };
    case "exchange": {
      if (shouldBomb) return { type: "BOMB", player };
      const pairs = marriages(hand);
      const suitCount = (suit: Suit) =>
        hand.filter((card) => card.suit === suit).length;
      const weight = (card: Card) =>
        CARD_POINTS[card.rank] +
        (card.rank === "A" ? 20 : card.rank === "10" ? 14 : 0) +
        (pairs.includes(card.suit) && ["Q", "K"].includes(card.rank)
          ? profile.remembersCards
            ? 120
            : 70
          : 0) +
        (profile.remembersCards ? suitCount(card.suit) * 4 : 0);
      const cards = [...hand]
        .sort((a, b) => weight(a) - weight(b))
        .slice(0, 2)
        .map((card) => card.id);
      // AI jak dotąd: po jednej karcie do każdego z przeciwników.
      const recipients: ExchangeRecipient[] = cards.map(
        (_, index) => (player + index + 1) % 3,
      );
      return { type: "EXCHANGE", player, cards, recipients };
    }
    case "contract": {
      if (shouldBomb) return { type: "BOMB", player };
      if (profile.smartBomb) {
        // Po talonie i wymianie mistrz przelicza siłę 10 kart. Podnosi próg
        // tylko z zapasem względem oceny i w granicach reguły DECLARE
        // (max(bid, maxBid(hand))).
        const estimate = strength;
        const allowed = Math.max(state.bid, maxBid(hand));
        // Podnosimy o maks. 2 oczka (20 pkt) od wylicytowanej stawki i tylko
        // do połowy ocenionej siły — duże skoki przy błędzie oceny bolały najbardziej.
        const target = Math.min(
          allowed,
          state.bid + 20,
          Math.floor((estimate * 0.5) / 10) * 10,
        );
        if (target >= state.bid + 10) {
          return { type: "DECLARE", player, amount: target };
        }
      }
      return { type: "DECLARE", player, amount: state.bid };
    }
    case "playing": {
      const cards = legalCards(state, player);
      if (!cards.length) return null;
      if (profile.sloppyChance > 0 && random() < profile.sloppyChance) {
        const pick = cards[Math.floor(random() * cards.length)];
        return { type: "PLAY", player, cardId: pick.id };
      }
      if (!state.trick.length) {
        const pairSuits = marriages(hand)
          .filter((suit) => !state.melded[player].includes(suit))
          .sort((a, b) => MELD_POINTS[b] - MELD_POINTS[a]);
        const meld = cards.find(
          (card) => card.suit === pairSuits[0] && card.rank === "Q",
        );
        if (meld) return { type: "PLAY", player, cardId: meld.id };
        const ace = cards.find((card) => card.rank === "A");
        if (ace) return { type: "PLAY", player, cardId: ace.id };
        if (profile.remembersCards) {
          // Nie wychodzimy w kolor, w którym przeciwnik ma jeszcze asa.
          const played = playedCardIds(state);
          const liveAceSuits = new Set<Suit>(
            createDeck()
              .filter(
                (card) =>
                  card.rank === "A" &&
                  !hand.some((own) => own.id === card.id) &&
                  !played.has(card.id),
              )
              .map((card) => card.suit),
          );
          const safe = cards.filter((card) => !liveAceSuits.has(card.suit));
          if (safe.length) {
            const lead = lowestByPoints(safe);
            return { type: "PLAY", player, cardId: lead.id };
          }
        }
      }
      if (profile.dumpsPoints && state.trick.length) {
        const highest = [...cards].sort(
          (a, b) => CARD_POINTS[b.rank] - CARD_POINTS[a.rank],
        )[0];
        return { type: "PLAY", player, cardId: highest.id };
      }
      if (profile.winsTricks && state.trick.length) {
        const winner = winningPlay(state.trick, state.trump);
        // Warto brać tylko lewę z punktami — pusta lewa to obowiązek wyjścia.
        const trickPoints = state.trick.reduce(
          (total, play) => total + CARD_POINTS[play.card.rank],
          0,
        );
        if (winner) {
          const lead = state.trick[0].card.suit;
          const winners = cards.filter((card) =>
            beats(card, winner.card, lead, state.trump),
          );
          if (winners.length && trickPoints > 0) {
            const cheapest = lowestByPoints(winners);
            return { type: "PLAY", player, cardId: cheapest.id };
          }
          // Nie przebijemy — oddajemy kartę bez rozbrajania meldunku.
          const pairs = marriages(hand);
          const safeDump = cards.filter(
            (card) =>
              !(
                pairs.includes(card.suit) && ["Q", "K"].includes(card.rank)
              ),
          );
          const dump = lowestByPoints(safeDump.length ? safeDump : cards);
          return { type: "PLAY", player, cardId: dump.id };
        }
      }
      const lowest = lowestByPoints(cards);
      return { type: "PLAY", player, cardId: lowest.id };
    }
    default:
      return null;
  }
}

export function chooseAIAction(
  state: GameState,
  options: { level?: AIDifficulty; random?: () => number } = {},
): GameAction | null {
  const level = options.level ?? state.aiLevels?.[state.turn] ?? "hard";
  if (level === "hard") return chooseAIActionHard(state);
  return chooseAIActionTuned(
    state,
    AI_PROFILES[level],
    options.random ?? Math.random,
  );
}

/**
 * Filter game state for a specific client, hiding other players' private cards.
 * Returns a copy of the state where hands of other players are replaced with
 * face-down card placeholders preserving only the count.
 */
export function filterStateForClient(
  state: GameState,
  myPlayerId: number,
): GameState {
  const filtered = structuredClone(state);
  for (let i = 0; i < 3; i++) {
    if (i !== myPlayerId) {
      // Replace cards with hidden placeholders preserving count
      filtered.hands[i] = filtered.hands[i].map(() => ({
        id: `hidden-${i}-${Math.random().toString(36).slice(2)}`,
        suit: "spades" as const,
        rank: "9" as const,
        hidden: true,
      }));
    }
  }
  // Talon jest prywatny dla gościa do fazy ujawnienia (SPEC 09, F1-6).
  filtered.talon = [];
  return filtered;
}

/**
 * Type guard to check if a card is a hidden placeholder.
 */
export function isHiddenCard(card: { hidden?: boolean }): boolean {
  return card.hidden === true;
}
