import { Card, Suit, Rank, GameState, AIDifficulty } from "./game";

/** Poziom trudności AI (dla Makao używamy tych samych poziomów co Tysiąc). */
export type MakaoDifficulty = AIDifficulty;

/** Stan gry Makao. */
export interface MakaoGameState {
  version: 1;
  gameId: string;
  playerNames: string[];
  phase: "bidding" | "playing" | "roundEnd" | "gameOver";
  hands: Card[][];
  talon: Card[];
  revealedTalon: Card[];
  dealer: number;
  turn: number;
  trump: Suit | null;
  currentSuit: Suit | null; // current suit set by Ace
  trick: Play[];
  lastTrick: Play[];
  trickWinner: number | null;
  roundPoints: number[];
  tricksWon: number[];
  scores: number[];
  round: number;
  log: GameEvent[];
  eventId: number;
  winner: number | null;
  difficulty: AIDifficulty[];
}

/** Początkowe rozdanie w Makao. */
function dealMakao(
  round: number,
  dealer: number,
  scores: number[],
  playerNames: string[],
  random = Math.random,
): MakaoGameState {
  const deck = createDeck();
  // Tasuj talie
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  // Rozdaj po 7 kart każdemu graczowi
  const hands: Card[][] = [[], [], []];
  for (let i = 0; i < 21; i++) {
    hands[i % 3].push(deck[i]);
  }
  // Pozostałe karty to talon
  const talon = deck.slice(21);

  const first = (dealer + 1) % 3;
  const state: MakaoGameState = {
    version: 1,
    gameId,
    playerNames: [...playerNames],
    phase: "playing",
    hands,
    talon,
    revealedTalon: [],
    dealer,
    turn: first,
    trump: null,
    currentSuit: null,
    trick: [],
    lastTrick: [],
    trickWinner: null,
    roundPoints: [0, 0, 0],
    tricksWon: [0, 0, 0],
    scores: [...scores],
    round,
    log: [],
    eventId: 0,
    winner: null,
    difficulty: [ "hard", "hard", "hard" ],
  };
  addEvent(state, `Rozdanie ${round}. Każdy otrzymuje 7 kart.`);
  return state;
}

/** Sprawdź, czy gracz ma legalne rozegranie. */
function makaoLegalPlays(
  state: MakaoGameState,
  player: number,
): { kind: "single"; cards: Card[] }[] {
  if (state.phase !== "playing") return [];
  if (!Number.isInteger(player) || player < 0 || player >= 3) return [];
  const hand = state.hands[player] ?? [];
  if (!hand.length) return [];
  const topCard = state.talon.length > 0 ? state.talon[state.talon.length - 1] : null;
  if (!topCard) return hand.length > 0 ? [{ kind: "single", cards: hand }] : [];

  const plays: { kind: "single"; cards: Card[] }[] = [];

  for (const card of hand) {
    // Można zagrać kartę tego samego koloru co góra talon
    if (card.suit === topCard.suit) {
      plays.push({ kind: "single", cards: [card] });
    }
    // Można zagrać Asa - zmienia kolor (traktujemy jako wild)
    if (card.rank === "A") {
      plays.push({ kind: "single", cards: [card] });
    }
    // Specjalne karty: 7 - następny gracz doładowuje 2 karty
    // W tym uproszczeniu 7 ma specjalne znaczenie przy rozliczaniu
    if (card.rank === "7") {
      plays.push({ kind: "single", cards: [card] });
    }
  }

  return plays;
}

/** Czy gracz może zagrać. */
export function makaoCanPlay(state: MakaoGameState, player: number): boolean {
  return makaoLegalPlays(state, player).length > 0;
}

/** Wykonaj rozegranie karty w Makao. */
export function makaoPlayCard(state: MakaoGameState, player: number, cardId: string): MakaoGameState {
  const hand = state.hands[player];
  const cardIndex = hand.findIndex((c) => c.id === cardId);
  if (cardIndex === -1) return state;

  const card = hand[cardIndex];
  const newHands = structuredClone(state.hands);
  newHands[player] = hand.filter((_c, i) => i !== cardIndex);

  // Usuń kartę z talonu jeśli ostatnia - w Makao doładowujemy
  const newTalon = structuredClone(state.talon);
  // Jeśli to As, zmień aktualny kolor na losowy
  const newCurrentSuit =
    card.rank === "A" && newTalon.length > 0
      ? newTalon[newTalon.length - 1].suit
      : structuredClone(state.currentSuit);

  // Jeśli to 7, następny gracz traci kolejkę (symulacja: doładowuje 2 karty)
  // W tym prostym ujęciu nie dodajemy kart, tylko zmieniamy kolejkę

  const newTrick = structuredClone(state.trick);
  newTrick.push({ player, card });

  const newTrickWinner =
    newTrick.length === 3
      ? winningPlay(newTrick, newCurrentSuit ?? card.suit)!.player
      : null;

  const newPhase =
    newTrickWinner !== null || newHands[player].length === 0
      ? "roundEnd"
      : "playing";

  const newTricksWon = structuredClone(state.tricksWon);
  if (newTrickWinner !== null) {
    newTricksWon[newTrickWinner] += 1;
  }

  const newRoundPoints = structuredClone(state.roundPoints);
  if (newTrickWinner !== null) {
    const points = newTrick.reduce(
      (total, play) => total + CARD_POINTS[play.card.rank],
      0,
    );
    newRoundPoints[newTrickWinner] += points;
  }

  // Sprawdź, czy ktoś wygrył (pozostaje bez kart)
  let winner: number | null = null;
  for (let p = 0; p < 3; p++) {
    if (newHands[p].length === 0) {
      winner = p;
      break;
    }
  }

  const newState: MakaoGameState = {
    ...state,
    hands: newHands,
    talon: newTalon.length < state.talon.length ? ...state.talon : newTalon,
    currentSuit: newCurrentSuit,
    trick: [],
    lastTrick: newTrick,
    trickWinner: newTrickWinner,
    roundPoints: newRoundPoints,
    tricksWon: newTricksWon,
    phase: newPhase,
    winner,
    turn: winner !== null ? null : (winner !== player ? (player + 1) % 3 : player),
  };

  // Jeśli ktoś wygrał rozdanie
  if (winner !== null) {
    newState.phase = "gameOver";
    newState.winner = winner;
    addEvent(
      newState,
      `${newState.playerNames[winner]} wygrywa rozdanie!`,
    );
  } else {
    // Przekaż turę do następnego gracza
    const nextPlayer = winner !== null
      ? null
      : (state.turn + 1) % 3;
    newState.turn = nextPlayer;
  }

  return newState;
}

/** Wygeneruj początkowe rozdanie Makao. */
export function createMakaoGame(
  random = Math.random,
  playerName = "Gracz",
  difficulty: AIDifficulty = "hard",
): MakaoGameState {
  const playerNames = ["Ty", "Marek", "Anna"];
  const state = dealMakao(1, 1, [0, 0, 0], playerNames, random);
  state.difficulty = [difficulty, "hard", "hard"];
  return state;
}

/** Sprawdź, czy rozgrywka zakończyła się zwycięstwem. */
export function isMakaoGameOver(state: MakaoGameState): boolean {
  return state.phase === "gameOver";
}

/** Pobierz nazwę zwycięzcy. */
export function getMakaoWinner(state: MakaoGameState): string | null {
  if (state.phase === "gameOver" && state.winner !== null) {
    return state.playerNames[state.winner];
  }
  return null;
}

function winningPlay(trick: Play[], leadSuit: Suit): Play | null {
  if (!trick.length) return null;
  const lead = trick[0].card.suit;
  return trick.reduce((winner, play) =>
    play.card.suit === leadSuit && RANKS.indexOf(play.card.rank) > RANKS.indexOf(winner.card.rank)
      ? play
      : winner,
    trick[0],
  );
}

const RANKS: Rank[] = ["9", "J", "Q", "K", "10", "A"];
const SUITS: Suit[] = ["spades", "hearts", "clubs", "diamonds"];
const CARD_POINTS: Record<Rank, number> = {
  "9": 0,
  J: 2,
  Q: 3,
  K: 4,
  "10": 10,
  A: 11,
};

export { CARD_POINTS };
export type { MakaoDifficulty, MakaoGameState };