import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Hourglass,
  LogOut,
  Send,
  Settings2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import type { AIDifficulty } from "../game";
import {
  lobbyGameLabel,
  lobbyPlayerCountFor,
  type LobbyGameConfig,
  type LobbyGameId,
  type LobbySnapshot,
} from "../network/lobbySession";
import { normalizeKapitanRounds } from "../kapitan/kapitan";
import { t } from "../i18n";


const LEVELS: { value: AIDifficulty; label: string }[] = [
  { value: "easy", label: t("Łatwy") },
  { value: "medium", label: t("Średni") },
  { value: "hard", label: t("Trudny") },
  { value: "master", label: t("Mistrz") },
];

const GAME_BUTTONS: LobbyGameId[] = [
  "memory",
  "pan",
  "kierki",
  "tysiac",
  "connect",
  "statki",
  "warcaby",
  "wilki",
  "kropki",
  "kapitan",
];

function statusLabel(status: LobbySnapshot["status"]): string {
  switch (status) {
    case "connecting":
      return t("Łączenie…");
    case "connected":
      return t("Połączono");
    case "playing":
      return t("Gra w toku");
    default:
      return t("Rozłączono");
  }
}

function seatLabel(seat: number): string {
  return seat >= 0 ? t("Miejsce {number}", { number: seat + 1 }) : t("W saloniku");
}

/** Dostępne liczby miejsc dla gry w saloniku (stałe gry + zakres Pana/Memory). */
function countOptions(gameId: LobbyGameId): number[] {
  switch (gameId) {
    case "pan":
      return [2, 3, 4];
    case "memory":
      return [1, 2, 3, 4];
    case "kapitan":
      return [2, 3, 4];
    case "tysiac":
      return [3];
    case "kierki":
      return [4];
    default:
      return [2];
  }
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
  onReady,
  onCancelCountdown,
  onSetLineup,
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
  onReady: () => void;
  onCancelCountdown: () => void;
  onSetLineup: (guestIds: string[]) => void;
}) {
  const [name, setName] = useState(snapshot.selfName);
  const [draft, setDraft] = useState("");
  const [level, setLevel] = useState<AIDifficulty>(
    snapshot.gameConfig?.aiLevel ?? "hard",
  );
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const chatRef = useRef<HTMLDivElement>(null);
  const guests = snapshot.players.filter((player) => player.role === "guest");
  const match = snapshot.match;
  const gameConfig = snapshot.gameConfig;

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

  // Tykające odliczanie w poczekalni meczu (deadline liczony lokalnie).
  useEffect(() => {
    if (!match) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [!!match, match?.deadline]);

  if (!open) return null;

  const secondsLeft = match
    ? Math.min(
        Math.ceil(match.totalMs / 1000),
        Math.max(0, Math.ceil((match.deadline - now) / 1000)),
      )
    : 0;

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
    onSelectGame({
      gameId,
      aiLevel: level,
      playerCount: lobbyPlayerCountFor(gameId, gameConfig?.playerCount),
      fleetVariant:
        gameId === "statki" ? gameConfig?.fleetVariant ?? "classic" : undefined,
      rounds:
        gameId === "kapitan" ? normalizeKapitanRounds(gameConfig?.rounds) : undefined,
    });
  }

  const selectedGuests = guests
    .filter((guest) => guest.seat >= 1)
    .sort((a, b) => a.seat - b.seat);
  const maxGuests = gameConfig
    ? Math.max(0, gameConfig.playerCount - 1)
    : 0;

  function toggleGuest(guestId: string) {
    const ids = selectedGuests.map((guest) => guest.id);
    if (ids.includes(guestId)) {
      onSetLineup(ids.filter((id) => id !== guestId));
    } else if (ids.length < maxGuests) {
      onSetLineup([...ids, guestId]);
    }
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
        aria-label={t("Okno multi")}
      >
        <header className="multi-window-head">
          <span className="multi-window-title">
            {snapshot.status === "connected" || snapshot.status === "playing" ? (
              <Wifi size={17} />
            ) : (
              <WifiOff size={17} />
            )}
             {t("Salonik")} </span>
          <span className={`multi-status is-${snapshot.status}`}>
            {statusLabel(snapshot.status)}
          </span>
          <button
            type="button"
            className="icon-button multi-close"
            aria-label={t("Zamknij okno multi")}
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </header>

        <div className="multi-window-body">
          <label className="multi-field multi-name-field">
            <span>{t("Imię")}</span>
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

          {snapshot.isHost && snapshot.code && !snapshot.started && !match ? (
            <div className="multi-code">
              <div>
                <span className="multi-code-label">{t("Kod pokoju")}</span>
                <strong>{snapshot.code}</strong>
              </div>
              {qr && <img src={qr} alt={t("QR z kodem pokoju")} />}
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
                {copied ? t("Skopiowano") : t("Kopiuj")}
              </button>
            </div>
          ) : null}

          {!snapshot.isHost && snapshot.error ? (
            <p className="multi-error">{snapshot.error}</p>
          ) : null}

          <div className="multi-players">
            <span className="multi-section-label">
               {t("Gracze (")}{snapshot.players.length}/4)
            </span>
            <ul>
              {snapshot.players.map((player) => (
                <li key={player.id}>
                  <strong>{player.name}</strong>
                  <small>
                    {player.role === "host"
                      ? t("Gospodarz")
                      : player.id === snapshot.selfId
                        ? t("Gość (Ty)")
                        : t("Gość")}
                    {" · "}
                    {seatLabel(player.seat)}
                  </small>
                </li>
              ))}
            </ul>
          </div>

          {match ? (
            <div className="multi-game multi-match" aria-live="polite">
              <span className="multi-section-label">
                 {t("Poczekalnia meczu ·")} {lobbyGameLabel(match.gameId)}
              </span>
              <p className="lobby-countdown-time">
                <Hourglass size={16} aria-hidden="true" />
                {secondsLeft > 0
                  ? t("Start za {seconds} s", { seconds: secondsLeft })
                  : t("Czekamy na start gry…")}
              </p>
              <ul className="lobby-countdown-seats">
                {match.seats.map((seat) => (
                  <li
                    key={seat.seat}
                    className={seat.ready ? "is-ready" : "is-waiting"}
                  >
                    <span>
                       {t("Miejsce")} {seat.seat + 1}: <strong>{seat.name}</strong>
                      {seat.seat === 0 ? t(" (gospodarz)") : t(" (gość)")}
                    </span>
                    <small>
                      {seat.ready ? (
                        <>
                          <Check size={13} aria-hidden="true" />  {t("Gotowy")} </>
                      ) : (
                        t("Czeka na „Gotowy”…")
                      )}
                    </small>
                  </li>
                ))}
              </ul>
              {match.selfInMatch ? (
                <button
                  type="button"
                  className="button button-green lobby-ready-btn"
                  disabled={match.selfReady}
                  onClick={onReady}
                >
                  <Check size={16} aria-hidden="true" />
                  {match.selfReady ? t("Gotowy ✓") : t("Gotowy")}
                </button>
              ) : (
                <p className="multi-note">
                   {t("Nie bierzesz udziału w tej partii — czekasz w saloniku jako obserwator. Po zakończeniu gry wszyscy wracają do saloniku.")} </p>
              )}
              {snapshot.isHost ? (
                <button
                  type="button"
                  className="button button-outline"
                  onClick={onCancelCountdown}
                >
                   {t("Wróć do wyboru gry")} </button>
              ) : null}
            </div>
          ) : snapshot.isHost && !snapshot.started ? (
            <div className="multi-game">
              <span className="multi-section-label">
                 {t("Krok 3 · gra i warianty (wybiera gospodarz)")} </span>
              <div className="multi-game-buttons">
                {GAME_BUTTONS.map((gameId) => (
                  <button
                    key={gameId}
                    type="button"
                    className={`multi-game-btn ${
                      gameConfig?.gameId === gameId ? "is-active" : ""
                    }`}
                    onClick={() => selectGame(gameId)}
                  >
                    {lobbyGameLabel(gameId)}
                  </button>
                ))}
              </div>
              {gameConfig && countOptions(gameConfig.gameId).length > 1 ? (
                <label className="multi-field">
                  <span>{t("Liczba miejsc w grze")}</span>
                  <select
                    value={gameConfig.playerCount}
                    onChange={(event) =>
                      onSelectGame({
                        ...gameConfig,
                        playerCount: lobbyPlayerCountFor(
                          gameConfig.gameId,
                          Number(event.target.value),
                        ),
                      })
                    }
                  >
                    {countOptions(gameConfig.gameId).map((count) => (
                      <option key={count} value={count}>
                        {count} {count === 1 ? t("miejsce") : t("miejsca")}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {gameConfig?.gameId === "kapitan" ? (
                <label className="multi-field">
                  <span>{t("Liczba rund")}</span>
                  <select
                    value={normalizeKapitanRounds(gameConfig.rounds)}
                    onChange={(event) =>
                      onSelectGame({
                        ...gameConfig,
                        rounds: normalizeKapitanRounds(
                          Number(event.target.value),
                        ),
                      })
                    }
                  >
                    {Array.from({ length: 10 }, (_, index) => index + 1).map(
                      (rounds) => (
                        <option key={rounds} value={rounds}>
                          {rounds}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              ) : null}
              <label className="multi-field">
                <span>{t("Poziom AI")}</span>
                <select
                  value={level}
                  onChange={(event) => {
                    const next = event.target.value as AIDifficulty;
                    setLevel(next);
                    if (gameConfig) {
                      onSelectGame({ ...gameConfig, aiLevel: next });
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
              {gameConfig && guests.length > 0 ? (
                <div className="multi-lineup" role="group" aria-label={t("Wybierz skład gry")}>
                  <span className="multi-section-label">
                     {t("Wybierz skład gry (")}{selectedGuests.length}/{maxGuests}{" "}
                    {maxGuests === 1 ? t("miejsce dla gościa") : t("miejsc dla gości")})
                  </span>
                  <ul>
                    {guests.map((guest) => {
                      const checked = guest.seat >= 1;
                      const full = !checked && selectedGuests.length >= maxGuests;
                      return (
                        <li key={guest.id}>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={checked}
                            className={`multi-lineup-row ${checked ? "is-checked" : ""}`}
                            disabled={full || !guest.connected}
                            onClick={() => toggleGuest(guest.id)}
                          >
                            <span className="multi-lineup-check" aria-hidden="true">
                              {checked ? <Check size={14} /> : null}
                            </span>
                            <strong>{guest.name}</strong>
                            <small>
                              {checked
                                ? t("Miejsce {number}", {
                                    number: guest.seat + 1,
                                  })
                                : t("W saloniku (obserwator)")}
                            </small>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="multi-note">
                     {t("Wybrani goście zasiądą na miejscach 2–")}{Math.max(1, maxGuests + 1)}{t(". Niewybrani zostają w saloniku jako obserwatorzy i zagrają w kolejnej rundzie. Brakujące miejsca zajmuje AI.")} </p>
                </div>
              ) : null}
              {snapshot.error && <p className="multi-error">{snapshot.error}</p>}
              <button
                type="button"
                className="button button-green multi-start"
                disabled={!gameConfig || snapshot.error.length > 0}
                onClick={onStartGame}
              >
                <Settings2 size={15} />
                 {t("Rozpocznij grę")} </button>
            </div>
          ) : snapshot.started && snapshot.spectating ? (
            <p className="multi-note">
               {t("Gra w toku. Jesteś w saloniku jako obserwator — w kolejnej rundzie host może znów wybrać Cię do składu.")} </p>
          ) : !snapshot.started ? (
            <p className="multi-note">
              {snapshot.isHost
                ? t("Wybierz grę w panelu gospodarza.")
                : t("Gospodarz wybiera grę i warianty.")}
            </p>
          ) : null}

          <div className="multi-chat">
            <span className="multi-section-label">{t("Czat")}</span>
            <div className="multi-chat-log" ref={chatRef} role="log">
              {snapshot.chat.length === 0 && (
                <p className="multi-chat-empty">{t("Brak wiadomości.")}</p>
              )}
              {snapshot.chat.map((entry) => (
                <p
                  key={entry.id}
                  className={
                    entry.kind === "system" ? "multi-chat-system" : "multi-chat-line"
                  }
                >
                  {entry.kind === "chat" && (
                    <strong>{entry.from ?? t("Gracz")}: </strong>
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
              placeholder={t("Napisz wiadomość…")}
              aria-label={t("Wiadomość czatu")}
            />
            <button type="submit" className="button button-green" aria-label={t("Wyślij")}>
              <Send size={15} />
            </button>
          </form>
          <button type="button" className="button button-outline" onClick={onLeave}>
            <LogOut size={15} />
             {t("Opuść salonik")} </button>
        </footer>
      </section>
    </>
  );
}
