/**
 * AI gry „Chińczyk" (SPEC 31): trzy poziomy.
 * - easy   — losowy ruch z przewagą bicia i wyjścia z bazy,
 * - medium — heurystyka: bicie > wejście do domu/metę > wyjście z bazy >
 *            ucieczka z zagrożonego pola > najdalszy postęp, z karą za
 *            nadstawianie pod bicie,
 * - hard   — medium + ocena najlepszej odpowiedzi przeciwnika (symulacja
 *            bicia po moim ruchu) i premia za własną blokadę.
 *
 * AI wybiera wyłącznie spośród `chinczykMovesForDice`, więc nie wykona
 * ruchu nielegalnego. W turze `awaitRoll` AI rzuca kością (wartość losowa).
 */
import type { AIDifficulty } from "../game";
import {
  chinczykIsSafeTrackIndex,
  chinczykMovesForDice,
  chinczykReducer,
  chinczykSeatToMove,
  chinczykTrackIndex,
  CHINCZYK_META_POS,
  type ChinczykAction,
  type ChinczykGameState,
  type ChinczykLegalMove,
} from "./chinczyk";

function randomPick<T>(items: T[], random: () => number): T {
  const index = Math.min(
    items.length - 1,
    Math.max(0, Math.floor(random() * items.length)),
  );
  return items[index];
}

/** Czy pionek gracza na polu toru może zostać zbity przez przeciwnika. */
function canBeCaptured(
  state: ChinczykGameState,
  seat: number,
  pos: number,
): boolean {
  if (pos < 0 || pos > 50) return false;
  const color = state.seats[seat].color;
  const index = chinczykTrackIndex(color, pos);
  if (chinczykIsSafeTrackIndex(index)) return false;
  for (const opponent of state.seats) {
    if (opponent.seat === seat || !opponent.active) continue;
    for (let dice = 1; dice <= 6; dice += 1) {
      for (const move of chinczykMovesForDice(state, opponent.seat, dice)) {
        if (move.captured.length === 0 || move.to > 50) continue;
        if (chinczykTrackIndex(opponent.color, move.to) === index) return true;
      }
    }
  }
  return false;
}

/** Wartość pionków przeciwnika zbitych tym ruchem. */
function capturedValue(
  state: ChinczykGameState,
  seat: number,
  move: ChinczykLegalMove,
): number {
  if (move.captured.length === 0 || move.to > 50) return 0;
  const color = state.seats[seat].color;
  const index = chinczykTrackIndex(color, move.to);
  let value = 0;
  for (const opponent of state.seats) {
    if (opponent.seat === seat) continue;
    for (const pawn of opponent.pawns) {
      if (pawn.pos < 0 || pawn.pos > 50) continue;
      if (chinczykTrackIndex(opponent.color, pawn.pos) !== index) continue;
      value += 150 + pawn.pos * 5;
    }
  }
  return value;
}

/** Największa wartość bicia, jaką przeciwnik może uzyskać w danej pozycji. */
function worstOpponentCapture(
  state: ChinczykGameState,
  seat: number,
): number {
  let worst = 0;
  for (const opponent of state.seats) {
    if (opponent.seat === seat || !opponent.active) continue;
    for (let dice = 1; dice <= 6; dice += 1) {
      for (const move of chinczykMovesForDice(state, opponent.seat, dice)) {
        if (move.captured.length === 0) continue;
        const value = capturedValue(state, opponent.seat, move);
        if (value > worst) worst = value;
      }
    }
  }
  return worst;
}

function baseScore(
  state: ChinczykGameState,
  seat: number,
  move: ChinczykLegalMove,
  random: () => number,
): number {
  let score = capturedValue(state, seat, move);
  if (move.to === CHINCZYK_META_POS) score += 720;
  else if (move.to >= 51) score += 380 + (move.to - 51) * 24;
  if (move.from === -1) score += 300;
  if (canBeCaptured(state, seat, move.from)) score += 240; // ucieczka
  score += move.to * 3; // najdalszy postęp
  if (move.to >= 0 && move.to <= 50 && canBeCaptured(state, seat, move.to)) {
    score -= 360; // nie nadstawiaj pod bicie
  }
  score += random() * 6;
  return score;
}

export function chooseChinczykAIAction(
  state: ChinczykGameState,
  level: AIDifficulty,
  random: () => number = Math.random,
): ChinczykAction | null {
  if (state.phase !== "playing") return null;
  const seat = chinczykSeatToMove(state);

  // AwaitRoll: kostka jest losowa niezależnie od poziomu.
  if (state.dice === null) {
    return { type: "ROLL", seat, value: 1 + Math.floor(random() * 6) };
  }

  const legal = chinczykMovesForDice(state, seat, state.dice);
  if (legal.length === 0) return { type: "PASS", seat };

  if (level === "easy") {
    const captures = legal.filter((move) => move.captured.length > 0);
    if (captures.length > 0 && random() < 0.7) {
      return { type: "MOVE", seat, pawnId: randomPick(captures, random).pawnId };
    }
    const exits = legal.filter((move) => move.from === -1);
    if (exits.length > 0 && random() < 0.55) {
      return { type: "MOVE", seat, pawnId: randomPick(exits, random).pawnId };
    }
    return { type: "MOVE", seat, pawnId: randomPick(legal, random).pawnId };
  }

  const scored = legal.map((move) => ({
    move,
    value: baseScore(state, seat, move, random),
  }));

  if (level === "medium") {
    scored.sort((a, b) => b.value - a.value);
    return { type: "MOVE", seat, pawnId: scored[0].move.pawnId };
  }

  // hard: medium + kara za najlepsze bicie przeciwnika po moim ruchu.
  for (const entry of scored) {
    const next = chinczykReducer(state, {
      type: "MOVE",
      seat,
      pawnId: entry.move.pawnId,
    });
    if (next === state || next.phase === "gameOver") continue;
    entry.value -= worstOpponentCapture(next, seat) * 0.9;
    // Premia za własną blokadę (dwa pionki na jednym polu toru).
    if (entry.move.to >= 0 && entry.move.to <= 50) {
      const color = state.seats[seat].color;
      const index = chinczykTrackIndex(color, entry.move.to);
      const own = next.seats[seat].pawns.filter(
        (pawn) =>
          pawn.pos >= 0 &&
          pawn.pos <= 50 &&
          chinczykTrackIndex(color, pawn.pos) === index,
      );
      if (own.length >= 2) entry.value += 90;
    }
  }
  scored.sort((a, b) => b.value - a.value);
  return { type: "MOVE", seat, pawnId: scored[0].move.pawnId };
}
