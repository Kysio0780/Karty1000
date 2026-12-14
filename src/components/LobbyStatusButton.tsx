import { WifiOff } from "lucide-react";
import type { LobbySnapshot } from "../network/lobbySession";
import { connectedLabel, unreadLabel } from "./lobbyText";

/** Liczba osób połączonych z salonikiem: host + goście z connected === true. */
export function connectedCount(snapshot: LobbySnapshot | null): number {
  if (!snapshot) return 0;
  return snapshot.players.filter((player) => player.connected).length;
}

/**
 * SPEC 15: przycisk statusu saloniku (ekran startowy i górna belka gry).
 * Czerwony (ikona przerwy) bez połączonych osób, zielone kropki = liczba
 * połączonych osób. Kliknięcie otwiera okno multi tylko, gdy salonik istnieje.
 */
export default function LobbyStatusButton({
  snapshot,
  unread,
  onClick,
  className,
}: {
  snapshot: LobbySnapshot | null;
  unread: number;
  onClick: () => void;
  className: string;
}) {
  const connected = connectedCount(snapshot);
  const offline = connected === 0;
  const statusText = offline
    ? "Status saloniku: nie połączony"
    : `Status saloniku, ${connectedLabel(connected)}`;
  const unreadText = unread > 0 ? `, ${unreadLabel(unread)}` : "";
  return (
    <button
      type="button"
      className={`${className} ${offline ? "is-offline" : "is-online"}`}
      aria-label={`${statusText}${unreadText}`}
      title={statusText}
      aria-disabled={!snapshot ? true : undefined}
      onClick={() => {
        if (snapshot) onClick();
      }}
    >
      {offline ? (
        <WifiOff size={19} strokeWidth={1.8} aria-hidden="true" />
      ) : (
        <span className="lobby-status-dots" aria-hidden="true">
          {Array.from({ length: connected }, (_, index) => (
            <span key={index} className="lobby-status-dot" />
          ))}
        </span>
      )}
      {unread > 0 && <span className="multi-topbar-count">{unread}</span>}
    </button>
  );
}
