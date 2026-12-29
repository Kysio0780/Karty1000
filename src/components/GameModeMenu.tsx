/**
 * SPEC 27 (Wariant A): wspólny blok „Z kim grasz?" — lista kart radiowych
 * (Komputer / Wi-Fi / Lokalnie) dla wszystkich gier. Prezentacja + stany
 * karty Wi-Fi; logikę dostępności dostarcza `useWifiAvailable`.
 */
import {
  useId,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Wifi, WifiOff } from "lucide-react";
import type { PlayMode } from "./StartPage";
import {
  WIFI_CHECKING_MESSAGE,
  WIFI_UNAVAILABLE_MESSAGE,
  type WifiAvailability,
} from "../network/useWifiAvailable";
import { t, type MessageKey } from "../i18n";


/** SPEC 27 (korekta): Wi-Fi w konfiguracji gry działa tylko z istniejącego saloniku. */
export const WIFI_NO_SALONIK_MESSAGE =
  "Utwórz Salonik albo dołącz do istniejącego w menu Wi-Fi" as const;

export interface GameModeMenuProps {
  value: PlayMode;
  /** Tryby realnie dostępne w grze, w kolejności wyświetlania. */
  modes: PlayMode[];
  onChange: (mode: PlayMode) => void;
  wifiState: WifiAvailability;
  /** Gospodarz saloniku: widoczna i aktywna jest wyłącznie karta Wi-Fi. */
  hostLocked: boolean;
  /** Czy istnieje aktywny salonik (host albo połączony gość). */
  salonikActive: boolean;
  /** Opis karty Komputer (Memory solo: dopisek o grze bez AI). */
  komputerDescription?: string;
}

const MODE_COPY: Record<PlayMode, { label: MessageKey; description: MessageKey }> = {
  komputer: {
    label: "Komputer",
    description: "Grasz sam przeciw AI.",
  },
  salonik: {
    label: "Wi-Fi",
    description: "Zapraszasz znajomych kodem lub linkiem.",
  },
  hotseat: {
    label: "Lokalnie",
    description: "Gra na jednym urządzeniu, ruszacie się na zmianę.",
  },
};

export default function GameModeMenu({
  value,
  modes,
  onChange,
  wifiState,
  hostLocked,
  salonikActive,
  komputerDescription,
}: GameModeMenuProps) {
  const noteId = useId();
  const buttonsRef = useRef<Partial<Record<PlayMode, HTMLButtonElement | null>>>(
    {},
  );
  // Gospodarz saloniku: chowamy Komputer i Lokalnie, zostaje sama karta Wi-Fi.
  const visibleModes = hostLocked
    ? modes.filter((mode) => mode === "salonik")
    : modes;
  const noSalonik = !hostLocked && !salonikActive;
  const effectiveWifi: WifiAvailability = hostLocked ? "available" : wifiState;
  const wifiDisabled = noSalonik || effectiveWifi !== "available";
  const wifiTitle = noSalonik
    ? t(WIFI_NO_SALONIK_MESSAGE)
    : wifiDisabled
      ? effectiveWifi === "unavailable"
        ? t(WIFI_UNAVAILABLE_MESSAGE)
        : t(WIFI_CHECKING_MESSAGE)
      : undefined;
  const statusNote = noSalonik
    ? WIFI_NO_SALONIK_MESSAGE
    : effectiveWifi === "checking"
      ? WIFI_CHECKING_MESSAGE
      : effectiveWifi === "unavailable"
        ? WIFI_UNAVAILABLE_MESSAGE
        : null;
  const displayNote = statusNote ? t(statusNote) : null;

  function isDisabled(mode: PlayMode): boolean {
    if (hostLocked) return mode !== "salonik";
    if (mode === "salonik") return wifiDisabled;
    return false;
  }

  const enabledModes = visibleModes.filter((mode) => !isDisabled(mode));
  const tabbableMode: PlayMode | undefined =
    !isDisabled(value) && visibleModes.includes(value)
      ? value
      : enabledModes[0];

  function handleKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    const current = event.currentTarget.dataset.mode as PlayMode | undefined;
    if (!current) return;
    const list = enabledModes;
    if (list.length === 0) return;
    const index = list.indexOf(current);
    let next: PlayMode | undefined;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      next = list[(index + 1) % list.length];
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      next = list[(index - 1 + list.length) % list.length];
    } else if (event.key === "Home") {
      next = list[0];
    } else if (event.key === "End") {
      next = list[list.length - 1];
    }
    if (!next) return;
    event.preventDefault();
    buttonsRef.current[next]?.focus();
    if (next !== value) onChange(next);
  }

  return (
    <div className="config-field game-mode-menu-field">
      <span className="config-label">{t("Z kim grasz?")}</span>
      <div
        className="game-mode-cards"
        role="radiogroup"
        aria-label={t("Tryb gry")}
        aria-describedby={displayNote ? noteId : undefined}
      >
        {visibleModes.map((mode) => {
          const selected = value === mode;
          const disabled = isDisabled(mode);
          const wifi = mode === "salonik";
          const description =
            mode === "komputer"
              ? (komputerDescription ?? t(MODE_COPY.komputer.description))
              : t(MODE_COPY[mode].description);
          const describedBy =
            wifi && disabled && displayNote ? noteId : undefined;
          return (
            <button
              key={mode}
              ref={(node) => {
                buttonsRef.current[mode] = node;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-disabled={disabled ? "true" : undefined}
              aria-describedby={describedBy}
              tabIndex={mode === tabbableMode ? 0 : -1}
              disabled={disabled}
              data-mode={mode}
              title={wifi ? wifiTitle : undefined}
              className={`game-mode-card${selected ? " is-active" : ""}${
                disabled ? " is-disabled" : ""
              }`}
              onClick={() => {
                if (!disabled && !selected) onChange(mode);
              }}
              onKeyDown={handleKeyDown}
            >
              <span className="game-mode-radio" aria-hidden="true">
                {selected && <span className="game-mode-radio-dot" />}
              </span>
              <span className="game-mode-copy">
                <span className="game-mode-name">
                  {wifi &&
                    (effectiveWifi === "unavailable" ? (
                      <WifiOff size={16} aria-hidden="true" />
                    ) : (
                      <Wifi size={16} aria-hidden="true" />
                    ))}
                  <strong>{t(MODE_COPY[mode].label)}</strong>
                </span>
                <span className="game-mode-desc">{description}</span>
              </span>
            </button>
          );
        })}
      </div>
      {displayNote && (
        <p
          className="config-note game-mode-note"
          id={noteId}
          aria-live="polite"
        >
          {displayNote}
        </p>
      )}
    </div>
  );
}
