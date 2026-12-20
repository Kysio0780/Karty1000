/**
 * AI gry „Kropki" (SPEC 30): dwa poziomy.
 * - easy   — losowy ruch z lekkim wyczuciem natychmiastowego otoczenia,
 * - medium — heurystyka: przede wszystkim zamykanie pętli (otaczanie),
 *            potem łączenie własnych kropek przy przeciwniku i środek planszy,
 *            z karą za ruch, po którym przeciwnik od razu coś otacza.
 *
 * AI gra kolor miejsca, które wykonuje ruch (`state.turn`).
 */
import type { AIDifficulty } from "../game";
import {
  kropkiApplyPlacement,
  kropkiColorForSeat,
  kropkiLegalPlacements,
  kropkiSeatToMove,
  otherKropkiColor,
  parseKropkiKey,
  type KropkiAction,
  type KropkiGameState,
  type KropkiPlacement,
} from "./kropki";

function neighborsOf(
  state: KropkiGameState,
  x: number,
  y: number,
  color: "red" | "blue",
): { own: number; opp: number } {
  let own = 0;
  let opp = 0;
  const range = state.linkDistance;
  for (const [key, dotColor] of Object.entries(state.dots)) {
    if (dotColor !== color) continue;
    const point = parseKropkiKey(key);
    if (!point) continue;
    if (point[0] === x && point[1] === y) continue;
    const dx = Math.abs(point[0] - x);
    const dy = Math.abs(point[1] - y);
    if (Math.max(dx, dy) > range) continue;
    if (dotColor === color) own += 1;
  }
  for (const [key, dotColor] of Object.entries(state.dots)) {
    if (dotColor === color) continue;
    const point = parseKropkiKey(key);
    if (!point) continue;
    const dx = Math.abs(point[0] - x);
    const dy = Math.abs(point[1] - y);
    if (Math.max(dx, dy) <= range) opp += 1;
  }
  return { own, opp };
}

function centerBonus(state: KropkiGameState, x: number, y: number): number {
  const mid = (state.boardSize - 1) / 2;
  const dist = Math.abs(x - mid) + Math.abs(y - mid);
  return Math.max(0, 1 - dist / state.boardSize);
}

function randomPick<T>(items: T[], random: () => number): T {
  const index = Math.min(
    items.length - 1,
    Math.max(0, Math.floor(random() * items.length)),
  );
  return items[index];
}

export function chooseKropkiAIAction(
  state: KropkiGameState,
  level: AIDifficulty,
  random: () => number = Math.random,
): KropkiAction | null {
  if (state.phase !== "playing") return null;
  const seat = kropkiSeatToMove(state);
  const color = kropkiColorForSeat(seat);
  const opponent = otherKropkiColor(color);
  const legal = kropkiLegalPlacements(state);
  if (legal.length === 0) return { type: "PASS", seat };

  const evaluated = legal.map((move: KropkiPlacement) => {
    const next = kropkiApplyPlacement(state, move.x, move.y);
    const captured = next.score[color] - state.score[color];
    return { move, next, captured };
  });

  if (level === "easy") {
    const captures = evaluated.filter((entry) => entry.captured > 0);
    if (captures.length > 0 && random() < 0.6) {
      const pick = randomPick(captures, random);
      return { type: "PLACE", seat, x: pick.move.x, y: pick.move.y };
    }
    const pick = randomPick(evaluated, random);
    return { type: "PLACE", seat, x: pick.move.x, y: pick.move.y };
  }

  // medium: heurystyka pozycyjna + kara za natychmiastową odpowiedź.
  const scored = evaluated.map((entry) => {
    const { own, opp } = neighborsOf(state, entry.move.x, entry.move.y, color);
    const positional =
      own * 1.4 +
      opp * 1.0 +
      centerBonus(state, entry.move.x, entry.move.y) * 1.5;
    return {
      ...entry,
      base: entry.captured * 1000 + positional + random() * 0.05,
    };
  });
  scored.sort((a, b) => b.base - a.base);
  const shortlist = scored.slice(0, 6);
  let best = shortlist[0];
  let bestValue = -Infinity;
  for (const candidate of shortlist) {
    let value = candidate.base;
    if (candidate.next.phase === "playing") {
      const oppField = kropkiLegalPlacements(candidate.next);
      const sorted = oppField
        .map((move) => ({
          move,
          dist:
            Math.abs(move.x - candidate.move.x) +
            Math.abs(move.y - candidate.move.y),
        }))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 20);
      let worstReply = 0;
      for (const reply of sorted) {
        const after = kropkiApplyPlacement(
          candidate.next,
          reply.move.x,
          reply.move.y,
        );
        const gained = after.score[opponent] - candidate.next.score[opponent];
        if (gained > worstReply) worstReply = gained;
        if (worstReply >= 4) break;
      }
      value -= worstReply * 700;
    }
    if (value > bestValue) {
      bestValue = value;
      best = candidate;
    }
  }
  return { type: "PLACE", seat, x: best.move.x, y: best.move.y };
}
