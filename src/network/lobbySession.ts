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
  createWojnaGame,
  wojnaReducer,
  type WojnaGameState,
  type WojnaVariant,
} from "../wojna/wojna";
import { isWojnaGameState } from "../wojna/storage";
import { sanitizeName } from "../utils/names";
import {
  createHostRoomHub,
  joinHostRoomHub,
  type RoomHub,
} from "./peerRoom";

export type LobbyGameId = "tysiac" | "pan" | "kierki" | "wojna";
export type LobbyGameState =
  | GameState
  | PanGameState
  | KierkiGameState
  | WojnaGameState;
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
  /** Wojna: wersja talii wybrana przez gospodarza (przekazywana gościom). */
  variant?: WojnaVariant;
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
  /** Wojna: wspolny stan pauzy (host decyduje, goscie tylko widza). */
  wojnaPaused: boolean;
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
  | { type: "game-start"; gameId: LobbyGameId; state: LobbyGameState; seat?: number; paused?: boolean }
  | { type: "state-update"; gameId: LobbyGameId; state: LobbyGameState; paused?: boolean }
  | { type: "action"; action: GameAction }
  | { type: "pan-action"; action: PanAction }
  | { type: "kierki-action"; action: KierkiAction }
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
  /** Wojna (tylko host): pauza/wznowienie automatycznych bitew. */
  setWojnaPaused: (paused: boolean) => void;
  /** Wojna (tylko host): jedna bitwa ręcznie (gdy pauza). */
  stepWojna: () => void;
  /** Wojna (tylko host): tempo x1 / x2. */
  setWojnaSpeed: (speed: 1 | 2) => void;
  /** Wojna (tylko host): nowa partia w tym samym składzie i wariancie. */
  restartWojna: () => void;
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
  let wojna: WojnaGameState | null = null;
  let wojnaPaused = false;
  let wojnaSpeed: 1 | 2 = 1;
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
      wojnaPaused,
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

  function applyKierki(action: KierkiAction) {
    if (!kierki) return;
    const next = kierkiReducer(kierki, action, config.random);
    if (next === kierki) return;
    kierki = next;
    broadcastKierki();
    scheduleKierki();
  }

  function broadcastWojna() {
    if (!wojna) return;
    for (const guest of guests.values()) {
      if (guest.seat < 0 || guest.seat >= wojna.playerCount || !guest.connected) {
        continue;
      }
      hub?.sendTo(guest.id, {
        type: "state-update",
        gameId: "wojna",
        state: wojna,
        paused: wojnaPaused,
      });
    }
    config.onGameState?.("wojna", wojna);
    push();
  }

  /** Host: po bitwie z wojna automat zatrzymuje sie (wspolny stan pauzy). */
  function afterWojnaBattle() {
    if (!wojna) return;
    if (wojna.phase === "playing" && wojna.battle?.war === true) {
      wojnaPaused = true;
      clearTimer();
    }
    broadcastWojna();
    scheduleWojna();
  }

  /** Host: automatyczne bitwy Wojny w tempie x1/x2; pauza zatrzymuje timer. */
  function scheduleWojna() {
    clearTimer();
    if (!isHost || !wojna || !started || destroyed) return;
    if (wojna.phase !== "playing" || wojnaPaused) return;
    const base = Math.max(650, delayFor("normal"));
    const delay = Math.max(200, Math.round(base / wojnaSpeed));
    timer = window.setTimeout(() => {
      timer = null;
      if (!wojna || destroyed) return;
      if (wojna.phase !== "playing" || wojnaPaused) return;
      wojna = wojnaReducer(wojna, { type: "BATTLE" });
      afterWojnaBattle();
    }, delay);
  }

  function applyWojnaBattle() {
    if (!isHost || !wojna || !started) return;
    if (wojna.phase !== "playing") return;
    wojna = wojnaReducer(wojna, { type: "BATTLE" });
    afterWojnaBattle();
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
          message.gameId !== "wojna"
        ) {
          return;
        }
        if (message.gameId === "tysiac" && !isGameState(message.state)) return;
        if (message.gameId === "pan" && !isPanGameState(message.state)) return;
        if (message.gameId === "kierki" && !isKierkiGameState(message.state)) {
          return;
        }
        if (message.gameId === "wojna" && !isWojnaGameState(message.state)) {
          return;
        }
        if (typeof message.seat === "number" && message.seat >= 0) {
          selfSeat = message.seat;
        }
        started = true;
        status = "playing";
        if (message.gameId === "wojna") {
          wojnaPaused = message.paused === true;
        }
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
        if (message.gameId === "wojna" && !isWojnaGameState(message.state)) {
          return;
        }
        if (message.gameId === "wojna" && typeof message.paused === "boolean") {
          if (wojnaPaused !== message.paused) {
            wojnaPaused = message.paused;
            push();
          }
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
            else if (wojna) {
              if (wojna.phase !== "playing") clearTimer();
              else scheduleWojna();
            }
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
      const wanted = next.gameId === "tysiac" ? 2 : 3;
      const list = [...guests.values()];
      if (list.length > wanted) {
        for (const guest of list.slice(wanted)) {
          hub?.sendTo(guest.id, {
            type: "join-declined",
            reason: `Tysiąc: host + maks. 2 gości. ${guest.name}, brak miejsca przy tym stole.`,
          });
          guests.delete(guest.id);
          const idToClose = guest.id;
          window.setTimeout(() => hub?.closeGuest(idToClose), 400);
          system(`${guest.name} opuścił salonik — Tysiąc ma 3 miejsca.`);
        }
      }
      error = "";
      [...guests.values()].forEach((guest, index) => {
        guest.seat = index + 1;
      });
      pendingGame = { ...next, playerCount: next.gameId === "tysiac" ? 3 : 4 };
      broadcastPlayers();
      hub?.send({ type: "game-select", config: pendingGame });
      const label =
        pendingGame.gameId === "pan"
          ? "Pan"
          : pendingGame.gameId === "kierki"
            ? "Kierki"
            : pendingGame.gameId === "wojna"
              ? `Wojna (${pendingGame.variant === "mini" ? "mini 24" : "standard 52"})`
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
      } else if (gameConfig.gameId === "wojna") {
        if (guestNames.length > 3) return;
        const count = gameConfig.playerCount >= 2 && gameConfig.playerCount <= 4
          ? gameConfig.playerCount
          : 4;
        const variant: WojnaVariant =
          gameConfig.variant === "mini" ? "mini" : "standard";
        const state = createWojnaGame(
          config.random,
          selfName,
          count,
          variant,
        );
        state.playerNames = state.playerNames.map(
          (name, seat) => guestNames[seat - 1] ?? name,
        );
        wojna = state;
        wojnaPaused = false;
        wojnaSpeed = 1;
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
        } else if (wojna) {
          hub?.sendTo(guest.id, {
            type: "game-start",
            gameId: "wojna",
            state: wojna,
            seat: guest.seat,
            paused: wojnaPaused,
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
      } else if (wojna) {
        config.onGameStart?.("wojna", wojna);
        scheduleWojna();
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
    setWojnaPaused(paused: boolean) {
      if (!isHost || destroyed) return;
      wojnaPaused = paused;
      if (paused) clearTimer();
      broadcastWojna();
      if (!paused) scheduleWojna();
    },
    stepWojna() {
      if (!isHost || destroyed) return;
      if (!wojnaPaused) return;
      applyWojnaBattle();
    },
    setWojnaSpeed(speed: 1 | 2) {
      if (!isHost || destroyed) return;
      wojnaSpeed = speed === 2 ? 2 : 1;
      if (!wojnaPaused) scheduleWojna();
    },
    restartWojna() {
      if (!isHost || destroyed || !wojna) return;
      const names = [...wojna.playerNames];
      const count = wojna.playerCount;
      const variant = wojna.variant;
      const next = createWojnaGame(config.random, names[0], count, variant);
      next.playerNames = names;
      wojna = next;
      wojnaPaused = false;
      wojnaSpeed = 1;
      clearTimer();
      system("Nowa partia Wojny.");
      for (const guest of guests.values()) {
        if (guest.seat < 0 || guest.seat >= next.playerCount || !guest.connected) {
          continue;
        }
        hub?.sendTo(guest.id, {
          type: "game-start",
          gameId: "wojna",
          state: next,
          seat: guest.seat,
          paused: false,
        });
      }
      push();
      config.onGameStart?.("wojna", next);
      scheduleWojna();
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

function isGameConfig(value: unknown): value is LobbyGameConfig {
  if (typeof value !== "object" || value === null) return false;
  const config = value as Partial<LobbyGameConfig>;
  return (
    (config.gameId === "tysiac" ||
      config.gameId === "pan" ||
      config.gameId === "kierki" ||
      config.gameId === "wojna") &&
    typeof config.playerCount === "number" &&
    typeof config.aiLevel === "string" &&
    (config.variant === undefined ||
      config.variant === "mini" ||
      config.variant === "standard")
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

