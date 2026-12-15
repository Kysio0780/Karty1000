import type { CSSProperties } from "react";
import { motion } from "motion/react";
import { CardBack } from "./Cards";

interface UnifiedHiddenHandProps {
  /** Liczba kart do pokazania (0–13+) */
  count: number;
  /** Zachowany prop zgodności — w plakietkach limit jest z projektu (13). */
  maxVisible?: number;
  /** Wariant plakietki: "standard" (130 px) | "compact" (112 px) | "solo" (180 px) */
  size?: "standard" | "compact" | "solo";
  /** Maksymalna liczba widocznych zakrytych kart (domyślnie 13; Wojna standard52 = 26). */
  limit?: number;
}

/**
 * Wymiary wg zaakceptowanego projektu plakietek (badge-tysiac-projekt §2):
 * karta, szerokość wewnętrzna plakietki i zakres kroku poziomego per wariant.
 * Krok: clamp(minStep, maxStep, floor((innerWidth - cardWidth) / (count - 1))).
 */
const HAND_CONFIG = {
  standard: { cardWidth: 28, cardHeight: 39, innerWidth: 114, minStep: 9, maxStep: 14, yStep: 3 },
  compact: { cardWidth: 24, cardHeight: 33, innerWidth: 98, minStep: 6, maxStep: 12, yStep: 2 },
  solo: { cardWidth: 32, cardHeight: 45, innerWidth: 164, minStep: 9, maxStep: 14, yStep: 3 },
} as const;

/** Domyślnie wszystkie karty widoczne do 13; „+N" tylko powyżej limitu (projekt §2). */
const VISIBLE_LIMIT = 13;

export function UnifiedHiddenHand({
  count,
  size = "standard",
  limit = VISIBLE_LIMIT,
}: UnifiedHiddenHandProps) {
  const config = HAND_CONFIG[size];
  const visibleLimit = Math.max(1, Math.floor(limit));
  const visibleCount = Math.min(count, visibleLimit);
  const hiddenCount = Math.max(0, count - visibleLimit);

  if (count === 0) return null;

  // Powyżej dotychczasowego limitu 13 (Wojna standard52, limit 26) karty muszą
  // zmieścić się w szerokości plakietki: schodzimy ze stepem poniżej minStep
  // i zmniejszamy pionowy rozstaw, żeby stos 26 kart nie wychodził poza ramkę.
  const dense = visibleCount > VISIBLE_LIMIT;
  const yStep = dense ? 1 : config.yStep;
  const step =
    visibleCount > 1
      ? Math.min(
          config.maxStep,
          Math.max(
            dense ? 1 : config.minStep,
            Math.floor((config.innerWidth - config.cardWidth) / (visibleCount - 1)),
          ),
        )
      : config.maxStep;
  const rowHeight =
    config.cardHeight + Math.max(0, visibleCount - 1) * yStep;

  return (
    <div
      className={`hidden-hand unified ${size}`}
      aria-label={`${count} zakrytych kart`}
      style={
        {
          "--hh-step": `${step}px`,
          height: `${rowHeight}px`,
        } as CSSProperties
      }
    >
      {Array.from({ length: visibleCount }, (_, index) => (
        <motion.div
          key={index}
          className="hidden-card"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: index * yStep, rotate: 0 }}
          transition={{ duration: 0.4, delay: index * 0.035 }}
        >
          <CardBack />
        </motion.div>
      ))}
      {hiddenCount > 0 && (
        <span className="hidden-more" aria-hidden="true">
          +{hiddenCount}
        </span>
      )}
    </div>
  );
}
