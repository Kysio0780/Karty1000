/**
 * AI Warcabów (SPEC 28): minimax z obcinaniem alfa-beta na tym samym
 * generatorze legalnych ruchów co silnik (bicia obowiązkowe, maksymalne,
 * pierwszeństwo damki, pełne sekwencje). Poziomy:
 * - easy   — głębokość 1 + losowy szum (wybiera wśród sensownych ruchów),
 * - medium — głębokość 3,
 * - hard   — głębokość do 5 z limitem czasu,
 * - master — głębokość do 6 z limitem czasu ~0,58 s (iterative deepening).
 */
import type { AIDifficulty } from "../game";
import {
  applyWarcabyMoveToBoard,
  generateLegalMoves,
  normalizeWarcabyDifficulty,
  warcabyColOf,
  warcabyRowOf,
  type WarcabyAction,
  type WarcabyGameState,
  type WarcabyMove,
  type WarcabyPiece,
  type WarcabySeat,
} from "./warcaby";

const MAN_VALUE = 100;
const KING_VALUE = 300;
const MATE = 100000;

interface SearchContext {
  deadline: number;
  nodes: number;
  aborted: boolean;
}

function now(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

/** Ocena statyczna pozycji z perspektywy `perspective` (materiał + dodatki). */
export function evaluateWarcabyBoard(
  board: (WarcabyPiece | null)[],
  perspective: WarcabySeat,
  whiteSeat: WarcabySeat,
): number {
  let score = 0;
  for (let index = 0; index < board.length; index += 1) {
    const piece = board[index];
    if (!piece) continue;
    const row = warcabyRowOf(index);
    const col = warcabyColOf(index);
    const sign = piece.seat === perspective ? 1 : -1;
    let value = piece.king ? KING_VALUE : MAN_VALUE;
    if (!piece.king) {
      // Im dalej pion od domu, tym bliżej promocji (dla białych w górę).
      const advance = piece.seat === whiteSeat ? 7 - row : row;
      value += advance * 4;
      const homeRow = piece.seat === whiteSeat ? 7 : 0;
      if (row === homeRow) value += 6;
      if (col === 0 || col === 7) value += 3;
    } else {
      const center = 3 - Math.abs(col - 3.5);
      value += center * 2;
    }
    if (col >= 2 && col <= 5 && row >= 2 && row <= 5) {
      value += piece.king ? 3 : 4;
    }
    score += sign * value;
  }
  return score;
}

function moveOrderScore(move: WarcabyMove): number {
  const row = warcabyRowOf(move.to);
  const col = warcabyColOf(move.to);
  const center = 6 - (Math.abs(row - 3.5) + Math.abs(col - 3.5));
  return (
    move.captured.length * 1000 +
    (move.promoted ? 200 : 0) +
    center * 2
  );
}

function orderMoves(moves: WarcabyMove[]): WarcabyMove[] {
  return moves
    .map((move, index) => ({ move, index, score: moveOrderScore(move) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.move);
}

function negamax(
  board: (WarcabyPiece | null)[],
  turn: WarcabySeat,
  whiteSeat: WarcabySeat,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchContext,
): number {
  if (ctx.aborted) return 0;
  ctx.nodes += 1;
  const moves = orderMoves(generateLegalMoves(board, turn, whiteSeat));
  if (moves.length === 0) {
    // Strona do ruchu nie ma ruchu (brak bierek albo zablokowana) — przegrywa.
    return -(MATE - ply);
  }
  if (depth <= 0) {
    return evaluateWarcabyBoard(board, turn, whiteSeat);
  }
  const opponent = (1 - turn) as WarcabySeat;
  let best = -Infinity;
  for (const move of moves) {
    const applied = applyWarcabyMoveToBoard(board, move, turn, whiteSeat);
    const score = -negamax(
      applied.board,
      opponent,
      whiteSeat,
      depth - 1,
      -beta,
      -alpha,
      ply + 1,
      ctx,
    );
    if (ctx.aborted) return 0;
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
    if ((ctx.nodes & 127) === 0 && now() >= ctx.deadline) {
      ctx.aborted = true;
      return 0;
    }
  }
  return best;
}

/** Szuka najlepszego ruchu na zadanej głębokości; null, gdy przerwano limit czasu. */
function searchAtDepth(
  board: (WarcabyPiece | null)[],
  turn: WarcabySeat,
  whiteSeat: WarcabySeat,
  depth: number,
  ctx: SearchContext,
): { move: WarcabyMove | null; score: number } | null {
  const moves = orderMoves(generateLegalMoves(board, turn, whiteSeat));
  if (moves.length === 0) return { move: null, score: -MATE };
  const opponent = (1 - turn) as WarcabySeat;
  let bestMove: WarcabyMove | null = null;
  let bestScore = -Infinity;
  let alpha = -Infinity;
  for (const move of moves) {
    const applied = applyWarcabyMoveToBoard(board, move, turn, whiteSeat);
    const score = -negamax(
      applied.board,
      opponent,
      whiteSeat,
      depth - 1,
      -Infinity,
      -alpha,
      1,
      ctx,
    );
    if (ctx.aborted) return null;
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
    if (score > alpha) alpha = score;
  }
  return { move: bestMove, score: bestScore };
}

function chooseEasy(
  board: (WarcabyPiece | null)[],
  turn: WarcabySeat,
  whiteSeat: WarcabySeat,
  moves: WarcabyMove[],
  random: () => number,
): WarcabyMove {
  let best = moves[0];
  let bestScore = -Infinity;
  for (const move of moves) {
    const applied = applyWarcabyMoveToBoard(board, move, turn, whiteSeat);
    const base = evaluateWarcabyBoard(applied.board, turn, whiteSeat);
    // Losowy szum sprawia, że Łatwy nie gra za każdym razem tak samo.
    const noise = (Math.abs(random()) * 2 - 1) * 55;
    const score = base + noise;
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

/**
 * Wybiera pełny legalny ruch AI dla strony `state.turn`. Zwraca akcję MOVE
 * gotową do wysłania reducerowi/salonikowi albo null (koniec partii / brak ruchu).
 */
export function chooseWarcabyAIAction(
  state: WarcabyGameState,
  level: AIDifficulty | string = "hard",
  random: () => number = Math.random,
): WarcabyAction | null {
  if (state.phase !== "playing") return null;
  const turn = state.turn;
  if (turn !== 0 && turn !== 1) return null;
  const seat = turn as WarcabySeat;
  const whiteSeat = state.whiteSeat as WarcabySeat;
  const moves = generateLegalMoves(state.board, seat, whiteSeat);
  if (moves.length === 0) return null;

  const normalized = normalizeWarcabyDifficulty(level);
  let chosen: WarcabyMove | null = null;

  if (normalized === "easy") {
    chosen = chooseEasy(state.board, seat, whiteSeat, moves, random);
  } else {
    const maxDepth =
      normalized === "medium" ? 3 : normalized === "hard" ? 5 : 6;
    const budgetMs =
      normalized === "medium" ? 250 : normalized === "hard" ? 340 : 420;
    const ctx: SearchContext = {
      deadline: now() + budgetMs,
      nodes: 0,
      aborted: false,
    };
    // Iterative deepening: zawsze mamy kompletny wynik co najmniej z głębokości 1.
    for (let depth = 1; depth <= maxDepth; depth += 1) {
      const result = searchAtDepth(state.board, seat, whiteSeat, depth, ctx);
      if (ctx.aborted || result === null) break;
      if (result.move) chosen = result.move;
      if (now() >= ctx.deadline) break;
      if (Math.abs(result.score) >= MATE - 100) break;
    }
    if (!chosen) {
      chosen = chooseEasy(state.board, seat, whiteSeat, moves, random);
    }
  }

  if (!chosen) return null;
  return {
    type: "MOVE",
    seat,
    from: chosen.from,
    to: chosen.to,
    path: [...chosen.path],
  };
}
