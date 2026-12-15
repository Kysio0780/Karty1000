import { useEffect, useRef, useState } from "react";
import { Copy, LogOut, Send, Settings2, Wifi, WifiOff, X } from "lucide-react";
import QRCode from "qrcode";
import type { AIDifficulty } from "../game";
import type {
  LobbyGameConfig,
  LobbyGameId,
  LobbySnapshot,
} from "../network/lobbySession";

const LEVELS: { value: AIDifficulty; label: string }[] = [
  { value: "easy", label: "Łatwy" },
  { value: "medium", label: "Średni" },
  { value: "hard", label: "Trudny" },
  { value: "master", label: "Mistrz" },
];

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
  return seat >= 0 ? `Miejsce ${seat + 1}` : "Lobby";
}

export default function MultiWindow({
  snapshot,
  open,
  inGame,
  onClose,
  onSendChat,
  onRename,
  onLeave,
  onSelectGame,
  onStartGame,
}: {
  snapshot: LobbySnapshot;
  open: boolean;
  /** W trakcie gry: na telefonie okno jest arkuszem nad stołem z tłem do zamknięcia. */
  inGame?: boolean;
  onClose: () => void;
  onSendChat: (text: string) => void;
  onRename: (name: string) => void;
  onLeave: () => void;
  onSelectGame: (config: LobbyGameConfig) => void;
  onStartGame: () => void;
}) {
  const [name, setName] = useState(snapshot.selfName);
  const [draft, setDraft] = useState("");
  const [level, setLevel] = useState<AIDifficulty>(
    snapshot.gameConfig?.aiLevel ?? "hard",
  );
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const chatRef = useRef<HTMLDivElement>(null);
  const guests = snapshot.players.filter((player) => player.role === "guest");
  // Tysiąc: host + 2 gości. Nadmiarowy gość (ostatnio przyjęty) wypada.
  const tooManyGuests = guests.length > 2;
  const excessGuest = tooManyGuests ? guests[guests.length - 1]?.name : null;

  useEffect(() => {
    setName(snapshot.selfName);
  }, [snapshot.selfName]);

  useEffect(() => {
    if (snapshot.gameConfig) setLevel(snapshot.gameConfig.aiLevel);
  }, [snapshot.gameConfig?.aiLevel]);

  useEffect(() => {
    if (!snapshot.isHost || !snapshot.code) {
      setQr(null);
      return;
    }
    QRCode.toDataURL(snapshot.code, { width: 140, margin: 2 })
      .then(setQr)
      .catch(() => setQr(null));
  }, [snapshot.isHost, snapshot.code]);

  useEffect(() => {
    const node = chatRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [snapshot.chat.length, open]);

  if (!open) return null;

  function commitName() {
    const next = name.trim().slice(0, 24);
    if (next && next !== snapshot.selfName) onRename(next);
  }

  function send() {
    const text = draft.trim();
    if (!text) return;
    onSendChat(text);
    setDraft("");
  }

  function selectGame(gameId: LobbyGameId) {
    const variant =
      gameId === "wojna"
        ? snapshot.gameConfig?.gameId === "wojna" &&
          snapshot.gameConfig.variant
          ? snapshot.gameConfig.variant
          : "standard"
        : undefined;
    onSelectGame({
      gameId,
      aiLevel: level,
      playerCount: gameId === "tysiac" ? 3 : 4,
      ...(variant ? { variant } : {}),
    });
  }

  return (
    <>
      {inGame && (
        <div
          className="multi-backdrop"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
    <section
      className={`multi-window ${inGame ? "is-in-game" : ""}`}
      aria-label="Okno multi"
    >
      <header className="multi-window-head">
        <span className="multi-window-title">
          {snapshot.status === "connected" || snapshot.status === "playing" ? (
            <Wifi size={17} />
          ) : (
            <WifiOff size={17} />
          )}
          Salonik
        </span>
        <span className={`multi-status is-${snapshot.status}`}>
          {statusLabel(snapshot.status)}
        </span>
        <button
          type="button"
          className="icon-button multi-close"
          aria-label="Zamknij okno multi"
          onClick={onClose}
        >
          <X size={17} />
        </button>
      </header>

      <div className="multi-window-body">
        <label className="multi-field multi-name-field">
          <span>Imię</span>
          <input
            type="text"
            maxLength={24}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={commitName}
            onKeyDown={(event) => {
              if (event.key === "Enter") commitName();
            }}
          />
        </label>

        {snapshot.isHost && snapshot.code && !snapshot.started ? (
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
        ) : null}

        {!snapshot.isHost && snapshot.error ? (
          <p className="multi-error">{snapshot.error}</p>
        ) : null}

        <div className="multi-players">
          <span className="multi-section-label">
            Gracze ({snapshot.players.length}/4)
          </span>
          <ul>
            {snapshot.players.map((player) => (
              <li key={player.id}>
                <strong>{player.name}</strong>
                <small>
                  {player.role === "host"
                    ? "Gospodarz"
                    : player.id === snapshot.selfId
                      ? "Gość (Ty)"
                      : "Gość"}
                  {" · "}
                  {seatLabel(player.seat)}
                </small>
              </li>
            ))}
          </ul>
        </div>

        {snapshot.isHost && !snapshot.started ? (
          <div className="multi-game">
            <span className="multi-section-label">
              Krok 3 · gra i warianty (wybiera gospodarz)
            </span>
            <div className="multi-game-buttons">
              <button
                type="button"
                className={`multi-game-btn ${
                  snapshot.gameConfig?.gameId === "pan" ? "is-active" : ""
                }`}
                onClick={() => selectGame("pan")}
              >
                Pan
              </button>
              <button
                type="button"
                className={`multi-game-btn ${
                  snapshot.gameConfig?.gameId === "kierki" ? "is-active" : ""
                }`}
                onClick={() => selectGame("kierki")}
              >
                Kierki
              </button>
              <button
                type="button"
                className={`multi-game-btn ${
                  snapshot.gameConfig?.gameId === "wojna" ? "is-active" : ""
                }`}
                onClick={() => selectGame("wojna")}
              >
                Wojna
              </button>
              <button
                type="button"
                className={`multi-game-btn ${
                  snapshot.gameConfig?.gameId === "tysiac" ? "is-active" : ""
                }`}
                onClick={() => selectGame("tysiac")}
                title={
                  tooManyGuests
                    ? `Tysiąc: host + maks. 2 gości — ${excessGuest ?? "ostatni gość"} opuści salonik.`
                    : undefined
                }
              >
                Tysiąc
              </button>
            </div>
            {tooManyGuests && (
              <p className="multi-note">
                Tysiąc: host + maks. 2 gości. Po wybraniu Tysiąca
                {" "}
                <strong>{excessGuest ?? "ostatni gość"}</strong> opuści salonik
                z komunikatem o braku miejsca (Pan zostaje host + 3 gości).
              </p>
            )}
            {snapshot.gameConfig?.gameId === "wojna" ? (
              <p className="multi-note">
                Wojna: wersję talii wybierasz w panelu nowej gry. AI gra
                automatycznie, bez wyboru poziomu.
              </p>
            ) : (
              <label className="multi-field">
                <span>Poziom AI</span>
                <select
                  value={level}
                  onChange={(event) => {
                    const next = event.target.value as AIDifficulty;
                    setLevel(next);
                    if (snapshot.gameConfig) {
                      onSelectGame({ ...snapshot.gameConfig, aiLevel: next });
                    }
                  }}
                >
                  {LEVELS.map((entry) => (
                    <option key={entry.value} value={entry.value}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {snapshot.error && <p className="multi-error">{snapshot.error}</p>}
            <button
              type="button"
              className="button button-green multi-start"
              disabled={!snapshot.gameConfig || snapshot.error.length > 0}
              onClick={onStartGame}
            >
              <Settings2 size={15} />
              Rozpocznij grę
            </button>
          </div>
        ) : (
          !snapshot.started && (
            <p className="multi-note">
              {snapshot.isHost
                ? "Wybierz grę w panelu gospodarza."
                : "Gospodarz wybiera grę i warianty."}
            </p>
          )
        )}

        <div className="multi-chat">
          <span className="multi-section-label">Czat</span>
          <div className="multi-chat-log" ref={chatRef} role="log">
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
      </div>

      <footer className="multi-window-foot">
        {/* Formularz czatu w stopce: na małych ekranach pole jest widoczne
            bez przewijania całego okna. */}
        <form
          className="multi-chat-form"
          onSubmit={(event) => {
            event.preventDefault();
            send();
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
        <button type="button" className="button button-outline" onClick={onLeave}>
          <LogOut size={15} />
          Opuść salonik
        </button>
      </footer>
    </section>
    </>
  );
}
