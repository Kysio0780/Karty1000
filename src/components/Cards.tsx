import { useId, useState } from "react";
import { motion } from "motion/react";
import { cardImage, cardLabel, type Card, type Rank } from "../game";
import SuitIcon from "./SuitIcon";
import { getCardBackTheme, useCardBackThemeId } from "../themes";

// Rangi, które mają pliki graficzne w public/cards (9, 10, J, Q, K, A + Joker ma swój plik ale też 404)
const HAS_CARD_IMAGE: Record<Rank, boolean> = {
  A: true,
  K: true,
  Q: true,
  J: true,
  "10": true,
  "9": true,
  "8": false,
  "7": false,
  "6": false,
  "5": false,
  "4": false,
  "3": false,
  "2": false,
  Joker: false,
};

export function CardBack({
  className = "",
  theme,
}: {
  className?: string;
  /** Opcjonalny motyw (np. w podglądzie ustawień). */
  theme?: string;
}) {
  const id = useId().replace(/:/g, "");
  const currentThemeId = useCardBackThemeId();
  const resolved = theme
    ? getCardBackTheme(theme)
    : getCardBackTheme(currentThemeId);
  const back = resolved.back;
  const border = resolved.border;
  const pattern = resolved.pattern;
  return (
    <div className={`card-back ${className}`} aria-hidden="true">
      <svg viewBox="0 0 100 144" fill="none">
        <defs>
          <pattern id={id} width="12" height="12" patternUnits="userSpaceOnUse">
            <path
              d="m6 0 6 6-6 6L0 6 6 0Z"
              stroke={pattern}
              strokeWidth=".55"
              opacity=".5"
            />
            <circle cx="6" cy="6" r="1" fill={pattern} opacity=".5" />
          </pattern>
        </defs>
        <rect
          x="5"
          y="5"
          width="90"
          height="134"
          rx="4"
          stroke={border}
          strokeWidth=".8"
        />
        <rect
          x="9"
          y="9"
          width="82"
          height="126"
          rx="2"
          fill={`url(#${id})`}
          stroke={border}
          strokeWidth=".4"
        />
        <path
          d="m50 40 24 32-24 32-24-32 24-32Z"
          fill={back}
          stroke={border}
          strokeWidth="1"
        />
        <path
          d="m50 47 18 25-18 25-18-25 18-25Z"
          stroke={border}
          strokeWidth=".5"
        />
        <path d="m50 61 8 11-8 11-8-11 8-11Z" fill={border} />
      </svg>
    </div>
  );
}

export function PlayingCard({
  card,
  onClick,
  disabled = false,
  selected = false,
  meld = false,
  recipient,
  index = 0,
  total = 1,
  interactive = false,
}: {
  card: Card;
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  meld?: boolean;
  recipient?: string;
  index?: number;
  total?: number;
  interactive?: boolean;
}) {
  const angle =
    total > 1 ? (index - (total - 1) / 2) * Math.min(3.3, 19 / total) : 0;
  const offset =
    total > 1 ? Math.abs(index - (total - 1) / 2) ** 1.7 * 1.55 : 0;
  const label = `${cardLabel(card)}${meld ? ", dostępny meldunek" : ""}${
    selected && recipient ? `, dla ${recipient}` : ""
  };`;
  // Brak grafiki — czytelna karta rysowana w CSS/SVG.
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <motion.button
      type="button"
      className={`playing-card ${selected ? "is-selected" : ""} ${disabled ? "is-disabled" : ""} ${interactive ? "is-interactive" : ""}`}
      style={{ zIndex: selected ? 30 : index + 1 }}
      initial={{ opacity: 0, y: 35, rotate: 0 }}
      animate={{
        opacity: 1,
        y: selected ? -12 : offset,
        rotate: selected ? 0 : angle,
      }}
      whileHover={
        interactive && !disabled
          ? { y: -22, rotate: 0, transition: { duration: 0.18 } }
          : undefined
      }
      transition={{
        type: "spring",
        stiffness: 260,
        damping: 25,
        delay: index * 0.025,
      }}
      onClick={onClick}
      disabled={disabled || !interactive}
      aria-label={label}
      aria-pressed={interactive ? selected : undefined}
      title={label}
    >
      {HAS_CARD_IMAGE[card.rank] && !imageFailed ? (
        <img
          src={cardImage(card)}
          alt={cardLabel(card)}
          draggable="false"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <span className={`card-fallback suit-${card.suit}`} aria-hidden="true">
          {card.rank === "Joker" ? (
            <strong className="card-fallback-joker">JOKER</strong>
          ) : (
            <>
              <strong>{card.rank}</strong>
              <SuitIcon suit={card.suit} size={24} />
            </>
          )}
        </span>
      )}
      {meld && (
        <span className="meld-dot" title="Możliwy meldunek">
          <SuitIcon suit={card.suit} size={10} />
        </span>
      )}
      {selected && recipient && (
        <span className="card-recipient">{recipient}</span>
      )}
    </motion.button>
  );
}
