import { motion } from "motion/react";
import { CardBack } from "./Cards";

interface UnifiedHiddenHandProps {
  /** Liczba kart do pokazania (0–10+) */
  count: number;
  /** Maksymalna liczba widocznych kart (domyślnie 8) */
  maxVisible?: number;
  /** Rozmiar karty: "standard" | "compact" (dla plakietek przeciwników) */
  size?: "standard" | "compact";
}

export function UnifiedHiddenHand({
  count,
  maxVisible = 8,
  size = "standard",
}: UnifiedHiddenHandProps) {
  const isCompact = size === "compact";
  const visibleLimit = isCompact ? Math.min(maxVisible, 5) : maxVisible;
  const visibleCount = Math.min(count, visibleLimit);
  const hiddenCount = Math.max(0, count - visibleLimit);

  if (count === 0) return null;

  return (
    <div
      className={`hidden-hand unified ${isCompact ? "compact" : ""}`}
      aria-label={`${count} zakrytych kart`}
    >
      {Array.from({ length: visibleCount }, (_, index) => (
        <motion.div
          key={index}
          className="hidden-card"
          initial={{ opacity: 0, y: isCompact ? -8 : -16 }}
          animate={{
            opacity: 1,
            y: isCompact
              ? index * 2
              : Math.abs(index - (visibleCount - 1) / 2) * 2,
            rotate: isCompact
              ? 0
              : (index - (visibleCount - 1) / 2) * 5,
          }}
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