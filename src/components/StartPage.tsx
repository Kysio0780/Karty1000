import { useEffect, useState, useRef } from "react";
import { ArrowRight, RotateCcw, Settings2, Wifi, X } from "lucide-react";
import { GAMES, getGame, type GameId } from "../games/registry";
import type { Difficulty } from "../game";
import type { Settings } from "../storage";
import { isValidRoomCode, normalizeRoomCode } from "../network/roomCode";
import { unreadLabel } from "./lobbyText";

/** Wejście z linku ?pokoj=KOD: otwórz krok 1 z wpisanym kodem. */
export interface WifiEntry {
  game: GameId;
  code: string;
}

export interface GameSeatConfig {
  name: string;
  mode: "human" | "ai";
  difficulty: Difficulty;
}

export interface GameConfig {
  playerCount: number;
  seats: GameSeatConfig[];
}

/** Strona startowa: wybór gry z listy. Brak przycisków Kontynuuj/Nowa gra.
 * Renderuje się przy pierwszym uruchomieniu i po opuszczeniu stołu.
 */
export default function StartPage({
  lastGameId,
  notice,
  roundInProgress,
  switchBlocked,
  playerName,
  difficulty,
  pendingGame,
  wifiEntry,
  onConfigureGame,
  onPickGame,
  onConnect,
  onOpenManual,
  onOpenAppearance,
  onStay,
  multi,
}: {
  playerName: string;
  lastGameId: GameId;
  canContinue: boolean;
  notice: string;
  roundInProgress: boolean;
  switchBlocked: boolean;
  difficulty: Difficulty;
  settings: Settings;
  pendingGame: GameId | null;
  wifiEntry?: WifiEntry | null;
  onSettings: (settings: Settings) => void;
  onConfigureGame: (id: GameId) => void;
  onPickGame: (id: GameId, config: GameConfig) => void;
  /** Krok 1: połączenie przed wyborem gry (host/join + imię + kod). */
  onConnect: (role: "host" | "join", name: string, code: string) => void;
  /** Ręczne kody SDP zostają jako fallback awaryjny. */
  onOpenManual?: (id: GameId) => void;
  /** Otwiera modal „Wygląd" (koło zębate w prawym górnym rogu). */
  onOpenAppearance: () => void;
  onStay: () => void;
  /** Okno multi (salonik) przy przycisku opcji. */
  multi?: { unread: number; connected: boolean; onOpen: () => void } | null;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [expandedGameId, setExpandedGameId] = useState<GameId | null>(null);
  const [configDraft, setConfigDraft] = useState<GameConfig | null>(null);
  const [wifiOpen, setWifiOpen] = useState(false);
  const [wifiRole, setWifiRole] = useState<"host" | "join">("host");
  const [wifiName, setWifiName] = useState(playerName);
  const [wifiCode, setWifiCode] = useState("");

  useEffect(() => {
    if (!roundInProgress) setConfirmed(false);
  }, [roundInProgress]);

  useEffect(() => {
    if (!wifiEntry) return;
    setWifiOpen(true);
    setWifiCode(wifiEntry.code);
    setWifiRole("join");
  }, [wifiEntry]);

  useEffect(() => {
    setWifiName(playerName);
  }, [playerName]);

  // Połączono: panel kroku 1 chowa się, zostaje okno multi (salonik).
  useEffect(() => {
    if (multi) setWifiOpen(false);
  }, [multi]);

  useEffect(() => {
    if (!pendingGame) return;
    setExpandedGameId(pendingGame);
    setConfigDraft(defaultConfig(pendingGame, playerName, difficulty));
  }, [pendingGame, playerName, difficulty]);

  useEffect(() => {
      if (!notice) return;
      const grid = document.getElementById("start-games");
      grid?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, [notice]);

    function defaultConfig(
        id: GameId,
        name: string,
        level: Difficulty,
      ): GameConfig {
        const seats: GameSeatConfig[] = [
          { name: name || "Gracz", mode: "human", difficulty: level },
          { name: "AI 2", mode: "ai", difficulty: level },
          { name: "AI 3", mode: "ai", difficulty: level },
        ];
        return { playerCount: id === "pan" ? 3 : 3, seats };
      }

      function openConfig(id: GameId) {
        onConfigureGame(id);
        setExpandedGameId(id);
        setConfigDraft(defaultConfig(id, playerName, difficulty));
      }

      function closeConfig() {
        setExpandedGameId(null);
        setConfigDraft(null);
      }

  function updateSeat(index: number, patch: Partial<GameSeatConfig>) {
    setConfigDraft((current) => {
      if (!current) return current;
      const seats = current.seats.map((seat, seatIndex) =>
        seatIndex === index ? { ...seat, ...patch } : seat,
      );
      return { ...current, seats };
    });
  }

  function setPlayerCount(count: number) {
    setConfigDraft((current) => {
      if (!current) return current;
      const seats = current.seats.slice(0, count);
      while (seats.length < count) {
        seats.push({
          name: `AI ${seats.length + 1}`,
          mode: "ai",
          difficulty: current.seats[0]?.difficulty ?? difficulty,
        });
      }
      return { ...current, playerCount: count, seats };
    });
  }

  const activeGame = expandedGameId ? getGame(expandedGameId) : null;
    const config = configDraft;

    useEffect(() => {
      if (!activeGame || !config) return;
      const onKey = (event: KeyboardEvent) => {
        if (event.key === "Escape") closeConfig();
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, [activeGame, config]);
  const canStart =
    !!config &&
    config.seats.length === config.playerCount &&
    config.seats.every(
      (seat) =>
        seat.name.trim().length > 0 &&
        (seat.mode === "human" || seat.difficulty),
    ) &&
    (activeGame?.id !== "tysiac" || config.playerCount === 3);

  const lastGameName = getGame(lastGameId).name;
  const confirmAbandon = roundInProgress && !confirmed;

  function openWifi() {
    setWifiOpen(true);
  }

  function closeWifi() {
    setWifiOpen(false);
  }

  const codeValid = isValidRoomCode(wifiCode);

  function connectWifi() {
    if (switchBlocked) return;
    if (wifiRole === "join" && !codeValid) return;
    const name = wifiName.trim().slice(0, 24) || (wifiRole === "host" ? "Gospodarz" : "Gość");
    onConnect(wifiRole, name, wifiRole === "join" ? normalizeRoomCode(wifiCode) : "");
  }

  return (
    <main className="start-page" aria-label="Strona startowa">
      {multi && (
        <button
          type="button"
          className="start-multi-button"
          aria-label={`Okno multi${
            multi.unread > 0 ? `, ${unreadLabel(multi.unread)}` : ""
          }`}
          onClick={multi.onOpen}
        >
          <Wifi size={19} strokeWidth={1.7} />
          <span className={`start-multi-dot ${multi.connected ? "is-on" : ""}`} />
          {multi.unread > 0 && (
            <span className="start-multi-badge">{multi.unread}</span>
          )}
        </button>
      )}
      <button
        type="button"
        className="start-settings-button"
        aria-label="Ustawienia wyglądu"
        title="Wygląd stołu i kart"
        onClick={onOpenAppearance}
      >
        <Settings2 size={20} />
      </button>
      <div className="start-inner">
        <header className="start-hero">
          <div className="start-brand" aria-hidden="true">
            <span className="brand-emblem">
              <span />
              <span />
              <span />
              <span />
            </span>
            karty<span className="brand-period">.</span>
          </div>
          <span className="start-eyebrow">DOBRZE ROZEGRANY CZAS</span>
          <h1>Wybierz grę</h1>
        </header>

        {confirmAbandon ? (
          <section className="start-confirm" role="alert">
            <h2>Trwa nierozstrzygnięte rozdanie.</h2>
            <p>
              Nowa partia porzuci bieżący stolik gry {lastGameName} i wyzeruje
              jego zapis. Statystyki zostaną zachowane.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={onStay}
              >
                Zostaję przy stole
              </button>
              <button
                type="button"
                className="button button-green"
                onClick={() => setConfirmed(true)}
              >
                Porzuć rozdanie <RotateCcw size={16} />
              </button>
            </div>
          </section>
        ) : (
          <>
            {notice && (
              <p className="start-notice" role="status">
                {notice}
              </p>
            )}

            <section className="start-games" id="start-games" aria-label="Lista gier">
              <h2>Nowa gra</h2>
              <div className="game-select-grid">
                {GAMES.map((entry) => {
                  const soon = entry.status === "wkrotce";
                  const active = entry.id === lastGameId;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      className={`game-tile ${active ? "is-active" : ""} ${soon ? "is-soon" : ""}`}
                      disabled={soon || switchBlocked}
                      aria-label={
                        soon
                          ? `${entry.name} — wkrótce`
                          : `Nowa partia: ${entry.name}`
                      }
                      onClick={() => openConfig(entry.id)}
                    >
                      <span className="game-tile-top">
                        <strong>{entry.name}</strong>
                        <span
                          className={`game-tile-status ${soon ? "is-soon" : "is-ready"}`}
                        >
                          {soon ? "wkrótce" : active ? "ostatnia gra" : "gotowa"}
                        </span>
                      </span>
                      <p>{entry.tagline}</p>
                    </button>
                  );
                })}
              </div>
                            {activeGame && config && (
                                                          <>
                                                            <div
                                                              className="config-backdrop"
                                                              onClick={closeConfig}
                                                              aria-hidden="true"
                                                            />
                                                            <section
                                                              className="game-config-panel"
                                                              role="group"
                                                              aria-label={`Konfiguracja ${activeGame.name}`}
                                                            >
                                <div className="config-head">
                                  <div>
                                    <span className="config-eyebrow">Konfiguracja</span>
                                    <h2>{activeGame.name}</h2>
                                  </div>
                                  <button
                                                                      type="button"
                                                                      className="icon-button"
                                                                      aria-label="Zamknij konfigurację"
                                                                      onClick={closeConfig}
                                                                    >
                                                                      <X size={18} />
                                                                    </button>
                                </div>

                                <div className="config-field">
                                  <span className="config-label">Liczba graczy</span>
                                  <div className="config-options">
                                    {(activeGame.id === "pan" ? [2, 3, 4] : [3]).map((count) => (
                                      <button
                                        key={count}
                                        type="button"
                                        className={`config-option ${config.playerCount === count ? "is-active" : ""}`}
                                        onClick={() => setPlayerCount(count)}
                                        disabled={activeGame.id === "tysiac" && count !== 3}
                                      >
                                        {count}
                                      </button>
                                    ))}
                                  </div>
                                  {activeGame.id === "tysiac" && (
                                    <p className="config-note">Tysiąc gra się na 3 osoby.</p>
                                  )}
                                </div>

                                <div className="config-seats">
                                  {config.seats.map((seat, index) => (
                                    <div className="config-seat" key={index}>
                                      <span className="config-seat-index">
                                        {String(index + 1).padStart(2, "0")}
                                      </span>
                                      <label className="config-seat-name">
                                        <span className="sr-only">Imię miejsca {index + 1}</span>
                                        <input
                                          type="text"
                                          value={seat.name}
                                          maxLength={24}
                                          disabled={index > 0}
                                          onChange={(event) =>
                                            updateSeat(index, { name: event.target.value })
                                          }
                                        />
                                      </label>
                                      <div
                                        className="config-seat-modes"
                                        role="group"
                                        aria-label={`Miejsce ${index + 1}: człowiek lub AI`}
                                      >
                                        <button
                                          type="button"
                                          className={`config-mode ${seat.mode === "human" ? "is-active" : ""}`}
                                          onClick={() => updateSeat(index, { mode: "human" })}
                                          disabled={index > 0}
                                        >
                                          Człowiek
                                        </button>
                                        <button
                                          type="button"
                                          className={`config-mode ${seat.mode === "ai" ? "is-active" : ""}`}
                                          onClick={() => updateSeat(index, { mode: "ai" })}
                                          disabled={index === 0}
                                        >
                                          AI
                                        </button>
                                      </div>
                                      {seat.mode === "ai" && (
                                        <select
                                          className="config-difficulty"
                                          value={seat.difficulty}
                                          onChange={(event) =>
                                            updateSeat(index, {
                                              difficulty: event.target.value as Difficulty,
                                            })
                                          }
                                          aria-label={`Poziom AI miejsca ${index + 1}`}
                                        >
                                          <option value="easy">Łatwy</option>
                                          <option value="medium">Średni</option>
                                          <option value="hard">Trudny</option>
                                          <option value="master">Mistrz</option>
                                        </select>
                                      )}
                                    </div>
                                  ))}
                                </div>

                                <p className="config-note">
                                  {activeGame.id === "tysiac"
                                    ? "Tysiąc: trzy miejsca, jedno Twoje i dwaj przeciwnicy AI. Przeciwnik człowiek wymaga zmiany silnika."
                                                                        : "Pan: jedno miejsce Twoje, pozostałe AI. Przeciwnik człowiek wymaga trybu wieloosobowego (Wi-Fi/hotseat)."}
                                </p>

                                <button
                                  type="button"
                                  className="button button-green config-start"
                                  disabled={!canStart}
                                  onClick={() => {
                                    if (config) onPickGame(activeGame.id, config);
                                  }}
                                >
                                  Rozpocznij grę
                                </button>
                              </section>
                                                            </>
                                                          )}
                                                          {switchBlocked && (
                <p className="settings-note" role="status">
                  Trwa sesja gry przez WiFi — wybór gry wróci po zakończeniu
                  połączenia.
                </p>
              )}
            </section>

            <section className="start-wifi" aria-label="Gra przez Wi-Fi">
              <h2>Gra przez Wi-Fi</h2>
              <button
                type="button"
                className="start-wifi-tile"
                disabled={switchBlocked}
                aria-expanded={wifiOpen}
                onClick={() => (wifiOpen ? closeWifi() : openWifi())}
              >
                <span className="start-wifi-icon" aria-hidden="true">
                  <Wifi size={20} strokeWidth={1.7} />
                </span>
                <span className="start-wifi-copy">
                  <strong>Z drugim graczem</strong>
                  <small>
                    Ta sama sieć albo internet — kodem pokoju
                  </small>
                </span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>

              {wifiOpen && (
                <div className="start-wifi-panel">
                  <div className="start-wifi-head">
                    <span className="config-label">Krok 1 · Połączenie</span>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Zamknij panel Wi-Fi"
                      onClick={closeWifi}
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <div
                    className="start-wifi-roles"
                    role="group"
                    aria-label="Rola w salonie"
                  >
                    <button
                      type="button"
                      className={`config-option ${wifiRole === "host" ? "is-active" : ""}`}
                      aria-pressed={wifiRole === "host"}
                      onClick={() => setWifiRole("host")}
                    >
                      Utwórz stół (gospodarz)
                    </button>
                    <button
                      type="button"
                      className={`config-option ${wifiRole === "join" ? "is-active" : ""}`}
                      aria-pressed={wifiRole === "join"}
                      onClick={() => setWifiRole("join")}
                    >
                      Dołącz kodem
                    </button>
                  </div>
                  <label className="config-seat-name start-wifi-field">
                    <span className="config-label">
                      {wifiRole === "host"
                        ? "Twoje imię (gospodarz)"
                        : "Twoje imię"}
                    </span>
                    <input
                      type="text"
                      maxLength={24}
                      value={wifiName}
                      onChange={(event) => setWifiName(event.target.value)}
                      placeholder={wifiRole === "host" ? "np. Jan" : "np. Anna"}
                    />
                  </label>
                  {wifiRole === "join" && (
                    <label className="config-seat-name start-wifi-field">
                      <span className="config-label">Kod pokoju</span>
                      <input
                        type="text"
                        maxLength={6}
                        value={wifiCode}
                        onChange={(event) =>
                          setWifiCode(normalizeRoomCode(event.target.value))
                        }
                        placeholder="np. K7QW3P"
                        autoCapitalize="characters"
                        spellCheck={false}
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    className="button button-green"
                    disabled={
                      switchBlocked ||
                      (wifiRole === "join" && !codeValid)
                    }
                    onClick={connectWifi}
                  >
                    {wifiRole === "host" ? "Utwórz salonik" : "Dołącz"}
                  </button>
                  <p className="config-note">
                    Po połączeniu grę i warianty wybiera gospodarz. Salonik z
                    czatem jest też dostępny w trakcie gry.
                  </p>
                  {onOpenManual && (
                    <div className="start-wifi-manual">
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
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}

/**
 * Wideo przejścia przed planszą gry.
 * Pełny ekran (100vw × 100dvh, cover), bez skipu; koniec po onEnded,
 * błędzie albo 3 s fallback. prefers-reduced-motion: natychmiast.
 */
export function TransitionVideo({ onDone }: { onDone: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const doneRef = useRef(false);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    videoRef.current?.pause();
    onDone();
  };

  useEffect(() => {
    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      finish();
      return;
    }
    const v = videoRef.current;
    if (!v) return;
    v.muted = true;
    v.preload = "auto";
    const onCanPlay = () => {
      v.play().catch(() => finish());
    };
    const onError = () => finish();
    v.addEventListener("canplay", onCanPlay, { once: true });
    v.addEventListener("error", onError, { once: true });
    timerRef.current = window.setTimeout(finish, 3000);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      v.removeEventListener("canplay", onCanPlay);
      v.removeEventListener("error", onError);
    };
  }, []);

  return (
    <div className="transition-video" role="presentation" aria-hidden="true">
      <video
        ref={videoRef}
        src={`${import.meta.env.BASE_URL}przejscie-karty-pion.mp4`}
        playsInline
        muted
        onEnded={finish}
        onError={finish}
      />
    </div>
  );
}