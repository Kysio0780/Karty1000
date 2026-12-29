import { useId, useState } from "react";
import { motion } from "motion/react";
import { cardImage, cardLabel, type Card, type Rank } from "../game";
import SuitIcon from "./SuitIcon";
import {
  getCardBackPattern,
  getCardBackTheme,
  normalizeCardBackPattern,
  useCardBackStyle,
} from "../themes";
import { t, tr } from "../i18n";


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

// Układ pipów na pełnej twarzy karty (2–10): kolumna 1–3, rząd 1–7 siatki.
const PIP_LAYOUTS: Partial<
  Record<Rank, ReadonlyArray<readonly [col: number, row: number]>>
> = {
  "2": [
    [2, 1],
    [2, 7],
  ],
  "3": [
    [2, 1],
    [2, 4],
    [2, 7],
  ],
  "4": [
    [1, 1],
    [3, 1],
    [1, 7],
    [3, 7],
  ],
  "5": [
    [1, 1],
    [3, 1],
    [2, 4],
    [1, 7],
    [3, 7],
  ],
  "6": [
    [1, 1],
    [3, 1],
    [1, 4],
    [3, 4],
    [1, 7],
    [3, 7],
  ],
  "7": [
    [1, 1],
    [3, 1],
    [2, 2],
    [1, 4],
    [3, 4],
    [1, 7],
    [3, 7],
  ],
  "8": [
    [1, 1],
    [3, 1],
    [1, 3],
    [3, 3],
    [1, 5],
    [3, 5],
    [1, 7],
    [3, 7],
  ],
  "9": [
    [1, 1],
    [3, 1],
    [1, 3],
    [3, 3],
    [2, 4],
    [1, 5],
    [3, 5],
    [1, 7],
    [3, 7],
  ],
  "10": [
    [1, 1],
    [3, 1],
    [2, 2],
    [1, 3],
    [3, 3],
    [1, 5],
    [3, 5],
    [2, 6],
    [1, 7],
    [3, 7],
  ],
};

/** Pełna twarz karty rysowana w CSS/SVG: rogi ranga+kolor i pipy (2–10, A). */
function CardFallback({ card }: { card: Card }) {
  if (card.rank === "Joker") {
    return (
      <span className="card-fallback is-joker" aria-hidden="true">
        <strong className="card-fallback-joker">{t("JOKER")}</strong>
      </span>
    );
  }
  const pips = PIP_LAYOUTS[card.rank];
  const isAce = card.rank === "A";
  const isFigure =
    card.rank === "J" || card.rank === "Q" || card.rank === "K";
  const corner = (
    <>
      <strong>{card.rank}</strong>
      <SuitIcon suit={card.suit} size={10} />
    </>
  );
  return (
    <span
      className={`card-fallback suit-${card.suit} ${card.rank === "10" ? "is-ten" : ""} ${isAce ? "is-ace" : ""} ${isFigure ? "is-figure" : ""}`}
      aria-hidden="true"
    >
      <span className="card-corner card-corner-tl">{corner}</span>
      {pips ? (
        <span className="card-fallback-pips">
          {pips.map(([col, row], pipIndex) => (
            <span
              key={pipIndex}
              className={`card-fallback-pip ${row > 4 ? "is-flipped" : ""}`}
              style={{ gridColumn: col, gridRow: row }}
            >
              <SuitIcon suit={card.suit} size={10} />
            </span>
          ))}
        </span>
      ) : isAce ? (
        <span className="card-fallback-pips">
          <span className="card-fallback-pip card-fallback-pip-ace">
            <SuitIcon suit={card.suit} size={24} />
          </span>
        </span>
      ) : isFigure ? (
        <span className="card-fallback-figure">
          <strong>{card.rank}</strong>
          <SuitIcon suit={card.suit} size={18} />
        </span>
      ) : null}
      <span className="card-corner card-corner-br">{corner}</span>
    </span>
  );
}

/** Wypełnienie pola rewersu: pięć wzorów z SPEC 11, wspólny medalion. */
function CardBackPatternTile({
  id,
  pattern,
  color,
}: {
  id: string;
  pattern: string;
  color: string;
}) {
  switch (pattern) {
    case "pasy":
      return (
        <pattern id={id} width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M-1 11 L11 -1" stroke={color} strokeWidth="1.6" />
          <path d="M-1 -1 L11 11" stroke={color} strokeWidth="1.6" />
        </pattern>
      );
    case "krata":
      return (
        <pattern id={id} width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M0 0 H10 M0 0 V10" stroke={color} strokeWidth=".9" />
        </pattern>
      );
    case "kola":
      return (
        <pattern id={id} width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="6" cy="6" r="3.5" stroke={color} strokeWidth=".9" />
          <circle cx="0" cy="0" r="1" fill={color} />
        </pattern>
      );
    case "szewron":
      return (
        <pattern id={id} width="12" height="8" patternUnits="userSpaceOnUse">
          <path d="M0 6 L6 0 L12 6" stroke={color} strokeWidth="1" />
        </pattern>
      );
    default:
      return (
        <pattern id={id} width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="m6 0 6 6-6 6L0 6 6 0Z" stroke={color} strokeWidth=".8" />
          <circle cx="6" cy="6" r="1" fill={color} />
        </pattern>
      );
  }
}

export function CardBack({
  className = "",
  theme,
  pattern,
}: {
  className?: string;
  /** Opcjonalny motyw (np. w podglądzie ustawień). */
  theme?: string;
  /** Opcjonalny wzór (np. w podglądzie ustawień). */
  pattern?: string;
}) {
  const id = useId().replace(/:/g, "");
  const style = useCardBackStyle();
  const themeId = theme ?? style.theme;
  const resolvedPattern = getCardBackPattern(
    normalizeCardBackPattern(pattern ?? style.pattern),
  );
  const back = getCardBackTheme(themeId).back;
  const border = getCardBackTheme(themeId).border;
  const lineColor = getCardBackTheme(themeId).pattern;
  return (
    <div className={`card-back ${className}`} aria-hidden="true">
      <svg viewBox="0 0 100 144" fill="none">
        <defs>
          <CardBackPatternTile
            id={id}
            pattern={resolvedPattern.id}
            color={lineColor}
          />
        </defs>
        <rect
          x="5"
          y="5"
          width="90"
          height="134"
          rx="4"
          fill={back}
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
  const label = `${tr(cardLabel(card))}${meld ? t(", dostępny meldunek") : ""}${
    selected && recipient
      ? recipient === "w ręce"
        ? t(", zostaje w ręce")
        : t(", dla {recipient}", { recipient })
      : ""
  }`;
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
          alt={tr(cardLabel(card))}
          draggable="false"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <CardFallback card={card} />
      )}
      {meld && (
        <span className="meld-dot" title={t("Możliwy meldunek")}>
          <SuitIcon suit={card.suit} size={10} />
        </span>
      )}
      {selected && recipient && (
        <span className="card-recipient">{recipient}</span>
      )}
    </motion.button>
  );
}
