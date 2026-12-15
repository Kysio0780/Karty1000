/**
 * Silnik gry Wojna (SPEC 18).
 *
 * Zasady (decyzje użytkownika):
 * - warianty: mini = rangi 9–A (24 karty), standard = 2–A (52 karty);
 * - 2–4 graczy, talia rozdzielana równo, reszta trafia do pierwszych miejsc;
 * - bitwa: każdy aktywny gracz odkrywa wierzch stosu, najwyższa ranga wygrywa;
 * - remis o najwyższą rangę = wojna między remisującymi: standard 3 zakryte
 *   + 1 odkryta, mini 2 zakryte + 1 odkryta, przy kolejnym remisie powtórka;
 * - wygrane karty idą na spód stosu wygrywającego w kolejności zagrania (pot);
 * - gracz bez kart w wojnie odpada, ostatni kandydat bierze pot;
 * - limit 500 bitew: wygrywa największa liczba kart, równa maksymalna = remis.
 *
 * Stos gracza `hands[p]`: indeks 0 to wierzch (następna karta do odkrycia),
 * koniec tablicy to spód, na który dokładamy wygrane karty.
 */
import {
  AI_NAMES,
  NAMES,
  SUITS,
  type Card,
  type Difficulty,
  type Rank,
} from "../game";

export type WojnaVariant = "mini" | "standard";

export const WOJNA_VARIANTS: WojnaVariant[] = ["mini", "standard"];
export const WOJNA_MIN_PLAYERS = 2;
export const WOJNA_MAX_PLAYERS = 4;
export const WOJNA_MAX_BATTLES = 500;

/** Rangi mini: 9, 10, walet, dama, król, as. */
export const WOJNA_MINI_RANKS: Rank[] = ["9", "10", "J", "Q", "K", "A"];
/** Pełna talia standard: od dwójki do asa. */
export const WOJNA_STANDARD_RANKS: Rank[] = [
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
/** Kolejność siły rang (od najsłabszej do najsilniejszej). */
export const WOJNA_RANK_ORDER: Rank[] = WOJNA_STANDARD_RANKS;
/** Liczba zakrytych kart w wojnie: standard 3, mini 2 (plus 1 odkryta). */
export const WOJNA_WAR_FACE_DOWN: Record<WojnaVariant, number> = {
  mini: 2,
  standard: 3,
};

const LOG_LIMIT = 160;

export function wojnaRankValue(rank: Rank): number {
  const index = WOJNA_RANK_ORDER.indexOf(rank);
  return index < 0 ? -1 : index + 2;
}

export function wojnaDeckSize(variant: WojnaVariant): number {
  const ranks = variant === "mini" ? WOJNA_MINI_RANKS : WOJNA_STANDARD_RANKS;
  return ranks.length * SUITS.length;
}

/** Własny builder talii Wojny (game.ts RANKS to tylko talia Tysiąca). */
export function buildWojnaDeck(variant: WojnaVariant = "standard"): Card[] {
  const ranks = variant === "mini" ? WOJNA_MINI_RANKS : WOJNA_STANDARD_RANKS;
  return SUITS.flatMap((suit) =>
    ranks.map((rank) => ({ id: `${suit}-${rank}`, suit, rank })),
  );
}

export type WojnaEventKind = "info" | "battle" | "war" | "end";

export interface WojnaEvent {
  id: number;
  text: string;
  kind: WojnaEventKind;
}

export interface WojnaBattleEntry {
  player: number;
  /** Ostatnia odkryta karta gracza w tej bitwie (albo wcześniejsza, gdy odpadł w wojnie). */
  card: Card | null;
  /** Liczba kart zakrytych odłożonych przez gracza w wojnach tej bitwy. */
  faceDown: number;
  /** Czy gracz brał udział w wojnie (jako remisujący). */
  inWar: boolean;
  winner: boolean;
  /** Gracz odpadł z bitwy w trakcie wojny z powodu braku kart. */
  out: boolean;
}

export interface WojnaBattle {
  /** Numer bitwy (1-based). */
  number: number;
  war: boolean;
  entries: WojnaBattleEntry[];
  /** Liczba kart w puli wygranej w tej bitwie. */
  potCount: number;
}

export interface WojnaGameState {
  version: 1;
  gameId: string;
  variant: WojnaVariant;
  playerCount: number;
  playerNames: string[];
  phase: "playing" | "gameOver";
  hands: Card[][];
  /** Rozegrane bitwy (limit WOJNA_MAX_BATTLES). */
  battlesDone: number;
  /** Zwycięzca partii albo null przy remisie. */
  winner: number | null;
  /** Remisujący przy limicie (pusta tablica przy wygranej). */
  tied: number[];
  endReason: "cards" | "limit" | "tie" | null;
  /** Podsumowanie ostatniej bitwy dla stołu. */
  battle: WojnaBattle | null;
  log: WojnaEvent[];
  eventId: number;
  aiLevels?: Difficulty[];
  aiDifficulty?: Difficulty;
}

export interface WojnaAction {
  type: "BATTLE";
}

function addEvent(state: WojnaGameState, text: string, kind: WojnaEventKind = "info") {
  state.eventId += 1;
  state.log = [...state.log, { id: state.eventId, text, kind }].slice(-LOG_LIMIT);
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function createWojnaPlayerNames(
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

export function createWojnaGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  playerCount: number = WOJNA_MIN_PLAYERS,
  variant: WojnaVariant = "standard",
): WojnaGameState {
  const count = Math.min(
    WOJNA_MAX_PLAYERS,
    Math.max(WOJNA_MIN_PLAYERS, Math.round(playerCount)),
  );
  const safeVariant: WojnaVariant = variant === "mini" ? "mini" : "standard";
  const deck = shuffle(buildWojnaDeck(safeVariant), random);
  const perPlayer = Math.floor(deck.length / count);
  const extra = deck.length % count;
  let cursor = 0;
  const hands: Card[][] = Array.from({ length: count }, (_, player) => {
    const size = perPlayer + (player < extra ? 1 : 0);
    const stack = deck.slice(cursor, cursor + size);
    cursor += size;
    return stack;
  });
  const playerNames = createWojnaPlayerNames(playerName, count, random);
  const state: WojnaGameState = {
    version: 1,
    gameId: `wojna-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    variant: safeVariant,
    playerCount: count,
    playerNames,
    phase: "playing",
    hands,
    battlesDone: 0,
    winner: null,
    tied: [],
    endReason: null,
    battle: null,
    log: [],
    eventId: 0,
  };
  addEvent(
    state,
    `Wojna (${safeVariant === "mini" ? "mini 24" : "standard 52"}): ${playerNames.join(", ")}. Każdy gracz ma ${perPlayer}${extra > 0 ? `–${perPlayer + 1}` : ""} kart.`,
    "info",
  );
  return state;
}

const SUIT_SYMBOL: Record<string, string> = {
  spades: "♠",
  hearts: "♥",
  clubs: "♣",
  diamonds: "♦",
};

export function wojnaCardText(card: Card | null): string {
  if (!card) return "—";
  return `${card.rank}${SUIT_SYMBOL[card.suit] ?? ""}`;
}

/** Rozstrzyga jedną bitwę (z ewentualnymi wojnami) na klonie stanu. */
function resolveBattle(state: WojnaGameState): void {
  const variant = state.variant;
  const faceDownRule = WOJNA_WAR_FACE_DOWN[variant];
  const entries = new Map<number, WojnaBattleEntry>();
  let contenders: number[] = [];
  for (let player = 0; player < state.playerCount; player++) {
    if (state.hands[player].length > 0) {
      contenders.push(player);
      entries.set(player, {
        player,
        card: null,
        faceDown: 0,
        inWar: false,
        winner: false,
        out: false,
      });
    }
  }
  const pot: Card[] = [];
  let war = false;
  let winner: number | null = null;

  while (true) {
    const revealed: { player: number; card: Card }[] = [];
    for (const player of contenders) {
      const hand = state.hands[player];
      const entry = entries.get(player)!;
      if (hand.length === 0) {
        entry.out = true;
        continue;
      }
      const card = hand.shift()!;
      pot.push(card);
      entry.card = card;
      if (war) entry.inWar = true;
      revealed.push({ player, card });
    }

    if (revealed.length === 0) {
      // Zabezpieczenie: wszyscy kandydaci bez kart — pot bierze pierwszy gracz z kartami,
      // a gdy nikt ich nie ma, najniższy numer miejsca (karty zawsze zostają w grze).
      winner =
        state.hands.findIndex((hand) => hand.length > 0) >= 0
          ? state.hands.findIndex((hand) => hand.length > 0)
          : 0;
      break;
    }
    if (revealed.length === 1) {
      winner = revealed[0].player;
      break;
    }
    const best = Math.max(
      ...revealed.map(({ card }) => wojnaRankValue(card.rank)),
    );
    const tied = revealed
      .filter(({ card }) => wojnaRankValue(card.rank) === best)
      .map(({ player }) => player);
    if (tied.length === 1) {
      winner = tied[0];
      break;
    }

    // Remis o najwyższą kartę: wojna między remisującymi.
    war = true;
    addEvent(
      state,
      `Wojna! ${tied.map((player) => state.playerNames[player]).join(" i ")} kładą po ${faceDownRule} zakryte karty i odkrywają kolejną.`,
      "war",
    );
    const nextContenders: number[] = [];
    for (const player of tied) {
      const hand = state.hands[player];
      const entry = entries.get(player)!;
      if (hand.length === 0) {
        entry.out = true;
        continue;
      }
      // Dokłada ile ma, zostawiając ostatnią kartę na odkrytą (face-up).
      const faceDown = Math.min(faceDownRule, hand.length - 1);
      for (let i = 0; i < faceDown; i++) {
        pot.push(hand.shift()!);
      }
      entry.faceDown += faceDown;
      entry.inWar = true;
      nextContenders.push(player);
    }
    if (nextContenders.length === 0) {
      // Wszyscy remisujący spalili ostatnie karty: pot przejmuje najniższy numer miejsca.
      winner = [...tied].sort((a, b) => a - b)[0];
      break;
    }
    if (nextContenders.length === 1) {
      winner = nextContenders[0];
      break;
    }
    contenders = nextContenders;
  }

  if (winner === null) winner = 0;
  // Wygrane karty na spód stosu wygrywającego, w kolejności zagrania (pot).
  state.hands[winner].push(...pot);
  state.battlesDone += 1;

  const entryList = [...entries.values()]
    .sort((a, b) => a.player - b.player)
    .map((entry) => ({
      ...entry,
      winner: entry.player === winner,
      out:
        entry.player === winner
          ? false
          : entry.out || state.hands[entry.player].length === 0,
    }));
  state.battle = {
    number: state.battlesDone,
    war,
    entries: entryList,
    potCount: pot.length,
  };

  const revealedText = entryList
    .map((entry) => {
      const name = state.playerNames[entry.player];
      const card = wojnaCardText(entry.card);
      return entry.faceDown > 0
        ? `${name}: ${card} (+${entry.faceDown} zakryte)`
        : `${name}: ${card}`;
    })
    .join(", ");
  addEvent(
    state,
    `${war ? "Wojna" : "Bitwa"} ${state.battlesDone}: ${revealedText}. ${state.playerNames[winner]} bierze ${pot.length} ${pot.length === 1 ? "kartę" : pot.length < 5 ? "karty" : "kart"}.`,
    war ? "war" : "battle",
  );
  for (let player = 0; player < state.playerCount; player++) {
    if (player !== winner && state.hands[player].length === 0) {
      addEvent(
        state,
        `${state.playerNames[player]} nie ma już kart i odpada z gry.`,
        "end",
      );
    }
  }

  // Koniec: jeden gracz z kartami ma cały stos.
  const withCards = state.hands
    .map((hand, player) => ({ player, count: hand.length }))
    .filter(({ count }) => count > 0);
  if (withCards.length === 1) {
    state.phase = "gameOver";
    state.winner = withCards[0].player;
    state.tied = [];
    state.endReason = "cards";
    addEvent(
      state,
      `${state.playerNames[state.winner]} ma wszystkie karty i wygrywa Wojnę!`,
      "end",
    );
    return;
  }
  if (withCards.length === 0) {
    state.phase = "gameOver";
    state.winner = null;
    state.tied = state.hands.map((_, player) => player);
    state.endReason = "tie";
    addEvent(state, "Remis: nikt nie ma kart.", "end");
    return;
  }

  // Limit bitew: wygrywa gracz z największą liczbą kart, równa maksymalna = remis.
  if (state.battlesDone >= WOJNA_MAX_BATTLES) {
    const maxCards = Math.max(...withCards.map(({ count }) => count));
    const leaders = withCards
      .filter(({ count }) => count === maxCards)
      .map(({ player }) => player);
    state.phase = "gameOver";
    if (leaders.length === 1) {
      state.winner = leaders[0];
      state.tied = [];
      state.endReason = "limit";
      addEvent(
        state,
        `Limit ${WOJNA_MAX_BATTLES} bitew: ${state.playerNames[leaders[0]]} ma najwięcej kart (${maxCards}) i wygrywa.`,
        "end",
      );
    } else {
      state.winner = null;
      state.tied = leaders;
      state.endReason = "tie";
      addEvent(
        state,
        `Limit ${WOJNA_MAX_BATTLES} bitew: remis — po ${maxCards} kart mają ${leaders.map((player) => state.playerNames[player]).join(" i ")}.`,
        "end",
      );
    }
  }
}

export function wojnaReducer(
  previous: WojnaGameState,
  action: WojnaAction,
): WojnaGameState {
  if (action.type !== "BATTLE") return previous;
  if (previous.phase !== "playing") return previous;
  const state: WojnaGameState = structuredClone(previous);
  resolveBattle(state);
  return state;
}

export function isWojnaRoundOver(state: WojnaGameState): boolean {
  return state.phase === "gameOver";
}

export function wojnaCardCount(state: WojnaGameState, player: number): number {
  return state.hands[player]?.length ?? 0;
}

export function wojnaTotalCards(state: WojnaGameState): number {
  return state.hands.reduce((sum, hand) => sum + hand.length, 0);
}

/** Podsumowanie partii dla UI: kto wygrał i dlaczego. */
export function wojnaOutcome(state: WojnaGameState): {
  kind: "cards" | "limit" | "tie";
  winner: number | null;
  leaders: number[];
} {
  if (state.winner !== null) {
    return {
      kind: state.endReason === "limit" ? "limit" : "cards",
      winner: state.winner,
      leaders: [state.winner],
    };
  }
  return { kind: "tie", winner: null, leaders: [...state.tied] };
}
