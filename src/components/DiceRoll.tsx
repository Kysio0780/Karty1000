/**
 * Wspólne kości gier „Kapitan" i „Chińczyk": obrazki z `public/kapitan-dice/`
 * (pętla webp → wynik webp → klatka końcowa png) i kosmetyczna animacja
 * rzutu. Pełna animacja trwa 2 × KAPITAN_ROLL_ANIM_MS (2400 ms) i jest
 * wyłącznie wizualna — silnik zmienia stan od razu. Przy
 * `prefers-reduced-motion` od razu widać klatkę końcową.
 *
 * Hook `useDiceRollAnimation(seq)` uruchamia animację, gdy wzrośnie licznik
 * rzutów `seq`; pierwszy render i powrót z zapisu nie odtwarzają animacji.
 * `endsAtRef` wskazuje znacznik performance.now() chwili, w której animacja
 * osiąga klatkę końcową (dla reduced-motion: chwilę startu) — na tej
 * podstawie AI czeka `AI_ROLL_PAUSE_MS` po klatce końcowej swojego rzutu.
 */
import { useEffect, useRef, useState } from "react";
import { KAPITAN_ROLL_ANIM_MS } from "../kapitan/kapitan";

/**
 * Adresy obrazków liczone dopiero przy wywołaniu (nie na poziomie modułu):
 * ten plik importuje też `lobbySession.ts`, który w testach jednostkowych
 * działa w Node bez `import.meta.env`.
 */
const DICE_BASE = (): string => `${import.meta.env.BASE_URL}kapitan-dice/`;
export const diceLoopSrc = (): string => `${DICE_BASE()}dice_roll_loop.webp`;
export const diceFinalSrc = (value: number): string =>
  `${DICE_BASE()}dice_final_${value}.png`;
export const diceRollSrc = (value: number): string =>
  `${DICE_BASE()}dice_roll_${value}.webp`;

/** Czas jednego etapu animacji (pętla → wynik → klatka końcowa). */
export const DICE_ANIM_STEP_MS = KAPITAN_ROLL_ANIM_MS;
/** Pełna animacja rzutu: 2 × KAPITAN_ROLL_ANIM_MS = 2400 ms. */
export const DICE_ANIM_TOTAL_MS = KAPITAN_ROLL_ANIM_MS * 2;
/** Pauza AI po klatce końcowej rzutu AI. */
export const AI_ROLL_PAUSE_MS = 2000;
/**
 * Margines dla hosta Wi-Fi: timer saloniku startuje przy wysłaniu stanu,
 * a animacja w przeglądarce kilka ms później (dojazd renderu).
 */
export const AI_ROLL_HOST_MARGIN_MS = 80;

export type DiceStage = "final" | "loop" | "roll";

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Wczytuje do pamięci podręcznej pętlę i wyniki 1–6 (webp + png). */
export function useDicePreload(): void {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const urls: string[] = [diceLoopSrc()];
    for (let value = 1; value <= 6; value += 1) {
      urls.push(diceFinalSrc(value), diceRollSrc(value));
    }
    for (const url of urls) {
      const image = new window.Image();
      image.src = url;
    }
  }, []);
}

/**
 * Znacznik performance.now(), w którym animacja rzutu zaczętego w `now`
 * osiąga klatkę końcową. Reduced-motion: od razu (zwraca `now`).
 */
export function diceAnimationEndsAt(
  now: number = performance.now(),
  reduced: boolean = prefersReducedMotion(),
): number {
  return reduced ? now : now + DICE_ANIM_TOTAL_MS;
}

/** Ile ms zostało do końca animacji rzutu (0 = animacja skończona / brak). */
export function diceAnimationRemaining(
  animEndsAt: number,
  now: number = performance.now(),
): number {
  if (!animEndsAt) return 0;
  return Math.max(0, animEndsAt - now);
}

/** Ile ms zostało do końca pauzy AI liczonej od klatki końcowej animacji. */
export function dicePauseRemaining(
  animEndsAt: number,
  now: number = performance.now(),
): number {
  if (!animEndsAt) return 0;
  return Math.max(0, animEndsAt + AI_ROLL_PAUSE_MS - now);
}

export interface DiceRollAnimation {
  /** Faza animacji bieżącego `seq` („final" = klatka końcowa / brak animacji). */
  stage: DiceStage;
  /** Czy trwa animacja (pętla albo wynik) dla podanego `seq`. */
  animating: boolean;
  /** performance.now() klatki końcowej animacji rzutu (0 = brak / pierwszy render). */
  endsAtRef: { current: number };
}

export function useDiceRollAnimation(seq: number): DiceRollAnimation {
  const lastSeqRef = useRef(seq);
  const endsAtRef = useRef(0);
  const [anim, setAnim] = useState<{ seq: number; stage: DiceStage }>({
    seq,
    stage: "final",
  });

  useEffect(() => {
    // Nowa partia / brak rzutów: bez animacji i bez znacznika końca.
    if (seq <= 0) {
      lastSeqRef.current = 0;
      endsAtRef.current = 0;
      setAnim((prev) =>
        prev.seq === 0 && prev.stage === "final"
          ? prev
          : { seq: 0, stage: "final" },
      );
      return;
    }
    // Pierwszy render (także powrót z zapisu) nie odtwarza animacji.
    if (lastSeqRef.current === seq) {
      endsAtRef.current = 0;
      return;
    }
    lastSeqRef.current = seq;
    const now = performance.now();
    if (prefersReducedMotion()) {
      endsAtRef.current = now;
      setAnim({ seq, stage: "final" });
      return;
    }
    endsAtRef.current = now + DICE_ANIM_TOTAL_MS;
    setAnim({ seq, stage: "loop" });
    const toRoll = window.setTimeout(() => {
      setAnim({ seq, stage: "roll" });
    }, DICE_ANIM_STEP_MS);
    const toFinal = window.setTimeout(() => {
      setAnim({ seq, stage: "final" });
    }, DICE_ANIM_TOTAL_MS);
    return () => {
      window.clearTimeout(toRoll);
      window.clearTimeout(toFinal);
    };
  }, [seq]);

  return {
    stage: anim.seq === seq ? anim.stage : "final",
    animating: anim.seq === seq && anim.stage !== "final",
    endsAtRef,
  };
}
