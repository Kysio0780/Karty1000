import { useEffect, useRef, useState } from "react";
import { Copy, LogOut, Send } from "lucide-react";
import QRCode from "qrcode";
import type { GameId } from "../games/registry";
import { isValidRoomCode, normalizeRoomCode } from "../network/roomCode";
import type {
  LobbyPlayer,
  LobbySnapshot,
} from "../network/lobbySession";
import type { WifiEntry } from "./StartPage";

export interface OnlineJoinRequest {
  id: string;
  name: string;
}

function statusLabel(status: LobbySnapshot["status"]): string {
  switch (status) {
    case "connecting":
      return "Łączenie…";
    case "connected":
      return "Połączono";
    case "playing":
      return "Gra w toku";
    default:
      return "Rozłączono";
  }
}

function seatLabel(seat: number): string {
  return seat >= 0 ? `Miejsce ${seat + 1}` : "W saloniku";
}

function playerStatus(
  player: LobbyPlayer,
  snapshot: LobbySnapshot,
): string {
  if (!player.connected) {
    return snapshot.status === "disconnected" ? "Rozłączono" : "Łączenie…";
  }
  if (snapshot.status === "playing") {
    return player.seat >= 0 ? "Gra w toku" : "Obserwator";
  }
  if (snapshot.match) {
    return player.seat >= 0 ? "Poczekalnia meczu" : "W saloniku";
  }
  return "Połączony";
}

/**
 * SPEC 15: panel „Online" na stronie startowej (pod przyciskiem statusu).
 * Bez saloniku: tworzenie / dołączanie kodem + ręczne kody SDP.
 * Z salonikiem: kod + QR, prośby o wejście, lista graczy ze statusami,
 * wspólny czat (ta sama historia co okno multi) i wyjście z saloniku.
 */
export default function OnlinePanel({
  snapshot,
  playerName,
  wifiEntry,
  pendingJoins,
  onConnect,
  onOpenManual,
  onResolveJoin,
  onSendChat,
  onLeave,
}: {
  snapshot: LobbySnapshot | null;
  playerName: string;
  wifiEntry?: WifiEntry | null;
  pendingJoins: OnlineJoinRequest[];
  onConnect: (role: "host" | "join", name: string, code: string) => void;
  onOpenManual?: (id: GameId) => void;
  onResolveJoin: (guestId: string, admit: boolean) => void;
  onSendChat: (text: string) => void;
  onLeave: () => void;
}) {
  const [role, setRole] = useState<"host" | "join">("host");
  const [name, setName] = useState(playerName);
  const [code, setCode] = useState("");
  const [draft, setDraft] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const chatRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setName(playerName);
  }, [playerName]);

  // Link ?pokoj=KOD: wypełnia formularz dołączania (gra z linku ignorowana).
  useEffect(() => {
    if (!wifiEntry) return;
    setRole("join");
    setCode(wifiEntry.code);
  }, [wifiEntry]);

  const qrHost = !!snapshot?.isHost;
  const qrCode = snapshot?.code ?? "";
  const qrStarted = !!snapshot?.started;
  useEffect(() => {
    if (!qrHost || !qrCode || qrStarted) {
      setQr(null);
      return;
    }
    QRCode.toDataURL(qrCode, { width: 140, margin: 2 })
      .then(setQr)
      .catch(() => setQr(null));
  }, [qrHost, qrCode, qrStarted]);

  const chatLength = snapshot?.chat.length ?? 0;
  useEffect(() => {
    const node = chatRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [chatLength]);

  if (!snapshot) {
    const codeValid = isValidRoomCode(code);
    function connect() {
      if (role === "join" && !codeValid) return;
      const clean =
        name.trim().slice(0, 24) || (role === "host" ? "Gospodarz" : "Gość");
      onConnect(role, clean, role === "join" ? normalizeRoomCode(code) : "");
    }
    return (
      <section className="start-online" aria-label="Online">
        <div className="start-online-head">
          <h2>Online</h2>
        </div>
        <div
          className="start-online-roles"
          role="group"
          aria-label="Rola w salonie"
        >
          <button
            type="button"
            className={`config-option ${role === "host" ? "is-active" : ""}`}
            aria-pressed={role === "host"}
            onClick={() => setRole("host")}
          >
            Utwórz stół (gospodarz)
          </button>
          <button
            type="button"
            className={`config-option ${role === "join" ? "is-active" : ""}`}
            aria-pressed={role === "join"}
            onClick={() => setRole("join")}
          >
            Dołącz kodem
          </button>
        </div>
        <label className="multi-field start-online-field">
          <span>
            {role === "host" ? "Twoje imię (gospodarz)" : "Twoje imię"}
          </span>
          <input
            type="text"
            maxLength={24}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={role === "host" ? "np. Jan" : "np. Anna"}
          />
        </label>
        {role === "join" && (
          <label className="multi-field start-online-field">
            <span>Kod pokoju</span>
            <input
              type="text"
              maxLength={6}
              value={code}
              onChange={(event) =>
                setCode(normalizeRoomCode(event.target.value))
              }
              placeholder="np. K7QW3P"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </label>
        )}
        <button
          type="button"
          className="button button-green start-online-connect"
          disabled={role === "join" && !codeValid}
          onClick={connect}
        >
          {role === "host" ? "Utwórz salonik" : "Dołącz"}
        </button>
        <p className="multi-note">
          Po połączeniu grę i warianty wybiera gospodarz. Salonik z czatem jest
          też dostępny w trakcie gry.
        </p>
        {onOpenManual && (
          <div className="start-online-manual">
            <span>Ręczne kody SDP (awaryjnie):</span>
            <button
              type="button"
              className="text-link"
              onClick={() => onOpenManual("tysiac")}
            >
              Tysiąc
            </button>
            <button
              type="button"
              className="text-link"
              onClick={() => onOpenManual("pan")}
            >
              Pan
            </button>
          </div>
        )}
      </section>
    );
  }

  const isHost = snapshot.isHost;
  const players = snapshot.players;
  return (
    <section className="start-online is-lobby" aria-label="Online">
      <div className="start-online-head">
        <h2>Online</h2>
        <span className={`multi-status is-${snapshot.status}`}>
          {statusLabel(snapshot.status)}
        </span>
      </div>

      {isHost && snapshot.code && !snapshot.started && (
        <div className="multi-code">
          <div>
            <span className="multi-code-label">Kod pokoju</span>
            <strong>{snapshot.code}</strong>
          </div>
          {qr && <img src={qr} alt="QR z kodem pokoju" />}
          <button
            type="button"
            className="multi-copy"
            onClick={() => {
              navigator.clipboard?.writeText(snapshot.code).catch(() => {});
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            }}
          >
            <Copy size={14} />
            {copied ? "Skopiowano" : "Kopiuj"}
          </button>
        </div>
      )}

      {snapshot.error && <p className="multi-error">{snapshot.error}</p>}

      {isHost && !snapshot.started && pendingJoins.length > 0 && (
        <div className="start-online-requests">
          <span className="multi-section-label">Prośby o wejście</span>
          {pendingJoins.map((request) => (
            <div key={request.id} className="start-online-request">
              <strong>{request.name}</strong>
              <div className="start-online-request-actions">
                <button
                  type="button"
                  className="button button-green"
                  onClick={() => onResolveJoin(request.id, true)}
                >
                  Wpuść
                </button>
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => onResolveJoin(request.id, false)}
                >
                  Odrzuć
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="multi-players">
        <span className="multi-section-label">
          Gracze ({players.length}/4)
        </span>
        {players.length === 0 ? (
          <p className="multi-note">Łączenie z gospodarzem…</p>
        ) : (
          <ul>
            {players.map((player) => (
              <li key={player.id}>
                <strong>{player.name}</strong>
                <small>
                  {player.role === "host"
                    ? "Gospodarz"
                    : player.id === snapshot.selfId
                      ? "Gość (Ty)"
                      : "Gość"}
                  {" · "}
                  {playerStatus(player, snapshot)}
                  {" · "}
                  {seatLabel(player.seat)}
                </small>
              </li>
            ))}
          </ul>
        )}
      </div>

      {snapshot.match ? (
        <p className="multi-note" role="status">
          Trwa odliczanie startu (30 s). Przypisani gracze potwierdzają
          „Gotowy” na stronie startowej; niegotowych zastąpi AI.
        </p>
      ) : snapshot.spectating ? (
        <p className="multi-note" role="status">
          Gra w toku — jesteś w saloniku jako obserwator. Po zakończeniu partii
          wracacie razem do saloniku.
        </p>
      ) : !isHost && !snapshot.started ? (
        <p className="multi-note">Gospodarz wybiera grę i warianty.</p>
      ) : null}

      <div className="multi-chat">
        <span className="multi-section-label">Czat</span>
        <div
          className="multi-chat-log"
          ref={chatRef}
          role="log"
          aria-label="Czat saloniku"
        >
          {snapshot.chat.length === 0 && (
            <p className="multi-chat-empty">Brak wiadomości.</p>
          )}
          {snapshot.chat.map((entry) => (
            <p
              key={entry.id}
              className={
                entry.kind === "system" ? "multi-chat-system" : "multi-chat-line"
              }
            >
              {entry.kind === "chat" && (
                <strong>{entry.from ?? "Gracz"}: </strong>
              )}
              {entry.text}
            </p>
          ))}
        </div>
      </div>

      <form
        className="multi-chat-form"
        onSubmit={(event) => {
          event.preventDefault();
          const text = draft.trim();
          if (!text) return;
          onSendChat(text);
          setDraft("");
        }}
      >
        <input
          type="text"
          maxLength={300}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Napisz wiadomość…"
          aria-label="Wiadomość czatu"
        />
        <button type="submit" className="button button-green" aria-label="Wyślij">
          <Send size={15} />
        </button>
      </form>

      <button
        type="button"
        className="button button-outline start-online-leave"
        onClick={onLeave}
      >
        <LogOut size={15} />
        Opuść salonik
      </button>
    </section>
  );
}
