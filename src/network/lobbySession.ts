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
  | "statki";
export type LobbyGameState =
  | GameState
  | PanGameState
  | KierkiGameState
  | MemoryGameState
  | ConnectGameState
  | StatkiGameState;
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
  | { type: "rename"; name: string }
  | { type: "join-declined"; reason?: string };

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
  startGame: () => void;
  sendGameAction: (action: GameAction) => void;
  sendPanAction: (action: PanAction) => void;
  sendKierkiAction: (action: KierkiAction) => void;
  sendMemoryAction: (action: MemoryAction) => void;
  sendConnectAction: (action: ConnectAction) => void;
  sendStatkiAction: (action: StatkiAction) => void;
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
  let timer: number | null = null;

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
    return pendingGame?.aiLevel ?? "hard";
  }

  function clearTimer() {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  }

  function delayFor(kind: "talon" | "normal"): number {
    const base = kind === "talon" ? 1400 : 950;
    return Math.max(base, speedDelay[config.speed()]);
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
            reason: "Gra już się rozpoczęła — dołączysz po jej zakończeniu.",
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
        broadcastPlayers();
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
          message.gameId !== "statki"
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
        if (typeof message.seat === "number" && message.seat >= 0) {
          selfSeat = message.seat;
        }
        started = true;
        status = "playing";
        push();
        config.onGameStart?.(message.gameId, message.state);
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
          const seat = guest.seat;
          guests.delete(guestId);
          if (started) {
            // Gra toczy się dalej: miejsce przechodzi pod AI, reszta gra.
            system(`${guest.name} rozłączył się — jego miejsce przejmuje AI.`);
            if (tysiac) scheduleTysiac();
            else if (pan) schedulePan();
            else if (kierki) scheduleKierki();
            else if (memory) scheduleMemory();
            else if (connect) scheduleConnect();
          } else {
            system(`${guest.name} opuścił salonik.`);
          }
          void seat;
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
      broadcastPlayers();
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
      // SPEC K9: limit egzekwujemy przy wyborze gry, nie tylko blokadą przycisku.
      // Tysiąc = host + 2 gości, więc nadmiarowy (ostatnio przyjęty) gość
      // dostaje jasny powód i wraca do menu; Pan zostaje na host + 3.
      const wanted =
        next.gameId === "tysiac"
          ? 2
          : next.gameId === "connect" || next.gameId === "statki"
            ? 1
            : 3;
      const limitLabel =
        next.gameId === "tysiac"
          ? "Tysiąc: host + maks. 2 gości."
          : next.gameId === "connect"
            ? "Connect: host + maks. 1 gość."
            : next.gameId === "statki"
              ? "Statki: host + maks. 1 gość."
              : "";
      const list = [...guests.values()];
      if (list.length > wanted) {
        for (const guest of list.slice(wanted)) {
          hub?.sendTo(guest.id, {
            type: "join-declined",
            reason: `${limitLabel} ${guest.name}, brak miejsca przy tym stole.`,
          });
          guests.delete(guest.id);
          const idToClose = guest.id;
          window.setTimeout(() => hub?.closeGuest(idToClose), 400);
          system(
            `${guest.name} opuścił salonik — ${
              next.gameId === "connect"
                ? "Connect ma 2 miejsca."
                : next.gameId === "statki"
                  ? "Statki mają 2 miejsca."
                  : "Tysiąc ma 3 miejsca."
            }`,
          );
        }
      }
      error = "";
      [...guests.values()].forEach((guest, index) => {
        guest.seat = index + 1;
      });
      pendingGame = {
        ...next,
        playerCount:
          next.gameId === "tysiac"
            ? 3
            : next.gameId === "connect" || next.gameId === "statki"
              ? 2
              : 4,
      };
      broadcastPlayers();
      hub?.send({ type: "game-select", config: pendingGame });
      const label =
        pendingGame.gameId === "pan"
          ? "Pan"
          : pendingGame.gameId === "kierki"
            ? "Kierki"
            : pendingGame.gameId === "memory"
              ? "Memory"
              : pendingGame.gameId === "connect"
                ? "Connect"
                : pendingGame.gameId === "statki"
                  ? "Statki"
                  : "Tysiąc";
      system(`Host wybrał grę: ${label}.`);
      push();
    },
    startGame() {
      if (!isHost || destroyed || started || !pendingGame) return;
      const gameConfig = pendingGame;
      const seats = [...guests.values()].filter((guest) => guest.seat >= 0);
      const guestNames = seats.map((guest) => guest.name);
      if (gameConfig.gameId === "tysiac") {
        if (guestNames.length > 2) return;
        const state = createGame(config.random, selfName, gameConfig.aiLevel);
        state.playerNames = [
          selfName,
          guestNames[0] ?? state.playerNames[1],
          guestNames[1] ?? state.playerNames[2],
        ];
        tysiac = state;
      } else if (gameConfig.gameId === "pan") {
        if (guestNames.length > 3) return;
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
          (seat) => guestNames[seat - 1] ?? state.playerNames[seat],
        );
        pan = state;
      } else if (gameConfig.gameId === "connect") {
        if (guestNames.length > 1) return;
        const levels: AIDifficulty[] = [gameConfig.aiLevel];
        const state = createConnectGame(
          config.random,
          selfName,
          gameConfig.aiLevel,
          levels,
        );
        state.playerNames = [selfName, guestNames[0] ?? state.playerNames[1]];
        connect = state;
      } else if (gameConfig.gameId === "statki") {
        if (guestNames.length > 1) return;
        const state = createStatkiGame(
          config.random,
          selfName,
          gameConfig.aiLevel,
          [gameConfig.aiLevel],
          { pvp: true, variant: gameConfig.fleetVariant ?? "classic" },
        );
        state.playerNames = [selfName, guestNames[0] ?? state.playerNames[1]];
        statki = state;
      } else if (gameConfig.gameId === "memory") {
        if (guestNames.length > 3) return;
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
          (seat) => guestNames[seat - 1] ?? state.playerNames[seat],
        );
        memory = state;
      } else {
        if (guestNames.length > 3) return;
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
          (seat) => guestNames[seat - 1] ?? state.playerNames[seat],
        );
        kierki = state;
      }
      started = true;
      status = "playing";
      system("Gra się rozpoczyna.");
      broadcastPlayers();
      for (const guest of guests.values()) {
        if (guest.seat < 0) continue;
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
      }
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
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearTimer();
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

/**
 * Stan Statków dla gościa: własna flota jawna, flota przeciwnika bez pól
 * (maskowane `cells: []`). Nazwy, długości i status zatopienia zostają, bo
 * zatopienie i tak jest ogłaszane publicznie.
 */
function filterStatkiForSeat(
  state: StatkiGameState,
  seat: number,
): StatkiGameState {
  const filtered: StatkiGameState = structuredClone(state);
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

function isGameConfig(value: unknown): value is LobbyGameConfig {
  if (typeof value !== "object" || value === null) return false;
  const config = value as Partial<LobbyGameConfig>;
  return (
    (config.gameId === "tysiac" ||
      config.gameId === "pan" ||
      config.gameId === "kierki" ||
      config.gameId === "memory" ||
      config.gameId === "connect" ||
      config.gameId === "statki") &&
    typeof config.playerCount === "number" &&
    typeof config.aiLevel === "string"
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

