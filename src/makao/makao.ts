/**
 * Silnik gry „Makao" — MVP wg SPEC v5 (`design/05-makao.md`).
 *
 * Zasady:
 * - Talia 54 kart (52 zwykłe + 2 Jokery), 5 kart na rękę.
 * - Dokładasz kartę tego samego koloru albo tej samej rangi co wierzch stosu.
 * - 2 / 3 / K♥ budują pulę doboru (2+3=5, 3+3=6 …), następny gracz dokłada
 *   kolejną karę albo dobiera całą pulę i traci turę.
 * - 4 pauzuje następnego gracza, W żąda rangi, A ustawia obowiązujący kolor.
 * - Walet i As wolno kłaść tylko na kartę tego samego koloru albo inną figurę.
 * - Joker kopiuje wierzch stosu: rangę, kolor i funkcję skopiowanej karty.
 * - Kilka kart tej samej rangi można wyłożyć jednym ruchem (`PLAY_MULTIPLE`).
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
  version: 2;
  gameId: string;
  playerCount: number;
  playerNames: string[];
  /** Dokładnie jeden „human"; pozostałe „ai" albo „remote" (Wi-Fi). */
  playerTypes: MakaoPlayerType[];
  phase: "playing" | "gameOver";
  hands: Card[][];
  drawPile: Card[];
  discard: Card[];
  /** Tożsamość wierzchniej karty stosu (Joker → skopiowana karta). */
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

/** Wybory efektu pojedynczej karty (kolor po Asie, ranga po Walecie). */
export interface MakaoPlayChoices {
  suit?: Suit;
  rank?: Rank;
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
    }
  | {
      /** Kilka kart tej samej rangi w jednym ruchu (atomowo). */
      type: "PLAY_MULTIPLE";
      player: number;
      cardIds: string[];
      /** Wybory efektów kolejnych kart (indeks zgodny z cardIds). */
      choices?: MakaoPlayChoices[];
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
    version: 2,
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

/**
 * Tożsamość karty w momencie zagrania: Joker kopiuje wierzch stosu
 * (rangę, kolor i funkcję), zwykła karta ma własne oznaczenia.
 */
export function makaoCardIdentity(
  state: MakaoGameState,
  card: Card,
): { rank: Rank; suit: Suit } {
  if (card.rank === "Joker") {
    return { rank: state.topRank, suit: state.topSuit };
  }
  return { rank: card.rank, suit: card.suit };
}

/**
 * Czy kartę o tej randze i kolorze wolno położyć na obecny stos.
 * Kara doboru i żądanie rangi mają własne reguły. Poza nimi obowiązuje
 * kolor obowiązujący albo ta sama ranga — dla Waleta i Asa oznacza to
 * wyłącznie ten sam kolor lub drugą figurę (żadnej innej rangi).
 */
function identityPlayable(
  state: MakaoGameState,
  rank: Rank,
  suit: Suit,
): boolean {
  if (state.drawPenalty > 0) return isMakaoPenaltyCard(rank, suit);
  if (state.requestedRank) return rank === state.requestedRank || rank === "J";
  return suit === makaoRequiredSuit(state) || rank === state.topRank;
}

/** Czy kartę można w ogóle wyłożyć (Joker jako kopia wierzchu stosu). */
export function makaoCardPlayable(
  state: MakaoGameState,
  player: number,
  card: Card,
): boolean {
  if (state.phase !== "playing" || state.turn !== player) return false;
  if (!isPlayer(state, player)) return false;
  const identity = makaoCardIdentity(state, card);
  return identityPlayable(state, identity.rank, identity.suit);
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
  /** Wybór obowiązującego koloru (As / Joker-As). */
  suit: boolean;
  /** Wybór żądanej rangi (Walet / Joker-Walet). */
  rank: boolean;
}

/** Jakie wybory trzeba zebrać przed zagraniem tej karty. */
export function makaoNeedsChoice(
  state: MakaoGameState,
  card: Card,
): MakaoChoice {
  const { rank } = makaoCardIdentity(state, card);
  return { suit: rank === "A", rank: rank === "J" };
}

interface MakaoIdentity {
  card: Card;
  rank: Rank;
  suit: Suit;
}

export interface MakaoSequence {
  state: MakaoGameState;
  choices: MakaoPlayChoices[];
}

/**
 * Sprawdza i wykonuje całą sekwencję kart jednego ruchu na kopii stanu.
 * Zwraca null, jeśli choć jedna karta jest nielegalna — ruch jest atomowy.
 * Kolejne karty muszą mieć rangę pierwszej zagranej (Joker się nie liczy).
 */
export function simulateMakaoSequence(
  previous: MakaoGameState,
  player: number,
  cardIds: unknown,
  choices: (MakaoPlayChoices | undefined)[] = [],
): MakaoSequence | null {
  if (previous.phase !== "playing" || previous.turn !== player) return null;
  if (!isPlayer(previous, player)) return null;
  if (!Array.isArray(cardIds) || cardIds.length === 0) return null;
  if (cardIds.length > MAKAO_HAND_SIZE * 2) return null;
  if (!cardIds.every((id): id is string => typeof id === "string")) return null;
  if (new Set(cardIds).size !== cardIds.length) return null;

  const state = structuredClone(previous);
  let sequenceRank: Rank | null = null;
  const applied: MakaoPlayChoices[] = [];

  for (let index = 0; index < cardIds.length; index += 1) {
    const card = state.hands[player].find(
      (candidate) => candidate.id === cardIds[index],
    );
    if (!card) return null;
    const identity = makaoCardIdentity(state, card);
    if (!identityPlayable(state, identity.rank, identity.suit)) return null;
    if (
      sequenceRank !== null &&
      card.rank !== "Joker" &&
      card.rank !== sequenceRank
    ) {
      return null;
    }
    if (sequenceRank === null) {
      sequenceRank = card.rank === "Joker" ? identity.rank : card.rank;
    }
    const requested = choices[index] ?? {};
    const choice: MakaoPlayChoices = {};
    if (identity.rank === "A") {
      choice.suit = SUITS.includes(requested.suit as Suit)
        ? (requested.suit as Suit)
        : identity.suit;
    }
    if (identity.rank === "J") {
      choice.rank = MAKAO_RANKS.includes(requested.rank as Rank)
        ? (requested.rank as Rank)
        : "A";
    }
    applyPlayToState(state, player, { card, ...identity }, choice);
    applied.push(choice);
  }
  return { state, choices: applied };
}

/** Czy kartę można dołożyć jako kolejną w wybranej sekwencji. */
export function makaoCanExtendSequence(
  state: MakaoGameState,
  player: number,
  cardIds: string[],
  card: Card,
): boolean {
  if (cardIds.includes(card.id)) return false;
  return simulateMakaoSequence(state, player, [...cardIds, card.id]) !== null;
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

/**
 * Wykłada pojedynczą kartę na stos i wykonuje jej efekt, bez zmiany tury.
 * Przy wielokrotnym zagraniu wołane w pętli, po jednej karcie.
 */
function applyPlayToState(
  state: MakaoGameState,
  player: number,
  identity: MakaoIdentity,
  choice: MakaoPlayChoices,
) {
  const { card, rank, suit } = identity;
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
    const requested = choice.rank ?? "A";
    state.requestedRank = requested;
    state.activeSuit = null;
    addEvent(
      state,
      `Żądanie: ${RANK_NAMES[requested]}.`,
      "info",
    );
  } else if (rank === "A") {
    const suitChoice = choice.suit ?? suit;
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
}

/**
 * Koniec ruchu: zgłoszenie „Makao!" przez AI (bezpieczeństwo), wygrana albo kolej następnego
 * gracza. Wołane raz, po wszystkich kartach ruchu.
 */
function finishPlay(
  state: MakaoGameState,
  player: number,
  random: () => number,
): MakaoGameState {
  // AI zawsze zgłasza „Makao!" (kara dotyczy tylko człowieka) — bezpieczeństwo,
  // jeśli AI nie zgłosiło przy 2 kartach w swojej turze.
  if (
    state.playerTypes[player] === "ai" &&
    state.hands[player].length === 1 &&
    !state.makaoDeclared[player]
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

  // „Makao!" wolno zgłosić przy 2 kartach (przed wyłożeniem przedostatniej).
  if (action.type === "DECLARE_MAKAO") {
    if (previous.hands[action.player].length !== 2) return previous;
    if (previous.makaoDeclared[action.player]) return previous;
    const declared: MakaoGameState = structuredClone(previous);
    declared.makaoDeclared[action.player] = true;
    addEvent(declared, `${declared.playerNames[action.player]}: Makao!`, "info");
    return declared;
  }

  if (previous.turn !== action.player) return previous;

  if (action.type === "PLAY" || action.type === "PLAY_MULTIPLE") {
    const cardIds =
      action.type === "PLAY" ? [action.cardId] : action.cardIds;
    const choices: (MakaoPlayChoices | undefined)[] =
      action.type === "PLAY"
        ? [{ suit: action.suit, rank: action.rank }]
        : (action.choices ?? []);
    const sequence = simulateMakaoSequence(
      previous,
      action.player,
      cardIds,
      choices,
    );
    if (!sequence) return previous;
    const state = sequence.state;
    state.makaoDeclared[action.player] = false;
    return finishPlay(state, action.player, random);
  }

  const state: MakaoGameState = structuredClone(previous);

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

/** Wybór efektu dla pojedynczej karty AI (kolor Asa, ranga Waleta). */
function aiChoiceForCard(
  state: MakaoGameState,
  player: number,
  card: Card,
): MakaoPlayChoices {
  const { rank } = makaoCardIdentity(state, card);
  const choice: MakaoPlayChoices = {};
  if (rank === "A") choice.suit = bestSuit(state, player);
  if (rank === "J") choice.rank = bestRank(state, player);
  return choice;
}

/** Jedno konkretne zagranie AI dla karty — z wyborami efektów. */
function actionForCard(
  state: MakaoGameState,
  player: number,
  card: Card,
): Extract<MakaoAction, { type: "PLAY" }> | null {
  const action: Extract<MakaoAction, { type: "PLAY" }> = {
    type: "PLAY",
    player,
    cardId: card.id,
  };
  const choice = aiChoiceForCard(state, player, card);
  if (choice.suit) action.suit = choice.suit;
  if (choice.rank) action.rank = choice.rank;
  return simulateMakaoSequence(state, player, [card.id], [choice])
    ? action
    : null;
}

/**
 * AI dokłada wszystkie legalne karty tej samej rangi jednym ruchem.
 * Zwraca null, gdy sekwencja nie jest możliwa albo jest krótsza niż 2 karty.
 */
function aiSequenceAction(
  state: MakaoGameState,
  player: number,
): Extract<MakaoAction, { type: "PLAY_MULTIPLE" }> | null {
  const hand = state.hands[player] ?? [];
  const first = hand.find((card) => actionForCard(state, player, card));
  if (!first || first.rank === "Joker") return null;
  const candidates = hand.filter((card) => card.rank === first.rank);
  if (candidates.length < 2) return null;

  const choices = candidates.map((card) => aiChoiceForCard(state, player, card));
  const accepted: string[] = [];
  for (let index = 0; index < candidates.length; index += 1) {
    const attempt = [...accepted, candidates[index].id];
    const simulated = simulateMakaoSequence(
      state,
      player,
      attempt,
      choices.slice(0, attempt.length),
    );
    if (!simulated) break;
    accepted.push(candidates[index].id);
  }
  if (accepted.length < 2) return null;
  return {
    type: "PLAY_MULTIPLE",
    player,
    cardIds: accepted,
    choices: choices.slice(0, accepted.length),
  };
}

/** Wszystkie sensowne legalne akcje gracza (UI/testy/AI). */
export function makaoLegalActions(
  state: MakaoGameState,
  player: number,
): MakaoAction[] {
  if (state.phase !== "playing" || !isPlayer(state, player)) return [];
  const actions: MakaoAction[] = [];
  if (state.turn === player) {
    for (const card of makaoLegalCards(state, player)) {
      const action = actionForCard(state, player, card);
      if (action) actions.push(action);
    }
    actions.push({ type: "DRAW", player });
  }
  if (state.hands[player].length === 2 && !state.makaoDeclared[player]) {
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
  const { rank, suit } = makaoCardIdentity(state, card);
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
  if (state.hands[player].length === 2 && !state.makaoDeclared[player]) {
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
  if (level === "medium" && random() < 0.2) {
    return options[Math.floor(random() * options.length)];
  }
  const sequence = aiSequenceAction(state, player);
  if (sequence) return sequence;
  const scored = options
    .map((action) => ({ action, score: playScore(action, state) }))
    .sort((a, b) => b.score - a.score);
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
