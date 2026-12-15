/**
 * Silnik gry „Pan" (Waluś) — v1: 3 graczy, talia 24 kart, reducer N-ogniwowy.
 *
 * Zasady (design/01-pan-szkic.md):
 * - 9♥ leży na spodzie stosu przez całe rozdanie i nigdy nie wraca do ręki.
 * - Ruch: dokładnie 1 karta albo 4 karty tej samej wysokości; wyjątek —
 *   gdy na stosie leży tylko 9♥, można dołożyć pozostałe trzy 9 naraz.
 * - Karta nie może być młodsza od wierzchu stosu: 9 < 10 < J < Q < K < A.
 * - Kto nie może lub nie chce wyłożyć, bierze 3 wierzchnie karty (bez 9♥).
 * - Ostatni gracz z kartami dostaje literę P, potem A, potem N. Komplet PAN
 *   kończy partię.
 */
import {
  AI_DIFFICULTY_LEVELS,
  AI_NAMES,
  createDeck,
  NAMES,
  RANKS,
  SUITS,
  type AIDifficulty,
  type Card,
  type Difficulty,
  type Rank,
} from "../game";

export const PAN_RANK_ORDER: Rank[] = ["9", "10", "J", "Q", "K", "A"];
export const PAN_LETTERS = ["P", "A", "N"] as const;
/** Id karty 9♥ — spód stosu i jednocześnie karta rozdająca. */
export const PAN_HEART_NINE = "hearts-9";
export const PAN_DEFAULT_PLAYER_COUNT = 3;
export const PAN_MIN_PLAYERS = 2;
export const PAN_MAX_PLAYERS = 4;
/** Limit ruchów (PLAY/TAKE) w jednym rozdaniu. Po jego osiągnięciu rozdanie kończy się bez liter (remis). */
export const PAN_MAX_MOVES_PER_ROUND = 300;
const PAN_TAKE_COUNT = 3;
const PAN_LOG_LIMIT = 100;

export function panRankValue(rank: Rank): number {
  return PAN_RANK_ORDER.indexOf(rank);
}

export interface PanEvent {
  id: number;
  text: string;
  kind: "info" | "play" | "take" | "letter";
  round: number;
}

export interface PanRoundResult {
  /** Gracz, który dostał literę; null = rozdanie bez litery. */
  letter: number | null;
  /** Indeks litery w P-A-N (−1 gdy brak). */
  letterIndex: number;
}

export interface PanGameState {
  version: 1;
  gameId: string;
  playerCount: number;
  playerNames: string[];
  phase: "playing" | "roundEnd" | "gameOver";
  hands: Card[][];
  /** Stos — stack[0] to zawsze 9♥, wierzch to ostatni element. */
  stack: Card[];
  turn: number;
  /** Gracz, który miał 9♥ i otworzył rozdanie. */
  starter: number;
  round: number;
  /** Liczba ruchów (PLAY/TAKE) wykonanych w bieżącym rozdaniu; reset przy nowym rozdaniu. */
  roundMoves: number;
  /** Litery P-A-N zebrane w partii (0–3 na gracza). */
  letters: number[];
  log: PanEvent[];
  eventId: number;
  result: PanRoundResult | null;
  winner: number | null;
  aiLevels?: AIDifficulty[];
  aiDifficulty?: Difficulty;
}

export type PanAction =
  | { type: "PLAY"; player: number; cardIds: string[] }
  | { type: "TAKE"; player: number }
  | { type: "NEXT_ROUND" };

export interface PanPlay {
  kind: "single" | "four" | "nines";
  cards: Card[];
}

function sortPanHand(cards: Card[]): Card[] {
  return [...cards].sort(
    (a, b) =>
      panRankValue(b.rank) - panRankValue(a.rank) ||
      SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit),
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

function createPanPlayerNames(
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

/**
 * Poziomy AI dla miejsc 1..3 (indeks 0 = miejsce 1).
 * `configured` to poziomy wybrane per miejsce w panelu startowym; brakujący
 * wpis lub „random” losuje poziom tylko dla tego miejsca.
 */
function resolvePanAiLevels(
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
  state: PanGameState,
  text: string,
  kind: PanEvent["kind"] = "info",
) {
  state.eventId += 1;
  state.log = [
    ...state.log,
    { id: state.eventId, text, kind, round: state.round },
  ].slice(-PAN_LOG_LIMIT);
}

export function panStackTop(state: PanGameState): Card {
  return state.stack[state.stack.length - 1];
}

/** Liczba kart, które trafiłyby do ręki przy „weź 3" (9♥ zostaje na stosie). */
export function panTakeCount(state: PanGameState): number {
  return Math.max(0, Math.min(PAN_TAKE_COUNT, state.stack.length - 1));
}

function nextPlayerWithCards(hands: Card[][], from: number): number {
  const count = hands.length;
  for (let step = 1; step <= count; step++) {
    const candidate = (from + step) % count;
    if (hands[candidate].length > 0) return candidate;
  }
  return from;
}

/** Legalne wyłożenia gracza: pojedyncza karta, czwórka, trzy 9 na gołej 9♥. */
export function panLegalPlays(
  state: PanGameState,
  player: number,
): PanPlay[] {
  if (state.phase !== "playing") return [];
  if (!Number.isInteger(player) || player < 0 || player >= state.playerCount)
    return [];
  const hand = state.hands[player] ?? [];
  if (!hand.length || !state.stack.length) return [];
  const top = panRankValue(panStackTop(state).rank);
  const plays: PanPlay[] = [];
  for (const card of hand) {
    if (panRankValue(card.rank) >= top) {
      plays.push({ kind: "single", cards: [card] });
    }
  }
  const groups = new Map<Rank, Card[]>();
  for (const card of hand) {
    const group = groups.get(card.rank) ?? [];
    group.push(card);
    groups.set(card.rank, group);
  }
  for (const [rank, cards] of groups) {
    if (cards.length === 4 && panRankValue(rank) >= top) {
      plays.push({ kind: "four", cards });
    }
  }
  if (state.stack.length === 1) {
    const nines = hand.filter((card) => card.rank === "9");
    if (nines.length === 3) plays.push({ kind: "nines", cards: nines });
  }
  return plays;
}

export function panCanPlay(state: PanGameState, player: number): boolean {
  return panLegalPlays(state, player).length > 0;
}

function endRound(
  state: PanGameState,
  loser: number | null,
  reason: "empty" | "limit" = "empty",
): PanGameState {
  if (loser === null) {
    state.phase = "roundEnd";
    state.result = { letter: null, letterIndex: -1 };
    addEvent(
      state,
      reason === "limit"
        ? `Limit ${PAN_MAX_MOVES_PER_ROUND} ruchów — rozdanie bez liter (remis).`
        : "Wszyscy wyszli z kart — rozdanie bez litery.",
      "letter",
    );
    return state;
  }
  const letterIndex = Math.min(
    state.letters[loser],
    PAN_LETTERS.length - 1,
  );
  state.letters[loser] = Math.min(
    PAN_LETTERS.length,
    state.letters[loser] + 1,
  );
  state.result = { letter: loser, letterIndex };
  addEvent(
    state,
    `${state.playerNames[loser]} zostaje z kartami i dostaje literę ${PAN_LETTERS[letterIndex]}.`,
    "letter",
  );
  if (state.letters[loser] >= PAN_LETTERS.length) {
    state.phase = "gameOver";
    let winner = -1;
    for (let player = 0; player < state.playerCount; player++) {
      if (state.letters[player] >= PAN_LETTERS.length) continue;
      if (winner < 0 || state.letters[player] < state.letters[winner]) {
        winner = player;
      }
    }
    state.winner = winner < 0 ? null : winner;
    addEvent(
      state,
      `${state.playerNames[loser]} ma komplet PAN i przegrywa partię.`,
      "letter",
    );
    return state;
  }
  state.phase = "roundEnd";
  return state;
}

/**
 * Po ruchu: koniec rozdania albo kolej następnego gracza z kartami.
 * Ostatni gracz z kartami ma jeszcze jedną szansę — jeśli po jego ruchu ręka
 * jest pusta, rozdanie kończy się bez litery.
 */
function afterMove(state: PanGameState, mover: number): PanGameState {
  const others = state.hands
    .map((hand, player) => ({ hand, player }))
    .filter(({ player }) => player !== mover);
  const moverHasCards = state.hands[mover].length > 0;
  const othersEmpty = others.every(({ hand }) => hand.length === 0);
  if (moverHasCards && othersEmpty) return endRound(state, mover);
  if (!moverHasCards && othersEmpty) return endRound(state, null);
  if (state.roundMoves >= PAN_MAX_MOVES_PER_ROUND) {
    return endRound(state, null, "limit");
  }
  state.turn = nextPlayerWithCards(state.hands, mover);
  if (state.hands[state.turn].length === 0) {
    // Teoretycznie niemożliwe; zabezpieczenie przed zablokowanym stołem.
    return endRound(state, mover);
  }
  return state;
}

export function panReducer(
  previous: PanGameState,
  action: PanAction,
  random: () => number = Math.random,
): PanGameState {
  const state: PanGameState = structuredClone(previous);
  if (action.type === "NEXT_ROUND") {
    if (state.phase !== "roundEnd") return previous;
    const next = dealPanRound(
      state.round + 1,
      state.letters,
      state.playerNames,
      state.gameId,
      state.aiLevels,
      state.aiDifficulty,
      random,
    );
    next.log = [
      ...state.log,
      ...next.log.map((event) => ({ ...event, id: event.id + state.eventId })),
    ].slice(-PAN_LOG_LIMIT);
    next.eventId += state.eventId;
    return next;
  }
  if (state.phase !== "playing" || state.turn !== action.player)
    return previous;
  if (
    !Number.isInteger(action.player) ||
    action.player < 0 ||
    action.player >= state.playerCount
  )
    return previous;

  // Licznik ruchów rozdania: tylko PLAY/TAKE (NEXT_ROUND i nielegalne akcje nie liczą).
  state.roundMoves = (state.roundMoves ?? 0) + 1;

  if (action.type === "PLAY") {
    const play = panLegalPlays(state, action.player).find(
      (candidate) =>
        candidate.cards.length === action.cardIds.length &&
        candidate.cards.every((card) => action.cardIds.includes(card.id)),
    );
    if (!play) return previous;
    const played = new Set(play.cards.map((card) => card.id));
    state.hands[action.player] = state.hands[action.player].filter(
      (card) => !played.has(card.id),
    );
    state.stack = [...state.stack, ...sortPanHand(play.cards)];
    addEvent(
      state,
      action.player === 0
        ? `Wykładasz ${play.cards.length === 1 ? play.cards[0].rank : `${play.cards.length} × ${play.cards[0].rank}`}.`
        : `${state.playerNames[action.player]} wykłada ${play.cards.length === 1 ? play.cards[0].rank : `${play.cards.length} × ${play.cards[0].rank}`}.`,
      "play",
    );
    return afterMove(state, action.player);
  }

  // TAKE — zawsze dozwolone, gdy gracz nie może lub nie chce wyłożyć.
  const count = panTakeCount(state);
  const taken = state.stack.slice(state.stack.length - count);
  state.stack = state.stack.slice(0, state.stack.length - count);
  state.hands[action.player] = sortPanHand([
    ...state.hands[action.player],
    ...taken,
  ]);
  addEvent(
    state,
    count === 0
      ? `${state.playerNames[action.player]}: bierze na czysto.`
      : `${state.playerNames[action.player]}: bierze ${count} ${count === 1 ? "kartę" : "karty"}.`,
    "take",
  );
  return afterMove(state, action.player);
}

function dealPanRound(
  round: number,
  letters: number[],
  playerNames: string[],
  gameId: string,
  aiLevels: AIDifficulty[] | undefined,
  aiDifficulty: Difficulty | undefined,
  random: () => number,
): PanGameState {
  const playerCount = playerNames.length;
  const deck = shuffle(createDeck(), random);
  const perPlayer = Math.floor(deck.length / playerCount);
  const hands = Array.from({ length: playerCount }, (_, player) =>
    sortPanHand(deck.slice(player * perPlayer, (player + 1) * perPlayer)),
  );
  const starter = Math.max(
    0,
    hands.findIndex((hand) =>
      hand.some((card) => card.id === PAN_HEART_NINE),
    ),
  );
  const base = deck.find((card) => card.id === PAN_HEART_NINE) ?? {
    id: PAN_HEART_NINE,
    suit: "hearts" as const,
    rank: "9" as const,
  };
  hands[starter] = hands[starter].filter(
    (card) => card.id !== PAN_HEART_NINE,
  );
  const stack: Card[] = [base];
  const extraNines = hands[starter].filter((card) => card.rank === "9");
  if (extraNines.length === 3) {
    stack.push(...sortPanHand(extraNines));
    hands[starter] = hands[starter].filter((card) => card.rank !== "9");
  }
  const state: PanGameState = {
    version: 1,
    gameId,
    playerCount,
    playerNames: [...playerNames],
    phase: "playing",
    hands,
    stack,
    turn: nextPlayerWithCards(hands, starter),
    starter,
    round,
    roundMoves: 0,
    letters: [...letters],
    log: [],
    eventId: 0,
    result: null,
    winner: null,
    aiLevels,
    aiDifficulty,
  };
  addEvent(
    state,
    `Rozdanie ${round}. Każdy dostaje ${perPlayer} kart.`,
  );
  addEvent(
    state,
    stack.length === 1
      ? `${playerNames[starter]} wykłada 9♥ na spód stosu.`
      : `${playerNames[starter]} wykłada wszystkie cztery 9 — 9♥ na spodzie.`,
    "play",
  );
  addEvent(
    state,
    `Pierwszy ruch: ${playerNames[state.turn]}.`,
  );
  return state;
}

export function createPanGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
  playerCount: number = PAN_DEFAULT_PLAYER_COUNT,
  aiLevels?: (Difficulty | undefined)[],
): PanGameState {
  const count = Math.min(
    PAN_MAX_PLAYERS,
    Math.max(PAN_MIN_PLAYERS, Math.round(playerCount)),
  );
  const playerNames = createPanPlayerNames(playerName, count, random);
  return dealPanRound(
    1,
    new Array(count).fill(0),
    playerNames,
    `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    resolvePanAiLevels(difficulty, random, aiLevels),
    difficulty,
    random,
  );
}

export function isPanRoundOver(state: PanGameState): boolean {
  return state.phase === "roundEnd" || state.phase === "gameOver";
}

/**
 * AI Pana: heurystyka zamiast planowania.
 * - easy: losowy legalny ruch (z braniem, gdy brak wyłożenia),
 * - medium: najniższa legalna karta + 12% szumu,
 * - hard: najpierw czwórka/trzy 9 (szybciej wychodzi z kart),
 *   potem najniższa legalna karta; gdy wierzch stosu to K lub A a gracz
 *   trzyma młodsze karty — bierze świadomie („nie chcę wyłożyć"): wysoki
 *   wierzch zamraża młodsze karty w rękach i bez tego rozdanie wpada w
 *   jałowe krążenie asów między graczami (patrz symulacje w testach);
 *   branie zdejmuje 3 wierzchnie karty i odblokowuje niskie karty,
 * - master: analizuje stół (patrz choosePanMasterAction).
 */
/**
 * Mistrz Pana: ta sama lista legalnych zagrań co niżej, ale decyzja zależy od
 * kontekstu stołu (bez nowych pól stanu i bez nowych zasad).
 * - (a) gdy następny gracz ma 1–2 karty, dokłada najwyższą kartę/grupę, żeby
 *   zmusić go do brania,
 * - (b) domyka rękę jednym ruchem, gdy tylko może,
 * - (c) grupy gra, gdy są niskie (9/10 — nie podnoszą wierzchu) albo gdy po
 *   nich zostają ≤2 karty; wysokich czwórek nie marnuje na starcie,
 * - (d) sam z siebie nie dokłada sobie kart ze stosu: bierze tylko wtedy, gdy
 *   nie ma legalnego wyłożenia (hard z braniem „na zapas” przegrywa niemal
 *   każde rozdanie przeciw łatwemu),
 * - (e) dokłada wysoką kartę, żeby blokować pozostałych, ale przy 4–6 kartach
 *   trzyma najwyższą na domknięcie; w pojedynku na końcu gra najniższą,
 *   bo wysoki wierzch zamyka obu w pętli przekładania tych samych kart.
 */
function choosePanMasterAction(
  state: PanGameState,
  player: number,
  plays: PanPlay[],
  pick: (play: PanPlay) => PanAction,
  random: () => number,
): PanAction {
  const hand = state.hands[player];
  const handSize = hand.length;
  const next = nextPlayerWithCards(state.hands, player);
  const nextSize = state.hands[next].length;
  const singles = plays
    .filter((play) => play.kind === "single")
    .sort(
      (a, b) =>
        panRankValue(a.cards[0].rank) - panRankValue(b.cards[0].rank),
    );
  const groups = plays.filter((play) => play.kind !== "single");

  // Mistrz nie jest przewidywalny do końca: 1 na 10 ruchów to losowa legalna
  // karta. Bez tego dwaj przeciwnicy grający deterministycznie „podają”
  // wygraną jednemu losowemu poziomowi (pomiar: 30% vs 70% w 3 graczy).
  if (random() < 0.1) {
    return pick(plays[Math.floor(random() * plays.length)]);
  }

  // (b) Jednym ruchem koniec ręki — zawsze najlepsze.
  const finisher = plays.find((play) => play.cards.length === handSize);
  if (finisher) return pick(finisher);

  // (a) Następny gracz na wyczerpaniu: wysoka karta lub wysoka grupa.
  if (nextSize <= 2) {
    const strongest = [...groups].sort(
      (a, b) =>
        panRankValue(b.cards[0].rank) - panRankValue(a.cards[0].rank),
    )[0];
    if (strongest && handSize - strongest.cards.length <= 3) {
      return pick(strongest);
    }
    return pick(singles[singles.length - 1] ?? plays[0]);
  }

  // (c) Niska grupa (9/10) nie podnosi wierzchu — graj od razu.
  const lowGroup = groups.find(
    (group) => panRankValue(group.cards[0].rank) <= panRankValue("10"),
  );
  if (lowGroup) return pick(lowGroup);

  // (c) Grupa, po której zostają ≤2 karty, przybliża domknięcie.
  const closingGroup = groups.find(
    (group) => handSize - group.cards.length <= 2,
  );
  if (closingGroup) return pick(closingGroup);

  // (d) Mistrz nie dokłada sobie kart ze stosu bez przymusu: wysoki wierzch
  // zamraża młodsze karty, ale wzięcie 3 kart oddaje rozdanie (hard z tym
  // nawykiem przegrywa niemal każde rozdanie przeciw łatwemu). Branie zostaje
  // tylko jako wymuszony ruch, gdy nie ma legalnego wyłożenia (obsłużone
  // w choosePanAIAction przed wejściem tutaj).

  // (e) Wysoka karta na wierzchu blokuje pozostałym legalne wyłożenia i
  // zmusza ich do brania. W pojedynku na końcu wysoki wierzch zamyka obu
  // w pętli przekładania tych samych kart, więc tam mistrz gra najniższą.
  const alive = state.hands.filter((other) => other.length > 0).length;
  if (alive === 2) {
    return pick(singles[0] ?? plays[0]);
  }
  // Przy średniej ręce (4–6 kart) mistrz trzyma najwyższą kartę na domknięcie
  // i dokłada drugą najwyższą; wcześniej i później dokłada najwyższą legalną.
  const highest = singles[singles.length - 1];
  const second = singles[singles.length - 2];
  if (handSize >= 4 && handSize <= 6 && second) {
    return pick(second);
  }
  return pick(highest ?? plays[0]);
}

export function choosePanAIAction(
  state: PanGameState,
  player: number,
  level: AIDifficulty = "hard",
  random: () => number = Math.random,
): PanAction | null {
  if (state.phase !== "playing" || state.turn !== player) return null;
  const plays = panLegalPlays(state, player);
  if (!plays.length) return { type: "TAKE", player };
  const pick = (play: PanPlay): PanAction => ({
    type: "PLAY",
    player,
    cardIds: play.cards.map((card) => card.id),
  });
  if (level === "easy") {
    return pick(plays[Math.floor(random() * plays.length)]);
  }
  if (level === "master") {
    return choosePanMasterAction(state, player, plays, pick, random);
  }
  const groups = plays.filter((play) => play.kind !== "single");
  if (groups.length) {
    return pick(groups[0]);
  }
  const singles = plays
    .filter((play) => play.kind === "single")
    .sort(
      (a, b) =>
        panRankValue(a.cards[0].rank) - panRankValue(b.cards[0].rank),
    );
  const top = panRankValue(panStackTop(state).rank);
  const holdsYounger = state.hands[player].some(
    (card) => panRankValue(card.rank) < top,
  );
  if (
    top >= panRankValue("K") &&
    holdsYounger &&
    panTakeCount(state) > 0
  ) {
    return { type: "TAKE", player };
  }
  if (level === "medium") {
    if (random() < 0.12) {
      return pick(singles[Math.floor(random() * singles.length)]);
    }
    return pick(singles[0]);
  }
  // hard / master — najniższa legalna karta.
  return pick(singles[0]);
}

export function panCardRankLabel(card: Card): string {
  return card.rank;
}

/** Litery jako napis, np. "P A ·" — do UI. */
export function panLettersLabel(letters: number): string {
  return PAN_LETTERS.map((letter, index) =>
    index < letters ? letter : "·",
  ).join(" ");
}

export function isPanRank(value: unknown): value is Rank {
  return RANKS.includes(value as Rank);
}
