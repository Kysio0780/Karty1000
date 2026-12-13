/**
 * Połączenie „Przez Wi-Fi" dla gry „Pan" (multiplayer v1: host + gość + AI).
 *
 * Dwa kanały, jeden protokół:
 * - `createPanPeerLink` — kod pokoju 6 znaków przez publiczny PeerJS (domyślny),
 * - `createPanLink` — ręczna wymiana kodów SDP (fallback awaryjny).
 * Host jest źródłem prawdy: waliduje ruch gościa reducerem i rozsyła stan.
 */
import * as pako from "pako";
import type { AIDifficulty } from "../game";
import {
  choosePanAIAction,
  type PanAction,
  type PanGameState,
} from "../pan/pan";
import { isPanGameState } from "../pan/storage";
import type { Card } from "../game";
import { sanitizeName } from "../utils/names";
import { createHostRoom, joinHostRoom, type PeerRoom } from "./peerRoom";
import { decompressSignalSafe, MAX_SDP_LENGTH, isSdpPayload } from "./transport";

export type PanSeat = 0 | 1 | 2;

/** Komunikaty sygnalizacyjne ręcznego fallbacku (do skopiowania / QR). */
export type PanSignal =
  | { type: "offer"; sdp: string; playerName: string }
  | { type: "answer"; sdp: string; playerName: string };

/** Komunikaty przez DataChannel po połączeniu. */
export type PanChannelMessage =
  | { type: "hello"; playerName: string; gameId?: string }
  | { type: "player-assign"; playerId: PanSeat; playerNames: string[] }
  | { type: "game-start"; state: PanGameState }
  | { type: "action"; action: PanAction; fromPlayer: PanSeat }
  | { type: "state-update"; state: PanGameState }
  | { type: "join-declined"; reason?: string };

/** Kompresja kodu fallbacku (deflate + base64) — jak w sygnalizacji Tysiąca. */
export function compressPanSignal(message: PanSignal): string {
  const compressed = pako.deflate(JSON.stringify(message), { level: 9 });
  let binary = "";
  for (let i = 0; i < compressed.length; i++) {
    binary += String.fromCharCode(compressed[i]);
  }
  return btoa(binary);
}

export function decompressPanSignal(payload: string): PanSignal | null {
  const parsed = decompressSignalSafe<PanSignal>(payload);
  if (
    parsed !== null &&
    typeof parsed === "object" &&
    (parsed.type === "offer" || parsed.type === "answer") &&
    typeof parsed.sdp === "string" &&
    parsed.sdp.length > 0 &&
    parsed.sdp.length <= MAX_SDP_LENGTH
  ) {
    return { ...parsed, playerName: sanitizeName(parsed.playerName, "Gracz") };
  }
  return null;
}

/**
 * Stan stołu dla wybranego miejsca: własna ręka w całości, ręce pozostałych
 * zamienione na ukryte karty o tej samej liczbie (licznik kart zostaje,
 * karty nie wyciekają). Host wysyła gościowi tylko taką wersję.
 */
export function filterPanStateForSeat(
  state: PanGameState,
  seat: PanSeat,
): PanGameState {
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

export interface PanLinkConfig {
  isHost: boolean;
  /** Nazwa lokalnego gracza — trafia do kodu oferty/odpowiedzi. */
  playerName: string;
  /** Miejsce lokalnego gracza (host = 0, gość = 1). */
  localSeat: PanSeat;
  /** Miejsca zajęte przez AI (v1: ostatnie wolne miejsce). */
  aiSeats: PanSeat[];
  aiLevels: AIDifficulty[];
  speed: "slow" | "normal" | "fast";
  /** Stan hosta (host tylko). */
  getState: () => PanGameState | null;
  /** Ruch hosta: reducer + zapis stanu (host tylko). */
  applyAction: (action: PanAction) => PanGameState | null;
  onRemoteState: (state: PanGameState) => void;
  onConnected: (connected: boolean) => void;
  /** Ręczny fallback: nowy kod oferty/odpowiedzi do skopiowania. */
  onSignal?: (message: PanSignal) => void;
  onPlayerAssigned?: (seat: PanSeat, playerNames: string[]) => void;
  onGameStart?: (state: PanGameState) => void;
  /** Nazwa gościa z kodu odpowiedzi (host tylko). */
  getClientName?: () => string;
  /** Gość podała imię po połączeniu (host aktualizuje nazwy w stanie). */
  onClientName?: (name: string) => void;
  /** Host dostaje prośbę o wpuszczenie gościa (po hello) — trzeba potwierdzić. */
  onGuestJoinRequest?: (name: string) => void;
  /** Gość odrzucony przez hosta (odmowa albo inna gra) — trwały komunikat. */
  onJoinDeclined?: (reason: string) => void;
  /** Komunikat dla gościa (np. po odrzuceniu wejścia). */
  onError?: (message: string) => void;
  /** Tryb peer: czekamy na hello od gościa zanim host wyśle player-assign. */
  waitForGuestHello?: boolean;
}

export interface PanLink {
  send: (action: PanAction) => void;
  destroy: () => void;
  /** Host: potwierdź dołączenie gościa (po hello). */
  confirmGuestJoin?: () => void;
  /** Host: odrzuć dołączenie gościa (gość dostaje „join-declined"). */
  rejectGuestJoin?: () => void;
  /** Ręczny fallback tylko: kroki sygnalizacji. */
  createOffer?: () => Promise<void>;
  handleOffer?: (sdp: string) => Promise<void>;
  handleAnswer?: (sdp: string) => Promise<void>;
}

const speedDelay = { slow: 1700, normal: 950, fast: 320 };

/**
 * Rdzeń protokołu Pana: niezależny od kanału. `sendText` wysyła JSON,
 * `open`/`message`/`close` woła warstwa transportowa.
 */
export function createPanProtocol(
  config: PanLinkConfig,
  sendText: (text: string) => void,
) {
  const {
    isHost,
    aiSeats,
    aiLevels,
    speed,
    getState,
    applyAction,
    onRemoteState,
    onConnected,
    onPlayerAssigned,
    onGameStart,
    getClientName,
  } = config;

  let destroyed = false;
  let aiTimer: number | null = null;
  let assignedSeat: PanSeat = config.localSeat;
  /** Imię gościa z prośby o wpuszczenie (do momentu potwierdzenia przez hosta). */
  let pendingHelloName: string | null = null;
  /** Host: gość potwierdzony przy stole (rozłączenie obcego gościa go nie rusza). */
  let guestConfirmed = false;

  function isAiSeat(seat: number): boolean {
    return aiSeats.includes(seat as PanSeat);
  }

  function aiLevel(seat: number): AIDifficulty {
    const index = Math.max(0, seat - 1);
    return aiLevels[index] ?? aiLevels[aiLevels.length - 1] ?? "hard";
  }

  function send(message: PanChannelMessage) {
    if (destroyed) return;
    // Karty przeciwników nie jadą przez sieć — gość dostaje tylko własną rękę.
    const safe: PanChannelMessage =
      isHost && (message.type === "state-update" || message.type === "game-start")
        ? { ...message, state: filterPanStateForSeat(message.state, 1) }
        : message;
    sendText(JSON.stringify(safe));
  }

  function clearAiTimer() {
    if (aiTimer !== null) {
      window.clearTimeout(aiTimer);
      aiTimer = null;
    }
  }

  /** Host: AI gra po kolei, aż kolej wróci do człowieka. */
  function scheduleAiTurn(state: PanGameState) {
    if (destroyed || !isHost) return;
    clearAiTimer();
    if (state.phase !== "playing" || !isAiSeat(state.turn)) return;
    const seat = state.turn as PanSeat;
    const action = choosePanAIAction(state, seat, aiLevel(seat));
    if (!action) return;
    aiTimer = window.setTimeout(() => {
      aiTimer = null;
      if (destroyed) return;
      const next = applyAction(action);
      if (!next) return;
      send({ type: "state-update", state: next });
      scheduleAiTurn(next);
    }, Math.max(650, speedDelay[speed]));
  }

  function applyHostAction(action: PanAction) {
    const next = applyAction(action);
    if (!next) return;
    send({ type: "state-update", state: next });
    scheduleAiTurn(next);
  }

  return {
    /** Połączenie gotowe (u hosta = gość dołączył). */
    open() {
      if (destroyed) return;
      onConnected(true);
      if (!isHost) {
        // Gość podaje imię i grę — host porówna, zanim wpuści do stołu.
        send({ type: "hello", playerName: config.playerName, gameId: "pan" });
        return;
      }
      const clientName = getClientName?.() ?? "";
      if (config.waitForGuestHello && !clientName) {
        // Tryb peer: czekamy na hello od gościa (host potwierdza wejście).
        return;
      }
      const state = getState();
      const names = state
        ? [
            state.playerNames[0],
            clientName,
            state.playerNames[2],
          ]
        : [];
      send({ type: "player-assign", playerId: 1, playerNames: names });
      guestConfirmed = true;
      if (state) {
        // Pierwszy ruch może należeć do AI — bez tego stół by czekał.
        send({ type: "game-start", state });
        scheduleAiTurn(state);
      }
    },
    message(raw: unknown) {
      try {
        let message: PanChannelMessage;
        if (typeof raw === "string") {
          try {
            message = JSON.parse(raw) as PanChannelMessage;
          } catch {
            return;
          }
        } else if (raw && typeof raw === "object") {
          message = raw as PanChannelMessage;
        } else {
          return;
        }
        if (!message || typeof message.type !== "string") return;
        if (message.type === "join-declined") {
          // Host odmówił wpuszczenia gościa (albo to inna gra).
          const reason =
            typeof message.reason === "string" && message.reason
              ? message.reason
              : "Gospodarz nie wpuścił Cię do stołu";
          config.onJoinDeclined?.(reason);
          config.onError?.(reason);
          // Gość sam wraca do menu; host nie zrywa pokoju.
          onConnected(false);
          return;
        }

        if (message.type === "hello" && isHost) {
          // Gość zaproponował wejście — najpierw zgadza się gra,
          // potem host potwierdza („Wpuść / Odrzuć").
          const clientName = sanitizeName(message.playerName, "Gość");
          if (message.gameId === undefined) {
            const reason = "Druga osoba ma starą wersję. Odśwież stronę.";
            pendingHelloName = null;
            config.onError?.(reason);
            send({ type: "join-declined", reason });
            return;
          }
          if (message.gameId !== "pan") {
            pendingHelloName = null;
            send({
              type: "join-declined",
              reason: "Ten stół gra w Pan, nie w Tysiąc",
            });
            return;
          }
          pendingHelloName = clientName;
          config.onGuestJoinRequest?.(clientName);
          return;
        }
        if (message.type === "player-assign") {
          assignedSeat = message.playerId;
          onPlayerAssigned?.(message.playerId, message.playerNames);
        } else if (message.type === "game-start") {
          if (!isPanGameState(message.state)) {
            console.warn("Odrzucono nieprawidłowy stan startowy Pana od drugiego gracza.");
            return;
          }
          onGameStart?.(message.state);
        } else if (message.type === "state-update") {
          if (!isPanGameState(message.state)) {
            console.warn("Odrzucono nieprawidłową aktualizację stanu Pana od drugiego gracza.");
            return;
          }
          onRemoteState(message.state);
        } else if (message.type === "action" && isHost) {
          if (!ownsPanAction(message.action, message.fromPlayer)) return;
          applyHostAction(message.action);
        }
      } catch (error) {
        console.warn("Nieobsłużona wiadomość sieciowa Pana:", error);
      }
    },
    close() {
      if (destroyed) return;
      clearAiTimer();
      // Obcy/odrzucony gość nie wywraca gospodarza z jego stołu.
      if (isHost && !guestConfirmed) return;
      onConnected(false);
    },
    send(action: PanAction) {
      if (destroyed) return;
      if (isHost) {
        applyHostAction(action);
      } else {
        send({ type: "action", action, fromPlayer: assignedSeat });
      }
    },
    confirmGuestJoin() {
      if (pendingHelloName === null) return;
      const clientName = pendingHelloName;
      pendingHelloName = null;
      guestConfirmed = true;
      config.onClientName?.(clientName);
      const state = getState();
      const names = state
        ? [state.playerNames[0], clientName, state.playerNames[2]]
        : [];
      send({ type: "player-assign", playerId: 1, playerNames: names });
      if (state) send({ type: "game-start", state });
    },
    rejectGuestJoin() {
      if (pendingHelloName === null) return;
      pendingHelloName = null;
      send({ type: "join-declined" });
    },
    destroy() {
      destroyed = true;
      clearAiTimer();
    },
  };
}

/** Domyślne połączenie: kod pokoju przez PeerJS. */
export interface PanPeerLinkConfig extends PanLinkConfig {
  /** Kod pokoju (host) albo kod wpisany przez gościa. */
  roomCode: string;
  onRoomReady?: (code: string) => void;
  onError: (message: string) => void;
}

export function createPanPeerLink(config: PanPeerLinkConfig): PanLink {
  const protocol = createPanProtocol(
    { ...config, waitForGuestHello: true },
    (text) => room?.send(text),
  );
  const handlers = {
    onReady: (code: string) => config.onRoomReady?.(code),
    onOpen: () => protocol.open(),
    onData: (data: unknown) => protocol.message(data),
    onClose: () => protocol.close(),
    onError: (message: string) => config.onError(message),
    isSessionBusy: () => config.getState() !== null,
  };
  const room: PeerRoom = config.isHost
    ? createHostRoom(handlers)
    : joinHostRoom(config.roomCode, handlers);

  return {
    send: (action) => protocol.send(action),
    confirmGuestJoin: () => protocol.confirmGuestJoin?.(),
    rejectGuestJoin: () => protocol.rejectGuestJoin?.(),
    destroy() {
      protocol.destroy();
      room.destroy();
    },
  };
}

/** Fallback: ręczna wymiana kodów SDP (bez serwera kodów). */
export function createPanLink(config: PanLinkConfig): PanLink {
  let destroyed = false;
  let pc: RTCPeerConnection | null = null;
  let channel: RTCDataChannel | null = null;
  const protocol = createPanProtocol(config, (text) => {
    if (channel && channel.readyState === "open") channel.send(text);
  });

  async function waitForIce(target: RTCPeerConnection) {
    if (target.iceGatheringState === "complete") return;
    await new Promise<void>((resolve) => {
      const done = () => {
        target.onicegatheringstatechange = null;
        resolve();
      };
      target.onicegatheringstatechange = () => {
        if (target.iceGatheringState === "complete") done();
      };
      window.setTimeout(done, 3000);
    });
  }

  async function createConnection() {
    pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    pc.onconnectionstatechange = () => {
      if (!destroyed && pc?.connectionState === "failed") protocol.close();
    };
    if (config.isHost) {
      attachChannel(pc.createDataChannel("pan", { ordered: true }));
    } else {
      pc.ondatachannel = (event) => attachChannel(event.channel);
    }
    return pc;
  }

  function attachChannel(incoming: RTCDataChannel) {
    channel = incoming;
    channel.onopen = () => protocol.open();
    channel.onclose = () => protocol.close();
    channel.onerror = () => {
      /* zamknięcie przyjdzie przez onclose */
    };
    channel.onmessage = (event) => protocol.message(event.data);
  }

  return {
    send: (action) => protocol.send(action),
    async createOffer() {
      const conn = await createConnection();
      const offer = await conn.createOffer();
      await conn.setLocalDescription(offer);
      await waitForIce(conn);
      config.onSignal?.({
        type: "offer",
        sdp: conn.localDescription?.sdp ?? "",
        playerName: config.playerName,
      });
    },
    async handleOffer(sdp: string) {
      if (!isSdpPayload(sdp)) throw new Error("Nieprawidłowy SDP");
      const conn = await createConnection();
      await conn.setRemoteDescription({ type: "offer", sdp });
      const answer = await conn.createAnswer();
      await conn.setLocalDescription(answer);
      await waitForIce(conn);
      config.onSignal?.({
        type: "answer",
        sdp: conn.localDescription?.sdp ?? "",
        playerName: config.playerName,
      });
    },
    async handleAnswer(sdp: string) {
      if (!isSdpPayload(sdp)) throw new Error("Nieprawidłowy SDP");
      if (pc) await pc.setRemoteDescription({ type: "answer", sdp });
    },
    destroy() {
      destroyed = true;
      protocol.destroy();
      channel?.close();
      channel = null;
      pc?.close();
      pc = null;
    },
    confirmGuestJoin: () => protocol.confirmGuestJoin?.(),
    rejectGuestJoin: () => protocol.rejectGuestJoin?.(),
  };
}

/**
 * Własność ruchu: gracz rusza wyłącznie swoim miejscem. Nowe rozdanie może
 * zgłosić każdy uczestnik — reducer i tak je zignoruje poza końcem rozdania.
 */
export function ownsPanAction(action: PanAction, seat: PanSeat): boolean {
  if (action.type === "NEXT_ROUND") return true;
  return Number.isInteger(action.player) && action.player === seat;
}
