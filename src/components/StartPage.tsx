import {
  useEffect,
  useState,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { ChevronDown, RotateCcw, Settings2, X } from "lucide-react";
import {
  GAMES,
  GAME_CATEGORIES,
  getGame,
  isGameCategory,
  type GameCategory,
  type GameId,
} from "../games/registry";
import type { AIDifficulty, Difficulty } from "../game";
import type { Settings } from "../storage";
import type { StatkiFleetVariant } from "../statki/statki";
import { STATKI_FLEET_VARIANTS } from "../statki/statki";
import {
  KOLKO_DEFAULT_TARGET,
  KOLKO_TARGETS,
  normalizeKolkoDifficulty,
  normalizeKolkoTarget,
} from "../kolko/kolko";
import { normalizeWarcabyDifficulty } from "../warcaby/warcaby";
import { normalizeWilkiDifficulty } from "../wilki/wilki";
import {
  normalizeKropkiDifficulty,
  type KropkiBoardSize,
  type KropkiLinkDistance,
} from "../kropki/kropki";
import {
  normalizeChinczykDifficulty,
  type ChinczykEndMode,
} from "../chinczyk/chinczyk";
import {
  KAPITAN_ROUNDS,
  normalizeKapitanDifficulty,
  normalizeKapitanRounds,
} from "../kapitan/kapitan";
import {
  lobbyGameLabel,
  lobbyPlayerCountFor,
  type LobbyGameConfig,
  type LobbyGameId,
  type LobbySnapshot,
} from "../network/lobbySession";
import LobbyStatusButton from "./LobbyStatusButton";
import OnlinePanel, { type OnlineJoinRequest } from "./OnlinePanel";
import GameModeMenu from "./GameModeMenu";
import { useWifiAvailable } from "../network/useWifiAvailable";
import { t, type MessageKey } from "../i18n";


/** Kategorie osiągalne gestem swipe: tylko te, które mają co najmniej jedną
    grę (SPEC 28: „Planszówki" mają Warcaby, więc gest obejmuje wszystkie
    trzy kategorie: Karty, Planszówki, Inne). */
const SWIPE_CATEGORIES: GameCategory[] = GAME_CATEGORIES.filter((entry) =>
  GAMES.some((game) => game.category === entry.id),
).map((entry) => entry.id);
/** Próg poziomego przesunięcia palcem (px) i przewaga nad ruchem pionowym. */
const SWIPE_MIN_DX = 45;
const SWIPE_DX_RATIO = 1.5;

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
  /** Kółko i Krzyżyk: cel serii (1–5 wygranych rund, domyślnie 3). */
  targetWins?: number;
  /** SPEC 25: tryb gry (Hot Seat = wszyscy wybrani gracze są ludźmi). */
  playMode?: PlayMode;
  /** SPEC 29: rola gospodarza w Wilkach i owcy („random” = losowanie na starcie). */
  hostRole?: "O" | "W" | "random";
  /** SPEC 30: rozmiar planszy Kropek (domyślnie 20×20). */
  boardSize?: KropkiBoardSize;
  /** SPEC 30: zasięg łączenia kropek (1 albo 2 kratki, domyślnie 1). */
  linkDistance?: KropkiLinkDistance;
  /** SPEC 31: koniec gry Chińczyka (domyślnie po wygranej pierwszego). */
  endMode?: ChinczykEndMode;
  /** Kapitan: liczba rund partii (Całkowita 1–10, domyślnie 5). */
  rounds?: number;
}

export type PlayMode = "komputer" | "salonik" | "hotseat";

/** SPEC 27: tryby realnie dostępne w każdej grze (kolejność kart na liście). */
export const GAME_PLAY_MODES: Record<GameId, PlayMode[]> = {
  tysiac: ["komputer", "salonik"],
  pan: ["komputer", "salonik"],
  kierki: ["komputer", "salonik"],
  memory: ["komputer", "salonik", "hotseat"],
  connect: ["komputer", "salonik", "hotseat"],
  statki: ["komputer", "salonik"],
  kolko: ["komputer", "salonik", "hotseat"],
  warcaby: ["komputer", "salonik", "hotseat"],
  wilki: ["komputer", "salonik", "hotseat"],
  kropki: ["komputer", "salonik", "hotseat"],
  chinczyk: ["komputer", "salonik", "hotseat"],
  kapitan: ["komputer", "salonik", "hotseat"],
};

const PLAY_MODE_KEY_PREFIX = "tysiac.playMode.v1.";

/** Osobny klucz preferencji UI (nie część zapisu gry) — jeden na grę. */
export function playModeStorageKey(id: GameId): string {
  return `${PLAY_MODE_KEY_PREFIX}${id}`;
}

function isPlayMode(value: unknown): value is PlayMode {
  return value === "komputer" || value === "salonik" || value === "hotseat";
}

/** Brak, uszkodzona wartość albo tryb niedostępny w grze => „komputer”. */
export function readPreferredPlayMode(id: GameId): PlayMode {
  try {
    const raw = localStorage.getItem(playModeStorageKey(id));
    if (raw) {
      const value: unknown = JSON.parse(raw);
      // SPEC 27 (korekta): Wi-Fi w konfiguracji wymaga aktywnego saloniku,
      // więc stare „salonik” w preferencji traktujemy jak brak wyboru
      // (nie nadpisujemy zapisanego klucza).
      if (
        isPlayMode(value) &&
        value !== "salonik" &&
        GAME_PLAY_MODES[id].includes(value)
      ) {
        return value;
      }
    }
  } catch {
    /* uszkodzony zapis albo brak localStorage */
  }
  return "komputer";
}

export function savePreferredPlayMode(id: GameId, mode: PlayMode): void {
  try {
    localStorage.setItem(playModeStorageKey(id), JSON.stringify(mode));
  } catch {
    /* brak miejsca albo localStorage zablokowany */
  }
}

const DIFFICULTY_LABELS: Record<Difficulty, MessageKey> = {
  easy: "Łatwy",
  medium: "Średni",
  hard: "Trudny",
  master: "Mistrz",
  random: "Losowy",
};

function aiLevelLabel(level: Difficulty): string {
  return t(DIFFICULTY_LABELS[level] ?? (String(level) as MessageKey));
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
  onConfigureGame: (id: GameId | null) => void;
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
    /** SPEC 23: host wybiera grę/ustawienia także z panelu konfiguracji. */
    onSelectGame: (config: LobbyGameConfig) => void;
    onSetLineup: (guestIds: string[]) => void;
    onReady: () => void;
    onCancelCountdown: () => void;
  } | null;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [expandedGameId, setExpandedGameId] = useState<GameId | null>(null);
  const [configDraft, setConfigDraft] = useState<GameConfig | null>(null);
  // SPEC 24/25: tryb gry (Komputer / Salonik / Lokalnie Hot Seat) dla
  // Connect, Memory i Kółka i Krzyżyka. W saloniku wybór jest efektownie
  // „Salonik”, gdy jesteśmy gospodarzem.
  const [configMode, setConfigMode] = useState<PlayMode>("komputer");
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
  const countdownRef = useRef<HTMLElement>(null);
  const scrollToGamesRef = useRef(false);
  // Swipe palcem w lewo/prawo na ekranie głównym = następna/poprzednia
  // kategoria. Śledzimy tylko główny wskaźnik (pointerId) i blokujemy gest,
  // gdy otwarty jest dropdown, konfiguracja gry, poczekalnia meczu lub modal.
  const swipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
  } | null>(null);
  // Po udanym swipe przeglądarka może wysłać click w kafelek pod palcem —
  // flaga połyka ten jeden click, żeby gest nie uruchamiał gry.
  const swipedRef = useRef(false);
  const swipeClickResetRef = useRef<number | undefined>(undefined);
  const lobbySnapshot = multi?.snapshot ?? null;
  const lobbyHost = !!lobbySnapshot?.isHost;
  const guestInLobby = !!lobbySnapshot && !lobbySnapshot.isHost;
  // SPEC 26: dostępność Wi-Fi (broker PeerJS) — trwający salonik jest dowodem
  // połączenia, więc gospodarz i połączony gość mają Wi-Fi aktywne od razu.
  const wifiKeepAlive =
    !!lobbySnapshot &&
    lobbySnapshot.status !== "disconnected" &&
    (lobbySnapshot.isHost ||
      lobbySnapshot.status === "connected" ||
      lobbySnapshot.status === "playing");
  const wifiRecheckKey = `${expandedGameId ?? ""}:${lobbySnapshot?.status ?? ""}:${lobbySnapshot?.error ?? ""}`;
  const wifiState = useWifiAvailable(true, {
    poll: expandedGameId !== null,
    keepAlive: wifiKeepAlive,
    recheckKey: wifiRecheckKey,
  });
  const chatLength = lobbySnapshot?.chat.length ?? 0;
  const lobbyMatch = lobbySnapshot?.match ?? null;
  const lobbySpectating = !!lobbySnapshot?.spectating;
  const [countdownNow, setCountdownNow] = useState(() => Date.now());

  useEffect(() => {
    if (!lobbyMatch) return;
    setCountdownNow(Date.now());
    const timer = window.setInterval(() => setCountdownNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [!!lobbyMatch, lobbyMatch?.deadline]);

  // Odliczanie startu ma być widoczne od razu na górze strony — panel Online
  // (kod/QR/czat) zwija się, gdy zaczyna się poczekalnia meczu. Gościowi
  // w saloniku panel z czatem zostaje otwarty (SPEC 27 korekta).
  useEffect(() => {
    if (lobbyMatch && !guestInLobby) setOnlineOpen(false);
  }, [!!lobbyMatch, guestInLobby]);

  // SPEC 27 (korekta): gość w saloniku od razu widzi otwarty panel z czatem.
  useEffect(() => {
    if (guestInLobby) setOnlineOpen(true);
  }, [guestInLobby]);

  // FIX UI: poczekalnia meczu (zwłaszcza u gościa z otwartym panelem Online)
  // ma się od razu dosunąć do przycisku „Gotowy”, żeby nie trzeba było
  // przewijać strony w trakcie 30 s odliczania (360/390/430 px).
  const countdownActive = !!lobbyMatch && lobbyMatch.selfInMatch;
  useEffect(() => {
    if (!countdownActive) return;
    const frame = window.requestAnimationFrame(() => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      countdownRef.current?.scrollIntoView({
        block: "center",
        behavior: reduce ? "auto" : "smooth",
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [countdownActive]);

  // Górny limit = pełne 30 s: pierwsza klatka przed tyknięciem efektu nie
  // pokaże wartości większej niż długość odliczania.
  const lobbySecondsLeft = lobbyMatch
    ? Math.min(
        Math.ceil(lobbyMatch.totalMs / 1000),
        Math.max(0, Math.ceil((lobbyMatch.deadline - countdownNow) / 1000)),
      )
    : 0;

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
    // Gość w saloniku ma panel z czatem zawsze otwarty (SPEC 27 korekta).
    if (guestInLobby) {
      setOnlineOpen(true);
      multi?.onSeen?.();
      return;
    }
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

  useEffect(() => {
    // Zwolnienie palca poza kontenerem (albo przerwanie gestu) czyści śledzenie.
    const clearSwipe = () => {
      swipeRef.current = null;
    };
    window.addEventListener("pointerup", clearSwipe);
    window.addEventListener("pointercancel", clearSwipe);
    return () => {
      window.removeEventListener("pointerup", clearSwipe);
      window.removeEventListener("pointercancel", clearSwipe);
      if (swipeClickResetRef.current) {
        window.clearTimeout(swipeClickResetRef.current);
        swipeClickResetRef.current = undefined;
      }
    };
  }, []);

  const swipeBlocked =
    categoryOpen ||
    expandedGameId !== null ||
    configDraft !== null ||
    lobbyMatch !== null;

  function swipeTargetBlocked(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    // Pola formularzy, suwaki, otwarte menu/overlay/modal nie zaczynają gestu.
    return !!target.closest(
      'input, textarea, select, [contenteditable="true"], [role="slider"], [role="menu"], [role="dialog"], .modal-backdrop, .modal, .info-sheet, .start-confirm',
    );
  }

  function handleStartPointerDown(event: ReactPointerEvent<HTMLElement>) {
    swipedRef.current = false;
    swipeRef.current = null;
    // Mysz tylko z wciśniętym lewym przyciskiem; touch/pen zawsze.
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (!event.isPrimary) return;
    if (event.pointerType === "mouse" && event.buttons === 0) return;
    if (swipeBlocked) return;
    if (swipeTargetBlocked(event.target)) return;
    if (document.querySelector(".modal-backdrop, .modal, .info-sheet")) return;
    // Bez przechwytywania wskaźnika na pointerdown: zwykły klik/tap w kafelek
    // czy przycisk musi dalej trafiać w swój element (pointer capture zmieniłby
    // cel zdarzenia click). Gest śledzimy po pointerId, dopóki palec jest w main.
    swipeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
    };
  }

  function handleStartPointerMove(event: ReactPointerEvent<HTMLElement>) {
    const swipe = swipeRef.current;
    if (!swipe || swipe.pointerId !== event.pointerId) return;
    if (swipeBlocked) {
      swipeRef.current = null;
      return;
    }
    const dx = event.clientX - swipe.startX;
    const dy = event.clientY - swipe.startY;
    if (
      Math.abs(dx) < SWIPE_MIN_DX ||
      Math.abs(dx) <= SWIPE_DX_RATIO * Math.abs(dy)
    ) {
      return;
    }
    swipeRef.current = null;
    swipedRef.current = true;
    if (swipeClickResetRef.current) {
      window.clearTimeout(swipeClickResetRef.current);
    }
    swipeClickResetRef.current = window.setTimeout(() => {
      swipedRef.current = false;
      swipeClickResetRef.current = undefined;
    }, 450);
    const count = SWIPE_CATEGORIES.length;
    if (count < 2) return;
    const index = SWIPE_CATEGORIES.indexOf(category);
    // W lewo = następna kategoria, w prawo = poprzednia (z zawijaniem).
    const step = dx < 0 ? 1 : -1;
    const next =
      index < 0
        ? dx < 0
          ? SWIPE_CATEGORIES[0]
          : SWIPE_CATEGORIES[count - 1]
        : SWIPE_CATEGORIES[(index + step + count) % count];
    if (next && next !== category) selectCategory(next);
  }

  function handleStartPointerEnd(event: ReactPointerEvent<HTMLElement>) {
    const swipe = swipeRef.current;
    if (swipe && swipe.pointerId === event.pointerId) swipeRef.current = null;
  }

  function handleStartClickCapture(event: ReactMouseEvent<HTMLElement>) {
    if (!swipedRef.current) return;
    swipedRef.current = false;
    if (swipeClickResetRef.current) {
      window.clearTimeout(swipeClickResetRef.current);
      swipeClickResetRef.current = undefined;
    }
    event.preventDefault();
    event.stopPropagation();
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
    const mode: PlayMode = lobbyHost
      ? "salonik"
      : readPreferredPlayMode(pendingGame);
    setConfigMode(mode);
    const base = defaultConfig(pendingGame, playerName, difficulty);
    setConfigDraft(
      applyModeToDraft(pendingGame, mode, base, playerName, difficulty),
    );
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
      const mode: PlayMode = lobbyHost
        ? "salonik"
        : readPreferredPlayMode(expandedGameId);
      setConfigMode(mode);
      const base = defaultConfig(expandedGameId, playerName, difficulty);
      setConfigDraft(
        applyModeToDraft(expandedGameId, mode, base, playerName, difficulty),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lobbyHost]);

  // SPEC 24/27: gospodarz, który w konfiguracji gry utworzył salonik (panel
  // Online na karcie Wi-Fi), od razu przekazuje grę do saloniku — goście
  // dostają miejsca, a skład uzupełnia się automatycznie.
  useEffect(() => {
    if (!expandedGameId || !configDraft) return;
    if (!lobbyHost) return;
    if (lobbySnapshot?.gameConfig?.gameId === expandedGameId) return;
    syncLobbyConfig(expandedGameId, configDraft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    lobbyHost,
    expandedGameId,
    lobbySnapshot?.gameConfig?.gameId,
    configDraft,
  ]);

  useEffect(() => {
      if (!notice) return;
      const grid = document.getElementById("start-games");
      grid?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, [notice]);

    /** SPEC 27: przelicza szkic konfiguracji na wybrany tryb. Zachowuje
        opcje gry (seria, wariant floty) i poziomy AI; liczba miejsc Memory
        przycina się do zakresu trybu (Komputer 1–4, Lokalnie 2–4). */
    function applyModeToDraft(
      id: GameId,
      mode: PlayMode,
      current: GameConfig,
      name: string,
      level: Difficulty,
    ): GameConfig {
      const baseDiff = current.seats[0]?.difficulty ?? level;
      const allowed = GAME_PLAY_MODES[id].includes(mode);
      if (!allowed) return { ...current, playMode: "komputer" };
      if (mode === "hotseat") {
        const count =
          id === "memory" || id === "chinczyk" || id === "kapitan"
            ? Math.min(4, Math.max(2, current.playerCount))
            : 2;
        const seats: GameSeatConfig[] = Array.from(
          { length: count },
          (_, index) => ({
            name: t("Gracz {number}", { number: index + 1 }),
            mode: "human" as const,
            difficulty: current.seats[index]?.difficulty ?? baseDiff,
          }),
        );
        return { ...current, playerCount: count, seats, playMode: "hotseat" };
      }
      // Komputer i Wi-Fi: miejsce 1 należy do gracza, pozostałe to AI
      // (w saloniku prawdziwych gości podstawia skład gospodarza).
      const humanName =
        current.seats[0]?.name?.trim() || name?.trim() || t("Gracz");
      const fixedCount =
        id === "kierki" ? 4 : id === "tysiac" ? 3 : id === "memory" || id === "pan" || id === "chinczyk" || id === "kapitan" ? null : 2;
      const minCount = id === "pan" || id === "chinczyk" || id === "kapitan" ? 2 : id === "memory" ? 1 : fixedCount ?? 2;
      const maxCount = id === "pan" || id === "memory" || id === "chinczyk" || id === "kapitan" ? 4 : fixedCount ?? 2;
      const count =
        fixedCount ?? Math.min(maxCount, Math.max(minCount, current.playerCount));
      const seats: GameSeatConfig[] = [
        { name: humanName, mode: "human", difficulty: baseDiff },
      ];
      while (seats.length < count) {
        const previous = current.seats[seats.length];
        seats.push({
          name:
            previous?.name?.startsWith("AI")
              ? previous.name
              : `AI ${seats.length + 1}`,
          mode: "ai",
          difficulty: previous?.difficulty ?? baseDiff,
        });
      }
      return { ...current, playerCount: count, seats, playMode: mode };
    }

    function defaultConfig(
        id: GameId,
        name: string,
        level: Difficulty,
      ): GameConfig {
        // W saloniku gospodarz gra przy pełnym stole gry (Pan i Kierki 4,
        // Tysiąc 3): miejsca połączonych osób + AI. Offline: Kierki zawsze 4,
        // Tysiąc i Pan bez zmian (3 miejsca).
        const count =
          id === "chinczyk"
            ? lobbyHost
              ? 4
              : 2
            : id === "kapitan"
              ? lobbyHost
                ? 4
                : 2
            : id === "connect"
            ? 2
            : id === "statki"
              ? 2
              : id === "kolko"
                ? 2
                : id === "warcaby"
                  ? 2
                  : id === "wilki" || id === "kropki"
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
        // Kółko i Krzyżyk nie zna poziomu „Trudny" — mapujemy go na Średni.
        // Warcaby znają 4 poziomy (Łatwy/Średni/Trudny/Mistrz); „random" → Trudny.
        const seatLevel: Difficulty =
          id === "kolko"
            ? normalizeKolkoDifficulty(level)
            : id === "warcaby"
              ? normalizeWarcabyDifficulty(level)
              : id === "wilki"
                ? normalizeWilkiDifficulty(level)
                : id === "kropki"
                  ? normalizeKropkiDifficulty(level)
                  : id === "chinczyk"
                    ? // SPEC 31: domyślnie Średni — z globalnych ustawień
                      // tylko „Łatwy” przechodzi, reszta na Średni.
                      normalizeChinczykDifficulty(
                        level === "easy" ? "easy" : "medium",
                      )
                    : id === "kapitan"
                      ? normalizeKapitanDifficulty(level)
                      : level;
        const seats: GameSeatConfig[] = [
          { name: name || t("Gracz"), mode: "human", difficulty: seatLevel },
        ];
        while (seats.length < count) {
          seats.push({
            name: `AI ${seats.length + 1}`,
            mode: "ai",
            difficulty: seatLevel,
          });
        }
        return {
          playerCount: count,
          seats,
          fleetVariant: id === "statki" ? "classic" : undefined,
          targetWins: id === "kolko" ? KOLKO_DEFAULT_TARGET : undefined,
          playMode: "komputer",
          hostRole: id === "wilki" ? "random" : undefined,
          boardSize: id === "kropki" ? 20 : undefined,
          linkDistance: id === "kropki" ? 1 : undefined,
          endMode: id === "chinczyk" ? "first" : undefined,
          rounds: id === "kapitan" ? KAPITAN_ROUNDS : undefined,
        };
      }

      /** W saloniku każda zmiana konfiguracji od razu trafia do sesji (skład, liczba miejsc). */
      function syncLobbyConfig(id: GameId, draft: GameConfig) {
        if (!lobbyHost || !multi) return;
        const picked =
          draft.seats.find((seat) => seat.mode === "ai")?.difficulty ??
          draft.seats[0]?.difficulty ??
          difficulty;
        const level: AIDifficulty =
          id === "kolko"
            ? normalizeKolkoDifficulty(picked)
            : id === "warcaby"
              ? normalizeWarcabyDifficulty(picked)
              : id === "wilki"
                ? normalizeWilkiDifficulty(picked)
                : id === "chinczyk"
                  ? normalizeChinczykDifficulty(picked)
                  : id === "kapitan"
                    ? normalizeKapitanDifficulty(picked)
                    : picked === "random"
                    ? "hard"
                    : picked;
        multi.onSelectGame({
          gameId: id as LobbyGameId,
          aiLevel: level,
          playerCount: lobbyPlayerCountFor(id as LobbyGameId, draft.playerCount),
          fleetVariant:
            id === "statki" ? draft.fleetVariant ?? "classic" : undefined,
          targetWins:
            id === "kolko"
              ? normalizeKolkoTarget(draft.targetWins)
              : undefined,
          hostRole:
            id === "wilki" ? (draft.hostRole ?? "random") : undefined,
          boardSize:
            id === "kropki" ? (draft.boardSize === 15 ? 15 : 20) : undefined,
          linkDistance:
            id === "kropki" ? (draft.linkDistance === 2 ? 2 : 1) : undefined,
          endMode:
            id === "chinczyk"
              ? draft.endMode === "full"
                ? "full"
                : "first"
              : undefined,
          rounds:
            id === "kapitan" ? normalizeKapitanRounds(draft.rounds) : undefined,
        });
      }

      function openConfig(id: GameId) {
        onConfigureGame(id);
        setExpandedGameId(id);
        const mode: PlayMode = lobbyHost
          ? "salonik"
          : readPreferredPlayMode(id);
        setConfigMode(mode);
        const base = defaultConfig(id, playerName, difficulty);
        const draft = applyModeToDraft(id, mode, base, playerName, difficulty);
        setConfigDraft(draft);
        syncLobbyConfig(id, draft);
      }

      function closeConfig() {
        onConfigureGame(null);
        setExpandedGameId(null);
        setConfigDraft(null);
      }

  function updateSeat(index: number, patch: Partial<GameSeatConfig>) {
    if (!configDraft) return;
    const current = configDraft;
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
    const next = { ...current, seats };
    setConfigDraft(next);
    if (lobbyHost && expandedGameId && patch.difficulty) {
      syncLobbyConfig(expandedGameId, next);
    }
  }

  function setPlayerCount(count: number) {
    if (!configDraft) return;
    const current = configDraft;
    const hotSeatDraft = current.playMode === "hotseat";
    const seats = current.seats.slice(0, count);
    while (seats.length < count) {
      seats.push({
        name: hotSeatDraft
          ? t("Gracz {number}", { number: seats.length + 1 })
          : `AI ${seats.length + 1}`,
        mode: hotSeatDraft ? "human" : "ai",
        difficulty: current.seats[0]?.difficulty ?? difficulty,
      });
    }
    const next = { ...current, playerCount: count, seats };
    setConfigDraft(next);
    if (lobbyHost && expandedGameId) syncLobbyConfig(expandedGameId, next);
  }

  /** SPEC 25/27: zmiana trybu gry — Hot Seat ustawia wszystkich graczy ludźmi
      (Memory 2–4, Connect/Kółko 2), Komputer i Wi-Fi przywracają miejsca AI.
      Wybór trybu zapisujemy w osobnej preferencji UI (chyba że to powrót
      wymuszony brakiem sieci — wtedy nie nadpisujemy zapamiętanego trybu). */
  function setGameMode(mode: PlayMode, persist = true) {
    if (!configDraft || !expandedGameId) return;
    const id = expandedGameId;
    if (!GAME_PLAY_MODES[id].includes(mode)) return;
    // SPEC 27 (korekta): Wi-Fi wybieramy wyłącznie przez salonik (gość nie
    // konfiguruje gry, gospodarz ma Wi-Fi wymuszone), nigdy z okna konfiguracji.
    if (mode === "salonik" && !lobbyHost) return;
    setConfigMode(mode);
    if (persist) savePreferredPlayMode(id, mode);
    setConfigDraft((current) =>
      current
        ? applyModeToDraft(id, mode, current, playerName, difficulty)
        : current,
    );
  }

  const activeGame = expandedGameId ? getGame(expandedGameId) : null;
    const config = configDraft;
    const availableModes: PlayMode[] = activeGame
      ? GAME_PLAY_MODES[activeGame.id]
      : ["komputer"];
    const effectiveMode: PlayMode = lobbyHost
      ? "salonik"
      : availableModes.includes(configMode) && configMode !== "salonik"
        ? configMode
        : "komputer";

    // Skład gry w saloniku: kto z gości siedzi na miejscach 2..N.
    const lobbyGuests = (lobbySnapshot?.players ?? []).filter(
      (player) => player.role === "guest",
    );
    const lobbySeatedGuests = lobbyGuests
      .filter((guest) => guest.seat >= 1)
      .sort((a, b) => a.seat - b.seat);
    const lobbyGuestSlots = config ? Math.max(0, config.playerCount - 1) : 0;

    function toggleLobbyGuest(guestId: string) {
      const ids = lobbySeatedGuests.map((guest) => guest.id);
      let next: string[];
      if (ids.includes(guestId)) next = ids.filter((id) => id !== guestId);
      else if (ids.length < lobbyGuestSlots) next = [...ids, guestId];
      else return;
      multi?.onSetLineup(next);
    }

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
    !(effectiveMode === "salonik" && !lobbyHost) &&
    config.seats.length === config.playerCount &&
    config.seats.every(
      (seat) =>
        seat.name.trim().length > 0 &&
        (seat.mode === "human" || seat.difficulty),
    ) &&
    (activeGame?.id !== "tysiac" || config.playerCount === 3) &&
    (activeGame?.id !== "kierki" || config.playerCount === 4) &&
    (activeGame?.id !== "connect" || config.playerCount === 2) &&
    (activeGame?.id !== "statki" || config.playerCount === 2) &&
    (activeGame?.id !== "kolko" || config.playerCount === 2) &&
    (activeGame?.id !== "warcaby" || config.playerCount === 2) &&
    (activeGame?.id !== "wilki" || config.playerCount === 2) &&
    (activeGame?.id !== "kropki" || config.playerCount === 2) &&
    (activeGame?.id !== "chinczyk" ||
      (config.playerCount >= 2 && config.playerCount <= 4)) &&
    (activeGame?.id !== "kapitan" ||
      (config.playerCount >= 2 &&
        config.playerCount <= 4 &&
        typeof config.rounds === "number" &&
        Number.isInteger(config.rounds) &&
        config.rounds >= 1 &&
        config.rounds <= 10));

  // SPEC 27: widoczność bloków „Opcje” zależy tylko od gry i wybranego trybu.
  const countChoices: number[] | null = !activeGame
    ? null
    : activeGame.id === "memory"
      ? effectiveMode === "hotseat"
        ? [2, 3, 4]
        : [1, 2, 3, 4]
      : activeGame.id === "pan"
        ? [2, 3, 4]
        : activeGame.id === "chinczyk"
          ? [2, 3, 4]
          : activeGame.id === "kapitan"
            ? [2, 3, 4]
            : null;
  const showGenericSeats =
    !!activeGame &&
    effectiveMode !== "hotseat" &&
    !(activeGame.id === "kolko" && effectiveMode === "komputer") &&
    !(activeGame.id === "warcaby" && effectiveMode === "komputer") &&
    !(activeGame.id === "wilki" && effectiveMode === "komputer") &&
    !(activeGame.id === "kropki" && effectiveMode === "komputer") &&
    !(activeGame.id === "chinczyk" && effectiveMode === "komputer") &&
    !(activeGame.id === "kapitan" && effectiveMode === "komputer");
  const showKolkoAiSeat =
    activeGame?.id === "kolko" && effectiveMode === "komputer";
  const showWarcabyAiSeat =
    activeGame?.id === "warcaby" && effectiveMode === "komputer";
  const showWilkiAiSeat =
    activeGame?.id === "wilki" && effectiveMode === "komputer";
  const showWilkiRole =
    activeGame?.id === "wilki" &&
    (effectiveMode === "komputer" ||
      (effectiveMode === "salonik" && lobbyHost));
  const showKropkiAiSeat =
    activeGame?.id === "kropki" && effectiveMode === "komputer";
  const showChinczykAiSeat =
    activeGame?.id === "chinczyk" && effectiveMode === "komputer";
  const showChinczykEnd = activeGame?.id === "chinczyk";
  const showKapitanAiSeat =
    activeGame?.id === "kapitan" && effectiveMode === "komputer";
  const showKapitanNote = activeGame?.id === "kapitan";
  const showKapitanRounds = activeGame?.id === "kapitan";
  const showBoardSize = activeGame?.id === "kropki";
  const showLinkDistance = activeGame?.id === "kropki";
  const showSeries = activeGame?.id === "kolko";
  const showFleet = activeGame?.id === "statki";
  const showLobbyLineup = lobbyHost && !!config && config.playerCount > 1;
  const showMemorySoloNote =
    activeGame?.id === "memory" &&
    config?.playerCount === 1 &&
    effectiveMode === "komputer";
  const showOptions =
    !!activeGame &&
    (!!countChoices ||
      showGenericSeats ||
      showKolkoAiSeat ||
      showWarcabyAiSeat ||
      showWilkiAiSeat ||
      showWilkiRole ||
      showKropkiAiSeat ||
      showChinczykAiSeat ||
      showChinczykEnd ||
      showKapitanAiSeat ||
      showKapitanNote ||
      showKapitanRounds ||
      showBoardSize ||
      showLinkDistance ||
      showSeries ||
      showFleet ||
      showLobbyLineup ||
      showMemorySoloNote);

  const zagrajaList: string[] = [];
  if (config && activeGame) {
    const seats = config.seats;
    const seatsCount = config.playerCount;
    const gameId = activeGame.id;
    const aiLabel = (seatIndex: number) => {
      const raw = seats[seatIndex]?.difficulty ?? difficulty;
      const level =
        gameId === "kolko"
          ? normalizeKolkoDifficulty(raw)
          : gameId === "warcaby"
            ? normalizeWarcabyDifficulty(raw)
            : gameId === "wilki"
              ? normalizeWilkiDifficulty(raw)
              : gameId === "kropki"
                ? normalizeKropkiDifficulty(raw)
                : gameId === "chinczyk"
                  ? normalizeChinczykDifficulty(raw)
                  : gameId === "kapitan"
                    ? normalizeKapitanDifficulty(raw)
                    : raw;
      return `AI (${aiLevelLabel(level)})`;
    };
    if (effectiveMode === "komputer") {
      if (gameId === "memory" && seatsCount === 1) {
        zagrajaList.push(t("Ty (solo)"));
      } else {
        zagrajaList.push(t("Ty"));
        for (let index = 1; index < seatsCount; index += 1) {
          zagrajaList.push(aiLabel(index));
        }
      }
    } else if (effectiveMode === "hotseat") {
      for (const seat of seats) zagrajaList.push(seat.name.trim() || t("Gracz"));
    } else if (lobbyHost) {
      zagrajaList.push(t("Ty"));
      for (let index = 1; index < seatsCount; index += 1) {
        const guest = lobbySnapshot?.players.find(
          (player) => player.role === "guest" && player.seat === index,
        );
        zagrajaList.push(
          guest
            ? t("{name} (gość)", { name: guest.name })
            : aiLabel(index),
        );
      }
    }
  }
  const zagraja = !config
    ? ""
    : effectiveMode === "salonik" && !lobbyHost
      ? t("Ty + goście z saloniku (wolne miejsca zajmie AI)")
      : zagrajaList.join(" + ");

  const lastGameName = getGame(lastGameId).name;
  const confirmAbandon = roundInProgress && !confirmed;
  const categoryLabel =
    GAME_CATEGORIES.find((entry) => entry.id === category)?.name ?? "Karty";
  const categoryLabelText = t(categoryLabel as MessageKey);
  const brandWord =
    category === "karty"
      ? t("karty")
      : category === "planszowki"
        ? t("planszówki")
        : t("inne");
  const filteredGames = GAMES.filter((entry) => entry.category === category);
  const emptyEyebrow =
    category === "planszowki"
      ? t("KATEGORIA PLANSZÓWKI")
      : category === "inne"
        ? t("KATEGORIA INNE")
        : t("KATEGORIA KARTY");

  return (
    <main
      className={`start-page${onlineOpen ? " is-online-open" : ""}`}
      aria-label={t("Strona startowa")}
      onPointerDown={handleStartPointerDown}
      onPointerMove={handleStartPointerMove}
      onPointerUp={handleStartPointerEnd}
      onPointerCancel={handleStartPointerEnd}
      onClickCapture={handleStartClickCapture}
    >
      <LobbyStatusButton
        snapshot={lobbySnapshot}
        unread={multi?.unread ?? 0}
        onClick={toggleOnline}
        className="start-multi-button"
        alwaysClickable
        expanded={onlineOpen}
      />
      <div
        className="start-lang-toggle"
        role="group"
        aria-label={t("Język interfejsu")}
        title={t("Zmień język")}
      >
        <button
          type="button"
          className={`start-lang-option${settings.language === "pl" ? " is-active" : ""}`}
          aria-pressed={settings.language === "pl"}
          aria-label="Polski"
          onClick={() => onSettings({ ...settings, language: "pl" })}
        >
          PL
        </button>
        <button
          type="button"
          className={`start-lang-option${settings.language === "en" ? " is-active" : ""}`}
          aria-pressed={settings.language === "en"}
          aria-label="English"
          onClick={() => onSettings({ ...settings, language: "en" })}
        >
          EN
        </button>
      </div>
      <button
        type="button"
        className="start-settings-button"
        aria-label={t("Ustawienia wyglądu")}
        title={t("Wygląd stołu i kart")}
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
        {!guestInLobby && (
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
              aria-label={t("Kategoria gier: {category}. Zmień kategorię", {
                category: categoryLabelText,
              })}
              onClick={() => setCategoryOpen((open) => !open)}
            >
              {category === "karty" ? (
                <span className="brand-emblem" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
              ) : category === "planszowki" ? (
                <svg
                  className="start-brand-svg"
                  viewBox="0 0 20 22"
                  aria-hidden="true"
                  focusable="false"
                >
                  <rect
                    className="start-brand-outline"
                    x="1.8"
                    y="3.4"
                    width="16.4"
                    height="15.2"
                    rx="2.6"
                    fill="none"
                  />
                  <g className="start-brand-accent">
                    <rect x="4.2" y="5.8" width="3.2" height="3.2" rx="0.5" />
                    <rect x="10.8" y="9" width="3.2" height="3.2" rx="0.5" />
                    <rect x="4.2" y="12.2" width="3.2" height="3.2" rx="0.5" />
                    <path d="M13.4 6.1a1.7 1.7 0 0 1 1.7 1.7c0 1.1-.8 1.7-.8 2.7h-1.8c0-1-.8-1.6-.8-2.7a1.7 1.7 0 0 1 1.7-1.7z" />
                    <rect x="12" y="10.9" width="2.8" height="0.9" rx="0.4" />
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
                aria-label={t("Kategoria gier")}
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
                      <span>{t(entry.name as MessageKey)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <span className="start-eyebrow">{t("DOBRZE ROZEGRANY CZAS")}</span>
          <h1>{t("Wybierz grę")}</h1>
        </header>
        )}

        {confirmAbandon ? (
          <section className="start-confirm" role="alert">
            <h2>{t("Trwa nierozstrzygnięte rozdanie.")}</h2>
            <p>
               {t("Nowa partia porzuci bieżący stolik gry")} {lastGameName}  {t("i wyzeruje jego zapis. Statystyki zostaną zachowane.")} </p>
            <div className="modal-actions">
              <button
                type="button"
                className="button button-outline"
                onClick={onStay}
              >
                 {t("Zostaję przy stole")} </button>
              <button
                type="button"
                className="button button-green"
                onClick={() => setConfirmed(true)}
              >
                 {t("Porzuć rozdanie")} <RotateCcw size={16} />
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

            <section className="start-games" id="start-games" aria-label={t("Lista gier")}>
              {lobbyMatch && lobbyMatch.selfInMatch && (
                <section
                  ref={countdownRef}
                  className={`lobby-countdown${lobbyMatch.selfReady ? " is-ready" : ""}`}
                  aria-live="polite"
                  aria-label={t("Poczekalnia meczu")}
                >
                  <span className="lobby-countdown-eyebrow">
                     {t("Poczekalnia meczu ·")} {lobbyGameLabel(lobbyMatch.gameId)}
                  </span>
                  <strong className="lobby-countdown-time">
                    {lobbySecondsLeft > 0
                      ? `${lobbySecondsLeft} s`
                      : t("Startujemy…")}
                  </strong>
                  <p className="lobby-countdown-hint">
                    {lobbyMatch.selfReady
                      ? t("Jesteś gotowy. Gra wystartuje od razu, gdy wszyscy przypisani gracze klikną „Gotowy”.")
                      : t("Kliknij „Gotowy” w ciągu 30 s. Kto nie zdąży, jego miejsce w grze zajmie AI, a on zostanie w saloniku jako obserwator.")}
                  </p>
                  <ul className="lobby-countdown-seats">
                    {lobbyMatch.seats.map((seat) => (
                      <li
                        key={seat.seat}
                        className={seat.ready ? "is-ready" : "is-waiting"}
                      >
                        <span>
                           {t("Miejsce")} {seat.seat + 1}: <strong>{seat.name}</strong>
                          {seat.seat === 0 ? t(" (gospodarz)") : t(" (gość)")}
                        </span>
                        <small>
                          {seat.ready ? t("✓ Gotowy") : t("Czeka na „Gotowy”…")}
                        </small>
                      </li>
                    ))}
                  </ul>
                  <div className="lobby-countdown-actions">
                    <button
                      type="button"
                      className="button button-green lobby-ready-btn"
                      disabled={lobbyMatch.selfReady}
                      onClick={() => multi?.onReady()}
                    >
                      {lobbyMatch.selfReady ? t("Gotowy ✓") : t("Gotowy")}
                    </button>
                    {lobbyHost && (
                      <button
                        type="button"
                        className="button button-outline"
                        onClick={() => multi?.onCancelCountdown()}
                      >
                         {t("Wróć do wyboru gry")} </button>
                    )}
                  </div>
                </section>
              )}
              {lobbySpectating && (
                <p className="start-games-hint" role="note">
                   {t("Gra w toku — jesteś w saloniku jako obserwator. Host może wybrać Cię do składu kolejnej rundy.")} </p>
              )}
              {lobbyMatch && !lobbyMatch.selfInMatch && (
                <p className="start-games-hint" role="note">
                   {t("Trwa odliczanie do startu partii (")} {lobbyGameLabel(lobbyMatch.gameId)}{t("). Nie bierzesz w niej udziału — czekasz w saloniku.")} </p>
              )}
              {guestInLobby ? (
                <div
                  className="start-guest-message"
                  role="status"
                  aria-live="polite"
                >
                  <strong>{t("Gry wybiera Gospodarz")}</strong>
                </div>
              ) : filteredGames.length > 0 ? (
                <div className="game-select-grid">
                  {filteredGames.map((entry) => {
                    const soon = entry.status === "wkrotce";
                    const active = entry.id === lastGameId;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        className={`game-tile ${active ? "is-active" : ""} ${soon ? "is-soon" : ""}`}
                        disabled={soon || switchBlocked || guestInLobby || !!lobbyMatch}
                        aria-label={
                          soon
                            ? t("{name} — wkrótce", { name: entry.name })
                            : t("Nowa partia: {name}", { name: entry.name })
                        }
                        onClick={() => openConfig(entry.id)}
                      >
                        <span className="game-tile-top">
                          <span className="game-tile-name">
                            {entry.id === "connect" && (
                              <svg
                                className="start-brand-svg game-tile-svg"
                                viewBox="0 0 20 22"
                                aria-hidden="true"
                                focusable="false"
                              >
                                <rect
                                  className="start-brand-outline"
                                  fill="none"
                                  x="1.6"
                                  y="3"
                                  width="16.8"
                                  height="16"
                                  rx="3"
                                />
                                <circle
                                  className="start-brand-outline"
                                  fill="none"
                                  cx="4.4"
                                  cy="7.6"
                                  r="1.25"
                                />
                                <circle
                                  className="start-brand-outline"
                                  fill="none"
                                  cx="8.1"
                                  cy="7.6"
                                  r="1.25"
                                />
                                <circle
                                  className="start-brand-outline"
                                  fill="none"
                                  cx="11.9"
                                  cy="7.6"
                                  r="1.25"
                                />
                                <circle
                                  className="start-brand-outline"
                                  fill="none"
                                  cx="15.6"
                                  cy="7.6"
                                  r="1.25"
                                />
                                <circle
                                  className="start-brand-accent"
                                  cx="4.4"
                                  cy="14.4"
                                  r="1.35"
                                />
                                <circle
                                  className="start-brand-accent"
                                  cx="8.1"
                                  cy="14.4"
                                  r="1.35"
                                />
                                <circle
                                  className="start-brand-accent"
                                  cx="11.9"
                                  cy="14.4"
                                  r="1.35"
                                />
                                <circle
                                  className="start-brand-accent"
                                  cx="15.6"
                                  cy="14.4"
                                  r="1.35"
                                />
                              </svg>
                            )}
                            {entry.id === "kolko" && (
                              <svg
                                className="start-brand-svg game-tile-svg"
                                viewBox="0 0 20 22"
                                aria-hidden="true"
                                focusable="false"
                              >
                                <rect
                                  className="start-brand-outline"
                                  fill="none"
                                  x="2"
                                  y="3"
                                  width="16"
                                  height="16"
                                  rx="3.2"
                                />
                                <g
                                  className="start-brand-accent"
                                  transform="translate(6.6 8.4)"
                                >
                                  <rect
                                    x="-2.1"
                                    y="-0.55"
                                    width="4.2"
                                    height="1.1"
                                    rx="0.5"
                                    transform="rotate(45)"
                                  />
                                  <rect
                                    x="-2.1"
                                    y="-0.55"
                                    width="4.2"
                                    height="1.1"
                                    rx="0.5"
                                    transform="rotate(-45)"
                                  />
                                </g>
                                <circle
                                  className="start-brand-outline"
                                  fill="none"
                                  cx="13.4"
                                  cy="13.8"
                                  r="1.9"
                                />
                              </svg>
                            )}
                            {entry.id === "warcaby" && (
                              <svg
                                className="start-brand-svg game-tile-svg"
                                viewBox="0 0 20 22"
                                aria-hidden="true"
                                focusable="false"
                              >
                                <rect
                                  className="start-brand-outline"
                                  fill="none"
                                  x="2"
                                  y="3.4"
                                  width="16"
                                  height="15.2"
                                  rx="2.8"
                                />
                                <g className="start-brand-accent">
                                  <rect
                                    x="4.2"
                                    y="5.6"
                                    width="3"
                                    height="3"
                                    rx="0.5"
                                  />
                                  <rect
                                    x="10.2"
                                    y="5.6"
                                    width="3"
                                    height="3"
                                    rx="0.5"
                                  />
                                  <rect
                                    x="7.2"
                                    y="8.6"
                                    width="3"
                                    height="3"
                                    rx="0.5"
                                  />
                                  <rect
                                    x="13.2"
                                    y="8.6"
                                    width="3"
                                    height="3"
                                    rx="0.5"
                                  />
                                  <circle cx="7.1" cy="15.2" r="1.7" />
                                  <rect
                                    x="9.6"
                                    y="13.7"
                                    width="5"
                                    height="3.1"
                                    rx="0.8"
                                  />
                                </g>
                                <circle
                                  className="start-brand-outline"
                                  fill="none"
                                  cx="13.6"
                                  cy="7.1"
                                  r="1.9"
                                />
                              </svg>
                            )}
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
                            {entry.id === "wilki" && (
                              <svg
                                className="start-brand-svg game-tile-svg"
                                viewBox="0 0 20 22"
                                aria-hidden="true"
                                focusable="false"
                              >
                                <rect
                                  className="start-brand-outline"
                                  fill="none"
                                  x="2"
                                  y="3"
                                  width="16"
                                  height="15.6"
                                  rx="2.8"
                                />
                                <g className="start-brand-accent">
                                  <circle cx="5.4" cy="6.4" r="1.15" />
                                  <circle cx="9.2" cy="6.4" r="1.15" />
                                  <circle cx="13" cy="6.4" r="1.15" />
                                  <circle cx="16.8" cy="6.4" r="1.15" />
                                </g>
                                <circle
                                  className="start-brand-outline"
                                  fill="none"
                                  cx="10.2"
                                  cy="14.4"
                                  r="2.1"
                                />
                              </svg>
                            )}
                            {entry.id === "kropki" && (
                              <svg
                                className="start-brand-svg game-tile-svg"
                                viewBox="0 0 20 22"
                                aria-hidden="true"
                                focusable="false"
                              >
                                <rect
                                  className="start-brand-outline"
                                  fill="none"
                                  x="3"
                                  y="4"
                                  width="14"
                                  height="14"
                                  rx="2.4"
                                />
                                <g className="start-brand-accent">
                                  <circle cx="6.5" cy="7.5" r="1.05" />
                                  <circle cx="10" cy="7.5" r="1.05" />
                                  <circle cx="13.5" cy="7.5" r="1.05" />
                                  <circle cx="6.5" cy="14.5" r="1.05" />
                                  <circle cx="10" cy="14.5" r="1.05" />
                                  <circle cx="13.5" cy="14.5" r="1.05" />
                                </g>
                                <circle
                                  className="start-brand-outline"
                                  fill="none"
                                  cx="10"
                                  cy="11"
                                  r="1.7"
                                />
                              </svg>
                            )}
                            {entry.id === "chinczyk" && (
                              <svg
                                className="start-brand-svg game-tile-svg"
                                viewBox="0 0 20 22"
                                aria-hidden="true"
                                focusable="false"
                              >
                                <rect
                                  className="start-brand-outline"
                                  fill="none"
                                  x="2.4"
                                  y="3.4"
                                  width="15.2"
                                  height="15.2"
                                  rx="3"
                                />
                                <g className="start-brand-accent">
                                  <rect
                                    x="3.8"
                                    y="4.8"
                                    width="4.4"
                                    height="4.4"
                                    rx="1.3"
                                  />
                                  <rect
                                    x="11.8"
                                    y="4.8"
                                    width="4.4"
                                    height="4.4"
                                    rx="1.3"
                                  />
                                  <rect
                                    x="3.8"
                                    y="12.8"
                                    width="4.4"
                                    height="4.4"
                                    rx="1.3"
                                  />
                                  <rect
                                    x="11.8"
                                    y="12.8"
                                    width="4.4"
                                    height="4.4"
                                    rx="1.3"
                                  />
                                </g>
                                <path
                                  className="start-brand-outline"
                                  fill="none"
                                  strokeLinecap="round"
                                  d="M10 5.6 V16.4"
                                />
                                <path
                                  className="start-brand-outline"
                                  fill="none"
                                  strokeLinecap="round"
                                  d="M4.8 11 H15.2"
                                />
                              </svg>
                            )}
                            <strong>{entry.name}</strong>
                          </span>
                          <span
                            className={`game-tile-status ${soon ? "is-soon" : "is-ready"}`}
                          >
                            {soon ? t("wkrótce") : active ? t("ostatnia gra") : t("gotowa")}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="start-empty">
                  <span className="start-empty-eyebrow">{emptyEyebrow}</span>
                  <strong className="start-empty-title">{t("Brak gier")}</strong>
                  <p>{t("Wkrótce tutaj zagrasz.")}</p>
                </div>
              )}
                            {activeGame && config && !guestInLobby && !lobbyMatch && (
                                                          <>
                                                            <div
                                                              className="config-backdrop"
                                                              onClick={closeConfig}
                                                              aria-hidden="true"
                                                            />
                                                            <section
                                                              className="game-config-panel"
                                                              role="group"
                                                              aria-label={t("Konfiguracja {name}", {
                                                                name: activeGame.name,
                                                              })}
                                                            >
                                <div className="config-head">
                                  <div>
                                    <span className="config-eyebrow">{t("Konfiguracja")}</span>
                                    <h2>{activeGame.name}</h2>
                                    <p className="config-rules-summary">
                                      {t(activeGame.rulesSummary as MessageKey)}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    className="icon-button"
                                    aria-label={t("Zamknij konfigurację")}
                                    onClick={closeConfig}
                                  >
                                    <X size={18} />
                                  </button>
                                </div>

                                <GameModeMenu
                                  value={effectiveMode}
                                  modes={availableModes}
                                  onChange={setGameMode}
                                  wifiState={wifiState}
                                  hostLocked={lobbyHost}
                                  salonikActive={!!lobbySnapshot}
                                  komputerDescription={
                                    activeGame.id === "memory" &&
                                    config.playerCount === 1 &&
                                    effectiveMode === "komputer"
                                      ? t("Grasz sam przeciw AI. Solo: grasz sam, bez AI.")
                                      : undefined
                                  }
                                />

                                {showOptions && (
                                  <section
                                    className="config-options-block"
                                    aria-label={t("Opcje")}
                                  >
                                    <span className="config-label config-block-label">
                                       {t("Opcje")} </span>

                                    {countChoices && (
                                      <div className="config-field">
                                        <span className="config-label">
                                           {t("Liczba graczy")} </span>
                                        <div
                                          className="config-options"
                                          role="group"
                                          aria-label={t("Liczba graczy")}
                                        >
                                          {countChoices.map((count) => {
                                            const active =
                                              config.playerCount === count;
                                            return (
                                              <button
                                                key={count}
                                                type="button"
                                                className={`config-option ${active ? "is-active" : ""}`}
                                                aria-pressed={active}
                                                onClick={() =>
                                                  setPlayerCount(count)
                                                }
                                              >
                                                {count}
                                              </button>
                                            );
                                          })}
                                        </div>
                                        {activeGame.id === "memory" &&
                                          effectiveMode === "hotseat" && (
                                            <p className="config-note">
                                               {t("Memory (Lokalnie): od 2 do 4 graczy na jednym urządzeniu, bez AI.")} </p>
                                          )}
                                      </div>
                                    )}

                                    {showKolkoAiSeat && (
                                      <div className="config-seats">
                                        <div className="config-seat">
                                          <span className="config-seat-index">
                                            02
                                          </span>
                                          <span className="config-seat-name kolko-seat-name">
                                            <strong>{t("Przeciwnik")}</strong>
                                            <small>
                                              {config.seats[1]?.name ||
                                                t("AI 2")}
                                            </small>
                                          </span>
                                          <div
                                            className="config-seat-modes"
                                            role="group"
                                            aria-label={t("Miejsce 2: człowiek lub AI")}
                                          >
                                            <button
                                              type="button"
                                              className="config-mode"
                                              disabled
                                            >
                                               {t("Człowiek")} </button>
                                            <button
                                              type="button"
                                              className="config-mode is-active"
                                              disabled
                                            >
                                               {t("AI")} </button>
                                          </div>
                                          <select
                                            className="config-difficulty"
                                            value={normalizeKolkoDifficulty(
                                              config.seats[1]?.difficulty ??
                                                difficulty,
                                            )}
                                            onChange={(event) =>
                                              updateSeat(1, {
                                                mode: "ai",
                                                difficulty: event.target
                                                  .value as Difficulty,
                                              })
                                            }
                                            aria-label={t("Poziom AI przeciwnika")}
                                          >
                                            <option value="easy">
                                               {t("Łatwy")} </option>
                                            <option value="medium">
                                               {t("Średni")} </option>
                                            <option value="master">
                                               {t("Mistrz")} </option>
                                          </select>
                                        </div>
                                      </div>
                                    )}

                                    {showWarcabyAiSeat && (
                                      <div className="config-seats">
                                        <div className="config-seat">
                                          <span className="config-seat-index">
                                            02
                                          </span>
                                          <span className="config-seat-name kolko-seat-name">
                                            <strong>{t("Przeciwnik / AI")}</strong>
                                            <small>
                                              {config.seats[1]?.name ||
                                                t("AI 2")}
                                            </small>
                                          </span>
                                          <div
                                            className="config-seat-modes"
                                            role="group"
                                            aria-label={t("Miejsce 2: człowiek lub AI")}
                                          >
                                            <button
                                              type="button"
                                              className="config-mode"
                                              disabled
                                            >
                                               {t("Człowiek")} </button>
                                            <button
                                              type="button"
                                              className="config-mode is-active"
                                              disabled
                                            >
                                               {t("AI")} </button>
                                          </div>
                                          <select
                                            className="config-difficulty"
                                            value={normalizeWarcabyDifficulty(
                                              config.seats[1]?.difficulty ??
                                                difficulty,
                                            )}
                                            onChange={(event) =>
                                              updateSeat(1, {
                                                mode: "ai",
                                                difficulty: event.target
                                                  .value as Difficulty,
                                              })
                                            }
                                            aria-label={t("Poziom AI przeciwnika")}
                                          >
                                            <option value="easy">
                                               {t("Łatwy")} </option>
                                            <option value="medium">
                                               {t("Średni")} </option>
                                            <option value="hard">
                                               {t("Trudny")} </option>
                                            <option value="master">
                                               {t("Mistrz")} </option>
                                          </select>
                                        </div>
                                      </div>
                                    )}

                                    {showWilkiAiSeat && (
                                      <div className="config-seats">
                                        <div className="config-seat">
                                          <span className="config-seat-index">
                                            02
                                          </span>
                                          <span className="config-seat-name kolko-seat-name">
                                            <strong>{t("Przeciwnik / AI")}</strong>
                                            <small>
                                              {config.seats[1]?.name ||
                                                t("AI 2")}
                                            </small>
                                          </span>
                                          <div
                                            className="config-seat-modes"
                                            role="group"
                                            aria-label={t("Miejsce 2: AI")}
                                          >
                                            <button
                                              type="button"
                                              className="config-mode is-active"
                                              disabled
                                            >
                                               {t("AI")} </button>
                                          </div>
                                          <select
                                            className="config-difficulty"
                                            value={normalizeWilkiDifficulty(
                                              config.seats[1]?.difficulty ??
                                                difficulty,
                                            )}
                                            onChange={(event) =>
                                              updateSeat(1, {
                                                mode: "ai",
                                                difficulty: event.target
                                                  .value as Difficulty,
                                              })
                                            }
                                            aria-label={t("Poziom AI przeciwnika")}
                                          >
                                            <option value="easy">
                                               {t("Łatwy")} </option>
                                            <option value="medium">
                                               {t("Średni")} </option>
                                            <option value="hard">
                                               {t("Trudny")} </option>
                                            <option value="master">
                                               {t("Mistrz")} </option>
                                          </select>
                                        </div>
                                      </div>
                                    )}

                                    {showKropkiAiSeat && (
                                      <div className="config-seats">
                                        <div className="config-seat">
                                          <span className="config-seat-index">
                                            02
                                          </span>
                                          <span className="config-seat-name kolko-seat-name">
                                            <strong>{t("Przeciwnik / AI")}</strong>
                                            <small>
                                              {config.seats[1]?.name ||
                                                t("AI 2")}
                                            </small>
                                          </span>
                                          <div
                                            className="config-seat-modes"
                                            role="group"
                                            aria-label={t("Miejsce 2: AI")}
                                          >
                                            <button
                                              type="button"
                                              className="config-mode is-active"
                                              disabled
                                            >
                                               {t("AI")} </button>
                                          </div>
                                          <select
                                            className="config-difficulty"
                                            value={normalizeKropkiDifficulty(
                                              config.seats[1]?.difficulty ??
                                                difficulty,
                                            )}
                                            onChange={(event) =>
                                              updateSeat(1, {
                                                mode: "ai",
                                                difficulty: event.target
                                                  .value as Difficulty,
                                              })
                                            }
                                            aria-label={t("Poziom AI przeciwnika")}
                                          >
                                            <option value="easy">
                                               {t("Łatwy")} </option>
                                            <option value="medium">
                                               {t("Średni")} </option>
                                          </select>
                                        </div>
                                      </div>
                                    )}

                                    {showChinczykAiSeat && (
                                      <div className="config-seats">
                                        <div className="config-seat">
                                          <span className="config-seat-index">
                                             {t("AI")} </span>
                                          <span className="config-seat-name kolko-seat-name">
                                            <strong>{t("Pozostali gracze")}</strong>
                                            <small>
                                              {config.seats
                                                .slice(1)
                                                .map(
                                                  (seat) =>
                                                    seat.name || "AI",
                                                )
                                                .join(", ") || "AI"}
                                            </small>
                                          </span>
                                          <select
                                            className="config-difficulty"
                                            value={normalizeChinczykDifficulty(
                                              config.seats[1]?.difficulty ??
                                                difficulty,
                                            )}
                                            onChange={(event) => {
                                              const level =
                                                event.target.value as Difficulty;
                                              const next: GameConfig = {
                                                ...config,
                                                seats: config.seats.map(
                                                  (seat, index) =>
                                                    index === 0
                                                      ? seat
                                                      : {
                                                          ...seat,
                                                          mode: "ai",
                                                          difficulty: level,
                                                        },
                                                ),
                                              };
                                              setConfigDraft(next);
                                              if (
                                                lobbyHost &&
                                                expandedGameId
                                              ) {
                                                syncLobbyConfig(
                                                  expandedGameId,
                                                  next,
                                                );
                                              }
                                            }}
                                            aria-label={t("Poziom AI")}
                                          >
                                            <option value="easy">
                                               {t("Łatwy")} </option>
                                            <option value="medium">
                                               {t("Średni")} </option>
                                            <option value="hard">
                                               {t("Trudny")} </option>
                                          </select>
                                        </div>
                                      </div>
                                    )}

                                    {showKapitanAiSeat && (
                                      <div className="config-seats">
                                        <div className="config-seat">
                                          <span className="config-seat-index">
                                             {t("AI")} </span>
                                          <span className="config-seat-name kolko-seat-name">
                                            <strong>{t("Pozostali gracze")}</strong>
                                            <small>
                                              {config.seats
                                                .slice(1)
                                                .map(
                                                  (seat) =>
                                                    seat.name || "AI",
                                                )
                                                .join(", ") || "AI"}
                                            </small>
                                          </span>
                                          <select
                                            className="config-difficulty"
                                            value={normalizeKapitanDifficulty(
                                              config.seats[1]?.difficulty ??
                                                difficulty,
                                            )}
                                            onChange={(event) => {
                                              const level =
                                                event.target.value as Difficulty;
                                              const next: GameConfig = {
                                                ...config,
                                                seats: config.seats.map(
                                                  (seat, index) =>
                                                    index === 0
                                                      ? seat
                                                      : {
                                                          ...seat,
                                                          mode: "ai",
                                                          difficulty: level,
                                                        },
                                                ),
                                              };
                                              setConfigDraft(next);
                                              if (
                                                lobbyHost &&
                                                expandedGameId
                                              ) {
                                                syncLobbyConfig(
                                                  expandedGameId,
                                                  next,
                                                );
                                              }
                                            }}
                                            aria-label={t("Poziom AI")}
                                          >
                                            <option value="easy">
                                               {t("Łatwy")} </option>
                                            <option value="medium">
                                               {t("Średni")} </option>
                                            <option value="hard">
                                               {t("Trudny")} </option>
                                          </select>
                                        </div>
                                      </div>
                                    )}

                                    {showKapitanRounds && (
                                      <div className="config-field">
                                        <span className="config-label">
                                           {t("Liczba rund")} </span>
                                        <div
                                          className="config-options"
                                          role="group"
                                          aria-label={t("Liczba rund Kapitana")}
                                        >
                                          {Array.from(
                                            { length: 10 },
                                            (_, index) => index + 1,
                                          ).map((rounds) => {
                                            const active =
                                              normalizeKapitanRounds(
                                                config.rounds,
                                              ) === rounds;
                                            return (
                                              <button
                                                key={rounds}
                                                type="button"
                                                className={`config-option ${
                                                  active ? "is-active" : ""
                                                }`}
                                                aria-pressed={active}
                                                onClick={() => {
                                                  const next = {
                                                    ...config,
                                                    rounds,
                                                  };
                                                  setConfigDraft(next);
                                                  if (
                                                    lobbyHost &&
                                                    expandedGameId
                                                  ) {
                                                    syncLobbyConfig(
                                                      expandedGameId,
                                                      next,
                                                    );
                                                  }
                                                }}
                                              >
                                                {rounds}
                                              </button>
                                            );
                                          })}
                                        </div>
                                        <p className="config-note">
                                           {t("Od 1 do 10 rund. Domyślnie 5.")} </p>
                                      </div>
                                    )}

                                    {showChinczykEnd && (
                                      <div className="config-field">
                                        <span className="config-label">
                                           {t("Koniec gry")} </span>
                                        <div
                                          className="config-options"
                                          role="group"
                                          aria-label={t("Koniec gry Chińczyk")}
                                        >
                                          {(
                                            [
                                              {
                                                id: "first",
                                                label:
                                                  t("Po wygranej pierwszego"),
                                              },
                                              {
                                                id: "full",
                                                label:
                                                  t("Do pełnego ukończenia"),
                                              },
                                            ] as const
                                          ).map((choice) => {
                                            const active =
                                              (config.endMode ?? "first") ===
                                              choice.id;
                                            return (
                                              <button
                                                key={choice.id}
                                                type="button"
                                                className={`config-option ${
                                                  active ? "is-active" : ""
                                                }`}
                                                aria-pressed={active}
                                                onClick={() => {
                                                  const next: GameConfig = {
                                                    ...config,
                                                    endMode: choice.id,
                                                  };
                                                  setConfigDraft(next);
                                                  if (
                                                    lobbyHost &&
                                                    expandedGameId
                                                  ) {
                                                    syncLobbyConfig(
                                                      expandedGameId,
                                                      next,
                                                    );
                                                  }
                                                }}
                                              >
                                                {choice.label}
                                              </button>
                                            );
                                          })}
                                        </div>
                                        <p className="config-note">
                                           {t("„Po wygranej pierwszego” partia kończy się w chwili wygranej. „Do pełnego ukończenia” gracze grają o kolejne miejsca.")} </p>
                                      </div>
                                    )}

                                    {showWilkiRole && (
                                      <div className="config-field">
                                        <span className="config-label">
                                           {t("Zagraj jako")} </span>
                                        <div
                                          className="config-options"
                                          role="group"
                                          aria-label={t("Twoja rola w grze Wilki i owca")}
                                        >
                                          {(
                                            [
                                              {
                                                id: "O",
                                                label: t("Owca"),
                                              },
                                              {
                                                id: "W",
                                                label: t("Wilki"),
                                              },
                                              {
                                                id: "random",
                                                label: t("Losowo"),
                                              },
                                            ] as const
                                          ).map((choice) => {
                                            const active =
                                              (config.hostRole ?? "random") ===
                                              choice.id;
                                            return (
                                              <button
                                                key={choice.id}
                                                type="button"
                                                className={`config-option ${
                                                  active ? "is-active" : ""
                                                }`}
                                                aria-pressed={active}
                                                onClick={() => {
                                                  const next = {
                                                    ...config,
                                                    hostRole: choice.id,
                                                  };
                                                  setConfigDraft(next);
                                                  if (
                                                    lobbyHost &&
                                                    expandedGameId
                                                  ) {
                                                    syncLobbyConfig(
                                                      expandedGameId,
                                                      next,
                                                    );
                                                  }
                                                }}
                                              >
                                                {choice.label}
                                              </button>
                                            );
                                          })}
                                        </div>
                                        <p className="config-note">
                                           {t("Owca zawsze zaczyna i chodzi po skosie w każdą stronę. Wilki idą tylko w dół. Gość w Wi-Fi dostaje drugą rolę, a „Losowo” rozstrzyga się na starcie każdej partii.")} </p>
                                      </div>
                                    )}

                                    {showGenericSeats && (
                                      <div className="config-seats">
                                        {config.seats.map((seat, index) => {
                                          const seatGuest =
                                            lobbyHost && index > 0
                                              ? lobbySnapshot?.players.find(
                                                  (player) =>
                                                    player.role === "guest" &&
                                                    player.seat === index,
                                                )
                                              : undefined;
                                          const humanSeat =
                                            index === 0 ||
                                            (lobbyHost && !!seatGuest);
                                          return (
                                            <div
                                              className="config-seat"
                                              key={index}
                                            >
                                              <span className="config-seat-index">
                                                {String(index + 1).padStart(
                                                  2,
                                                  "0",
                                                )}
                                              </span>
                                              <label className="config-seat-name">
                                                <span className="sr-only">
                                                   {t("Miejsce")} {index + 1}
                                                  {seatGuest
                                                    ? t(": {name} (gość)", {
                                                        name: seatGuest.name,
                                                      })
                                                    : lobbyHost && index > 0
                                                      ? `: AI ${index + 1}`
                                                      : ""}
                                                </span>
                                                <input
                                                  type="text"
                                                  value={
                                                    seatGuest
                                                      ? t("{name} (gość)", {
                                                          name: seatGuest.name,
                                                        })
                                                      : seat.name
                                                  }
                                                  maxLength={24}
                                                  disabled={index > 0}
                                                  readOnly={index > 0}
                                                  onChange={(event) =>
                                                    updateSeat(index, {
                                                      name: event.target.value,
                                                    })
                                                  }
                                                />
                                              </label>
                                              <div
                                                className="config-seat-modes"
                                                role="group"
                                                aria-label={t(
                                                  "Miejsce {number}: człowiek lub AI",
                                                  { number: index + 1 },
                                                )}
                                              >
                                                <button
                                                  type="button"
                                                  className={`config-mode ${humanSeat ? "is-active" : ""}`}
                                                  onClick={() =>
                                                    updateSeat(index, {
                                                      mode: "human",
                                                    })
                                                  }
                                                  disabled={
                                                    index > 0 || lobbyHost
                                                  }
                                                >
                                                   {t("Człowiek")} </button>
                                                <button
                                                  type="button"
                                                  className={`config-mode ${!humanSeat ? "is-active" : ""}`}
                                                  onClick={() =>
                                                    updateSeat(index, {
                                                      mode: "ai",
                                                    })
                                                  }
                                                  disabled={
                                                    index === 0 || lobbyHost
                                                  }
                                                >
                                                   {t("AI")} </button>
                                              </div>
                                              {!humanSeat && (
                                                <select
                                                  className="config-difficulty"
                                                  value={seat.difficulty}
                                                  onChange={(event) =>
                                                    updateSeat(index, {
                                                      difficulty: event.target
                                                        .value as Difficulty,
                                                    })
                                                  }
                                                  aria-label={t(
                                                    "Poziom AI miejsca {number}",
                                                    { number: index + 1 },
                                                  )}
                                                >
                                                  <option value="easy">
                                                     {t("Łatwy")} </option>
                                                  <option value="medium">
                                                     {t("Średni")} </option>
                                                  {activeGame.id !== "kolko" && (
                                                    <option value="hard">
                                                       {t("Trudny")} </option>
                                                  )}
                                                  <option value="master">
                                                     {t("Mistrz")} </option>
                                                </select>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}

                                    {showBoardSize && (
                                      <div className="config-field">
                                        <span className="config-label">
                                           {t("Rozmiar planszy")} </span>
                                        <div
                                          className="config-options"
                                          role="group"
                                          aria-label={t("Rozmiar planszy Kropek")}
                                        >
                                          {(
                                            [15, 20] as KropkiBoardSize[]
                                          ).map((size) => {
                                            const active =
                                              (config.boardSize ?? 20) === size;
                                            return (
                                              <button
                                                key={size}
                                                type="button"
                                                className={`config-option ${
                                                  active ? "is-active" : ""
                                                }`}
                                                aria-pressed={active}
                                                onClick={() => {
                                                  const next = {
                                                    ...config,
                                                    boardSize: size,
                                                  };
                                                  setConfigDraft(next);
                                                  if (
                                                    lobbyHost &&
                                                    expandedGameId
                                                  ) {
                                                    syncLobbyConfig(
                                                      expandedGameId,
                                                      next,
                                                    );
                                                  }
                                                }}
                                              >
                                                {size}×{size}
                                              </button>
                                            );
                                          })}
                                        </div>
                                        <p className="config-note">
                                           {t("Domyślnie 20×20 skrzyżowań. 15×15 daje większe kratki na mniejszych ekranach.")} </p>
                                      </div>
                                    )}

                                    {showLinkDistance && (
                                      <div className="config-field">
                                        <span className="config-label">
                                           {t("Łączenie kropek")} </span>
                                        <div
                                          className="config-options"
                                          role="group"
                                          aria-label={t("Zasięg łączenia kropek")}
                                        >
                                          {(
                                            [1, 2] as KropkiLinkDistance[]
                                          ).map((distance) => {
                                            const active =
                                              (config.linkDistance ?? 1) ===
                                              distance;
                                            return (
                                              <button
                                                key={distance}
                                                type="button"
                                                className={`config-option ${
                                                  active ? "is-active" : ""
                                                }`}
                                                aria-pressed={active}
                                                onClick={() => {
                                                  const next = {
                                                    ...config,
                                                    linkDistance: distance,
                                                  };
                                                  setConfigDraft(next);
                                                  if (
                                                    lobbyHost &&
                                                    expandedGameId
                                                  ) {
                                                    syncLobbyConfig(
                                                      expandedGameId,
                                                      next,
                                                    );
                                                  }
                                                }}
                                              >
                                                {distance === 1
                                                  ? "1 kratka"
                                                  : "2 kratki"}
                                              </button>
                                            );
                                          })}
                                        </div>
                                        <p className="config-note">
                                           {t("Domyślnie 1 kratka (pion, poziom, ukos). „2 kratki” pozwala łączyć kropki oddalone o dwie kratki.")} </p>
                                      </div>
                                    )}

                                    {showSeries && (
                                      <div className="config-field">
                                        <span className="config-label">
                                           {t("Seria do wygranych")} </span>
                                        <div
                                          className="config-options"
                                          role="group"
                                          aria-label={t("Seria do wygranych")}
                                        >
                                          {KOLKO_TARGETS.map((target) => {
                                            const active =
                                              (config.targetWins ??
                                                KOLKO_DEFAULT_TARGET) ===
                                              target;
                                            return (
                                              <button
                                                key={target}
                                                type="button"
                                                className={`config-option ${active ? "is-active" : ""}`}
                                                aria-pressed={active}
                                                onClick={() => {
                                                  const next = {
                                                    ...config,
                                                    targetWins: target,
                                                  };
                                                  setConfigDraft(next);
                                                  if (
                                                    lobbyHost &&
                                                    expandedGameId
                                                  ) {
                                                    syncLobbyConfig(
                                                      expandedGameId,
                                                      next,
                                                    );
                                                  }
                                                }}
                                              >
                                                {target}
                                              </button>
                                            );
                                          })}
                                        </div>
                                        <p className="config-note">
                                           {t("Kolejna runda: zaczynający i znaki się zamieniają. Remis nie daje punktu.")} </p>
                                      </div>
                                    )}

                                    {showFleet && (
                                      <div className="config-field">
                                        <span className="config-label">
                                           {t("Wariant floty")} </span>
                                        <select
                                          className="config-difficulty"
                                          value={
                                            config.fleetVariant ?? "classic"
                                          }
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
                                          aria-label={t("Wariant floty Statków")}
                                        >
                                          {STATKI_FLEET_VARIANTS.map(
                                            (variant) => (
                                              <option
                                                key={variant.id}
                                                value={variant.id}
                                              >
                                                {variant.name} — {variant.hint}
                                              </option>
                                            ),
                                          )}
                                        </select>
                                        <p className="config-note">
                                           {t("Domyślnie klasyczna: 5 statków 5/4/3/3/2 (17 pól). Kształty: 10 statków 4/3/3/2/2/2/1/1/1/1 (20 pól), każdy zbudowany z pól stykających się bokami.")} </p>
                                      </div>
                                    )}

                                    {showLobbyLineup && (
                                      <div
                                        className="config-lineup"
                                        role="group"
                                        aria-label={t("Wybierz skład gry")}
                                      >
                                        <span className="config-label">
                                           {t("Wybierz skład gry — kto z gości zagra (miejsca 2–")} {Math.max(1, lobbyGuestSlots + 1)})
                                        </span>
                                        {lobbyGuests.length === 0 ? (
                                          <p className="config-note">
                                             {t("Brak gości w saloniku — brakujące miejsca zajmie AI.")} </p>
                                        ) : (
                                          <ul className="config-lineup-list">
                                            {lobbyGuests.map((guest) => {
                                              const checked = guest.seat >= 1;
                                              const full =
                                                !checked &&
                                                lobbySeatedGuests.length >=
                                                  lobbyGuestSlots;
                                              return (
                                                <li key={guest.id}>
                                                  <button
                                                    type="button"
                                                    role="checkbox"
                                                    aria-checked={checked}
                                                    className={`config-lineup-row ${checked ? "is-checked" : ""}`}
                                                    disabled={
                                                      full || !guest.connected
                                                    }
                                                    onClick={() =>
                                                      toggleLobbyGuest(
                                                        guest.id,
                                                      )
                                                    }
                                                  >
                                                    <span
                                                      className="config-lineup-check"
                                                      aria-hidden="true"
                                                    >
                                                      {checked ? "✓" : ""}
                                                    </span>
                                                    <strong>
                                                      {guest.name}
                                                    </strong>
                                                    <small>
                                                      {checked
                                                        ? t(
                                                            "(gość) Miejsce {number} — gra",
                                                            { number: guest.seat + 1 },
                                                          )
                                                        : t("(gość) W saloniku (obserwator)")}
                                                    </small>
                                                  </button>
                                                </li>
                                              );
                                            })}
                                          </ul>
                                        )}
                                        <p className="config-note">
                                           {t("Niewybrani goście zostają w saloniku jako obserwatorzy i zagrają w kolejnej rundzie.")} </p>
                                      </div>
                                    )}

                                    {showMemorySoloNote && (
                                      <p className="config-note">
                                         {t("Tryb solo: grasz sam, bez AI.")} </p>
                                    )}

                                    {showChinczykEnd && (
                                      <p className="config-note">
                                        {effectiveMode === "komputer"
                                          ? t("Wygrywa pierwszy gracz, który wprowadzi wszystkie 4 pionki do domu.")
                                          : effectiveMode === "hotseat"
                                            ? t("Gra na jednym urządzeniu, gracze na zmianę.")
                                            : t("Gość, który opuści grę w trakcie partii, oddaje walkowerem — jego pionki znikają, a gra toczy się dalej między pozostałymi.")}
                                      </p>
                                    )}

                                    {showKapitanNote && (
                                      <p className="config-note">
                                        {effectiveMode === "komputer"
                                          ? t("Kapitan: 5 kości, 3 rzuty, liczba rund: {rounds}. Wygrywa najwyższa suma ładunku.", { rounds: normalizeKapitanRounds(config.rounds) })
                                          : effectiveMode === "hotseat"
                                            ? t("Gra na jednym urządzeniu, gracze na zmianę.")
                                            : t("Gość, który opuści grę w trakcie partii, oddaje walkowerem — wygrywa przeciwnik.")}
                                      </p>
                                    )}
                                  </section>
                                )}

                                <div className="config-footer">
                                  <p className="config-summary">
                                     {t("Zagrają:")} <strong>{zagraja}</strong>
                                  </p>
                                  <button
                                    type="button"
                                    className="button button-green config-start"
                                    disabled={!canStart}
                                    onClick={() => {
                                      if (config) {
                                        onPickGame(activeGame.id, config);
                                      }
                                    }}
                                  >
                                     {t("Rozpocznij grę")} </button>
                                </div>
                              </section>
                                                            </>
                                                          )}
                                                          {switchBlocked && (
                <p className="settings-note" role="status">
                   {t("Trwa sesja gry przez WiFi — wybór gry wróci po zakończeniu połączenia.")} </p>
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
