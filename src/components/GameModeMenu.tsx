/**
 * SPEC 26: wspólny minimalistyczny pasek trybów gry (Komputer / Wi-Fi /
 * Lokalnie) dla Connect, Memory i Kółka i Krzyżyka. Prezentacja + stany
 * przycisku Wi-Fi; logikę dostępności dostarcza `useWifiAvailable`.
 */
import { useId, type ReactNode } from "react";
import { Wifi, WifiOff } from "lucide-react";
import type { PlayMode } from "./StartPage";
import {
  WIFI_CHECKING_MESSAGE,
  WIFI_UNAVAILABLE_MESSAGE,
  type WifiAvailability,
} from "../network/useWifiAvailable";

export interface GameModeMenuProps {
  value: PlayMode;
  onChange: (mode: PlayMode) => void;
  wifiState: WifiAvailability;
  /** Gospodarz saloniku: Wi-Fi aktywne i wybrane, pozostałe tryby zablokowane. */
  hostLocked: boolean;
  note: ReactNode;
}

export default function GameModeMenu({
  value,
  onChange,
  wifiState,
  hostLocked,
  note,
}: GameModeMenuProps) {
  const noteId = useId();
  const effectiveWifi: WifiAvailability = hostLocked ? "available" : wifiState;
  const wifiDisabled = effectiveWifi !== "available";
  const wifiTitle = wifiDisabled
    ? effectiveWifi === "unavailable"
      ? WIFI_UNAVAILABLE_MESSAGE
      : WIFI_CHECKING_MESSAGE
    : undefined;
  const statusNote =
    effectiveWifi === "checking"
      ? WIFI_CHECKING_MESSAGE
      : effectiveWifi === "unavailable"
        ? WIFI_UNAVAILABLE_MESSAGE
        : null;

  return (
    <div className="config-field game-mode-menu-field">
      <span className="config-label">Tryb gry</span>
      <div
        className="game-mode-menu"
        role="group"
        aria-label="Tryb gry"
        aria-describedby={noteId}
      >
        <button
          type="button"
          className={`game-mode-segment ${value === "komputer" ? "is-active" : ""}`}
          aria-pressed={value === "komputer"}
          disabled={hostLocked}
          onClick={() => onChange("komputer")}
        >
          Komputer
        </button>
        <button
          type="button"
          className={`game-mode-segment ${value === "salonik" ? "is-active" : ""}`}
          aria-pressed={value === "salonik"}
          disabled={wifiDisabled}
          aria-disabled={wifiDisabled ? "true" : undefined}
          title={wifiTitle}
          onClick={() => {
            if (!wifiDisabled) onChange("salonik");
          }}
        >
          {effectiveWifi === "unavailable" ? (
            <WifiOff size={16} aria-hidden="true" />
          ) : (
            <Wifi size={16} aria-hidden="true" />
          )}
          <span>Wi-Fi</span>
        </button>
        <button
          type="button"
          className={`game-mode-segment ${value === "hotseat" ? "is-active" : ""}`}
          aria-pressed={value === "hotseat"}
          disabled={hostLocked}
          onClick={() => onChange("hotseat")}
        >
          Lokalnie
        </button>
      </div>
      <p
        className="config-note game-mode-note"
        id={noteId}
        aria-live="polite"
      >
        {statusNote ?? note}
      </p>
    </div>
  );
}
