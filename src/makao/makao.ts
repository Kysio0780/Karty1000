/**
 * Silnik gry „Makao" — MVP wg SPEC v5 (`design/05-makao.md`).
 *
 * Zasady:
 * - Talia 54 kart (52 zwykłe + 2 Jokery), 5 kart na rękę.
 * - Dokładasz kartę tego samego koloru albo tej samej rangi co wierzch stosu.
 * - 2 / 3 / K♥ budują pulę doboru (2+3=5, 3+3=6 …), następny gracz dokłada
 *   kolejną karę albo dobiera całą pulę i traci turę.
 * - 4 pauzuje następnego gracza, W żąda rangi, A ustawia obowiązujący kolor.
 * - Joker przejmuje rangę i kolor wybrane przez gracza (wild).
 * - „Makao!" trzeba zgłosić przy 1 karcie przed własną następną turą,
 *   inaczej kara 5 kart. AI zgłasza zawsze.
 * - Jedno rozdanie = partia, bez punktacji.
 *
 * Reducer jest jedynym miejscem mutacji stanu.
 */
import {
  AI_DIFFICULTY_LEVELS,
  AI_NAMES,
  createMakaoDeck,
  MAKAO_RANKS,
  NAMES,
  RANK_NAMES,
  SUITS,
  SUIT_NAMES,
  type AIDifficulty,
  type Card,
  type Difficulty,
  type Rank,
  type Suit,
} from "../game";

export const MAKAO_MIN_PLAYERS = 2;
export const MAKAO_MAX_PLAYERS = 4;
export const MAKAO_DEFAULT_PLAYERS = 3;
export const MAKAO_HAND_SIZE = 5;
export const MAKAO_PENALTY_DRAW = 5;
export const MAKAO_REQUEST_DRAW = 2;
export const MAKAO_LOG_LIMIT = 100;

export type MakaoPlayerType = "human" | "ai" | "remote";

export interface MakaoEvent {
  id: number;
  text: string;
  kind: "info" | "play" | "draw" | "penalty" | "win";
}

export interface MakaoGameState {
  version: 1;
  gameId: string;
  playerCount: number;
  playerNames: string[];
  /** Dokładnie jeden „human"; pozostałe „ai" albo „remote" (Wi-Fi). */
  playerTypes: MakaoPlayerType[];
  phase: "playing" | "gameOver";
  hands: Card[][];
  drawPile: Card[];
  discard: Card[];
  /** Tożsamość wierzchniej karty stosu (Joker → wybrana ranga). */
  topRank: Rank;
  topSuit: Suit;
  /** Kolor wymuszony przez Asa / Jokera-Asa (do następnego Asa). */
  activeSuit: Suit | null;
  /** Pula karnego doboru (0 = brak). */
  drawPenalty: number;
  /** Żądanie Waleta / Jokera-Waleta. */
  requestedRank: Rank | null;
  /** Czwórka: następny gracz traci turę. */
  skipTurn: boolean;
  turn: number;
  makaoDeclared: boolean[];
  winner: number | null;
  difficulty: AIDifficulty[];
  log: MakaoEvent[];
  eventId: number;
}

export type MakaoAction =
  | {
      type: "PLAY";
      player: number;
      cardId: string;
      /** Kolor po Asie / Jokerze-Asie. */
      suit?: Suit;
      /** Żądana ranga po Walecie / Jokerze-Walecie. */
      rank?: Rank;
      /** Tożsamość Jokera: ranga. */
      jokerRank?: Rank;
      /** Tożsamość Jokera: kolor. */
      jokerSuit?: Suit;
    }
  | { type: "DRAW"; player: number }
  | { type: "DECLARE_MAKAO"; player: number }
  | {
      type: "NEW_GAME";
      playerCount: number;
      playerTypes: MakaoPlayerType[];
      difficulty: AIDifficulty[];
      playerNames: string[];
    };

export function isMakaoPenaltyCard(rank: Rank, suit: Suit): boolean {
  return rank === "2" || rank === "3" || (rank === "K" && suit === "hearts");
}

export function makaoPenaltyValue(rank: Rank, suit: Suit): number {
  if (rank === "2") return 2;
  if (rank === "3") return 3;
  if (rank === "K" && suit === "hearts") return 5;
  return 0;
}

/** Karta funkcyjna — nie może otworzyć stołu („pierwsza karta ratuje"). */
function isFunctionalCard(rank: Rank, suit: Suit): boolean {
  return (
    isMakaoPenaltyCard(rank, suit) ||
    rank === "4" ||
    rank === "J" ||
    rank === "A" ||
    rank === "Joker"
  );
}

export function sortMakaoHand(cards: Card[]): Card[] {
  return [...cards].sort(
    (a, b) =>
      SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) ||
      MAKAO_RANKS.indexOf(a.rank) - MAKAO_RANKS.indexOf(b.rank),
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

function addEvent(
  state: MakaoGameState,
  text: string,
  kind: MakaoEvent["kind"] = "info",
) {
  state.eventId += 1;
  state.log = [
    ...state.log,
    { id: state.eventId, text, kind },
  ].slice(-MAKAO_LOG_LIMIT);
}

function isPlayer(state: MakaoGameState, player: number): boolean {
  return (
    Number.isInteger(player) &&
    player >= 0 &&
    player < state.playerCount
  );
}

function resolveDifficulty(
  difficulty: Difficulty,
  count: number,
  random: () => number,
): AIDifficulty[] {
  if (difficulty !== "random") return new Array(count).fill(difficulty);
  const pick = () =>
    AI_DIFFICULTY_LEVELS[
      Math.min(
        AI_DIFFICULTY_LEVELS.length - 1,
        Math.floor(random() * AI_DIFFICULTY_LEVELS.length),
      )
    ];
  return Array.from({ length: count }, pick);
}

function createPlayerNames(
  playerName: string,
  count: number,
  random: () => number,
): string[] {
  const human = playerName.trim().slice(0, 24) || NAMES[0];
  const normalize = (name: string) => name.trim().toLocaleLowerCase("pl");
  const pool = shuffle(
    AI_NAMES.filter((name) => normalize(name) !== normalize(human)),
    random,
  );
  const names = [human];
  for (let i = 1; i < count; i++) {
    names.push(pool[(i - 1) % pool.length] ?? `Gracz ${i + 1}`);
  }
  return names;
}

function clampPlayerCount(value: number): number {
  return Math.min(
    MAKAO_MAX_PLAYERS,
    Math.max(MAKAO_MIN_PLAYERS, Math.round(value)),
  );
}

function normalizeTypes(
  count: number,
  types: MakaoPlayerType[] | undefined,
): MakaoPlayerType[] {
  const result: MakaoPlayerType[] = Array.from(
    { length: count },
    () => "ai" as MakaoPlayerType,
  );
  result[0] = "human";
  for (let i = 1; i < count; i++) {
    result[i] = types?.[i] === "remote" ? "remote" : "ai";
  }
  return result;
}

/** Nowa partia Makao: 5 kart na rękę, reszta na stos doboru. */
function dealMakao(
  playerCount: number,
  playerNames: string[],
  playerTypes: MakaoPlayerType[],
  difficulty: AIDifficulty[],
  random: () => number,
): MakaoGameState {
  const deck = shuffle(createMakaoDeck(), random);
  const hands: Card[][] = [];
  let offset = 0;
  for (let player = 0; player < playerCount; player++) {
    hands.push(sortMakaoHand(deck.slice(offset, offset + MAKAO_HAND_SIZE)));
    offset += MAKAO_HAND_SIZE;
  }
  const pile = deck.slice(offset);
  const discard: Card[] = [];
  // „Pierwsza karta ratuje": funkcyjne wracają pod spód stosu doboru.
  while (pile.length > 0) {
    const card = pile.pop()!;
    if (isFunctionalCard(card.rank, card.suit)) {
      pile.unshift(card);
      continue;
    }
    discard.push(card);
    break;
  }
  const top = discard[discard.length - 1] ?? { id: "spades-9", suit: "spades", rank: "9" };
  const state: MakaoGameState = {
    version: 1,
    gameId: "makao",
    playerCount,
    playerNames: [...playerNames],
    playerTypes: [...playerTypes],
    phase: "playing",
    hands,
    drawPile: pile,
    discard,
    topRank: top.rank,
    topSuit: top.suit,
    activeSuit: null,
    drawPenalty: 0,
    requestedRank: null,
    skipTurn: false,
    turn: Math.min(
      playerCount - 1,
      Math.max(0, Math.floor(random() * playerCount)),
    ),
    makaoDeclared: new Array(playerCount).fill(false),
    winner: null,
    difficulty: [...difficulty],
    log: [],
    eventId: 0,
  };
  addEvent(state, `Nowa partia. Każdy dostaje ${MAKAO_HAND_SIZE} kart.`);
  addEvent(
    state,
    `Na stole: ${RANK_NAMES[state.topRank]} ${SUIT_NAMES[state.topSuit]}.`,
  );
  addEvent(state, `Pierwszy ruch: ${state.playerNames[state.turn]}.`);
  return state;
}

export function createMakaoGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
  playerCount: number = MAKAO_DEFAULT_PLAYERS,
  opponentTypes: ("ai" | "remote")[] = [],
  opponentLevels: AIDifficulty[] = [],
): MakaoGameState {
  const count = clampPlayerCount(playerCount);
  const types = normalizeTypes(
    count,
    ["human", ...opponentTypes] as MakaoPlayerType[],
  );
  // Poziom każdego miejsca AI można ustawić osobno; brak → poziom globalny.
  const fallback = resolveDifficulty(difficulty, count, random);
  const levels = fallback.map(
    (level, index) => (index === 0 ? level : (opponentLevels[index - 1] ?? level)),
  );
  return dealMakao(
    count,
    createPlayerNames(playerName, count, random),
    types,
    levels,
    random,
  );
}

/** Kolor obowiązujący do dopasowania w zwykłym ruchu. */
export function makaoRequiredSuit(state: MakaoGameState): Suit {
  return state.activeSuit ?? state.topSuit;
}

/** Czy kartę można w ogóle wyłożyć (Joker zawsze, z ograniczeniami efektów). */
export function makaoCardPlayable(
  state: MakaoGameState,
  player: number,
  card: Card,
): boolean {
  if (state.phase !== "playing" || state.turn !== player) return false;
  if (!isPlayer(state, player)) return false;
  if (state.drawPenalty > 0) {
    return card.rank === "Joker" || isMakaoPenaltyCard(card.rank, card.suit);
  }
  if (state.requestedRank) {
    return (
      card.rank === "Joker" ||
      card.rank === state.requestedRank ||
      card.rank === "J"
    );
  }
  return (
    card.rank === "Joker" ||
    card.suit === makaoRequiredSuit(state) ||
    card.rank === state.topRank
  );
}

/** Legalne karty ręki gracza (do podświetlenia w UI). */
export function makaoLegalCards(
  state: MakaoGameState,
  player: number,
): Card[] {
  if (state.phase !== "playing" || state.turn !== player) return [];
  return state.hands[player].filter((card) =>
    makaoCardPlayable(state, player, card),
  );
}

export function makaoCanPlay(state: MakaoGameState, player: number): boolean {
  return state.phase === "playing" && makaoLegalCards(state, player).length > 0;
}

export interface MakaoChoice {
  /** Joker wymaga wyboru tożsamości (ranga + kolor). */
  joker: boolean;
  /** Wybór obowiązującego koloru (As / Joker-As). */
  suit: boolean;
  /** Wybór żądanej rangi (Walet / Joker-Walet). */
  rank: boolean;
}

/** Jakie wybory trzeba zebrać przed zagraniem tej karty. */
export function makaoNeedsChoice(
  _state: MakaoGameState,
  card: Card,
): MakaoChoice {
  if (card.rank === "Joker") {
    return { joker: true, suit: false, rank: false };
  }
  return {
    joker: false,
    suit: card.rank === "A",
    rank: card.rank === "J",
  };
}

/** Dopuszczalne rangi tożsamości Jokera w obecnym stanie. */
export function makaoJokerRanks(
  state: MakaoGameState,
): Rank[] {
  if (state.drawPenalty > 0) return ["2", "3", "K"];
  if (state.requestedRank) {
    return state.requestedRank === "J"
      ? ["J"]
      : MAKAO_RANKS.filter((rank) => rank === state.requestedRank || rank === "J");
  }
  return [...MAKAO_RANKS];
}

/** Czy kolor tożsamości Jokera jest dopuszczalny (K♥ tylko w karze). */
export function makaoJokerSuitAllowed(
  state: MakaoGameState,
  rank: Rank,
  suit: Suit,
): boolean {
  if (state.drawPenalty > 0) {
    if (rank === "K") return suit === "hearts";
    return rank === "2" || rank === "3";
  }
  return true;
}

/**
 * Tożsamość karty po zagraniu: dla Jokera wybrana ranga i kolor,
 * dla zwykłej karty jej własne oznaczenia.
 */
function playIdentity(
  state: MakaoGameState,
  action: Extract<MakaoAction, { type: "PLAY" }>,
): { card: Card; rank: Rank; suit: Suit } | null {
  const hand = state.hands[action.player] ?? [];
  const card = hand.find((candidate) => candidate.id === action.cardId);
  if (!card) return null;
  if (card.rank !== "Joker") {
    return { card, rank: card.rank, suit: card.suit };
  }
  if (!action.jokerRank || !action.jokerSuit) return null;
  if (!MAKAO_RANKS.includes(action.jokerRank)) return null;
  if (!makaoJokerSuitAllowed(state, action.jokerRank, action.jokerSuit)) {
    return null;
  }
  return { card, rank: action.jokerRank, suit: action.jokerSuit };
}

function validatePlay(
  state: MakaoGameState,
  action: Extract<MakaoAction, { type: "PLAY" }>,
): { card: Card; rank: Rank; suit: Suit } | null {
  if (!isPlayer(state, action.player) || state.turn !== action.player) {
    return null;
  }
  const identity = playIdentity(state, action);
  if (!identity) return null;
  const { rank, suit } = identity;

  if (state.drawPenalty > 0) {
    return isMakaoPenaltyCard(rank, suit) ? identity : null;
  }
  if (state.requestedRank) {
    return rank === state.requestedRank || rank === "J" ? identity : null;
  }
  if (rank === "Joker") return null;
  return suit === makaoRequiredSuit(state) || rank === state.topRank
    ? identity
    : null;
}

function refillDrawPile(state: MakaoGameState, random: () => number): boolean {
  if (state.drawPile.length > 0) return true;
  if (state.discard.length < 2) return false;
  const top = state.discard[state.discard.length - 1];
  const rest = state.discard.slice(0, -1);
  state.drawPile = shuffle(rest, random);
  state.discard = [top];
  addEvent(state, "Stos doboru się skończył — tasowanie odkrytych kart.", "draw");
  return state.drawPile.length > 0;
}

function drawCards(
  state: MakaoGameState,
  player: number,
  count: number,
  random: () => number,
): number {
  let drawn = 0;
  for (let index = 0; index < count; index++) {
    if (!refillDrawPile(state, random)) break;
    const card = state.drawPile.pop();
    if (!card) break;
    state.hands[player] = sortMakaoHand([...state.hands[player], card]);
    drawn += 1;
  }
  return drawn;
}

/**
 * Po ruchu/graczu: pauza (4), kara „Makao!" i kolej następnego gracza.
 * Kara „Makao!": tura gracza z 1 kartą bez zgłoszenia → +5 kart i pauza.
 */
function advanceTurn(
  state: MakaoGameState,
  from: number,
  random: () => number,
) {
  if (state.phase !== "playing") return;
  const count = state.playerCount;
  let next = (from + 1) % count;
  if (state.skipTurn) {
    state.skipTurn = false;
    addEvent(
      state,
      `${state.playerNames[next]} pauzuje turę po czwórce.`,
      "info",
    );
    next = (next + 1) % count;
  }
  let guard = 0;
  while (
    state.hands[next].length === 1 &&
    !state.makaoDeclared[next] &&
    guard <= count
  ) {
    guard += 1;
    const drawn = drawCards(state, next, MAKAO_PENALTY_DRAW, random);
    addEvent(
      state,
      `${state.playerNames[next]} nie zgłosił „Makao!" — dobiera ${drawn} kart i traci turę.`,
      "penalty",
    );
    if (drawn === 0) break;
    next = (next + 1) % count;
  }
  state.turn = next;
}

function finishIfWinner(state: MakaoGameState, player: number) {
  if (state.hands[player].length > 0) return false;
  state.phase = "gameOver";
  state.winner = player;
  addEvent(state, `${state.playerNames[player]} wygrywa partię!`, "win");
  return true;
}

function applyPlay(
  state: MakaoGameState,
  action: Extract<MakaoAction, { type: "PLAY" }>,
  identity: { card: Card; rank: Rank; suit: Suit },
  random: () => number,
): MakaoGameState {
  const { card, rank, suit } = identity;
  const player = action.player;
  state.hands[player] = state.hands[player].filter(
    (candidate) => candidate.id !== card.id,
  );
  state.discard = [...state.discard, card];
  state.topRank = rank;
  state.topSuit = suit;
  addEvent(
    state,
    `${state.playerNames[player]} zagrywa ${
      card.rank === "Joker"
        ? `Jokera jako ${RANK_NAMES[rank]} ${SUIT_NAMES[suit]}`
        : `${RANK_NAMES[rank]} ${SUIT_NAMES[suit]}`
    }.`,
    "play",
  );

  if (isMakaoPenaltyCard(rank, suit)) {
    state.drawPenalty += makaoPenaltyValue(rank, suit);
    state.activeSuit = null;
    state.requestedRank = null;
    addEvent(
      state,
      `Kara doboru: ${state.drawPenalty} kart.`,
      "penalty",
    );
  } else if (rank === "4") {
    state.skipTurn = true;
    state.requestedRank = null;
    addEvent(state, "Czwórka — następny gracz pauzuje.", "info");
  } else if (rank === "J") {
    const requested = action.rank ?? "A";
    state.requestedRank = requested;
    state.activeSuit = null;
    addEvent(
      state,
      `Żądanie: ${RANK_NAMES[requested]}.`,
      "info",
    );
  } else if (rank === "A") {
    const suitChoice = action.suit ?? suit;
    state.activeSuit = suitChoice;
    state.requestedRank = null;
    addEvent(
      state,
      `Kolor obowiązujący: ${SUIT_NAMES[suitChoice]}.`,
      "info",
    );
  } else {
    state.requestedRank = null;
  }

  // AI zawsze zgłasza „Makao!" (kara dotyczy tylko człowieka).
  if (
    state.playerTypes[player] === "ai" &&
    state.hands[player].length === 1
  ) {
    state.makaoDeclared[player] = true;
    addEvent(state, `${state.playerNames[player]}: Makao!`, "info");
  }

  if (!finishIfWinner(state, player)) {
    advanceTurn(state, player, random);
  }
  return state;
}

export function makaoReducer(
  previous: MakaoGameState,
  action: MakaoAction,
  random: () => number = Math.random,
): MakaoGameState {
  if (action.type === "NEW_GAME") {
    const count = clampPlayerCount(action.playerCount);
    return dealMakao(
      count,
      action.playerNames.slice(0, count),
      normalizeTypes(count, action.playerTypes),
      action.difficulty.slice(0, count),
      random,
    );
  }
  if (previous.phase !== "playing") return previous;
  if (!isPlayer(previous, action.player)) return previous;
  if (previous.turn !== action.player) return previous;

  const state: MakaoGameState = structuredClone(previous);

  if (action.type === "DECLARE_MAKAO") {
    if (state.hands[action.player].length !== 1) return previous;
    if (state.makaoDeclared[action.player]) return previous;
    state.makaoDeclared[action.player] = true;
    addEvent(state, `${state.playerNames[action.player]}: Makao!`, "info");
    return state;
  }

  if (action.type === "PLAY") {
    const identity = validatePlay(state, action);
    if (!identity) return previous;
    state.makaoDeclared[action.player] = false;
    return applyPlay(state, action, identity, random);
  }

  // DRAW — cała pula (kara), 2 karty (żądanie) albo 1 karta.
  if (state.drawPenalty > 0) {
    const pile = state.drawPenalty;
    const drawn = drawCards(state, action.player, pile, random);
    state.drawPenalty = 0;
    addEvent(
      state,
      `${state.playerNames[action.player]} dobiera ${drawn} kart kary i traci turę.`,
      "draw",
    );
  } else if (state.requestedRank) {
    const drawn = drawCards(state, action.player, MAKAO_REQUEST_DRAW, random);
    state.requestedRank = null;
    addEvent(
      state,
      `${state.playerNames[action.player]} dobiera ${drawn} karty i pauzuje.`,
      "draw",
    );
  } else {
    const drawn = drawCards(state, action.player, 1, random);
    addEvent(
      state,
      drawn > 0
        ? `${state.playerNames[action.player]} dobiera kartę.`
        : `${state.playerNames[action.player]} pasuje — brak kart w stosie.`,
      "draw",
    );
  }
  advanceTurn(state, action.player, random);
  return state;
}

export function isMakaoGameOver(state: MakaoGameState): boolean {
  return state.phase === "gameOver";
}

export function getMakaoWinner(state: MakaoGameState): string | null {
  if (state.phase !== "gameOver" || state.winner === null) return null;
  return state.playerNames[state.winner] ?? null;
}

/** Liczba kart, które trafiłyby na rękę przy „dobierz". */
export function makaoDrawCount(state: MakaoGameState): number {
  if (state.drawPenalty > 0) return state.drawPenalty;
  if (state.requestedRank) return MAKAO_REQUEST_DRAW;
  return 1;
}

export function makaoSuitLabel(suit: Suit): string {
  return SUIT_NAMES[suit];
}

export function makaoRankLabel(rank: Rank): string {
  return RANK_NAMES[rank];
}

function bestSuit(state: MakaoGameState, player: number): Suit {
  const counts = new Map<Suit, number>();
  for (const card of state.hands[player]) {
    if (card.rank === "Joker") continue;
    counts.set(card.suit, (counts.get(card.suit) ?? 0) + 1);
  }
  let best: Suit = SUITS[0];
  let bestCount = -1;
  for (const suit of SUITS) {
    const count = counts.get(suit) ?? 0;
    if (count > bestCount) {
      best = suit;
      bestCount = count;
    }
  }
  return best;
}

function bestRank(state: MakaoGameState, player: number): Rank {
  const counts = new Map<Rank, number>();
  for (const card of state.hands[player]) {
    if (card.rank === "Joker") continue;
    counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
  }
  let best: Rank = "A";
  let bestCount = 0;
  for (const rank of MAKAO_RANKS) {
    const count = counts.get(rank) ?? 0;
    if (count > bestCount) {
      best = rank;
      bestCount = count;
    }
  }
  return best;
}

/** Jedno konkretne zagranie AI dla karty — z wyborami efektów. */
function actionForCard(
  state: MakaoGameState,
  player: number,
  card: Card,
): Extract<MakaoAction, { type: "PLAY" }> | null {
  const base = { type: "PLAY" as const, player, cardId: card.id };
  if (card.rank !== "Joker") {
    const action: Extract<MakaoAction, { type: "PLAY" }> = { ...base };
    if (card.rank === "A") action.suit = bestSuit(state, player);
    if (card.rank === "J") action.rank = bestRank(state, player);
    return validatePlay(state, action) ? action : null;
  }
  const suit = bestSuit(state, player);
  if (state.drawPenalty > 0) {
    for (const rank of ["2", "3", "K"] as Rank[]) {
      const jokerSuit: Suit = rank === "K" ? "hearts" : suit;
      const action: Extract<MakaoAction, { type: "PLAY" }> = {
        ...base,
        jokerRank: rank,
        jokerSuit,
      };
      if (validatePlay(state, action)) return action;
    }
    return null;
  }
  if (state.requestedRank) {
    const ranks: Rank[] =
      state.requestedRank === "J"
        ? ["J"]
        : [state.requestedRank, "J"];
    for (const rank of ranks) {
      const action: Extract<MakaoAction, { type: "PLAY" }> = {
        ...base,
        jokerRank: rank,
        jokerSuit: suit,
      };
      if (rank === "J") action.rank = bestRank(state, player);
      if (validatePlay(state, action)) return action;
    }
    return null;
  }
  const options: { rank: Rank; suit: Suit; rankChoice?: Rank; suitChoice?: Suit }[] = [
    { rank: state.topRank, suit: state.topSuit },
    { rank: "A", suit, suitChoice: suit },
    { rank: "J", suit, rankChoice: bestRank(state, player) },
    { rank: "4", suit },
  ];
  for (const option of options) {
    const action: Extract<MakaoAction, { type: "PLAY" }> = {
      ...base,
      jokerRank: option.rank,
      jokerSuit: option.suit,
    };
    if (option.suitChoice) action.suit = option.suitChoice;
    if (option.rankChoice) action.rank = option.rankChoice;
    if (validatePlay(state, action)) return action;
  }
  return null;
}

/** Wszystkie sensowne legalne akcje gracza (UI/testy/AI). */
export function makaoLegalActions(
  state: MakaoGameState,
  player: number,
): MakaoAction[] {
  if (state.phase !== "playing" || state.turn !== player) return [];
  const actions: MakaoAction[] = [];
  for (const card of makaoLegalCards(state, player)) {
    const action = actionForCard(state, player, card);
    if (action) actions.push(action);
  }
  actions.push({ type: "DRAW", player });
  if (state.hands[player].length === 1 && !state.makaoDeclared[player]) {
    actions.push({ type: "DECLARE_MAKAO", player });
  }
  return actions;
}

function playScore(action: MakaoAction, state: MakaoGameState): number {
  if (action.type !== "PLAY") return 0;
  const card = state.hands[action.player]?.find(
    (candidate) => candidate.id === action.cardId,
  );
  if (!card) return 0;
  const rank = card.rank === "Joker" ? action.jokerRank : card.rank;
  const suit = card.rank === "Joker" ? action.jokerSuit : card.suit;
  if (!rank || !suit) return 0;
  let score = 0;
  if (isMakaoPenaltyCard(rank, suit)) score += 4;
  if (rank === "4") score += 3;
  if (rank === "A") score += 2;
  if (card.rank === "Joker") score -= 3;
  if (state.drawPenalty > 0) score += 2;
  return score;
}

export function chooseMakaoAIAction(
  state: MakaoGameState,
  player: number,
  level: AIDifficulty = "hard",
  random: () => number = Math.random,
): MakaoAction | null {
  if (state.phase !== "playing" || state.turn !== player) return null;
  if (state.hands[player].length === 1 && !state.makaoDeclared[player]) {
    return { type: "DECLARE_MAKAO", player };
  }
  const options = makaoLegalActions(state, player).filter(
    (action): action is Extract<MakaoAction, { type: "PLAY" }> =>
      action.type === "PLAY",
  );
  if (!options.length) return { type: "DRAW", player };
  if (level === "easy") {
    return options[Math.floor(random() * options.length)];
  }
  const scored = options
    .map((action) => ({ action, score: playScore(action, state) }))
    .sort((a, b) => b.score - a.score);
  if (level === "medium" && random() < 0.2) {
    return options[Math.floor(random() * options.length)];
  }
  return scored[0].action;
}

/** Nazwa miejsca do UI: człowiek / AI (poziom) / Wi-Fi. */
export function makaoSeatKindLabel(
  state: MakaoGameState,
  player: number,
): string {
  const type = state.playerTypes[player];
  if (type === "human") return "Człowiek";
  if (type === "remote") return "Wi-Fi";
  return "AI";
}

export function isMakaoStatePlayable(state: MakaoGameState): boolean {
  return state.phase === "playing";
}

export { MAKAO_RANKS };
