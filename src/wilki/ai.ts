/**
 * AI „Wilków i owcy" (SPEC 29): minimax z obcinaniem alfa-beta (negamax)
 * na tym samym generatorze legalnych ruchów co silnik. AI gra rolę przypisaną
 * swojemu miejscu (`seatRoles`) — może być Owcą albo Wilkami.
 *
 * Poziomy:
 * - easy   — głębokość 1 + losowy szum (wybiera wśród sensownych ruchów),
 * - medium — głębokość do 4 z limitem czasu,
 * - hard   — głębokość do 6 z limitem czasu,
 * - master — głębokość do 10 z limitem czasu ~0,5 s (iterative deepening).
 */
import type { AIDifficulty } from "../game";
import {
  applyWilkiMoveToBoard,
  generateWilkiMoves,
  isWilkiRole,
  normalizeWilkiDifficulty,
  otherWilkiRole,
  wilkiColOf,
  wilkiRowOf,
  wilkiSeatOfRole,
  type WilkiAction,
  type WilkiGameState,
  type WilkiMove,
  type WilkiPiece,
  type WilkiRole,
} from "./wilki";

const MATE = 100000;
const OWCA_EDGE = 90000;

interface SearchContext {
  deadline: number;
  nodes: number;
  aborted: boolean;
}

function now(): number {
  return typeof performance !== "undefined" &&
    typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

/** Ocena pozycji z perspektywy Owcy (większa = lepiej dla Owcy). */
export function evaluateWilkiForOwca(board: (WilkiPiece | null)[]): number {
  let owcaIndex = -1;
  for (let index = 0; index < board.length; index += 1) {
    if (board[index] === "O") {
      owcaIndex = index;
      break;
    }
  }
  if (owcaIndex < 0) return -OWCA_EDGE;
  const owcaRow = wilkiRowOf(owcaIndex);
  const owcaCol = wilkiColOf(owcaIndex);
  if (owcaRow === 0) return OWCA_EDGE;

  // Owca: im wyżej (mniejszy wiersz), tym bliżej wygranej.
  let score = (7 - owcaRow) * 110;
  // Ruchliwość Owcy: więcej wolnych skoków = trudniej ją zablokować.
  const owcaMoves = generateWilkiMoves(board, "O").length;
  score += owcaMoves * 18;

  // Wilki: im niżej (większy wiersz) i im bliżej Owcy, tym gorzej dla Owcy.
  let wilkRows = 0;
  let pressure = 0;
  let near = 0;
  for (let index = 0; index < board.length; index += 1) {
    if (board[index] !== "W") continue;
    const row = wilkiRowOf(index);
    const col = wilkiColOf(index);
    wilkRows += row;
    const distance = Math.max(
      Math.abs(row - owcaRow),
      Math.abs(col - owcaCol),
    );
    pressure += Math.max(0, 5 - distance);
    if (distance <= 2) near += 1;
  }
  score -= wilkRows * 4;
  score -= pressure * 5;
  score -= near * 12;
  return score;
}

/** Ocena pozycji z perspektywy `perspective` (negamax). */
export function evaluateWilkiBoard(
  board: (WilkiPiece | null)[],
  perspective: WilkiRole,
): number {
  const forOwca = evaluateWilkiForOwca(board);
  return perspective === "O" ? forOwca : -forOwca;
}

function orderMoves(
  board: (WilkiPiece | null)[],
  role: WilkiRole,
  moves: WilkiMove[],
): WilkiMove[] {
  let owcaRow = 7;
  for (let index = 0; index < board.length; index += 1) {
    if (board[index] === "O") {
      owcaRow = wilkiRowOf(index);
      break;
    }
  }
  const scored = moves.map((move, index) => {
    const toRow = wilkiRowOf(move.to);
    const toCol = wilkiColOf(move.to);
    const value =
      role === "O"
        ? (7 - toRow) * 10 + (3.5 - Math.abs(toCol - 3.5))
        : toRow * 6 - Math.abs(toRow - owcaRow) * 2;
    return { move, index, value };
  });
  scored.sort((a, b) => b.value - a.value || a.index - b.index);
  return scored.map((entry) => entry.move);
}

function negamax(
  board: (WilkiPiece | null)[],
  turn: WilkiRole,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchContext,
): number {
  if (ctx.aborted) return 0;
  ctx.nodes += 1;
  if ((ctx.nodes & 63) === 0 && now() >= ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }
  const moves = orderMoves(board, turn, generateWilkiMoves(board, turn));
  if (moves.length === 0) {
    // Strona do ruchu nie ma legalnego ruchu — przegrywa.
    return -(MATE - ply);
  }
  if (depth <= 0) {
    return evaluateWilkiBoard(board, turn);
  }
  const opponent = otherWilkiRole(turn);
  let best = -Infinity;
  for (const move of moves) {
    let score: number;
    if (turn === "O" && wilkiRowOf(move.to) === 0) {
      // Owca na górnej krawędzi — natychmiastowa wygrana.
      score = MATE - (ply + 1);
    } else {
      const next = applyWilkiMoveToBoard(board, move);
      score = -negamax(
        next,
        opponent,
        depth - 1,
        -beta,
        -alpha,
        ply + 1,
        ctx,
      );
    }
    if (ctx.aborted) return 0;
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  return best;
}

/** Szuka najlepszego ruchu na zadanej głębokości; null, gdy przerwano limit czasu. */
function searchAtDepth(
  board: (WilkiPiece | null)[],
  turn: WilkiRole,
  depth: number,
  ctx: SearchContext,
): { move: WilkiMove | null; score: number } | null {
  const moves = orderMoves(board, turn, generateWilkiMoves(board, turn));
  if (moves.length === 0) return { move: null, score: -MATE };
  const opponent = otherWilkiRole(turn);
  let bestMove: WilkiMove | null = null;
  let bestScore = -Infinity;
  let alpha = -Infinity;
  for (const move of moves) {
    let score: number;
    if (turn === "O" && wilkiRowOf(move.to) === 0) {
      score = MATE - 1;
    } else {
      const next = applyWilkiMoveToBoard(board, move);
      score = -negamax(next, opponent, depth - 1, -Infinity, -alpha, 1, ctx);
    }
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
  board: (WilkiPiece | null)[],
  turn: WilkiRole,
  moves: WilkiMove[],
  random: () => number,
): WilkiMove {
  const opponent = otherWilkiRole(turn);
  let best = moves[0];
  let bestScore = -Infinity;
  for (const move of moves) {
    let base: number;
    if (turn === "O" && wilkiRowOf(move.to) === 0) {
      base = OWCA_EDGE + 1000;
    } else {
      const next = applyWilkiMoveToBoard(board, move);
      base = evaluateWilkiBoard(next, turn);
      if (generateWilkiMoves(next, opponent).length === 0) {
        base += OWCA_EDGE;
      }
    }
    // Losowy szum sprawia, że Łatwy nie gra za każdym razem tak samo.
    const noise = (Math.abs(random()) * 2 - 1) * 70;
    const score = base + noise;
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best;
}

/**
 * Wybiera ruch AI dla strony, która jest teraz przy ruchu (jej rola to
 * `state.turn`, a miejsce wynika z `seatRoles`). Zwraca akcję MOVE gotową
 * do wysłania reducerowi/salonikowi albo null (koniec partii / brak ruchu).
 */
export function chooseWilkiAIAction(
  state: WilkiGameState,
  level: AIDifficulty | string = "hard",
  random: () => number = Math.random,
): WilkiAction | null {
  if (state.phase !== "playing") return null;
  const turn = state.turn;
  if (!isWilkiRole(turn)) return null;
  const moves = generateWilkiMoves(state.board, turn);
  if (moves.length === 0) return null;

  const normalized = normalizeWilkiDifficulty(level);
  let chosen: WilkiMove | null = null;

  if (normalized === "easy") {
    chosen = chooseEasy(state.board, turn, moves, random);
  } else {
    const maxDepth =
      normalized === "medium" ? 4 : normalized === "hard" ? 6 : 10;
    const budgetMs =
      normalized === "medium" ? 180 : normalized === "hard" ? 300 : 480;
    const ctx: SearchContext = {
      deadline: now() + budgetMs,
      nodes: 0,
      aborted: false,
    };
    // Iterative deepening: zawsze mamy kompletny wynik co najmniej z głębokości 1.
    for (let depth = 1; depth <= maxDepth; depth += 1) {
      const result = searchAtDepth(state.board, turn, depth, ctx);
      if (ctx.aborted || result === null) break;
      if (result.move) chosen = result.move;
      if (now() >= ctx.deadline) break;
      if (Math.abs(result.score) >= MATE - 1000) break;
    }
    if (!chosen) {
      chosen = chooseEasy(state.board, turn, moves, random);
    }
  }

  if (!chosen) return null;
  return {
    type: "MOVE",
    seat: wilkiSeatOfRole(state, turn),
    from: chosen.from,
    to: chosen.to,
  };
}
