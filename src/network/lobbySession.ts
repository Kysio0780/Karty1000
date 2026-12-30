/**
 * Sesja wieloosobowa „salonik → gra” (SPEC 14 wersja 2).
 *
 * Jedno połączenie PeerJS (kod pokoju) obsługuje całą sesję: krok 1 (hello),
 * krok 2 (lobby z czatem), krok 3 (host wybiera grę i warianty), krok 4 (start).
 * Host jest jedynym źródłem prawdy gry i rozsyła stan filtrowany per miejsce.
 *
 * Host + maks. 3 gości. Pan: 4 miejsca (host + 3 gości), Tysiąc: 3 miejsca
 * (host + 2 gości). Nadmiarowy gość dostaje odmowę.
 */
import {
  chooseAIAction,
  createGame,
  filterStateForClient,
  gameReducer,
  isGameState,
  type AIDifficulty,
  type Card,
  type GameAction,
  type GameState,
} from "../game";
import {
  choosePanAIAction,
  createPanGame,
  panReducer,
  type PanAction,
  type PanGameState,
} from "../pan/pan";
import { isPanGameState } from "../pan/storage";
import {
  chooseKierkiAIAction,
  chooseKierkiPass,
  createKierkiGame,
  filterKierkiForSeat,
  kierkiReducer,
  type KierkiAction,
  type KierkiGameState,
} from "../kierki/kierki";
import { isKierkiGameState } from "../kierki/storage";
import {
  chooseMemoryAIAction,
  createMemoryGame,
  memoryReducer,
  type MemoryAction,
  type MemoryGameState,
} from "../memory/memory";
import { isMemoryGameState } from "../memory/storage";
import {
  chooseConnectAIAction,
  createConnectGame,
  connectReducer,
  type ConnectAction,
  type ConnectGameState,
} from "../connect/connect";
import { isConnectGameState } from "../connect/storage";
import {
  chooseKolkoAIAction,
  createKolkoGame,
  KOLKO_CELLS,
  KOLKO_NEXT_ROUND_MS,
  kolkoReducer,
  normalizeKolkoDifficulty,
  normalizeKolkoTarget,
  type KolkoAction,
  type KolkoGameState,
} from "../kolko/kolko";
import { isKolkoGameState } from "../kolko/storage";
import { chooseWarcabyAIAction } from "../warcaby/ai";
import {
  createWarcabyGame,
  normalizeWarcabyDifficulty,
  warcabyReducer,
  type WarcabyAction,
  type WarcabyGameState,
} from "../warcaby/warcaby";
import { isWarcabyGameState } from "../warcaby/storage";
import { chooseWilkiAIAction } from "../wilki/ai";
import {
  createWilkiGame,
  normalizeWilkiDifficulty,
  wilkiReducer,
  wilkiSeatToMove,
  type WilkiAction,
  type WilkiGameState,
} from "../wilki/wilki";
import { isWilkiGameState } from "../wilki/storage";
import { chooseKropkiAIAction } from "../kropki/ai";
import {
  createKropkiGame,
  kropkiReducer,
  kropkiSeatToMove,
  normalizeKropkiBoardSize,
  normalizeKropkiDifficulty,
  normalizeKropkiLinkDistance,
  type KropkiAction,
  type KropkiGameState,
} from "../kropki/kropki";
import { isKropkiGameState } from "../kropki/storage";
import { chooseChinczykAIAction } from "../chinczyk/ai";
import {
  chinczykMovesForDice,
  chinczykSeatToMove,
  createChinczykGame,
  chinczykReducer,
  normalizeChinczykDifficulty,
  CHINCZYK_AUTO_MOVE_MS,
  CHINCZYK_AUTO_PASS_MS,
  type ChinczykAction,
  type ChinczykGameState,
} from "../chinczyk/chinczyk";
import { isChinczykGameState } from "../chinczyk/storage";
import { chooseKapitanAIAction } from "../kapitan/ai";
import {
  kapitanReducer,
  kapitanSeatToMove,
  createKapitanGame,
  normalizeKapitanDifficulty,
  normalizeKapitanRounds,
  KAPITAN_AI_DELAY,
  type KapitanAction,
  type KapitanGameState,
} from "../kapitan/kapitan";
import { isKapitanGameState } from "../kapitan/storage";
import {
  AI_ROLL_HOST_MARGIN_MS,
  diceAnimationEndsAt,
  diceAnimationRemaining,
  dicePauseRemaining,
} from "../components/DiceRoll";
import {
  createStatkiGame,
  statkiReducer,
  type StatkiAction,
  type StatkiFleetVariant,
  type StatkiGameState,
} from "../statki/statki";
import { isStatkiGameState } from "../statki/storage";
import { sanitizeName } from "../utils/names";
import {
  createHostRoomHub,
  joinHostRoomHub,
  type RoomHub,
} from "./peerRoom";

export type LobbyGameId =
  | "tysiac"
  | "pan"
  | "kierki"
  | "memory"
  | "connect"
  | "statki"
  | "kolko"
  | "warcaby"
  | "wilki"
  | "kropki"
  | "chinczyk"
  | "kapitan";
export type LobbyGameState =
  | GameState
  | PanGameState
  | KierkiGameState
  | MemoryGameState
  | ConnectGameState
  | StatkiGameState
  | KolkoGameState
  | WarcabyGameState
  | WilkiGameState
  | KropkiGameState
  | ChinczykGameState
  | KapitanGameState;
export type LobbyStatus = "connecting" | "connected" | "disconnected" | "playing";

export interface LobbyPlayer {
  id: string;
  name: string;
  role: "host" | "guest";
  /** Miejsce przy stole; -1 = jeszcze nieprzypisane (lobby). */
  seat: number;
  connected: boolean;
}

export interface LobbyChatEntry {
  id: string;
  kind: "chat" | "system";
  from?: string;
  text: string;
  at: number;
}

export interface LobbyGameConfig {
  gameId: LobbyGameId;
  aiLevel: AIDifficulty;
  playerCount: number;
  /** Statki: wybrany wariant floty (domyślnie klasyczna). */
  fleetVariant?: StatkiFleetVariant;
  /** Kółko i Krzyżyk: cel serii (1–5 wygranych rund, domyślnie 3). */
  targetWins?: number;
  /** SPEC 29: rola gospodarza w Wilkach i owcy (Owca / Wilki / losowo). */
  hostRole?: "O" | "W" | "random";
  /** SPEC 30: rozmiar planszy Kropek (15 albo 20, domyślnie 20). */
  boardSize?: number;
  /** SPEC 30: zasięg łączenia kropek (1 albo 2 kratki, domyślnie 1). */
  linkDistance?: number;
  /** SPEC 31: koniec gry Chińczyka (first = po wygranej pierwszego). */
  endMode?: "first" | "full";
  /** Kapitan: liczba rund partii (całkowita 1–10, domyślnie 5). */
  rounds?: number;
}

/** SPEC 23: długość odliczania startu meczu (pokaźny „Gotowy”). */
export const LOBBY_COUNTDOWN_MS = 30000;

export interface LobbyMatchSeatInfo {
  seat: number;
  name: string;
  ready: boolean;
}

/** Stan poczekalni meczu (odliczanie 30 s) widziany przez gracza. */
export interface LobbyMatchInfo {
  gameId: LobbyGameId;
  seats: LobbyMatchSeatInfo[];
  /** Lokalny znacznik czasu (ms) końca odliczania — do tykania w UI. */
  deadline: number;
  totalMs: number;
  selfSeat: number;
  selfInMatch: boolean;
  selfReady: boolean;
}

/**
 * Liczba miejsc gry respektowana w saloniku: Tysiąc = 3, Kierki = 4,
 * Connect/Statki/Kółko i Krzyżyk/Warcaby = 2 (stałe), Pan = 2–4, Memory = 1–4.
 */
export function lobbyPlayerCountFor(
  gameId: LobbyGameId,
  requested?: number,
): number {
  const wanted =
    typeof requested === "number" && Number.isFinite(requested)
      ? Math.round(requested)
      : undefined;
  if (gameId === "tysiac") return 3;
  if (gameId === "kierki") return 4;
  if (
    gameId === "connect" ||
    gameId === "statki" ||
    gameId === "kolko" ||
    gameId === "warcaby" ||
    gameId === "wilki" ||
    gameId === "kropki"
  ) {
    return 2;
  }
  if (gameId === "memory") {
    return Math.min(4, Math.max(1, wanted ?? 4));
  }
  if (gameId === "kapitan") {
    return Math.min(4, Math.max(2, wanted ?? 4));
  }
  return Math.min(4, Math.max(2, wanted ?? 4));
}

export function lobbyGameLabel(gameId: LobbyGameId): string {
  switch (gameId) {
    case "pan":
      return "Pan";
    case "kierki":
      return "Kierki";
    case "memory":
      return "Memory";
    case "connect":
      return "Connect";
    case "statki":
      return "Statki";
    case "kolko":
      return "Kółko i Krzyżyk";
    case "warcaby":
      return "Warcaby";
    case "wilki":
      return "Wilki i owca";
    case "kropki":
      return "Kropki";
    case "chinczyk":
      return "Chińczyk";
    case "kapitan":
      return "Kapitan";
    default:
      return "Tysiąc";
  }
}

export interface LobbySnapshot {
  isHost: boolean;
  code: string;
  selfName: string;
  selfId: string;
  selfSeat: number;
  status: LobbyStatus;
  players: LobbyPlayer[];
  chat: LobbyChatEntry[];
  gameConfig: LobbyGameConfig | null;
  started: boolean;
  error: string;
  /** SPEC 23: trwające odliczanie startu (poczekalnia meczu) albo null. */
  match: LobbyMatchInfo | null;
  /** SPEC 23: trwa partia, w której ten gracz nie bierze udziału (obserwator). */
  spectating: boolean;
}

export interface LobbySessionConfig {
  isHost: boolean;
  playerName: string;
  roomCode?: string;
  random: () => number;
  speed: () => "slow" | "normal" | "fast";
  onSnapshot: (snapshot: LobbySnapshot) => void;
  onJoinRequest?: (guestId: string, name: string) => void;
  onGameStart?: (gameId: LobbyGameId, state: LobbyGameState) => void;
  onGameState?: (gameId: LobbyGameId, state: LobbyGameState) => void;
  /** Gość: host wyszedł albo pokój się zamknął. */
  onHostLeft?: () => void;
  /** Gość: gospodarz odmówił wejścia — powód do pokazania graczowi. */
  onDeclined?: (reason: string) => void;
  onError?: (message: string) => void;
  onRoomReady?: (code: string) => void;
  /** Gość: host wrócił do saloniku po partii (albo odwołał mecz) — pokaż salonik. */
  onLobbyReturn?: () => void;
}

type LobbyMessage =
  | { type: "hello"; playerName: string; gameId?: string }
  | { type: "players"; players: LobbyPlayer[]; you?: string }
  | { type: "admit" }
  | { type: "chat"; id: string; from?: string; text: string; at: number }
  | { type: "system"; id: string; text: string; at: number }
  | { type: "game-select"; config: LobbyGameConfig }
  | { type: "game-start"; gameId: LobbyGameId; state: LobbyGameState; seat?: number }
  | { type: "state-update"; gameId: LobbyGameId; state: LobbyGameState }
  | { type: "action"; action: GameAction }
  | { type: "pan-action"; action: PanAction }
  | { type: "kierki-action"; action: KierkiAction }
  | { type: "memory-action"; action: MemoryAction }
  | { type: "connect-action"; action: ConnectAction }
  | { type: "statki-action"; action: StatkiAction }
  | { type: "kolko-action"; action: KolkoAction }
  | { type: "warcaby-action"; action: WarcabyAction }
  | { type: "wilki-action"; action: WilkiAction }
  | { type: "kropki-action"; action: KropkiAction }
  | { type: "chinczyk-action"; action: ChinczykAction }
  | { type: "kapitan-action"; action: KapitanAction }
  | { type: "rename"; name: string }
  | { type: "join-declined"; reason?: string }
  | {
      type: "match-state";
      match: {
        seats: LobbyMatchSeatInfo[];
        totalMs: number;
        remainingMs: number;
      } | null;
      config: LobbyGameConfig | null;
      youSeat: number;
    }
  | { type: "match-cancel"; reason?: string }
  | { type: "player-ready" }
  | { type: "lobby-return" }
  | {
      type: "lobby-sync";
      players: LobbyPlayer[];
      started: boolean;
      status: LobbyStatus;
      config: LobbyGameConfig | null;
      you: string;
      youSeat: number;
    }
  | { type: "request-lobby" };

const MAX_GUESTS = 3;
const MAX_CHAT = 200;
const speedDelay = { slow: 1700, normal: 950, fast: 320 };

interface GuestRecord {
  id: string;
  name: string;
  seat: number;
  connected: boolean;
}

export interface LobbySession {
  readonly isHost: boolean;
  getSnapshot: () => LobbySnapshot;
  admitGuest: (guestId: string) => void;
  rejectGuest: (guestId: string) => void;
  rename: (name: string) => void;
  sendChat: (text: string) => void;
  selectGame: (config: LobbyGameConfig) => void;
  /** Host: wybiera gości do składu najbliższego meczu (kolejność = miejsca 2..N). */
  setLineup: (guestIds: string[]) => void;
  startGame: () => void;
  /** Gracz przypisany do meczu: „Gotowy” w odliczaniu 30 s. */
  setReady: () => void;
  /** Host: przerwanie odliczania i powrót do wyboru składu. */
  cancelCountdown: () => void;
  /** Powrót do saloniku po partii bez zrywania połączenia (host wysyła, gość prosi). */
  returnToLobby: () => void;
  sendGameAction: (action: GameAction) => void;
  sendPanAction: (action: PanAction) => void;
  sendKierkiAction: (action: KierkiAction) => void;
  sendMemoryAction: (action: MemoryAction) => void;
  sendConnectAction: (action: ConnectAction) => void;
  sendStatkiAction: (action: StatkiAction) => void;
  sendKolkoAction: (action: KolkoAction) => void;
  sendWarcabyAction: (action: WarcabyAction) => void;
  sendWilkiAction: (action: WilkiAction) => void;
  sendKropkiAction: (action: KropkiAction) => void;
  sendChinczykAction: (action: ChinczykAction) => void;
  sendKapitanAction: (action: KapitanAction) => void;
  destroy: () => void;
}

export function createLobbySession(config: LobbySessionConfig): LobbySession {
  const isHost = config.isHost;
  let destroyed = false;
  let status: LobbyStatus = "connecting";
  let code = config.roomCode ?? "";
  let selfName = sanitizeName(config.playerName, isHost ? "Gospodarz" : "Gość");
  let selfSeat = 0;
  let selfId = isHost ? "host" : "";
  let pendingGame: LobbyGameConfig | null = null;
  let started = false;
  let error = "";
  let tysiac: GameState | null = null;
  let pan: PanGameState | null = null;
  let kierki: KierkiGameState | null = null;
  let memory: MemoryGameState | null = null;
  let connect: ConnectGameState | null = null;
  let statki: StatkiGameState | null = null;
  let kolko: KolkoGameState | null = null;
  let warcaby: WarcabyGameState | null = null;
  let wilki: WilkiGameState | null = null;
  let kropki: KropkiGameState | null = null;
  let chinczyk: ChinczykGameState | null = null;
  let kapitan: KapitanGameState | null = null;
  let timer: number | null = null;
  // Host: znacznik performance.now() klatki końcowej animacji ostatniego
  // rzutu AI (Kapitan / Chińczyk). Następna akcja AI czeka 2 s od tego
  // momentu; 0 = brak aktywnej pauzy. Reset przy nowej partii, powrocie do
  // saloniku i zniszczeniu sesji.
  let kapitanAiRollEndAt = 0;
  let chinczykAiRollEndAt = 0;
  // Host Chińczyka: znacznik klatki końcowej animacji ostatniego rzutu
  // (każdego miejsca) — auto-ruch i pas człowieka czekają do niego.
  let chinczykRollEndAt = 0;

  interface HostMatchSeat {
    seat: number;
    guestId: string | null;
    name: string;
    ready: boolean;
  }
  interface HostMatch {
    config: LobbyGameConfig;
    seats: HostMatchSeat[];
    deadline: number;
  }
  interface GuestMatch {
    config: LobbyGameConfig;
    seats: LobbyMatchSeatInfo[];
    totalMs: number;
    localDeadline: number;
  }
  let hostMatch: HostMatch | null = null;
  let guestMatch: GuestMatch | null = null;
  let countdownTimer: number | null = null;
  /** Kolejność gości w składzie (id); pusta = automatycznie wg kolejności wejścia. */
  let lineup: string[] = [];
  let lineupManual = false;

  const guests = new Map<string, GuestRecord>();
  const pending = new Map<string, string>();
  const chat: LobbyChatEntry[] = [];
  const seenChat = new Set<string>();
  let chatCounter = 0;
  let hub: RoomHub | null = null;

  function nextChatId(): string {
    chatCounter += 1;
    return `m${Date.now().toString(36)}-${chatCounter}`;
  }

  function players(): LobbyPlayer[] {
    if (isHost) {
      return [
        {
          id: "host",
          name: selfName,
          role: "host",
          seat: selfSeat,
          connected: true,
        },
        ...[...guests.values()].map((guest) => ({
          id: guest.id,
          name: guest.name,
          role: "guest" as const,
          seat: guest.seat,
          connected: guest.connected,
        })),
      ];
    }
    return guestPlayers;
  }

  /** Lista graczy widziana przez gościa (przysyłana przez hosta). */
  let guestPlayers: LobbyPlayer[] = [];

  function matchInfo(): LobbyMatchInfo | null {
    if (isHost) {
      if (!hostMatch) return null;
      return {
        gameId: hostMatch.config.gameId,
        seats: hostMatch.seats.map((entry) => ({
          seat: entry.seat,
          name: entry.name,
          ready: entry.ready,
        })),
        deadline: hostMatch.deadline,
        totalMs: LOBBY_COUNTDOWN_MS,
        selfSeat: 0,
        selfInMatch: hostMatch.seats.some((entry) => entry.seat === 0),
        selfReady: hostMatch.seats.some(
          (entry) => entry.seat === 0 && entry.ready,
        ),
      };
    }
    if (!guestMatch) return null;
    const mine = guestMatch.seats.find((entry) => entry.seat === selfSeat);
    return {
      gameId: guestMatch.config.gameId,
      seats: guestMatch.seats.map((entry) => ({ ...entry })),
      deadline: guestMatch.localDeadline,
      totalMs: guestMatch.totalMs,
      selfSeat,
      selfInMatch: !!mine,
      selfReady: mine?.ready ?? false,
    };
  }

  function snapshot(): LobbySnapshot {
    return {
      isHost,
      code,
      selfName,
      selfId,
      selfSeat,
      status,
      players: players(),
      chat: [...chat],
      gameConfig: pendingGame,
      started,
      error,
      match: matchInfo(),
      spectating: started && !isHost && selfSeat < 0,
    };
  }

  function push() {
    if (!destroyed) config.onSnapshot(snapshot());
  }

  function appendChat(entry: LobbyChatEntry) {
    if (seenChat.has(entry.id)) return;
    seenChat.add(entry.id);
    chat.push(entry);
    while (chat.length > MAX_CHAT) chat.shift();
  }

  function system(text: string) {
    const entry: LobbyChatEntry = {
      id: nextChatId(),
      kind: "system",
      text,
      at: Date.now(),
    };
    appendChat(entry);
    if (isHost) {
      hub?.send({ type: "system", id: entry.id, text: entry.text, at: entry.at });
    }
    push();
  }

  function broadcastPlayers() {
    if (!isHost) return;
    const list = players();
    for (const guest of guests.values()) {
      hub?.sendTo(guest.id, { type: "players", players: list, you: guest.id });
    }
    push();
  }

  function sendToGuests(message: LobbyMessage, exceptId?: string) {
    for (const guest of guests.values()) {
      if (guest.id === exceptId) continue;
      hub?.sendTo(guest.id, message);
    }
  }

  function humanSeats(): Set<number> {
    const seats = new Set<number>([0]);
    for (const guest of guests.values()) {
      if (guest.seat >= 0 && guest.connected) seats.add(guest.seat);
    }
    return seats;
  }

  function aiLevelForSeat(seat: number): AIDifficulty {
    if (tysiac?.aiLevels?.[seat]) return tysiac.aiLevels[seat] as AIDifficulty;
    if (pan?.aiLevels?.[Math.max(0, seat - 1)]) {
      return pan.aiLevels[Math.max(0, seat - 1)] as AIDifficulty;
    }
    if (kierki?.aiLevels?.[Math.max(0, seat - 1)]) {
      return kierki.aiLevels[Math.max(0, seat - 1)] as AIDifficulty;
    }
    if (memory?.aiLevels?.[Math.max(0, seat - 1)]) {
      return memory.aiLevels[Math.max(0, seat - 1)] as AIDifficulty;
    }
    if (connect?.aiLevels?.[Math.max(0, seat - 1)]) {
      return connect.aiLevels[Math.max(0, seat - 1)] as AIDifficulty;
    }
    if (kolko) {
      return normalizeKolkoDifficulty(
        kolko.aiLevels?.[Math.max(0, seat - 1)] ??
          pendingGame?.aiLevel ??
          "medium",
      );
    }
    if (warcaby) {
      return normalizeWarcabyDifficulty(
        warcaby.aiLevels?.[Math.max(0, seat - 1)] ??
          pendingGame?.aiLevel ??
          "hard",
      );
    }
    if (wilki) {
      return normalizeWilkiDifficulty(
        wilki.aiLevels?.[Math.max(0, seat - 1)] ??
          pendingGame?.aiLevel ??
          "hard",
      );
    }
    if (kropki) {
      return normalizeKropkiDifficulty(
        kropki.aiLevels?.[Math.max(0, seat - 1)] ??
          pendingGame?.aiLevel ??
          "medium",
      );
    }
    if (chinczyk) {
      return normalizeChinczykDifficulty(
        chinczyk.aiLevels?.[Math.max(0, seat - 1)] ??
          pendingGame?.aiLevel ??
          "medium",
      );
    }
    if (kapitan) {
      return normalizeKapitanDifficulty(
        kapitan.aiLevels?.[Math.max(0, seat - 1)] ??
          pendingGame?.aiLevel ??
          "medium",
      );
    }
    return pendingGame?.aiLevel ?? "hard";
  }

  function clearTimer() {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  }

  function clearCountdownTimer() {
    if (countdownTimer !== null) {
      window.clearTimeout(countdownTimer);
      countdownTimer = null;
    }
  }

  function humanSlotsFor(config: LobbyGameConfig): number {
    return Math.max(
      0,
      lobbyPlayerCountFor(config.gameId, config.playerCount) - 1,
    );
  }

  function connectedGuestIds(): string[] {
    return [...guests.values()]
      .filter((guest) => guest.connected !== false)
      .map((guest) => guest.id);
  }

  /**
   * Rozdaje miejsca gościom wg listy `lineup` (kolejność = miejsca 2..N).
   * `fill` = automatycznie dobierz kolejnych gości na wolne miejsca; bez
   * `fill` respektujemy jawny wybór hosta (pozostali są obserwatorami).
   */
  function materializeLineup(fill: boolean) {
    const limit = pendingGame ? humanSlotsFor(pendingGame) : 0;
    const chosen = lineup.filter((id) => guests.has(id)).slice(0, limit);
    if (fill) {
      for (const id of connectedGuestIds()) {
        if (chosen.length >= limit) break;
        if (!chosen.includes(id)) chosen.push(id);
      }
    }
    lineup = chosen;
    for (const guest of guests.values()) guest.seat = -1;
    chosen.forEach((id, index) => {
      const guest = guests.get(id);
      if (guest) guest.seat = index + 1;
    });
  }

  function broadcastMatchState() {
    if (!isHost) return;
    if (!hostMatch) {
      for (const guest of guests.values()) {
        hub?.sendTo(guest.id, {
          type: "match-state",
          match: null,
          config: pendingGame,
          youSeat: guest.seat >= 0 ? guest.seat : -1,
        });
      }
      return;
    }
    const remainingMs = Math.max(0, hostMatch.deadline - Date.now());
    const seats = hostMatch.seats.map((entry) => ({
      seat: entry.seat,
      name: entry.name,
      ready: entry.ready,
    }));
    for (const guest of guests.values()) {
      const entry = hostMatch.seats.find((seat) => seat.guestId === guest.id);
      hub?.sendTo(guest.id, {
        type: "match-state",
        match: { seats, totalMs: LOBBY_COUNTDOWN_MS, remainingMs },
        config: hostMatch.config,
        youSeat: entry ? entry.seat : -1,
      });
    }
  }

  /** Przerwanie odliczania: wszyscy wracają do wyboru składu w saloniku. */
  function abortCountdown(reason?: string, silent = false) {
    if (!isHost) return;
    clearCountdownTimer();
    if (!hostMatch) return;
    hostMatch = null;
    if (!silent) {
      for (const guest of guests.values()) {
        hub?.sendTo(guest.id, { type: "match-cancel", reason });
      }
      if (reason) system(reason);
    }
    push();
  }

  function checkAllReady() {
    if (!isHost || !hostMatch || started) return;
    if (!hostMatch.seats.every((entry) => entry.ready)) return;
    clearCountdownTimer();
    hostMatch = null;
    system("Wszyscy gotowi — startujemy!");
    beginMatch();
  }

  /** Timeout 30 s: niegotowi goście wypadają z meczu (ich miejsca zajmuje AI). */
  function handleCountdownTimeout() {
    if (!isHost || destroyed || !hostMatch || started) return;
    const current = hostMatch;
    for (const entry of current.seats) {
      if (entry.seat === 0 || entry.ready) continue;
      const guest = entry.guestId ? guests.get(entry.guestId) : undefined;
      if (guest) {
        guest.seat = -1;
        lineup = lineup.filter((id) => id !== guest.id);
        system(
          `${guest.name} nie potwierdził gotowości w 30 s — miejsce ${entry.seat + 1} zajmuje AI.`,
        );
      }
    }
    // Gospodarza nie zastępujemy AI: jeśli nie kliknął „Gotowy”, i tak gra.
    hostMatch = null;
    pendingGame = { ...current.config };
    broadcastPlayers();
    beginMatch();
  }

  /** SPEC 23: koniec partii wraca do saloniku bez zrywania połączenia. */
  function hostReturnToLobby() {
    if (!isHost || destroyed) return;
    if (hostMatch) {
      abortCountdown();
    }
    if (!started) {
      push();
      return;
    }
    clearTimer();
    clearCountdownTimer();
    hostMatch = null;
    tysiac = null;
    pan = null;
    kierki = null;
    memory = null;
    connect = null;
    statki = null;
    kolko = null;
    warcaby = null;
    wilki = null;
    kropki = null;
    chinczyk = null;
    kapitan = null;
    kapitanAiRollEndAt = 0;
    chinczykAiRollEndAt = 0;
    chinczykRollEndAt = 0;
    started = false;
    status = "connected";
    error = "";
    pendingGame = null;
    lineup = [];
    lineupManual = false;
    for (const guest of guests.values()) guest.seat = -1;
    selfSeat = 0;
    for (const guest of guests.values()) {
      hub?.sendTo(guest.id, { type: "lobby-return" });
    }
    system(
      "Koniec partii — wracamy do saloniku. Host wybierze kolejną grę.",
    );
    broadcastPlayers();
    push();
  }

  function delayFor(kind: "talon" | "normal"): number {
    const base = kind === "talon" ? 1400 : 950;
    return Math.max(base, speedDelay[config.speed()]);
  }

  /** Tworzy partię i wysyła game-start przypisanym; obserwatorzy zostają w saloniku. */
  function beginMatch() {
    if (!isHost || destroyed || started || !pendingGame) return;
    // Nowa partia startuje bez pauzy AI po starym rzucie.
    kapitanAiRollEndAt = 0;
    chinczykAiRollEndAt = 0;
    chinczykRollEndAt = 0;
    const gameConfig = { ...pendingGame };
    const slots = lobbyPlayerCountFor(gameConfig.gameId, gameConfig.playerCount);
    pendingGame = { ...gameConfig, playerCount: slots };
    const bySeat = new Map<number, string>();
    for (const guest of guests.values()) {
      if (guest.seat >= 1 && guest.seat < slots && guest.connected) {
        bySeat.set(guest.seat, guest.name);
      }
    }
    const guestName = (seat: number): string | undefined => bySeat.get(seat);
    if (gameConfig.gameId === "tysiac") {
      const state = createGame(config.random, selfName, gameConfig.aiLevel);
      state.playerNames = [
        selfName,
        guestName(1) ?? state.playerNames[1],
        guestName(2) ?? state.playerNames[2],
      ];
      tysiac = state;
    } else if (gameConfig.gameId === "pan") {
      const levels: AIDifficulty[] = Array.from(
        { length: 3 },
        () => gameConfig.aiLevel,
      );
      const state = createPanGame(
        config.random,
        selfName,
        gameConfig.aiLevel,
        4,
        levels,
      );
      state.playerNames = [0, 1, 2, 3].map(
        (seat) =>
          (seat === 0 ? selfName : guestName(seat)) ?? state.playerNames[seat],
      );
      pan = state;
    } else if (gameConfig.gameId === "connect") {
      const levels: AIDifficulty[] = [gameConfig.aiLevel];
      const state = createConnectGame(
        config.random,
        selfName,
        gameConfig.aiLevel,
        levels,
      );
      state.playerNames = [selfName, guestName(1) ?? state.playerNames[1]];
      connect = state;
    } else if (gameConfig.gameId === "kolko") {
      const level = normalizeKolkoDifficulty(gameConfig.aiLevel);
      const state = createKolkoGame(
        config.random,
        selfName,
        level,
        [level],
        { targetWins: normalizeKolkoTarget(gameConfig.targetWins) },
      );
      state.playerNames = [selfName, guestName(1) ?? state.playerNames[1]];
      kolko = state;
    } else if (gameConfig.gameId === "warcaby") {
      const level = normalizeWarcabyDifficulty(gameConfig.aiLevel);
      const state = createWarcabyGame(
        config.random,
        selfName,
        level,
        [level],
      );
      state.playerNames = [selfName, guestName(1) ?? state.playerNames[1]];
      warcaby = state;
    } else if (gameConfig.gameId === "wilki") {
      const level = normalizeWilkiDifficulty(gameConfig.aiLevel);
      // SPEC 29: role losuje host RAZ na starcie meczu (albo wybiera jawnie);
      // gość dostaje drugą rolę w state, więc obie strony grają tę samą partię.
      const roleForSeat0 =
        gameConfig.hostRole === "O" || gameConfig.hostRole === "W"
          ? gameConfig.hostRole
          : undefined;
      const state = createWilkiGame(
        config.random,
        selfName,
        level,
        [level],
        { roleForSeat0 },
      );
      state.playerNames = [selfName, guestName(1) ?? state.playerNames[1]];
      wilki = state;
    } else if (gameConfig.gameId === "kropki") {
      const level = normalizeKropkiDifficulty(gameConfig.aiLevel);
      const state = createKropkiGame(
        config.random,
        selfName,
        level,
        [level],
        {
          boardSize: normalizeKropkiBoardSize(gameConfig.boardSize),
          linkDistance: normalizeKropkiLinkDistance(gameConfig.linkDistance),
        },
      );
      state.playerNames = [selfName, guestName(1) ?? state.playerNames[1]];
      kropki = state;
    } else if (gameConfig.gameId === "chinczyk") {
      const level = normalizeChinczykDifficulty(gameConfig.aiLevel);
      const playerCount = lobbyPlayerCountFor("chinczyk", gameConfig.playerCount);
      const state = createChinczykGame(config.random, selfName, level, [level], {
        playerCount,
        humanSeats: [0],
        endMode: gameConfig.endMode === "full" ? "full" : "first",
      });
      // Miejsca przyjętych gości dostają swoje imiona i są ludzkie; resztę gra AI.
      const humans: number[] = [0];
      for (const guest of guests.values()) {
        if (guest.seat >= 1 && guest.seat < playerCount && guest.connected) {
          state.seats[guest.seat].name = guest.name;
          humans.push(guest.seat);
        }
      }
      state.humanSeats = humans;
      chinczyk = state;
    } else if (gameConfig.gameId === "kapitan") {
      const level = normalizeKapitanDifficulty(gameConfig.aiLevel);
      const playerCount = lobbyPlayerCountFor("kapitan", gameConfig.playerCount);
      const state = createKapitanGame(
        config.random,
        selfName,
        level,
        Array.from({ length: Math.max(0, playerCount - 1) }, () => level),
        {
          playerCount,
          humanSeats: [0],
          totalRounds: normalizeKapitanRounds(gameConfig.rounds),
        },
      );
      // Miejsca przyjętych gości dostają swoje imiona i są ludzkie; resztę gra AI.
      const humans: number[] = [0];
      state.playerNames[0] = selfName;
      for (const guest of guests.values()) {
        if (guest.seat >= 1 && guest.seat < playerCount && guest.connected) {
          state.playerNames[guest.seat] = guest.name;
          humans.push(guest.seat);
        }
      }
      state.humanSeats = [...humans].sort((a, b) => a - b);
      kapitan = state;
    } else if (gameConfig.gameId === "statki") {
      const state = createStatkiGame(
        config.random,
        selfName,
        gameConfig.aiLevel,
        [gameConfig.aiLevel],
        { pvp: true, variant: gameConfig.fleetVariant ?? "classic" },
      );
      state.playerNames = [selfName, guestName(1) ?? state.playerNames[1]];
      statki = state;
    } else if (gameConfig.gameId === "memory") {
      const levels: AIDifficulty[] = Array.from(
        { length: 3 },
        () => gameConfig.aiLevel,
      );
      const state = createMemoryGame(
        config.random,
        selfName,
        gameConfig.aiLevel,
        4,
        levels,
      );
      state.playerNames = [0, 1, 2, 3].map(
        (seat) =>
          (seat === 0 ? selfName : guestName(seat)) ?? state.playerNames[seat],
      );
      memory = state;
    } else {
      const levels: AIDifficulty[] = Array.from(
        { length: 3 },
        () => gameConfig.aiLevel,
      );
      const state = createKierkiGame(
        config.random,
        selfName,
        gameConfig.aiLevel,
        levels,
      );
      state.playerNames = [0, 1, 2, 3].map(
        (seat) =>
          (seat === 0 ? selfName : guestName(seat)) ?? state.playerNames[seat],
      );
      kierki = state;
    }
    started = true;
    status = "playing";
    clearCountdownTimer();
    hostMatch = null;
    system("Gra się rozpoczyna.");
    broadcastPlayers();
    for (const guest of guests.values()) {
      const seated = guest.seat >= 1 && guest.seat < slots;
      if (!seated) {
        // Obserwator / gracz zastąpiony przez AI zostaje w saloniku.
        hub?.sendTo(guest.id, {
          type: "lobby-sync",
          players: players(),
          started: true,
          status: "playing",
          config: pendingGame,
          you: guest.id,
          youSeat: -1,
        });
        continue;
      }
      if (tysiac) {
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "tysiac",
          state: filterStateForClient(tysiac, guest.seat),
          seat: guest.seat,
        });
      } else if (pan) {
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "pan",
          state: filterPanForSeat(pan, guest.seat),
          seat: guest.seat,
        });
      } else if (kierki) {
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "kierki",
          state: filterKierkiForSeat(kierki, guest.seat),
          seat: guest.seat,
        });
      } else if (memory) {
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "memory",
          state: filterMemoryForGuest(memory),
          seat: guest.seat,
        });
      } else if (connect) {
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "connect",
          state: filterConnectForGuest(connect),
          seat: guest.seat,
        });
      } else if (statki) {
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "statki",
          state: filterStatkiForSeat(statki, guest.seat),
          seat: guest.seat,
        });
      } else if (kolko) {
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "kolko",
          state: filterKolkoForGuest(kolko),
          seat: guest.seat,
        });
      } else if (warcaby) {
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "warcaby",
          state: filterWarcabyForGuest(warcaby),
          seat: guest.seat,
        });
      } else if (wilki) {
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "wilki",
          state: filterWilkiForGuest(wilki),
          seat: guest.seat,
        });
      } else if (kropki) {
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "kropki",
          state: filterKropkiForGuest(kropki),
          seat: guest.seat,
        });
      } else if (chinczyk) {
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "chinczyk",
          state: filterChinczykForGuest(chinczyk),
          seat: guest.seat,
        });
      } else if (kapitan) {
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "kapitan",
          state: filterKapitanForGuest(kapitan),
          seat: guest.seat,
        });
      }
    }
    push();
    if (tysiac) {
      config.onGameStart?.("tysiac", tysiac);
      scheduleTysiac();
    } else if (pan) {
      config.onGameStart?.("pan", pan);
      schedulePan();
    } else if (kierki) {
      config.onGameStart?.("kierki", kierki);
      scheduleKierki();
    } else if (memory) {
      config.onGameStart?.("memory", memory);
      scheduleMemory();
    } else if (connect) {
      config.onGameStart?.("connect", connect);
      scheduleConnect();
    } else if (statki) {
      config.onGameStart?.("statki", statki);
    } else if (kolko) {
      config.onGameStart?.("kolko", kolko);
      scheduleKolko();
    } else if (warcaby) {
      config.onGameStart?.("warcaby", warcaby);
      scheduleWarcaby();
    } else if (wilki) {
      config.onGameStart?.("wilki", wilki);
      scheduleWilki();
    } else if (kropki) {
      config.onGameStart?.("kropki", kropki);
      scheduleKropki();
    } else if (chinczyk) {
      config.onGameStart?.("chinczyk", chinczyk);
      scheduleChinczyk();
    } else if (kapitan) {
      config.onGameStart?.("kapitan", kapitan);
      scheduleKapitan();
    }
  }

  function broadcastTysiac() {
    if (!tysiac) return;
    for (const guest of guests.values()) {
      if (guest.seat < 0 || guest.seat > 2 || !guest.connected) continue;
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "tysiac",
        state: filterStateForClient(tysiac, guest.seat),
      });
    }
    config.onGameState?.("tysiac", tysiac);
    push();
  }

  function broadcastPan() {
    if (!pan) return;
    for (const guest of guests.values()) {
      if (guest.seat < 0 || guest.seat >= pan.playerCount || !guest.connected) {
        continue;
      }
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "pan",
        state: filterPanForSeat(pan, guest.seat),
      });
    }
    config.onGameState?.("pan", pan);
    push();
  }

  /** Host: AI gra po kolei + automatyczne zebranie lewy w Tysiącu. */
  function scheduleTysiac() {
    clearTimer();
    if (!isHost || !tysiac || !started) return;
    if (tysiac.phase === "trickEnd") {
      timer = window.setTimeout(() => {
        timer = null;
        if (!tysiac || destroyed) return;
        tysiac = gameReducer(tysiac, { type: "COLLECT" } as GameAction);
        broadcastTysiac();
        scheduleTysiac();
      }, Math.max(900, delayFor("normal")));
      return;
    }
    if (tysiac.phase === "roundEnd" || tysiac.phase === "gameOver") return;
    const turn = tysiac.turn;
    if (humanSeats().has(turn)) return;
    const action = chooseAIAction(tysiac, {
      level: aiLevelForSeat(turn),
      random: config.random,
    });
    if (!action) return;
    timer = window.setTimeout(() => {
      timer = null;
      if (!tysiac || destroyed) return;
      tysiac = gameReducer(tysiac, action);
      broadcastTysiac();
      scheduleTysiac();
    }, delayFor(tysiac.phase === "talon" ? "talon" : "normal"));
  }

  function schedulePan() {
    clearTimer();
    if (!isHost || !pan || !started) return;
    if (pan.phase !== "playing") return;
    const seat = pan.turn;
    if (humanSeats().has(seat)) return;
    const action = choosePanAIAction(pan, seat, aiLevelForSeat(seat));
    if (!action) return;
    timer = window.setTimeout(() => {
      timer = null;
      if (!pan || destroyed) return;
      pan = panReducer(pan, action);
      broadcastPan();
      schedulePan();
    }, Math.max(650, delayFor("normal")));
  }

  function broadcastKierki() {
    if (!kierki) return;
    for (const guest of guests.values()) {
      if (guest.seat < 0 || guest.seat >= kierki.playerCount || !guest.connected) {
        continue;
      }
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "kierki",
        state: filterKierkiForSeat(kierki, guest.seat),
      });
    }
    config.onGameState?.("kierki", kierki);
    push();
  }

  /** Host: AI Kierków przekazuje karty po kolei i zagrywa w swojej turze. */
  function scheduleKierki() {
    clearTimer();
    if (!isHost || !kierki || !started) return;
    if (kierki.phase === "roundEnd" || kierki.phase === "gameOver") return;
    if (kierki.phase === "passing") {
      let seat = -1;
      let action: KierkiAction | null = null;
      for (let candidate = 0; candidate < kierki.playerCount; candidate++) {
        if (humanSeats().has(candidate) || kierki.passed[candidate]) continue;
        const passAction = chooseKierkiPass(
          kierki,
          candidate,
          aiLevelForSeat(candidate),
          config.random,
        );
        if (passAction) {
          seat = candidate;
          action = passAction;
          break;
        }
      }
      if (!action || seat < 0) return;
      const chosen = action;
      timer = window.setTimeout(() => {
        timer = null;
        if (!kierki || destroyed) return;
        kierki = kierkiReducer(kierki, chosen, config.random);
        broadcastKierki();
        scheduleKierki();
      }, Math.max(650, delayFor("normal") - 250));
      return;
    }
    const seat = kierki.turn;
    if (humanSeats().has(seat)) return;
    const action = chooseKierkiAIAction(
      kierki,
      seat,
      aiLevelForSeat(seat),
      config.random,
    );
    if (!action) return;
    timer = window.setTimeout(() => {
      timer = null;
      if (!kierki || destroyed) return;
      kierki = kierkiReducer(kierki, action, config.random);
      broadcastKierki();
      scheduleKierki();
    }, Math.max(650, delayFor("normal")));
  }

  function broadcastMemory() {
    if (!memory) return;
    const publicState = filterMemoryForGuest(memory);
    for (const guest of guests.values()) {
      if (guest.seat < 0 || guest.seat >= memory.playerCount || !guest.connected) {
        continue;
      }
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "memory",
        state: publicState,
      });
    }
    config.onGameState?.("memory", memory);
    push();
  }

  /**
   * Host: AI Memory odkrywa karty w tempie (dwa odkrycia osobno) i po
   * chybieniu sam zamyka próbę (RESOLVE). Ruch człowieka czeka na jego akcję.
   */
  function scheduleMemory() {
    clearTimer();
    if (!isHost || !memory || !started) return;
    if (memory.phase === "gameOver") return;
    if (memory.phase === "resolve") {
      timer = window.setTimeout(() => {
        timer = null;
        if (!memory || destroyed) return;
        memory = memoryReducer(memory, { type: "RESOLVE" });
        broadcastMemory();
        scheduleMemory();
      }, Math.max(700, delayFor("normal")));
      return;
    }
    const seat = memory.turn;
    if (humanSeats().has(seat)) return;
    const action = chooseMemoryAIAction(
      memory,
      seat,
      aiLevelForSeat(seat),
      config.random,
    );
    if (!action) return;
    timer = window.setTimeout(() => {
      timer = null;
      if (!memory || destroyed) return;
      memory = memoryReducer(memory, action);
      broadcastMemory();
      scheduleMemory();
    }, Math.max(650, delayFor("normal")));
  }

  function applyMemory(action: MemoryAction) {
    if (!memory) return;
    const next = memoryReducer(memory, action);
    if (next === memory) return;
    memory = next;
    broadcastMemory();
    scheduleMemory();
  }

  function broadcastConnect() {
    if (!connect) return;
    const publicState = filterConnectForGuest(connect);
    for (const guest of guests.values()) {
      if (guest.seat < 0 || guest.seat >= connect.playerCount || !guest.connected) {
        continue;
      }
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "connect",
        state: publicState,
      });
    }
    config.onGameState?.("connect", connect);
    push();
  }

  /** Host: AI Connect (np. po rozłączeniu gościa) wrzuca żeton w tempie. */
  function scheduleConnect() {
    clearTimer();
    if (!isHost || !connect || !started) return;
    if (connect.phase !== "playing") return;
    const seat = connect.turn;
    if (humanSeats().has(seat)) return;
    const action = chooseConnectAIAction(
      connect,
      seat,
      aiLevelForSeat(seat),
      config.random,
    );
    if (!action) return;
    timer = window.setTimeout(() => {
      timer = null;
      if (!connect || destroyed) return;
      connect = connectReducer(connect, action);
      broadcastConnect();
      scheduleConnect();
    }, Math.max(650, delayFor("normal")));
  }

  function applyConnect(action: ConnectAction) {
    if (!connect) return;
    const next = connectReducer(connect, action);
    if (next === connect) return;
    connect = next;
    broadcastConnect();
    scheduleConnect();
  }

  function broadcastKolko() {
    if (!kolko) return;
    const publicState = filterKolkoForGuest(kolko);
    for (const guest of guests.values()) {
      if (guest.seat < 0 || guest.seat >= kolko.playerCount || !guest.connected) {
        continue;
      }
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "kolko",
        state: publicState,
      });
    }
    config.onGameState?.("kolko", kolko);
    push();
  }

  /**
   * Host: po rundzie (wygrana/remis) zatwierdza nową rundę po przerwie na
   * animację linii; w rundzie gra za AI, gdy miejsce należy do rozłączonego
   * gościa (albo w ogóle nie ma gościa).
   */
  function scheduleKolko() {
    clearTimer();
    if (!isHost || !kolko || !started) return;
    if (kolko.phase === "gameOver") return;
    if (kolko.phase === "roundOver") {
      timer = window.setTimeout(() => {
        timer = null;
        if (!kolko || destroyed) return;
        kolko = kolkoReducer(kolko, { type: "NEXT_ROUND" });
        broadcastKolko();
        scheduleKolko();
      }, KOLKO_NEXT_ROUND_MS);
      return;
    }
    const seat = kolko.turn;
    if (humanSeats().has(seat)) return;
    const action = chooseKolkoAIAction(
      kolko,
      seat,
      aiLevelForSeat(seat),
      config.random,
    );
    if (!action) return;
    timer = window.setTimeout(() => {
      timer = null;
      if (!kolko || destroyed) return;
      kolko = kolkoReducer(kolko, action);
      broadcastKolko();
      scheduleKolko();
    }, Math.max(650, delayFor("normal")));
  }

  function applyKolko(action: KolkoAction) {
    if (!kolko) return;
    const next = kolkoReducer(kolko, action);
    if (next === kolko) return;
    kolko = next;
    broadcastKolko();
    scheduleKolko();
  }

  function broadcastWarcaby() {
    if (!warcaby) return;
    const publicState = filterWarcabyForGuest(warcaby);
    for (const guest of guests.values()) {
      if (
        guest.seat < 0 ||
        guest.seat >= warcaby.playerCount ||
        !guest.connected
      ) {
        continue;
      }
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "warcaby",
        state: publicState,
      });
    }
    config.onGameState?.("warcaby", warcaby);
    push();
  }

  /**
   * Host Warcabów: gdy w turze jest miejsce bez człowieka (brak gościa albo
   * gość się rozłączył), ruch wykonuje AI po opóźnieniu jak w Kółku.
   */
  function scheduleWarcaby() {
    clearTimer();
    if (!isHost || !warcaby || !started) return;
    if (warcaby.phase === "gameOver") return;
    const seat = warcaby.turn;
    if (humanSeats().has(seat)) return;
    const level = aiLevelForSeat(seat);
    const snapshot = warcaby;
    timer = window.setTimeout(() => {
      timer = null;
      if (!warcaby || destroyed || warcaby !== snapshot) return;
      if (warcaby.phase !== "playing" || warcaby.turn !== seat) return;
      const action = chooseWarcabyAIAction(warcaby, level, config.random);
      if (!action) return;
      const next = warcabyReducer(warcaby, action);
      if (next === warcaby) return;
      warcaby = next;
      broadcastWarcaby();
      scheduleWarcaby();
    }, Math.max(650, delayFor("normal")));
  }

  /** Host stosuje akcję Warcabów (swoją własną albo zweryfikowaną od gościa). */
  function applyWarcaby(action: WarcabyAction) {
    if (!warcaby) return;
    const next = warcabyReducer(warcaby, action);
    if (next === warcaby) return;
    warcaby = next;
    broadcastWarcaby();
    scheduleWarcaby();
  }

  function broadcastWilki() {
    if (!wilki) return;
    const publicState = filterWilkiForGuest(wilki);
    for (const guest of guests.values()) {
      if (
        guest.seat < 0 ||
        guest.seat >= wilki.playerCount ||
        !guest.connected
      ) {
        continue;
      }
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "wilki",
        state: publicState,
      });
    }
    config.onGameState?.("wilki", wilki);
    push();
  }

  /**
   * Host Wilków i owcy: gdy w turze jest miejsce bez człowieka (brak gościa
   * albo gość się rozłączył), ruch wykonuje AI grające rolę tego miejsca
   * (`seatRoles`), po opóźnieniu jak w Kółku. Owca zawsze zaczyna.
   */
  function scheduleWilki() {
    clearTimer();
    if (!isHost || !wilki || !started) return;
    if (wilki.phase === "gameOver") return;
    const seat = wilkiSeatToMove(wilki);
    if (humanSeats().has(seat)) return;
    const level = aiLevelForSeat(seat);
    const snapshot = wilki;
    timer = window.setTimeout(() => {
      timer = null;
      if (!wilki || destroyed || wilki !== snapshot) return;
      if (wilki.phase !== "playing" || wilkiSeatToMove(wilki) !== seat) return;
      const action = chooseWilkiAIAction(wilki, level, config.random);
      if (!action) return;
      const next = wilkiReducer(wilki, action);
      if (next === wilki) return;
      wilki = next;
      broadcastWilki();
      scheduleWilki();
    }, Math.max(650, delayFor("normal")));
  }

  /**
   * SPEC 29: wyjście gościa z partii Wilków i owcy (rozłączenie albo
   * „Wyjdź” w trakcie gry) kończy ją walkowerem dla gospodarza — salonik
   * zostaje otwarty. Zwraca true, jeśli partia została zakończona.
   */
  function forfeitWilkiGuest(name: string): boolean {
    if (!wilki || wilki.phase !== "playing") return false;
    const next = wilkiReducer(wilki, { type: "ABANDON", seat: 1 });
    if (next === wilki) return false;
    wilki = next;
    broadcastWilki();
    system(`${name} opuścił grę — wygrywa ${selfName}.`);
    return true;
  }

  /** Host stosuje akcję Wilków i owcy (swoją własną albo zweryfikowaną od gościa). */
  function applyWilki(action: WilkiAction) {
    if (!wilki) return;
    const next = wilkiReducer(wilki, action);
    if (next === wilki) return;
    wilki = next;
    broadcastWilki();
    scheduleWilki();
  }

  function broadcastKropki() {
    if (!kropki) return;
    const publicState = filterKropkiForGuest(kropki);
    for (const guest of guests.values()) {
      if (
        guest.seat < 0 ||
        guest.seat >= kropki.playerCount ||
        !guest.connected
      ) {
        continue;
      }
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "kropki",
        state: publicState,
      });
    }
    config.onGameState?.("kropki", kropki);
    push();
  }

  /**
   * Host Kropek: gdy w turze jest miejsce bez człowieka (brak gościa albo
   * gość się rozłączył), kropkę stawia AI grające kolorem tego miejsca.
   */
  function scheduleKropki() {
    clearTimer();
    if (!isHost || !kropki || !started) return;
    if (kropki.phase === "gameOver") return;
    const seat = kropkiSeatToMove(kropki);
    if (humanSeats().has(seat)) return;
    const level = aiLevelForSeat(seat);
    const snapshot = kropki;
    timer = window.setTimeout(() => {
      timer = null;
      if (!kropki || destroyed || kropki !== snapshot) return;
      if (kropki.phase !== "playing" || kropkiSeatToMove(kropki) !== seat) {
        return;
      }
      const action = chooseKropkiAIAction(kropki, level, config.random);
      if (!action) return;
      const next = kropkiReducer(kropki, action);
      if (next === kropki) return;
      kropki = next;
      broadcastKropki();
      scheduleKropki();
    }, Math.max(650, delayFor("normal")));
  }

  /**
   * Wyjście gościa z partii Kropek (rozłączenie albo „Wyjdź” w trakcie gry)
   * kończy ją walkowerem dla gospodarza — salonik zostaje otwarty.
   */
  function forfeitKropkiGuest(name: string): boolean {
    if (!kropki || kropki.phase !== "playing") return false;
    const next = kropkiReducer(kropki, { type: "ABANDON", seat: 1 });
    if (next === kropki) return false;
    kropki = next;
    broadcastKropki();
    system(`${name} opuścił grę — wygrywa ${selfName}.`);
    return true;
  }

  /** Host stosuje akcję Kropek (swoją własną albo zweryfikowaną od gościa). */
  function applyKropki(action: KropkiAction) {
    if (!kropki) return;
    const next = kropkiReducer(kropki, action);
    if (next === kropki) return;
    kropki = next;
    broadcastKropki();
    scheduleKropki();
  }

  function broadcastChinczyk() {
    if (!chinczyk) return;
    const publicState = filterChinczykForGuest(chinczyk);
    for (const guest of guests.values()) {
      if (
        guest.seat < 0 ||
        guest.seat >= chinczyk.playerCount ||
        !guest.connected
      ) {
        continue;
      }
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "chinczyk",
        state: publicState,
      });
    }
    config.onGameState?.("chinczyk", chinczyk);
    push();
  }

  /**
   * Host Chińczyka jest autorytetem stanu (SPEC 31): losuje kość za gościa
   * i AI, pasuje przy braku ruchów, wykonuje ruch przy jedynym wyborze, a
   * przy wielu wyborach czeka na kliknięcie człowieka (gospodarz albo gość).
   * Po każdym rzucie auto-ruch i pas czekają do klatki końcowej animacji
   * kości; po rzucie AI (miejsce bez człowieka) dodatkowo kolejna akcja AI —
   * ruch, pas, dodatkowy rzut za 6 czy przejście na następne AI — czeka
   * co najmniej 2 s od tej klatki. Rzut gościa (host losuje za niego kość)
   * i ruch gospodarza nie dostają pauzy AI, tylko koniec animacji.
   */
  function scheduleChinczyk() {
    clearTimer();
    if (!isHost || !chinczyk || !started) return;
    if (chinczyk.phase !== "playing") return;
    const seat = chinczykSeatToMove(chinczyk);
    const snapshot = chinczyk;
    const aiSeat = !humanSeats().has(seat);
    // Koniec animacji ostatniego rzutu (dla człowieka) oraz pauza AI liczone
    // od klatki końcowej animacji ostatniego rzutu AI.
    const waitAnimation = (base: number) =>
      Math.max(base, diceAnimationRemaining(chinczykRollEndAt));
    const withAiPause = (base: number) =>
      aiSeat
        ? Math.max(waitAnimation(base), dicePauseRemaining(chinczykAiRollEndAt))
        : waitAnimation(base);

    if (chinczyk.dice === null) {
      // Gospodarz (miejsce 0) rzuca sam; gości i AI losuje host.
      if (seat === 0) return;
      timer = window.setTimeout(() => {
        timer = null;
        if (!chinczyk || destroyed || chinczyk !== snapshot) return;
        if (
          chinczyk.phase !== "playing" ||
          chinczykSeatToMove(chinczyk) !== seat ||
          chinczyk.dice !== null
        ) {
          return;
        }
        const action = chooseChinczykAIAction(
          chinczyk,
          aiLevelForSeat(seat),
          config.random,
        );
        if (!action || action.type !== "ROLL") return;
        // applyChinczyk oznacza znaczniki końca animacji (także AI).
        applyChinczyk(action);
      }, withAiPause(Math.max(650, delayFor("normal"))));
      return;
    }

    const legal = chinczykMovesForDice(chinczyk, seat, chinczyk.dice);
    if (legal.length === 0) {
      // Brak ruchu: koniec tury po ~900 ms (za każdego, także gospodarza).
      timer = window.setTimeout(() => {
        timer = null;
        if (!chinczyk || destroyed || chinczyk !== snapshot) return;
        if (chinczyk.phase !== "playing" || chinczykSeatToMove(chinczyk) !== seat) {
          return;
        }
        applyChinczyk({ type: "PASS", seat });
      }, withAiPause(CHINCZYK_AUTO_PASS_MS));
      return;
    }
    if (legal.length === 1) {
      // Auto-ruch przy jedynym legalnym wyborze (SPEC: ~450 ms).
      timer = window.setTimeout(() => {
        timer = null;
        if (!chinczyk || destroyed || chinczyk !== snapshot) return;
        if (chinczyk.phase !== "playing" || chinczykSeatToMove(chinczyk) !== seat) {
          return;
        }
        applyChinczyk({ type: "MOVE", seat, pawnId: legal[0].pawnId });
      }, withAiPause(CHINCZYK_AUTO_MOVE_MS));
      return;
    }
    // Wiele wyborów: człowiek (gospodarz albo połączony gość) klika sam.
    if (!aiSeat) return;
    const level = aiLevelForSeat(seat);
    timer = window.setTimeout(() => {
      timer = null;
      if (!chinczyk || destroyed || chinczyk !== snapshot) return;
      if (chinczyk.phase !== "playing" || chinczykSeatToMove(chinczyk) !== seat) {
        return;
      }
      const action = chooseChinczykAIAction(chinczyk, level, config.random);
      if (!action) return;
      applyChinczyk(action);
    }, withAiPause(Math.max(650, delayFor("normal"))));
  }

  /**
   * Wyjście gościa z partii Chińczyka (rozłączenie albo „Wyjdź” w trakcie
   * gry) to walkower: jego pionki znikają, gra toczy się dalej, salonik
   * zostaje otwarty (SPEC 31).
   */
  function forfeitChinczykGuest(name: string, seat: number): boolean {
    if (!chinczyk || chinczyk.phase !== "playing") return false;
    const next = chinczykReducer(chinczyk, { type: "ABANDON", seat });
    if (next === chinczyk) return false;
    chinczyk = next;
    broadcastChinczyk();
    scheduleChinczyk();
    system(`${name} opuścił grę — walkower.`);
    return true;
  }

  /** Host stosuje akcję Chińczyka (swoją własną albo zweryfikowaną od gościa). */
  function applyChinczyk(action: ChinczykAction) {
    if (!chinczyk) return;
    const next = chinczykReducer(chinczyk, action);
    if (next === chinczyk) return;
    if (action.type === "ROLL") {
      // Host UI odtworzy animację od chwili wysłania stanu.
      const rollEnd =
        diceAnimationEndsAt(performance.now()) + AI_ROLL_HOST_MARGIN_MS;
      chinczykRollEndAt = rollEnd;
      // Pauza 2 s (animacja + 2 s) tylko po rzucie AI — nie po gościu/hoscie.
      if (!humanSeats().has(action.seat)) chinczykAiRollEndAt = rollEnd;
    }
    chinczyk = next;
    broadcastChinczyk();
    scheduleChinczyk();
  }

  function broadcastKapitan() {
    if (!kapitan) return;
    const publicState = filterKapitanForGuest(kapitan);
    for (const guest of guests.values()) {
      if (
        guest.seat < 0 ||
        guest.seat >= kapitan.playerCount ||
        !guest.connected
      ) {
        continue;
      }
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "kapitan",
        state: publicState,
      });
    }
    config.onGameState?.("kapitan", kapitan);
    push();
  }

  /**
   * Host Kapitana: RNG (rzuty kośćmi) należy wyłącznie do gospodarza —
   * `kapitanReducer` z `config.random`. Goście przysyłają tylko akcje.
   * Miejsca bez człowieka (brak gościa / rozłączenie) gra AI.
   * Po rzucie AI (ROLL / REROLL_CARGO) kolejna akcja AI — kolejny rzut,
   * REROLL_CARGO, CONFIRM, przejście na następne AI — czeka co najmniej
   * 2 s od klatki końcowej animacji (2 × KAPITAN_ROLL_ANIM_MS).
   */
  function scheduleKapitan() {
    clearTimer();
    if (!isHost || !kapitan || !started) return;
    if (kapitan.phase !== "playing") return;
    const seat = kapitanSeatToMove(kapitan);
    if (humanSeats().has(seat)) return;
    const level = aiLevelForSeat(seat);
    const snapshot = kapitan;
    const base = KAPITAN_AI_DELAY[config.speed()] ?? KAPITAN_AI_DELAY.normal;
    // Pauza AI liczona od klatki końcowej animacji ostatniego rzutu AI.
    const delay = Math.max(base, dicePauseRemaining(kapitanAiRollEndAt));
    timer = window.setTimeout(() => {
      timer = null;
      if (!kapitan || destroyed || kapitan !== snapshot) return;
      if (kapitan.phase !== "playing" || kapitanSeatToMove(kapitan) !== seat) {
        return;
      }
      const action = chooseKapitanAIAction(kapitan, level, config.random);
      if (!action) return;
      const next = kapitanReducer(kapitan, action, config.random);
      if (next === kapitan) return;
      if (action.type === "ROLL" || action.type === "REROLL_CARGO") {
        // Host UI odtworzy animację od chwili wysłania stanu.
        kapitanAiRollEndAt =
          diceAnimationEndsAt(performance.now()) + AI_ROLL_HOST_MARGIN_MS;
      }
      kapitan = next;
      broadcastKapitan();
      scheduleKapitan();
    }, delay);
  }

  /**
   * Wyjście gościa z partii Kapitana (rozłączenie albo „Wyjdź” w trakcie
   * gry) to walkower: miejsce wypada, gra toczy się dalej, salonik zostaje.
   */
  function forfeitKapitanGuest(name: string, seat: number): boolean {
    if (!kapitan || kapitan.phase !== "playing") return false;
    const next = kapitanReducer(kapitan, { type: "ABANDON", seat });
    if (next === kapitan) return false;
    kapitan = next;
    broadcastKapitan();
    scheduleKapitan();
    system(`${name} opuścił grę — walkower.`);
    return true;
  }

  /** Host stosuje akcję Kapitana (swoją własną albo zweryfikowaną od gościa). */
  function applyKapitan(action: KapitanAction) {
    if (!kapitan) return;
    const next = kapitanReducer(kapitan, action, config.random);
    if (next === kapitan) return;
    kapitan = next;
    broadcastKapitan();
    scheduleKapitan();
  }

  function broadcastStatki() {
    if (!statki) return;
    for (const guest of guests.values()) {
      if (guest.seat < 0 || guest.seat >= statki.playerCount || !guest.connected) {
        continue;
      }
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "statki",
        state: filterStatkiForSeat(statki, guest.seat),
      });
    }
    config.onGameState?.("statki", statki);
    push();
  }

  /** Host stosuje akcję Statków (swoją własną albo zweryfikowaną od gościa). */
  function applyStatki(action: StatkiAction) {
    if (!statki) return;
    const next = statkiReducer(statki, action);
    if (next === statki) return;
    statki = next;
    broadcastStatki();
  }

  function applyKierki(action: KierkiAction) {
    if (!kierki) return;
    const next = kierkiReducer(kierki, action, config.random);
    if (next === kierki) return;
    kierki = next;
    broadcastKierki();
    scheduleKierki();
  }

  function applyTysiac(action: GameAction) {
    if (!tysiac) return;
    const next = gameReducer(tysiac, action);
    if (next === tysiac) return;
    tysiac = next;
    broadcastTysiac();
    scheduleTysiac();
  }

  function applyPan(action: PanAction) {
    if (!pan) return;
    const next = panReducer(pan, action);
    if (next === pan) return;
    pan = next;
    broadcastPan();
    schedulePan();
  }

  function ownsTysiac(action: GameAction, seat: number): boolean {
    if (action.type === "NEXT_ROUND" || action.type === "COLLECT") return true;
    const player = (action as { player?: unknown }).player;
    return Number.isInteger(player) && player === seat;
  }

  function ownsPan(action: PanAction, seat: number): boolean {
    if (action.type === "NEXT_ROUND") return true;
    return Number.isInteger(action.player) && action.player === seat;
  }

  function ownsKierki(action: KierkiAction, seat: number): boolean {
    if (action.type === "NEXT_ROUND") return true;
    return Number.isInteger(action.player) && action.player === seat;
  }

  function ownsMemory(action: MemoryAction, seat: number): boolean {
    // RESOLVE zamyka host po timerze; gość może tylko odkrywać karty ze swojego miejsca.
    if (action.type === "RESOLVE") return false;
    return action.type === "FLIP" && Number.isInteger(action.seat) && action.seat === seat;
  }

  function ownsConnect(action: ConnectAction, seat: number): boolean {
    return (
      action.type === "DROP" &&
      Number.isInteger(action.seat) &&
      action.seat === seat
    );
  }

  /**
   * Gość Kółka i Krzyżyka może tylko postawić znak ze swojego miejsca.
   * Rozpoczęcie kolejnej rundy (NEXT_ROUND) należy do hosta (timer).
   */
  function ownsKolko(action: KolkoAction, seat: number): boolean {
    return (
      action.type === "PLACE" &&
      Number.isInteger(action.seat) &&
      action.seat === seat &&
      Number.isInteger(action.index) &&
      action.index >= 0 &&
      action.index < KOLKO_CELLS
    );
  }

  /**
   * Gość Warcabów może tylko wykonać pełny ruch własnym pionem ze swojego
   * miejsca albo poddać własną partię. Legalność pełnego ruchu (bicie
   * obowiązkowe/maksymalne, kolejność pól, tura) sprawdza reducer.
   */
  function ownsWarcaby(action: WarcabyAction, seat: number): boolean {
    if (!action || typeof action !== "object") return false;
    if (action.type === "RESIGN") {
      return Number.isInteger(action.seat) && action.seat === seat;
    }
    if (action.type !== "MOVE") return false;
    if (!Number.isInteger(action.seat) || action.seat !== seat) return false;
    if (
      !Number.isInteger(action.from) ||
      !Number.isInteger(action.to) ||
      action.from < 0 ||
      action.from >= 64 ||
      action.to < 0 ||
      action.to >= 64
    ) {
      return false;
    }
    if (
      !Array.isArray(action.path) ||
      action.path.length < 2 ||
      action.path.length > 20 ||
      !action.path.every(
        (cell) => Number.isInteger(cell) && cell >= 0 && cell < 64,
      )
    ) {
      return false;
    }
    return action.path[0] === action.from && action.path[action.path.length - 1] === action.to;
  }

  /**
   * Gość Wilków i owcy może tylko wykonać ruch własną bierką z roli swojego
   * miejsca (`seatRoles`) albo poddać własną partię. Legalność ruchu (tura,
   * kierunek, wolne ciemne pole) sprawdza reducer.
   */
  function ownsWilki(action: WilkiAction, seat: number): boolean {
    if (!action || typeof action !== "object") return false;
    if (action.type === "RESIGN" || action.type === "ABANDON") {
      return Number.isInteger(action.seat) && action.seat === seat;
    }
    if (action.type !== "MOVE") return false;
    if (!Number.isInteger(action.seat) || action.seat !== seat) return false;
    return (
      Number.isInteger(action.from) &&
      Number.isInteger(action.to) &&
      action.from >= 0 &&
      action.from < 64 &&
      action.to >= 0 &&
      action.to < 64
    );
  }

  /**
   * Gość Kropek może tylko postawić kropkę albo spasować ze swojego miejsca
   * (MOVE/PLACE/PASS/RESIGN/ABANDON wyłącznie z własnego miejsca). Legalność
   * współrzędnych i tury sprawdza reducer.
   */
  function ownsKropki(action: KropkiAction, seat: number): boolean {
    if (!action || typeof action !== "object") return false;
    if (
      action.type === "PASS" ||
      action.type === "RESIGN" ||
      action.type === "ABANDON"
    ) {
      return Number.isInteger(action.seat) && action.seat === seat;
    }
    if (action.type !== "PLACE") return false;
    if (!Number.isInteger(action.seat) || action.seat !== seat) return false;
    return (
      Number.isInteger(action.x) &&
      Number.isInteger(action.y) &&
      action.x >= 0 &&
      action.x < 20 &&
      action.y >= 0 &&
      action.y < 20
    );
  }

  /**
   * Gość Chińczyka może wykonać ruch, spasować albo poddać/partię
   * wyłącznie ze swojego miejsca. Legalność (tura, ruch, brak wyborów)
   * sprawdza reducer gospodarza.
   */
  function ownsChinczyk(action: ChinczykAction, seat: number): boolean {
    if (!action || typeof action !== "object") return false;
    if (
      action.type === "RESIGN" ||
      action.type === "ABANDON" ||
      action.type === "PASS"
    ) {
      return Number.isInteger(action.seat) && action.seat === seat;
    }
    if (action.type !== "MOVE") return false;
    if (!Number.isInteger(action.seat) || action.seat !== seat) return false;
    return (
      Number.isInteger(action.pawnId) &&
      action.pawnId >= 0 &&
      action.pawnId < 4
    );
  }

  /**
   * Gość Kapitana może wykonać akcję wyłącznie ze swojego miejsca.
   * Legalność (tura, stan kości) sprawdza reducer gospodarza.
   */
  function ownsKapitan(action: KapitanAction, seat: number): boolean {
    if (!action || typeof action !== "object") return false;
    if (
      action.type !== "ROLL" &&
      action.type !== "REROLL_CARGO" &&
      action.type !== "CONFIRM" &&
      action.type !== "RESIGN" &&
      action.type !== "ABANDON"
    ) {
      return false;
    }
    return Number.isInteger(action.seat) && action.seat === seat;
  }

  /**
   * Gość Statków może tylko potwierdzić własną flotę i strzelać ze swojego
   * miejsca. Ustawianie floty (PLACE/ADD_CELL/ROTATE/RANDOMIZE) zostaje
   * lokalne u gościa do chwili SETUP.
   */
  function ownsStatki(action: StatkiAction, seat: number): boolean {
    if (action.type === "SHOT") {
      return Number.isInteger(action.seat) && action.seat === seat;
    }
    if (action.type === "SETUP" || action.type === "READY") {
      return Number.isInteger(action.seat) && action.seat === seat;
    }
    return false;
  }


  function handleHostData(guestId: string, raw: unknown) {
    const message = parseMessage(raw);
    if (!message) return;
    switch (message.type) {
      case "hello": {
        if (guests.has(guestId)) return;
        if (started) {
          hub?.sendTo(guestId, {
            type: "join-declined",
            reason: "Gra w toku — dołączysz po jej zakończeniu, salonik zostaje otwarty.",
          });
          window.setTimeout(() => hub?.closeGuest(guestId), 300);
          return;
        }
        if (guests.size + pending.size >= MAX_GUESTS) {
          hub?.sendTo(guestId, {
            type: "join-declined",
            reason: "Stół pełny — brak wolnych miejsc.",
          });
          window.setTimeout(() => hub?.closeGuest(guestId), 300);
          return;
        }
        const name = sanitizeName(message.playerName, "Gość");
        pending.set(guestId, name);
        config.onJoinRequest?.(guestId, name);
        return;
      }
      case "chat": {
        const guest = guests.get(guestId);
        if (!guest) return;
        const text = message.text.trim().slice(0, 300);
        if (!text) return;
        const entry: LobbyChatEntry = {
          id: message.id,
          kind: "chat",
          from: guest.name,
          text,
          at: message.at,
        };
        appendChat(entry);
        sendToGuests(
          { type: "chat", id: entry.id, from: guest.name, text, at: entry.at },
          guestId,
        );
        push();
        return;
      }
      case "rename": {
        const guest = guests.get(guestId);
        if (!guest) return;
        guest.name = sanitizeName(message.name, guest.name);
        if (hostMatch) {
          const entry = hostMatch.seats.find((seat) => seat.guestId === guestId);
          if (entry) entry.name = guest.name;
          broadcastMatchState();
        }
        broadcastPlayers();
        return;
      }
      case "player-ready": {
        const guest = guests.get(guestId);
        if (!guest || !hostMatch || started) return;
        const entry = hostMatch.seats.find(
          (seat) => seat.guestId === guestId && seat.seat === guest.seat,
        );
        if (!entry || entry.ready) return;
        entry.ready = true;
        system(`${guest.name} jest gotowy.`);
        broadcastMatchState();
        checkAllReady();
        return;
      }
      case "request-lobby": {
        const guest = guests.get(guestId);
        if (!guest) return;
        // SPEC 29: w trakcie partii Wilków „Wyjdź” gościa to walkower, a nie
        // powrót całego saloniku do lobby (host widzi wynik, salonik trwa).
        if (
          started &&
          wilki &&
          wilki.phase === "playing" &&
          guest.seat === 1 &&
          forfeitWilkiGuest(guest.name)
        ) {
          return;
        }
        // SPEC 30: w trakcie partii Kropek „Wyjdź” gościa to walkower.
        if (
          started &&
          kropki &&
          kropki.phase === "playing" &&
          guest.seat === 1 &&
          forfeitKropkiGuest(guest.name)
        ) {
          return;
        }
        // SPEC 31: w trakcie partii Chińczyka „Wyjdź” gościa to walkower.
        if (
          started &&
          chinczyk &&
          chinczyk.phase === "playing" &&
          guest.seat >= 1 &&
          forfeitChinczykGuest(guest.name, guest.seat)
        ) {
          return;
        }
        // Kapitan: „Wyjdź” gościa w trakcie partii to walkower.
        if (
          started &&
          kapitan &&
          kapitan.phase === "playing" &&
          guest.seat >= 1 &&
          forfeitKapitanGuest(guest.name, guest.seat)
        ) {
          return;
        }
        if (started || hostMatch) hostReturnToLobby();
        return;
      }
      case "action": {
        const guest = guests.get(guestId);
        if (!guest || !tysiac || guest.seat < 0) return;
        if (!ownsTysiac(message.action, guest.seat)) return;
        applyTysiac(message.action);
        return;
      }
      case "pan-action": {
        const guest = guests.get(guestId);
        if (!guest || !pan || guest.seat < 0) return;
        if (!ownsPan(message.action, guest.seat)) return;
        applyPan(message.action);
        return;
      }
      case "kierki-action": {
        const guest = guests.get(guestId);
        if (!guest || !kierki || guest.seat < 0) return;
        if (!ownsKierki(message.action, guest.seat)) return;
        applyKierki(message.action);
        return;
      }
      case "memory-action": {
        const guest = guests.get(guestId);
        if (!guest || !memory || guest.seat < 0) return;
        if (!ownsMemory(message.action, guest.seat)) return;
        applyMemory(message.action);
        return;
      }
      case "connect-action": {
        const guest = guests.get(guestId);
        if (!guest || !connect || guest.seat < 0) return;
        if (!ownsConnect(message.action, guest.seat)) return;
        applyConnect(message.action);
        return;
      }
      case "statki-action": {
        const guest = guests.get(guestId);
        if (!guest || !statki || guest.seat < 0 || guest.seat > 1) return;
        if (!ownsStatki(message.action, guest.seat)) return;
        applyStatki(message.action);
        return;
      }
      case "kolko-action": {
        const guest = guests.get(guestId);
        if (!guest || !kolko || guest.seat < 0) return;
        if (!ownsKolko(message.action, guest.seat)) return;
        applyKolko(message.action);
        return;
      }
      case "warcaby-action": {
        const guest = guests.get(guestId);
        if (!guest || !warcaby || guest.seat < 0 || guest.seat > 1) return;
        if (!ownsWarcaby(message.action, guest.seat)) return;
        applyWarcaby(message.action);
        return;
      }
      case "wilki-action": {
        const guest = guests.get(guestId);
        if (!guest || !wilki || guest.seat < 0 || guest.seat > 1) return;
        if (!ownsWilki(message.action, guest.seat)) return;
        applyWilki(message.action);
        return;
      }
      case "kropki-action": {
        const guest = guests.get(guestId);
        if (!guest || !kropki || guest.seat < 0 || guest.seat > 1) return;
        if (!ownsKropki(message.action, guest.seat)) return;
        applyKropki(message.action);
        return;
      }
      case "chinczyk-action": {
        const guest = guests.get(guestId);
        if (!guest || !chinczyk || guest.seat < 0 || guest.seat > 3) return;
        if (!ownsChinczyk(message.action, guest.seat)) return;
        applyChinczyk(message.action);
        return;
      }
      case "kapitan-action": {
        const guest = guests.get(guestId);
        if (!guest || !kapitan || guest.seat < 0 || guest.seat > 3) return;
        if (!ownsKapitan(message.action, guest.seat)) return;
        applyKapitan(message.action);
        return;
      }
      default:
        return;
    }
  }

  function handleGuestData(raw: unknown) {
    const message = parseMessage(raw);
    if (!message) return;
    switch (message.type) {
      case "players": {
        if (!Array.isArray(message.players)) return;
        guestPlayers = message.players.filter(
          (player) =>
            player &&
            typeof player.id === "string" &&
            typeof player.name === "string",
        );
        if (typeof message.you === "string" && message.you) selfId = message.you;
        const mine = guestPlayers.find((player) => player.id === selfId);
        if (mine) {
          selfSeat = mine.seat;
          selfName = mine.name;
        }
        if (status === "connecting") status = "connected";
        push();
        return;
      }
      case "chat": {
        if (!message.id || typeof message.text !== "string") return;
        appendChat({
          id: message.id,
          kind: "chat",
          from: typeof message.from === "string" ? message.from : undefined,
          text: message.text,
          at: typeof message.at === "number" ? message.at : Date.now(),
        });
        push();
        return;
      }
      case "system": {
        if (!message.id || typeof message.text !== "string") return;
        appendChat({
          id: message.id,
          kind: "system",
          text: message.text,
          at: typeof message.at === "number" ? message.at : Date.now(),
        });
        push();
        return;
      }
      case "game-select": {
        if (!isGameConfig(message.config)) return;
        pendingGame = message.config;
        push();
        return;
      }
      case "game-start": {
        if (
          message.gameId !== "tysiac" &&
          message.gameId !== "pan" &&
          message.gameId !== "kierki" &&
          message.gameId !== "memory" &&
          message.gameId !== "connect" &&
          message.gameId !== "statki" &&
          message.gameId !== "kolko" &&
          message.gameId !== "warcaby" &&
          message.gameId !== "wilki" &&
          message.gameId !== "kropki" &&
          message.gameId !== "chinczyk" &&
          message.gameId !== "kapitan"
        ) {
          return;
        }
        if (message.gameId === "tysiac" && !isGameState(message.state)) return;
        if (message.gameId === "pan" && !isPanGameState(message.state)) return;
        if (message.gameId === "kierki" && !isKierkiGameState(message.state)) {
          return;
        }
        if (message.gameId === "memory" && !isMemoryGameState(message.state)) {
          return;
        }
        if (message.gameId === "connect" && !isConnectGameState(message.state)) {
          return;
        }
        if (message.gameId === "statki" && !isStatkiGameState(message.state)) {
          return;
        }
        if (message.gameId === "kolko" && !isKolkoGameState(message.state)) {
          return;
        }
        if (message.gameId === "warcaby" && !isWarcabyGameState(message.state)) {
          return;
        }
        if (message.gameId === "wilki" && !isWilkiGameState(message.state)) {
          return;
        }
        if (message.gameId === "kropki" && !isKropkiGameState(message.state)) {
          return;
        }
        if (
          message.gameId === "chinczyk" &&
          !isChinczykGameState(message.state)
        ) {
          return;
        }
        if (
          message.gameId === "kapitan" &&
          !isKapitanGameState(message.state)
        ) {
          return;
        }
        if (typeof message.seat === "number" && message.seat >= 0) {
          selfSeat = message.seat;
        }
        guestMatch = null;
        started = true;
        status = "playing";
        push();
        config.onGameStart?.(message.gameId, message.state);
        return;
      }
      case "match-state": {
        if (isGameConfig(message.config)) pendingGame = message.config;
        if (typeof message.youSeat === "number") selfSeat = message.youSeat;
        if (message.match === null) {
          guestMatch = null;
          push();
          return;
        }
        if (!message.match || !Array.isArray(message.match.seats)) return;
        if (!isGameConfig(message.config)) return;
        const seats: LobbyMatchSeatInfo[] = message.match.seats
          .filter(
            (entry) =>
              entry &&
              Number.isInteger(entry.seat) &&
              entry.seat >= 0 &&
              typeof entry.name === "string",
          )
          .map((entry) => ({
            seat: entry.seat,
            name: entry.name,
            ready: !!entry.ready,
          }));
        const remaining =
          typeof message.match.remainingMs === "number"
            ? Math.max(0, Math.min(LOBBY_COUNTDOWN_MS, message.match.remainingMs))
            : LOBBY_COUNTDOWN_MS;
        const total =
          typeof message.match.totalMs === "number" && message.match.totalMs > 0
            ? message.match.totalMs
            : LOBBY_COUNTDOWN_MS;
        guestMatch = {
          config: message.config,
          seats,
          totalMs: total,
          localDeadline: Date.now() + remaining,
        };
        if (status === "connecting") status = "connected";
        push();
        return;
      }
      case "match-cancel": {
        guestMatch = null;
        push();
        return;
      }
      case "lobby-return": {
        guestMatch = null;
        started = false;
        status = "connected";
        pendingGame = null;
        selfSeat = -1;
        error = "";
        push();
        config.onLobbyReturn?.();
        return;
      }
      case "lobby-sync": {
        if (!Array.isArray(message.players)) return;
        guestPlayers = message.players.filter(
          (player) =>
            player &&
            typeof player.id === "string" &&
            typeof player.name === "string",
        );
        if (typeof message.you === "string" && message.you) selfId = message.you;
        const mine = guestPlayers.find((player) => player.id === selfId);
        if (mine) selfName = mine.name;
        if (typeof message.youSeat === "number") selfSeat = message.youSeat;
        else if (mine) selfSeat = mine.seat;
        started = !!message.started;
        status =
          message.status === "playing" ||
          message.status === "connected" ||
          message.status === "disconnected"
            ? message.status
            : started
              ? "playing"
              : "connected";
        guestMatch = null;
        pendingGame = isGameConfig(message.config) ? message.config : null;
        push();
        return;
      }
      case "state-update": {
        if (message.gameId === "tysiac" && !isGameState(message.state)) return;
        if (message.gameId === "pan" && !isPanGameState(message.state)) return;
        if (message.gameId === "kierki" && !isKierkiGameState(message.state)) {
          return;
        }
        if (message.gameId === "memory" && !isMemoryGameState(message.state)) {
          return;
        }
        if (message.gameId === "connect" && !isConnectGameState(message.state)) {
          return;
        }
        if (message.gameId === "statki" && !isStatkiGameState(message.state)) {
          return;
        }
        if (message.gameId === "kolko" && !isKolkoGameState(message.state)) {
          return;
        }
        if (message.gameId === "warcaby" && !isWarcabyGameState(message.state)) {
          return;
        }
        if (message.gameId === "wilki" && !isWilkiGameState(message.state)) {
          return;
        }
        if (message.gameId === "kropki" && !isKropkiGameState(message.state)) {
          return;
        }
        if (
          message.gameId === "chinczyk" &&
          !isChinczykGameState(message.state)
        ) {
          return;
        }
        if (
          message.gameId === "kapitan" &&
          !isKapitanGameState(message.state)
        ) {
          return;
        }
        config.onGameState?.(message.gameId, message.state);
        return;
      }
      case "join-declined": {
        const reason =
          typeof message.reason === "string" && message.reason
            ? message.reason
            : "Gospodarz nie wpuścił Cię do stołu.";
        status = "disconnected";
        error = reason;
        push();
        config.onError?.(reason);
        // Odmowa ma własny powód (odrzucenie, pełny stół, gra w toku) — nie
        // udajemy zwykłego rozłączenia, bo gracz nie wie wtedy, co się stało.
        config.onDeclined?.(reason);
        return;
      }
      default:
        return;
    }
  }

  const handlers = isHost
    ? {
        onReady: (roomCode: string) => {
          code = roomCode;
          status = "connected";
          config.onRoomReady?.(roomCode);
          push();
        },
        onGuestData: handleHostData,
        onGuestClose: (guestId: string) => {
          pending.delete(guestId);
          const guest = guests.get(guestId);
          if (!guest) return;
          const name = guest.name;
          const seatedInGame = guest.seat >= 1;
          guests.delete(guestId);
          lineup = lineup.filter((id) => id !== guestId);
          if (hostMatch) {
            const assigned = hostMatch.seats.some(
              (entry) => entry.guestId === guestId,
            );
            if (assigned) {
              // Wyjście przypisanego gracza w trakcie odliczania przerywa
              // odliczanie i wraca wszystkich do wyboru składu.
              abortCountdown(
                `${name} opuścił salonik — odliczanie przerwane, wracamy do wyboru składu.`,
              );
            } else {
              system(`${name} opuścił salonik.`);
            }
            if (pendingGame && !lineupManual) materializeLineup(true);
            broadcastPlayers();
            broadcastMatchState();
            return;
          }
          if (started) {
            if (wilki && seatedInGame && guest.seat === 1) {
              // SPEC 29: wyjście gościa w trakcie partii Wilków i owcy kończy
              // ją walkowerem — gospodarz widzi „przeciwnik opuścił grę".
              if (!forfeitWilkiGuest(name)) {
                system(`${name} opuścił salonik.`);
              }
            } else if (
              kropki &&
              seatedInGame &&
              guest.seat === 1 &&
              kropki.phase === "playing"
            ) {
              // SPEC 30: wyjście gościa w trakcie partii Kropek to walkower.
              if (!forfeitKropkiGuest(name)) {
                system(`${name} opuścił salonik.`);
              }
            } else if (
              chinczyk &&
              seatedInGame &&
              guest.seat >= 1 &&
              chinczyk.phase === "playing"
            ) {
              // SPEC 31: wyjście gościa w trakcie partii Chińczyka to walkower.
              if (!forfeitChinczykGuest(name, guest.seat)) {
                system(`${name} opuścił salonik.`);
              }
            } else if (
              kapitan &&
              seatedInGame &&
              guest.seat >= 1 &&
              kapitan.phase === "playing"
            ) {
              // Kapitan: wyjście gościa w trakcie partii to walkower.
              if (!forfeitKapitanGuest(name, guest.seat)) {
                system(`${name} opuścił salonik.`);
              }
            } else if (warcaby && seatedInGame && guest.seat === 1) {
              // SPEC 28: wyjście gościa w trakcie partii Warcabów kończy ją —
              // gospodarz widzi „przeciwnik opuścił grę", salonik trwa.
              if (warcaby.phase === "playing") {
                const next = warcabyReducer(warcaby, {
                  type: "ABANDON",
                  seat: 1,
                });
                if (next !== warcaby) {
                  warcaby = next;
                  broadcastWarcaby();
                }
                system(`${name} opuścił grę — wygrywa ${selfName}.`);
              } else {
                system(`${name} opuścił salonik.`);
              }
            } else {
              if (seatedInGame) {
                // Gra toczy się dalej: miejsce przechodzi pod AI, reszta gra.
                system(`${name} rozłączył się — jego miejsce przejmuje AI.`);
              } else {
                system(`${name} (obserwator) opuścił salonik.`);
              }
              if (tysiac) scheduleTysiac();
              else if (pan) schedulePan();
              else if (kierki) scheduleKierki();
              else if (memory) scheduleMemory();
              else if (connect) scheduleConnect();
              else if (kolko) scheduleKolko();
            }
          } else {
            system(`${name} opuścił salonik.`);
          }
          if (pendingGame && !lineupManual) materializeLineup(true);
          broadcastPlayers();
        },
        onError: (message: string) => {
          error = message;
          config.onError?.(message);
          push();
        },
      }
    : {
        onGuestOpen: () => {
          hub?.send({ type: "hello", playerName: selfName });
        },
        onData: handleGuestData,
        onRoomFull: () => {
          const reason = "Stół pełny — brak wolnych miejsc. Spróbuj później.";
          status = "disconnected";
          error = reason;
          push();
          config.onError?.(reason);
          config.onDeclined?.(reason);
        },
        onClose: () => {
          if (destroyed) return;
          status = "disconnected";
          push();
          config.onHostLeft?.();
        },
        onError: (message: string) => {
          status = "disconnected";
          error = message;
          config.onError?.(message);
          push();
        },
      };

  hub = isHost
    ? createHostRoomHub(
        handlers,
        config.random,
        3,
        MAX_GUESTS,
        config.roomCode,
      )
    : joinHostRoomHub(config.roomCode ?? "", handlers);

  code = hub.code;
  push();

  return {
    isHost,
    getSnapshot: snapshot,
    admitGuest(guestId: string) {
      if (!isHost || destroyed) return;
      const name = pending.get(guestId);
      if (name === undefined) return;
      pending.delete(guestId);
      if (guests.size >= MAX_GUESTS) {
        hub?.sendTo(guestId, {
          type: "join-declined",
          reason: "Stół pełny — brak wolnych miejsc.",
        });
        return;
      }
      guests.set(guestId, {
        id: guestId,
        name,
        seat: -1,
        connected: true,
      });
      if (status === "connecting") status = "connected";
      system(`${name} dołączył do saloniku.`);
      if (pendingGame) {
        if (!lineupManual) materializeLineup(true);
        hub?.sendTo(guestId, { type: "game-select", config: pendingGame });
      }
      broadcastPlayers();
      if (hostMatch) broadcastMatchState();
    },
    rejectGuest(guestId: string) {
      if (!isHost || destroyed) return;
      pending.delete(guestId);
      hub?.sendTo(guestId, {
        type: "join-declined",
        reason: "Gospodarz nie wpuścił Cię do stołu.",
      });
      window.setTimeout(() => hub?.closeGuest(guestId), 400);
    },
    rename(name: string) {
      if (destroyed) return;
      selfName = sanitizeName(name, selfName);
      if (isHost) {
        if (hostMatch) {
          const entry = hostMatch.seats.find((seat) => seat.guestId === null);
          if (entry) entry.name = selfName;
          broadcastMatchState();
        }
        broadcastPlayers();
      } else {
        hub?.send({ type: "rename", name: selfName });
        push();
      }
    },
    sendChat(text: string) {
      if (destroyed) return;
      const value = text.trim().slice(0, 300);
      if (!value) return;
      const entry: LobbyChatEntry = {
        id: nextChatId(),
        kind: "chat",
        from: selfName,
        text: value,
        at: Date.now(),
      };
      appendChat(entry);
      if (isHost) {
        hub?.send({
          type: "chat",
          id: entry.id,
          from: selfName,
          text: value,
          at: entry.at,
        });
      } else {
        hub?.send({
          type: "chat",
          id: entry.id,
          from: selfName,
          text: value,
          at: entry.at,
        });
      }
      push();
    },
    selectGame(next: LobbyGameConfig) {
      if (!isHost || destroyed || started) return;
      if (!isGameConfig(next)) return;
      if (hostMatch) {
        // Zmiana gry/ustawień w trakcie odliczania przerywa je i wraca do wyboru.
        abortCountdown("Host zmienił ustawienia gry — odliczanie przerwane.");
      }
      const playerCount = lobbyPlayerCountFor(next.gameId, next.playerCount);
      error = "";
      // Nie zostawiamy w configu kluczy z undefined: serializacja PeerJS
      // zamienia je na null, a walidacja gościa odrzucała taki config.
      const pending: LobbyGameConfig = {
        gameId: next.gameId,
        aiLevel: next.aiLevel,
        playerCount,
      };
      if (next.gameId === "statki") {
        pending.fleetVariant = next.fleetVariant ?? "classic";
      }
      if (next.gameId === "kolko") {
        pending.targetWins = normalizeKolkoTarget(next.targetWins);
      }
      if (next.gameId === "wilki") {
        pending.hostRole = next.hostRole ?? "random";
      }
      if (next.gameId === "chinczyk") {
        pending.endMode = next.endMode === "full" ? "full" : "first";
      }
      if (next.gameId === "kropki") {
        pending.boardSize = normalizeKropkiBoardSize(next.boardSize);
        pending.linkDistance = normalizeKropkiLinkDistance(next.linkDistance);
      }
      if (next.gameId === "kapitan") {
        pending.rounds = normalizeKapitanRounds(next.rounds);
      }
      pendingGame = pending;
      // Ręczny skład hosta zostaje (bez dopełniania); automatyczny dopełniamy.
      materializeLineup(!lineupManual);
      broadcastPlayers();
      hub?.send({ type: "game-select", config: pendingGame });
      system(
        `Host wybrał grę: ${lobbyGameLabel(pendingGame.gameId)} (${playerCount} ${
          playerCount === 1 ? "miejsce" : "miejsca"
        }).`,
      );
      push();
    },
    setLineup(guestIds: string[]) {
      if (!isHost || destroyed || started || hostMatch) return;
      const chosen: string[] = [];
      for (const id of guestIds) {
        if (guests.has(id) && !chosen.includes(id)) chosen.push(id);
      }
      const limit = pendingGame ? humanSlotsFor(pendingGame) : MAX_GUESTS;
      lineup = chosen.slice(0, Math.max(0, limit));
      lineupManual = true;
      if (pendingGame) {
        materializeLineup(false);
        broadcastPlayers();
        hub?.send({ type: "game-select", config: pendingGame });
      }
      push();
    },
    startGame() {
      if (!isHost || destroyed || started || !pendingGame || hostMatch) return;
      // Zawsze świeży przydział miejsc wg składu.
      materializeLineup(!lineupManual);
      const gameConfig: LobbyGameConfig = {
        ...pendingGame,
        playerCount: lobbyPlayerCountFor(
          pendingGame.gameId,
          pendingGame.playerCount,
        ),
      };
      pendingGame = gameConfig;
      broadcastPlayers();
      const slots = gameConfig.playerCount;
      const seated = [...guests.values()].filter(
        (guest) =>
          guest.seat >= 1 && guest.seat < slots && guest.connected,
      );
      if (seated.length <= 0) {
        // Tylko gospodarz (lub sami obserwatorzy): bez odliczania, start od razu.
        beginMatch();
        return;
      }
      hostMatch = {
        config: gameConfig,
        seats: [
          { seat: 0, guestId: null, name: selfName, ready: false },
          ...seated.map((guest) => ({
            seat: guest.seat,
            guestId: guest.id,
            name: guest.name,
            ready: false,
          })),
        ],
        deadline: Date.now() + LOBBY_COUNTDOWN_MS,
      };
      countdownTimer = window.setTimeout(() => {
        countdownTimer = null;
        handleCountdownTimeout();
      }, LOBBY_COUNTDOWN_MS);
      system(
        `Odliczanie startu (${LOBBY_COUNTDOWN_MS / 1000} s): każdy przypisany gracz klika „Gotowy”. Kto nie zdąży, jego miejsce zajmie AI.`,
      );
      broadcastMatchState();
      push();
    },
    setReady() {
      if (destroyed) return;
      if (isHost) {
        if (!hostMatch || started) return;
        const entry = hostMatch.seats.find((seat) => seat.guestId === null);
        if (!entry || entry.ready) return;
        entry.ready = true;
        system(`${selfName} jest gotowy.`);
        broadcastMatchState();
        checkAllReady();
        return;
      }
      if (guestMatch && guestMatch.seats.some((seat) => seat.seat === selfSeat)) {
        hub?.send({ type: "player-ready" });
      }
    },
    cancelCountdown() {
      if (!isHost || destroyed) return;
      if (!hostMatch) return;
      abortCountdown("Odliczanie przerwane — wracamy do wyboru gry i składu.");
    },
    returnToLobby() {
      if (destroyed) return;
      if (!isHost) {
        hub?.send({ type: "request-lobby" });
        return;
      }
      hostReturnToLobby();
    },
    sendGameAction(action: GameAction) {
      if (destroyed) return;
      if (isHost) {
        applyTysiac(action);
      } else {
        hub?.send({ type: "action", action });
      }
    },
    sendPanAction(action: PanAction) {
      if (destroyed) return;
      if (isHost) {
        applyPan(action);
      } else {
        hub?.send({ type: "pan-action", action });
      }
    },
    sendKierkiAction(action: KierkiAction) {
      if (destroyed) return;
      if (isHost) {
        applyKierki(action);
      } else {
        hub?.send({ type: "kierki-action", action });
      }
    },
    sendMemoryAction(action: MemoryAction) {
      if (destroyed) return;
      if (isHost) {
        applyMemory(action);
      } else if (action.type !== "RESOLVE") {
        hub?.send({ type: "memory-action", action });
      }
    },
    sendConnectAction(action: ConnectAction) {
      if (destroyed) return;
      if (isHost) {
        applyConnect(action);
      } else {
        hub?.send({ type: "connect-action", action });
      }
    },
    sendStatkiAction(action: StatkiAction) {
      if (destroyed) return;
      if (isHost) {
        applyStatki(action);
      } else {
        hub?.send({ type: "statki-action", action });
      }
    },
    sendKolkoAction(action: KolkoAction) {
      if (destroyed) return;
      if (isHost) {
        applyKolko(action);
      } else {
        hub?.send({ type: "kolko-action", action });
      }
    },
    sendWarcabyAction(action: WarcabyAction) {
      if (destroyed) return;
      if (isHost) {
        applyWarcaby(action);
      } else {
        hub?.send({ type: "warcaby-action", action });
      }
    },
    sendWilkiAction(action: WilkiAction) {
      if (destroyed) return;
      if (isHost) {
        applyWilki(action);
      } else {
        hub?.send({ type: "wilki-action", action });
      }
    },
    sendKropkiAction(action: KropkiAction) {
      if (destroyed) return;
      if (isHost) {
        applyKropki(action);
      } else {
        hub?.send({ type: "kropki-action", action });
      }
    },
    sendChinczykAction(action: ChinczykAction) {
      if (destroyed) return;
      if (isHost) {
        applyChinczyk(action);
      } else {
        hub?.send({ type: "chinczyk-action", action });
      }
    },
    sendKapitanAction(action: KapitanAction) {
      if (destroyed) return;
      if (isHost) {
        applyKapitan(action);
      } else {
        hub?.send({ type: "kapitan-action", action });
      }
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearTimer();
      clearCountdownTimer();
      hostMatch = null;
      guestMatch = null;
      kapitanAiRollEndAt = 0;
      chinczykAiRollEndAt = 0;
      chinczykRollEndAt = 0;
      hub?.destroy();
      hub = null;
    },
  };
}

/** Stan Pana dla jednego miejsca: własna ręka jawna, reszta ukryta. */
function filterPanForSeat(state: PanGameState, seat: number): PanGameState {
  const filtered: PanGameState = structuredClone(state);
  filtered.hands = filtered.hands.map((hand, index) =>
    index === seat
      ? hand
      : hand.map(
          (_card, cardIndex) =>
            ({
              id: `hidden-${index}-${cardIndex}`,
              suit: "spades",
              rank: "9",
              hidden: true,
            }) as Card,
        ),
  );
  return filtered;
}

/** Stan Memory dla gościa: zakryte, niesparowane karty nie zdradzają twarzy. */
function filterMemoryForGuest(state: MemoryGameState): MemoryGameState {
  const filtered: MemoryGameState = structuredClone(state);
  filtered.cards = filtered.cards.map((card, index) =>
    card.revealed || card.matched
      ? card
      : {
          ...card,
          id: `hidden-${index}`,
          suit: "spades",
          rank: "9",
        },
  );
  filtered.seen = filtered.seen.map(
    (seen, index) => seen && (state.cards[index].revealed || state.cards[index].matched),
  );
  return filtered;
}

/** Stan Connect dla gościa: plansza jest publiczna, wysyłamy kopię. */
function filterConnectForGuest(state: ConnectGameState): ConnectGameState {
  return structuredClone(state);
}

/** Stan Kółka i Krzyżyka dla gościa: plansza i wynik są jawne — wysyłamy kopię. */
function filterKolkoForGuest(state: KolkoGameState): KolkoGameState {
  return structuredClone(state);
}

/** Stan Warcabów dla gościa: plansza i wynik są jawne — wysyłamy kopię. */
function filterWarcabyForGuest(state: WarcabyGameState): WarcabyGameState {
  return structuredClone(state);
}

/** Stan Wilków i owcy dla gościa: plansza, role i wynik są jawne — kopia. */
function filterWilkiForGuest(state: WilkiGameState): WilkiGameState {
  return structuredClone(state);
}

/** Stan Kropek dla gościa: plansza, bazy i wynik są jawne — kopia. */
function filterKropkiForGuest(state: KropkiGameState): KropkiGameState {
  return structuredClone(state);
}

/** Stan Chińczyka dla gościa: plansza, pionki i wynik są jawne — kopia. */
function filterChinczykForGuest(state: ChinczykGameState): ChinczykGameState {
  return structuredClone(state);
}

/** Stan Kapitana dla gościa: wyniki, kości i dziennik są jawne — kopia. */
function filterKapitanForGuest(state: KapitanGameState): KapitanGameState {
  return structuredClone(state);
}


/**
 * Stan Statków dla gościa: własna flota jawna, flota przeciwnika bez pól
 * (maskowane `cells: []`). Nazwy, długości i status zatopienia zostają, bo
 * zatopienie i tak jest ogłaszane publicznie. Po końcu partii (gameOver) obie
 * floty są jawne, żeby przegrany widział wszystkie okręty zwycięzcy (ocalałe
 * i wraki), a zwycięzca pełną flotę przeciwnika.
 */
function filterStatkiForSeat(
  state: StatkiGameState,
  seat: number,
): StatkiGameState {
  const filtered: StatkiGameState = structuredClone(state);
  if (state.phase === "gameOver") return filtered;
  filtered.fleets = filtered.fleets.map((fleet, index) =>
    index === seat
      ? fleet
      : {
          ...fleet,
          ships: fleet.ships.map((ship) => ({ ...ship, cells: [] })),
        },
  ) as StatkiGameState["fleets"];
  return filtered;
}

export function isGameConfig(value: unknown): value is LobbyGameConfig {
  if (typeof value !== "object" || value === null) return false;
  const config = value as Partial<LobbyGameConfig>;
  return (
    (config.gameId === "tysiac" ||
      config.gameId === "pan" ||
      config.gameId === "kierki" ||
      config.gameId === "memory" ||
      config.gameId === "connect" ||
      config.gameId === "statki" ||
      config.gameId === "kolko" ||
      config.gameId === "warcaby" ||
      config.gameId === "wilki" ||
      config.gameId === "kropki" ||
      config.gameId === "chinczyk" ||
      config.gameId === "kapitan") &&
    typeof config.playerCount === "number" &&
    typeof config.aiLevel === "string" &&
    // SPEC 31: Chińczyk ma swoje limity — 2–4 miejsca i 3 poziomy AI.
    (config.gameId !== "chinczyk" ||
      (Number.isInteger(config.playerCount) &&
        config.playerCount >= 2 &&
        config.playerCount <= 4 &&
        (config.aiLevel === "easy" ||
          config.aiLevel === "medium" ||
          config.aiLevel === "hard"))) &&
    // Kapitan: 2–4 miejsca i 3 poziomy AI, bez dodatkowych pól w configu.
    (config.gameId !== "kapitan" ||
      (Number.isInteger(config.playerCount) &&
        config.playerCount >= 2 &&
        config.playerCount <= 4 &&
        (config.aiLevel === "easy" ||
          config.aiLevel === "medium" ||
          config.aiLevel === "hard") &&
        (config.rounds == null ||
          (Number.isInteger(config.rounds) &&
            config.rounds >= 1 &&
            config.rounds <= 10)) &&
        config.fleetVariant == null &&
        config.targetWins == null &&
        config.hostRole == null &&
        config.boardSize == null &&
        config.linkDistance == null &&
        config.endMode == null)) &&
    (config.endMode == null ||
      config.endMode === "first" ||
      config.endMode === "full") &&
    (config.targetWins == null || typeof config.targetWins === "number") &&
    (config.hostRole == null ||
      config.hostRole === "O" ||
      config.hostRole === "W" ||
      config.hostRole === "random") &&
    (config.boardSize == null ||
      config.boardSize === 15 ||
      config.boardSize === 20) &&
    (config.linkDistance == null ||
      config.linkDistance === 1 ||
      config.linkDistance === 2)
  );
}

function parseMessage(raw: unknown): LobbyMessage | null {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const message = parsed as { type?: unknown };
  if (typeof message.type !== "string") return null;
  return parsed as LobbyMessage;
}

