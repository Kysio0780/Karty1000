import { type KeyboardEvent, type ReactNode } from "react";
import { Avatar } from "../utils/avatars";
import { UnifiedHiddenHand } from "./UnifiedHiddenHand";
import { type AIDifficulty } from "../game";
import { t } from "../i18n";


export interface OpponentBadgeProps {
  /** Identyfikator miejsca (1, 2, 3) — do stabilnego key i ARIA */
  seat: 1 | 2 | 3;
  /** Nazwa wyświetlana */
  name: string;
  /** Liczba kart w ręku (0–10+) */
  cards: number;
  /** Typ: "ai" | "remote" (Wi-Fi) | "human" (Hot Seat — drugi człowiek na tym urządzeniu) */
  type: "ai" | "remote" | "human";
  /** Poziom AI (tylko gdy type==="ai") */
  difficulty?: AIDifficulty;
  /** Czy to tura tego gracza */
  active?: boolean;
  /** Czy gracz zadeklarował "Pan!" / licytuje */
  status?: "playing" | "thinking" | "declared" | "pass" | "bid" | null;
  /** Awatar (opcjonalny, generowany z nazwy) */
  avatar?: ReactNode;
  /** Dodatkowa metryka gry-specyficzna (np. litery w Panie, punkty w Tysiącu) */
  extra?: ReactNode;
  /** Wariant rozmiaru: "standard" | "solo" | "compact" */
  variant?: "standard" | "solo" | "compact";
  /** Stan rozłączony (dla Wi-Fi) */
  disconnected?: boolean;
  /** Wyróżnienie odbiorcy kart (Kierki, faza przekazywania) */
  recipient?: boolean;
  /** Kierunek ozdobnej strzałki odbiorcy: ku środkowi stołu */
  recipientArrow?: "down" | "left" | "right";
  /** Pokazuj licznik i zakryte karty (domyślnie tak; Memory ukrywa karty) */
  showCards?: boolean;
  /** Kolor ramki aktywnej plakietki (Connect: żółty/czerwony żeton) */
  activeTone?: "gold" | "danger";
  /** Akcja kliknięcia plakietki (Tysiąc: wybór odbiorcy zaznaczonej karty w wymianie) */
  onSelect?: () => void;
}

export function OpponentBadge({
  seat,
  name,
  cards,
  type,
  difficulty,
  active = false,
  status = null,
  avatar,
  extra = null,
  variant = "standard",
  disconnected = false,
  recipient = false,
  recipientArrow,
  showCards = true,
  activeTone,
  onSelect,
}: OpponentBadgeProps) {
  const className = [
    "opponent-badge",
    !showCards && "no-cards",
    variant !== "standard" && variant,
    active && "is-active",
    active && activeTone && `active-tone-${activeTone}`,
    status === "declared" && "declared",
    disconnected && "disconnected",
    recipient && "is-recipient",
    onSelect && "is-selectable",
  ]
    .filter(Boolean)
    .join(" ");

  const handleSelectKey = (event: KeyboardEvent<HTMLElement>) => {
    if (!onSelect) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect();
    }
  };

  const typeLabel =
    type === "remote"
      ? t("Wi‑Fi")
      : type === "human"
        ? t("Gracz")
        : difficulty
          ? `AI · ${difficultyLabel(difficulty)}`
          : "AI";

  // Status text pod nazwą
  const statusText =
    status === "playing"
      ? t("Twój ruch")
      : status === "thinking"
      ? t("Myśli…")
      : status === "declared"
      ? t("Zadeklarował!")
      : status === "pass"
      ? t("Pas")
      : status === "bid"
      ? t("Licytuje…")
      : null;

  return (
    <section
      className={className}
      aria-label={
        (showCards
          ? t("{name}: {cards} kart, {type}", {
              name,
              cards,
              type: typeLabel,
            })
          : t("{name}: {type}", { name, type: typeLabel })) +
        (onSelect ? t(", wybierz jako odbiorcę karty") : "")
      }
      {...(onSelect
        ? {
            role: "button",
            tabIndex: 0,
            "aria-pressed": recipient,
            onClick: onSelect,
            onKeyDown: handleSelectKey,
          }
        : {})}
    >
      <div className="opponent-badge-head">
        {/* Plakietka zawsze dotyczy przeciwnika: AI i gość Wi-Fi dostają
            zdjęcie awatara, ikona człowieka należy tylko do miejsca lokalnego. */}
        <Avatar
          player={seat}
          avatar={avatar as string}
          small
          human={type === "human"}
        />
        <div className="player-seat-copy">
          <strong>{name}</strong>
          <small>{typeLabel}</small>
          {/* Slot statusu zawsze w DOM (pusty span) — stała wysokość, zero skoków (projekt plakietek §2). */}
          <span className="opponent-status">{statusText ?? ""}</span>
        </div>
        {showCards && (
          <span className="seat-score" title={t("Liczba kart")}>
            {cards}
          </span>
        )}
      </div>
      {showCards && (
        <UnifiedHiddenHand
          count={cards}
          size={variant === "compact" ? "compact" : variant === "solo" ? "solo" : "standard"}
        />
      )}
      {status === "declared" && (
        <span className="declaration-badge">
           {t("PAN!")} </span>
      )}
      {extra && <div className="opponent-extra">{extra}</div>}
      {recipient && (
        <span
          className={`recipient-arrow${recipientArrow ? ` is-${recipientArrow}` : ""}`}
          aria-hidden="true"
        />
      )}
    </section>
  );
}

function difficultyLabel(difficulty?: AIDifficulty): string {
  if (!difficulty) return "AI";
  const labels: Record<AIDifficulty, string> = {
    easy: t("łatwy"),
    medium: t("średni"),
    hard: t("trudny"),
    master: "master",
  };
  return labels[difficulty] ?? "AI";
}