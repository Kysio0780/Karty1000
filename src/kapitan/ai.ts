/**
 * AI gry „Kapitan" (SPEC §7): trzy poziomy.
 * - easy   — przerzuca ładunek, gdy suma 2 kości < 6 pkt,
 * - medium — przerzuca ładunek, gdy suma < 8 pkt (są jeszcze rzuty),
 * - hard   — przerzuca ładunek, gdy suma < 8 pkt przy 1 rzucie zapasowym
 *            albo < 9 pkt przy 2 rzutach zapasowych.
 *
 * AI wybiera wyłącznie akcje legalne dla miejsca, którego jest tura:
 * ROLL (start tury / niepełny komplet), REROLL_CARGO albo CONFIRM.
 */
import type { AIDifficulty } from "../game";
import {
  kapitanCanConfirm,
  kapitanCanRerollCargo,
  kapitanCanRoll,
  kapitanCargoSum,
  kapitanSeatToMove,
  type KapitanAction,
  type KapitanGameState,
} from "./kapitan";

export function chooseKapitanAIAction(
  state: KapitanGameState,
  level: AIDifficulty,
  _random: () => number = Math.random,
): KapitanAction | null {
  if (state.phase !== "playing") return null;
  const seat = kapitanSeatToMove(state);

  if (kapitanCanRoll(state)) {
    return { type: "ROLL", seat };
  }
  if (!kapitanCanConfirm(state)) return null;

  const sum = kapitanCargoSum(state);
  if (kapitanCanRerollCargo(state)) {
    const rollsLeft = state.rollsLeft; // 1 albo 2 (rzuty zapasowe)
    let reroll = false;
    if (level === "easy") {
      reroll = sum < 6;
    } else if (level === "medium") {
      reroll = sum < 8 && rollsLeft >= 1;
    } else {
      reroll = rollsLeft === 1 ? sum < 8 : sum < 9;
    }
    if (reroll) return { type: "REROLL_CARGO", seat };
  }
  return { type: "CONFIRM", seat };
}
