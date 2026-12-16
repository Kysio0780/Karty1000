import { useEffect, useState, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ChevronDown, RotateCcw, Settings2, X } from "lucide-react";
import {
  GAMES,
  GAME_CATEGORIES,
  getGame,
  isGameCategory,
  type GameCategory,
  type GameId,
} from "../games/registry";
import type { Difficulty } from "../game";
import type { Settings } from "../storage";
import type { StatkiFleetVariant } from "../statki/statki";
import { STATKI_FLEET_VARIANTS } from "../statki/statki";
import type { LobbySnapshot } from "../network/lobbySession";
import LobbyStatusButton from "./LobbyStatusButton";
import OnlinePanel, { type OnlineJoinRequest } from "./OnlinePanel";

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
  /** Statki: wariant floty wybrany w konfiguracji (domyślnie klasyczna). */
  fleetVariant?: StatkiFleetVariant;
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
  settings,
  pendingGame,
  wifiEntry,
  onConfigureGame,
  onPickGame,
  onSettings,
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
  /** SPEC 15: status saloniku + panel Online (ten sam snapshot co okno multi). */
  multi?: {
    snapshot: LobbySnapshot | null;
    unread: number;
    pendingJoins: OnlineJoinRequest[];
    onOpen: () => void;
    onSeen?: () => void;
    onLeave: () => void;
    onSendChat: (text: string) => void;
    onResolveJoin: (guestId: string, admit: boolean) => void;
  } | null;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [expandedGameId, setExpandedGameId] = useState<GameId | null>(null);
  const [configDraft, setConfigDraft] = useState<GameConfig | null>(null);
  // SPEC 15 (poprawka): panel Online ukryty po załadowaniu; przełącza go
  // przycisk statusu połączenia (także offline).
  const [onlineOpen, setOnlineOpen] = useState(false);
  // SPEC 20: kategoria menu (zapamiętana w settings), dropdown logo, panel Online.
  const category: GameCategory = isGameCategory(settings.menuCategory)
    ? settings.menuCategory
    : "karty";
  const [categoryOpen, setCategoryOpen] = useState(false);
  const brandRef = useRef<HTMLDivElement>(null);
  const onlineRef = useRef<HTMLDivElement>(null);
  const scrollToGamesRef = useRef(false);
  const lobbySnapshot = multi?.snapshot ?? null;
  const lobbyHost = !!lobbySnapshot?.isHost;
  const guestInLobby = !!lobbySnapshot && !lobbySnapshot.isHost;
  const chatLength = lobbySnapshot?.chat.length ?? 0;

  useEffect(() => {
    if (!roundInProgress) setConfirmed(false);
  }, [roundInProgress]);

  // Wejście z linku ?pokoj=KOD: od razu pokaż panel z wypełnionym kodem.
  useEffect(() => {
    if (wifiEntry) setOnlineOpen(true);
  }, [wifiEntry]);

  // Otwarty panel z czatem = wiadomości przeczytane (brak fałszywego licznika).
  useEffect(() => {
    if (onlineOpen && lobbySnapshot) multi?.onSeen?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineOpen, chatLength, !!lobbySnapshot]);

  function toggleOnline() {
    const next = !onlineOpen;
    setOnlineOpen(next);
    if (next) multi?.onSeen?.();
  }

  // SPEC 20: panel Online po otwarciu (przycisk statusu lub link ?pokoj=)
  // ląduje na samej górze widocznego obszaru, poniżej przycisków topbaru.
  useEffect(() => {
    if (!onlineOpen) return;
    const frame = window.requestAnimationFrame(() => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      onlineRef.current?.scrollIntoView({
        block: "start",
        behavior: reduce ? "auto" : "smooth",
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [onlineOpen]);

  // SPEC 20: dropdown kategorii zamyka klik poza nim oraz Escape.
  useEffect(() => {
    if (!categoryOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!brandRef.current?.contains(event.target as Node)) {
        setCategoryOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [categoryOpen]);

  // SPEC 20: po zmianie kategorii lista gier jest widoczna od góry.
  useEffect(() => {
    if (!scrollToGamesRef.current) return;
    scrollToGamesRef.current = false;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("start-games")?.scrollIntoView({
      block: "start",
      behavior: reduce ? "auto" : "smooth",
    });
  }, [category]);

  function selectCategory(next: GameCategory) {
    setCategoryOpen(false);
    if (next === category) return;
    closeConfig();
    scrollToGamesRef.current = true;
    onSettings({ ...settings, menuCategory: next });
  }

  function onBrandKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      brandRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitemradio"]',
      ) ?? [],
    );
    if (event.key === "Escape" && categoryOpen) {
      event.preventDefault();
      event.stopPropagation();
      setCategoryOpen(false);
      brandRef.current?.querySelector<HTMLButtonElement>(".start-brand")?.focus();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!categoryOpen) {
        if (event.key === "ArrowDown" && event.target instanceof HTMLButtonElement && event.target.classList.contains("is-category-trigger")) {
          event.preventDefault();
          setCategoryOpen(true);
        }
        return;
      }
      if (!items.length) return;
      event.preventDefault();
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      const nextIndex =
        current < 0
          ? event.key === "ArrowDown"
            ? 0
            : items.length - 1
          : (current + step + items.length) % items.length;
      items[nextIndex]?.focus();
      return;
    }
    if (event.key === "Home" && categoryOpen && items.length) {
      event.preventDefault();
      items[0]?.focus();
    }
    if (event.key === "End" && categoryOpen && items.length) {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
    if (event.key === "Tab" && categoryOpen) {
      setCategoryOpen(false);
    }
  }

  useEffect(() => {
    if (!pendingGame) return;
    setExpandedGameId(pendingGame);
    setConfigDraft(defaultConfig(pendingGame, playerName, difficulty));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingGame, playerName, difficulty, lobbyHost]);

  // Gość w saloniku nie konfiguruje gry — panel konfiguracji znika.
  useEffect(() => {
    if (guestInLobby) {
      setExpandedGameId(null);
      setConfigDraft(null);
    }
  }, [guestInLobby]);

  // Host w salonie: liczba miejsc wynika z limitu gry (Pan 4, Tysiąc 3),
  // a wolne miejsca uzupełnia AI. Gdy salonik się otworzy lub zamknie,
  // przeliczamy otwarty szkic konfiguracji.
  const prevLobbyHostRef = useRef(lobbyHost);
  useEffect(() => {
    if (prevLobbyHostRef.current === lobbyHost) return;
    prevLobbyHostRef.current = lobbyHost;
    if (expandedGameId) {
      setConfigDraft(defaultConfig(expandedGameId, playerName, difficulty));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lobbyHost]);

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
        // W saloniku gospodarz gra przy pełnym stole gry (Pan i Kierki 4,
        // Tysiąc 3): miejsca połączonych osób + AI. Offline: Kierki zawsze 4,
        // Tysiąc i Pan bez zmian (3 miejsca).
        const count =
          id === "connect"
            ? 2
            : id === "statki"
              ? 2
              : id === "kierki"
              ? 4
              : id === "memory"
                ? lobbyHost
                  ? 4
                  : 1
                : lobbyHost
                  ? id === "pan"
                    ? 4
                    : 3
                  : 3;
        const seats: GameSeatConfig[] = [
          { name: name || "Gracz", mode: "human", difficulty: level },
        ];
        while (seats.length < count) {
          seats.push({
            name: `AI ${seats.length + 1}`,
            mode: "ai",
            difficulty: level,
          });
        }
        return {
          playerCount: count,
          seats,
          fleetVariant: id === "statki" ? "classic" : undefined,
        };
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
      // W saloniku protokół niesie jeden poziom AI dla całego stołu — zmiana
      // poziomu na jednym miejscu AI wyrównuje pozostałe miejsca AI.
      const nextPatch =
        lobbyHost && patch.difficulty
          ? (seat: GameSeatConfig): GameSeatConfig =>
              seat.mode === "ai" ? { ...seat, difficulty: patch.difficulty! } : seat
          : null;
      const seats = current.seats.map((seat, seatIndex) => {
        const updated = seatIndex === index ? { ...seat, ...patch } : seat;
        return nextPatch ? nextPatch(updated) : updated;
      });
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
    (activeGame?.id !== "tysiac" || config.playerCount === 3) &&
    (activeGame?.id !== "kierki" || config.playerCount === 4) &&
    (activeGame?.id !== "connect" || config.playerCount === 2) &&
    (activeGame?.id !== "statki" || config.playerCount === 2);

  const lastGameName = getGame(lastGameId).name;
  const confirmAbandon = roundInProgress && !confirmed;
  const categoryLabel =
    GAME_CATEGORIES.find((entry) => entry.id === category)?.name ?? "Karty";
  const brandWord =
    category === "karty" ? "karty" : category === "kosci" ? "kości" : "inne";
  const filteredGames = GAMES.filter((entry) => entry.category === category);
  const emptyEyebrow =
    category === "kosci"
      ? "KATEGORIA KOŚCI"
      : category === "inne"
        ? "KATEGORIA INNE"
        : "KATEGORIA KARTY";

  return (
    <main
      className={`start-page${onlineOpen ? " is-online-open" : ""}`}
      aria-label="Strona startowa"
    >
      <LobbyStatusButton
        snapshot={lobbySnapshot}
        unread={multi?.unread ?? 0}
        onClick={toggleOnline}
        className="start-multi-button"
        alwaysClickable
        expanded={onlineOpen}
      />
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
        {onlineOpen && (
          <div className="start-online-slot" ref={onlineRef}>
            <OnlinePanel
              snapshot={lobbySnapshot}
              playerName={playerName}
              wifiEntry={wifiEntry}
              pendingJoins={multi?.pendingJoins ?? []}
              onConnect={onConnect}
              onOpenManual={onOpenManual}
              onResolveJoin={(guestId, admit) => multi?.onResolveJoin(guestId, admit)}
              onSendChat={(text) => multi?.onSendChat(text)}
              onLeave={() => multi?.onLeave()}
            />
          </div>
        )}
        <header className="start-hero">
          <div
            className="start-brand-wrap"
            ref={brandRef}
            onKeyDown={onBrandKeyDown}
          >
            <button
              type="button"
              className="start-brand is-category-trigger"
              aria-haspopup="menu"
              aria-expanded={categoryOpen}
              aria-label={`Kategoria gier: ${categoryLabel}. Zmień kategorię`}
              onClick={() => setCategoryOpen((open) => !open)}
            >
              {category === "karty" ? (
                <span className="brand-emblem" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
              ) : category === "kosci" ? (
                <svg
                  className="start-brand-svg"
                  viewBox="0 0 20 22"
                  aria-hidden="true"
                  focusable="false"
                >
                  <rect
                    className="start-brand-outline"
                    x="1.8"
                    y="2.3"
                    width="16.4"
                    height="17.8"
                    rx="3.2"
                  />
                  <g className="start-brand-accent">
                    <circle cx="6.7" cy="6.6" r="1.35" />
                    <circle cx="13.3" cy="6.6" r="1.35" />
                    <circle cx="6.7" cy="11.2" r="1.35" />
                    <circle cx="13.3" cy="11.2" r="1.35" />
                    <circle cx="6.7" cy="15.8" r="1.35" />
                    <circle cx="13.3" cy="15.8" r="1.35" />
                  </g>
                </svg>
              ) : (
                <svg
                  className="start-brand-svg"
                  viewBox="0 0 20 22"
                  aria-hidden="true"
                  focusable="false"
                >
                  <rect
                    className="start-brand-outline"
                    x="5.4"
                    y="2.6"
                    width="12.4"
                    height="16.6"
                    rx="2"
                    fill="none"
                  />
                  <path
                    className="start-brand-outline"
                    d="M8.4 6.6h6.4M8.4 9.6h6.4"
                    fill="none"
                  />
                  <path
                    className="start-brand-accent start-brand-pencil"
                    d="M3.2 18.8l1.5-4.6 9-9 3.1 3.1-9 9-4.6 1.5z"
                  />
                  <path
                    className="start-brand-tip"
                    d="M13.7 5.2l3.1 3.1"
                  />
                </svg>
              )}
              <span className="start-brand-word">
                {brandWord}
                <span className="brand-period">.</span>
              </span>
              <ChevronDown
                size={14}
                strokeWidth={2}
                className="start-brand-chevron"
                aria-hidden="true"
              />
            </button>
            {categoryOpen && (
              <div
                className="start-category-menu"
                role="menu"
                aria-label="Kategoria gier"
              >
                {GAME_CATEGORIES.map((entry) => {
                  const active = entry.id === category;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      tabIndex={-1}
                      className={`start-category-item${active ? " is-active" : ""}`}
                      onClick={() => selectCategory(entry.id)}
                    >
                      <span className="start-category-mark" aria-hidden="true">
                        {active ? "✓" : ""}
                      </span>
                      <span>{entry.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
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
              {guestInLobby && (
                <p className="start-games-hint" role="note">
                  Grę wybiera gospodarz
                </p>
              )}
              {filteredGames.length > 0 ? (
                <div className="game-select-grid">
                  {filteredGames.map((entry) => {
                    const soon = entry.status === "wkrotce";
                    const active = entry.id === lastGameId;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        className={`game-tile ${active ? "is-active" : ""} ${soon ? "is-soon" : ""}`}
                        disabled={soon || switchBlocked || guestInLobby}
                        aria-label={
                          soon
                            ? `${entry.name} — wkrótce`
                            : `Nowa partia: ${entry.name}`
                        }
                        onClick={() => openConfig(entry.id)}
                      >
                        <span className="game-tile-top">
                          <span className="game-tile-name">
                            {entry.id === "statki" && (
                              <svg
                                className="start-brand-svg game-tile-svg"
                                viewBox="0 0 20 22"
                                aria-hidden="true"
                                focusable="false"
                              >
                                <path
                                  className="start-brand-outline"
                                  fill="none"
                                  strokeLinejoin="round"
                                  d="M2.4 11.2 h15.2 l-2.1 4.6 a2.4 2.4 0 0 1 -2.15 1.4 H6.65 a2.4 2.4 0 0 1 -2.15 -1.4 Z"
                                />
                                <rect
                                  className="start-brand-outline"
                                  fill="none"
                                  x="7.6"
                                  y="7.4"
                                  width="4.8"
                                  height="3.8"
                                  rx="1"
                                />
                                <rect
                                  className="start-brand-accent"
                                  x="9.6"
                                  y="2.6"
                                  width="0.9"
                                  height="4.8"
                                  rx="0.45"
                                />
                                <path
                                  className="start-brand-accent"
                                  strokeLinejoin="round"
                                  d="M10 2.8 h4.6 l-1.5 1.5 1.5 1.5 H10 Z"
                                />
                                <path
                                  className="start-brand-outline"
                                  fill="none"
                                  strokeLinecap="round"
                                  d="M2.6 19.4 q1.2 -1.2 2.4 0 q1.2 1.2 2.4 0 q1.2 -1.2 2.4 0 q1.2 1.2 2.4 0 q1.2 -1.2 2.4 0"
                                />
                              </svg>
                            )}
                            <strong>{entry.name}</strong>
                          </span>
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
              ) : (
                <div className="start-empty">
                  <span className="start-empty-eyebrow">{emptyEyebrow}</span>
                  <strong className="start-empty-title">Brak gier</strong>
                  <p>Wkrótce tutaj zagrasz.</p>
                </div>
              )}
                            {activeGame && config && !guestInLobby && (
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
                                    {(activeGame.id === "memory"
                                      ? [1, 2, 3, 4]
                                      : activeGame.id === "pan"
                                        ? [2, 3, 4]
                                        : activeGame.id === "kierki"
                                          ? [4]
                                          : activeGame.id === "connect"
                                            ? [2]
                                            : activeGame.id === "statki"
                                              ? [2]
                                              : [3]
                                    ).map((count) => (
                                      <button
                                        key={count}
                                        type="button"
                                        className={`config-option ${config.playerCount === count ? "is-active" : ""}`}
                                        onClick={() => setPlayerCount(count)}
                                        disabled={
                                          lobbyHost ||
                                          (activeGame.id === "tysiac" && count !== 3) ||
                                          (activeGame.id === "kierki" && count !== 4) ||
                                          (activeGame.id === "connect" && count !== 2)
                                          ||
                                          (activeGame.id === "statki" && count !== 2)
                                        }
                                      >
                                        {count}
                                      </button>
                                    ))}
                                  </div>
                                  {lobbyHost ? (
                                    <p className="config-note">
                                      W saloniku miejsca zajmują połączone osoby
                                      ({lobbySnapshot?.players.length ?? 1}), a
                                      brakujące miejsca uzupełnia AI.
                                    </p>
                                  ) : activeGame.id === "tysiac" ? (
                                    <p className="config-note">Tysiąc gra się na 3 osoby.</p>
                                  ) : activeGame.id === "kierki" ? (
                                    <p className="config-note">
                                      Kierki gra się zawsze na 4 osoby.
                                    </p>
                                  ) : activeGame.id === "connect" ? (
                                    <p className="config-note">
                                      Connect gra się na 2 osoby.
                                    </p>
                                  ) : activeGame.id === "statki" ? (
                                    <p className="config-note">
                                      Statki gra się na 2 osoby.
                                    </p>
                                  ) : activeGame.id === "memory" ? (
                                    <p className="config-note">
                                      Memory: od 1 do 4 osób. Solo to jeden
                                      gracz bez przeciwników.
                                    </p>
                                  ) : null}
                                </div>

                                {activeGame.id === "statki" && (
                                  <div className="config-field">
                                    <span className="config-label">Wariant floty</span>
                                    <select
                                      className="config-difficulty"
                                      value={config.fleetVariant ?? "classic"}
                                      onChange={(event) =>
                                        setConfigDraft((current) =>
                                          current
                                            ? {
                                                ...current,
                                                fleetVariant: event.target
                                                  .value as StatkiFleetVariant,
                                              }
                                            : current,
                                        )
                                      }
                                      aria-label="Wariant floty Statków"
                                    >
                                      {STATKI_FLEET_VARIANTS.map((variant) => (
                                        <option
                                          key={variant.id}
                                          value={variant.id}
                                        >
                                          {variant.name} — {variant.hint}
                                        </option>
                                      ))}
                                    </select>
                                    <p className="config-note">
                                      Domyślnie klasyczna: 5 statków 5/4/3/3/2
                                      (17 pól). Kształty: 10 statków 4/3/3/2/2/2/1/1/1/1
                                      (20 pól), każdy zbudowany z pól stykających się
                                      bokami.
                                    </p>
                                  </div>
                                )}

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

                                {activeGame.id === "memory" &&
                                  config.playerCount === 1 && (
                                    <p className="config-note">
                                      Tryb solo: grasz sam, bez AI.
                                    </p>
                                  )}

                                <p className="config-note">
                                  {lobbyHost
                                    ? activeGame.id === "tysiac"
                                      ? "Tysiąc: trzy miejsca — Twoje i połączonych gości, brakujące zajmuje AI. Poziom AI dotyczy całego stołu."
                                      : activeGame.id === "kierki"
                                        ? "Kierki: cztery miejsca — Twoje i połączonych gości, brakujące zajmuje AI. Poziom AI dotyczy całego stołu."
                                        : activeGame.id === "connect"
                                          ? "Connect: dwa miejsca — Twoje i połączonego gościa; wolne miejsce zajmuje AI."
                                          : activeGame.id === "statki"
                                            ? "Statki: dwa miejsca — Twoje i połączonego gościa. Każdy układa własną flotę u siebie."
                                            : activeGame.id === "memory"
                                          ? "Memory: cztery miejsca — Twoje i połączonych gości, brakujące zajmuje AI. Poziom AI dotyczy całego stołu."
                                          : "Pan: cztery miejsca — Twoje i połączonych gości, brakujące zajmuje AI. Poziom AI dotyczy całego stołu."
                                    : activeGame.id === "tysiac"
                                      ? "Tysiąc: trzy miejsca, jedno Twoje i dwaj przeciwnicy AI. Przeciwnik człowiek wymaga zmiany silnika."
                                      : activeGame.id === "kierki"
                                        ? "Kierki: cztery miejsca, jedno Twoje i trzej przeciwnicy AI."
                                        : activeGame.id === "connect"
                                          ? "Connect: dwa miejsca — Twoje i przeciwnik AI z wybranym poziomem. Drugą osobę zaprosisz w saloniku przez Wi-Fi."
                                          : activeGame.id === "statki"
                                            ? "Statki: dwa miejsca — Twoje i przeciwnik AI z wybranym poziomem. Drugą osobę zaprosisz w saloniku przez Wi-Fi."
                                            : activeGame.id === "memory"
                                          ? "Memory: jedno miejsce Twoje, pozostałe AI z wybranym poziomem. Więcej osób zagrasz w saloniku przez Wi-Fi."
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