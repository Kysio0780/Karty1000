/**
 * Połączenie „Przez Wi-Fi" dla gry „Makao" (host + gość + AI).
 *
 * Dwa kanały, jeden protokół:
 * - `createMakaoPeerLink` — kod pokoju 6 znaków przez publiczny PeerJS,
 * - `createMakaoLink` — ręczna wymiana kodów SDP (fallback awaryjny).
 *
 * Host jest źródłem prawdy: waliduje ruch gościa reducerem i rozsyła stan.
 * Gość dostaje wyłącznie własną rękę — ręce pozostałych miejsc to ukryte
 * karty o tej samej liczbie (licznik zostaje, karty nie wyciekają).
 */
import * as pako from "pako";
import type { AIDifficulty, Card } from "../game";
import {
  chooseMakaoAIAction,
  type MakaoAction,
  type MakaoGameState,
} from "../makao/makao";
import { isMakaoGameState } from "../makao/storage";
import { sanitizeName } from "../utils/names";
import { createHostRoom, joinHostRoom, type PeerRoom } from "./peerRoom";
import { decompressSignalSafe, MAX_SDP_LENGTH, isSdpPayload } from "./transport";

/** Komunikaty sygnalizacyjne ręcznego fallbacku (do skopiowania / QR). */
export type MakaoSignal =
  | { type: "offer"; sdp: string; playerName: string }
  | { type: "answer"; sdp: string; playerName: string };

export type MakaoChannelMessage =
  | { type: "hello"; playerName: string }
  | { type: "player-assign"; playerId: number; playerNames: string[] }
  | { type: "game-start"; state: MakaoGameState }
  | { type: "action"; action: MakaoAction; fromPlayer: number }
  | { type: "state-update"; state: MakaoGameState };

export function compressMakaoSignal(message: MakaoSignal): string {
  const compressed = pako.deflate(JSON.stringify(message), { level: 9 });
  let binary = "";
  for (let i = 0; i < compressed.length; i++) {
    binary += String.fromCharCode(compressed[i]);
  }
  return btoa(binary);
}

export function decompressMakaoSignal(payload: string): MakaoSignal | null {
  const parsed = decompressSignalSafe<MakaoSignal>(payload);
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
 * zamienione na ukryte karty o tej samej liczbie.
 */
export function filterMakaoStateForSeat(
  state: MakaoGameState,
  seat: number,
): MakaoGameState {
  const filtered: MakaoGameState = structuredClone(state);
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
  // Cudze zgłoszenia „Makao!" nie są tajemnicą, ale ręce tak.
  filtered.log = filtered.log.map((event) => ({ ...event }));
  return filtered;
}

export interface MakaoLinkConfig {
  isHost: boolean;
  playerName: string;
  /** Miejsce lokalnego gracza (host = 0, gość = remoteSeat). */
  localSeat: number;
  /** Miejsce gościa przy stole. */
  remoteSeat: number;
  aiSeats: number[];
  aiLevels: AIDifficulty[];
  speed: "slow" | "normal" | "fast";
  getState: () => MakaoGameState | null;
  applyAction: (action: MakaoAction) => MakaoGameState | null;
  /** Host: zamiana miejsca Wi-Fi na AI po rozłączeniu gościa. */
  takeoverRemote?: (seat: number) => MakaoGameState | null;
  onRemoteState: (state: MakaoGameState) => void;
  onConnected: (connected: boolean) => void;
  /** Host: gość zniknął — partia trwa dalej (odliczanie przed przejęciem AI). */
  onPeerLost?: () => void;
  onSignal?: (message: MakaoSignal) => void;
  onPlayerAssigned?: (seat: number, playerNames: string[]) => void;
  onGameStart?: (state: MakaoGameState) => void;
  getClientName?: () => string;
  onClientName?: (name: string) => void;
}

export interface MakaoLink {
  send: (action: MakaoAction) => void;
  destroy: () => void;
  /** Host: przejęcie miejsca Wi-Fi przez AI (po odliczaniu 10 s). */
  takeover?: () => void;
  createOffer?: () => Promise<void>;
  handleOffer?: (sdp: string) => Promise<void>;
  handleAnswer?: (sdp: string) => Promise<void>;
}

const speedDelay = { slow: 1700, normal: 950, fast: 320 };

/** Rdzeń protokołu Makao: niezależny od kanału. */
export function createMakaoProtocol(
  config: MakaoLinkConfig,
  sendText: (text: string) => void,
) {
  const { isHost, aiLevels, speed, getState, applyAction } = config;
  let destroyed = false;
  let aiTimer: number | null = null;
  let assignedSeat: number = config.localSeat;
  let remoteSeat = config.remoteSeat;

  function aiLevel(seat: number): AIDifficulty {
    const index = Math.max(0, seat - 1);
    return aiLevels[index] ?? aiLevels[aiLevels.length - 1] ?? "hard";
  }

  function send(message: MakaoChannelMessage) {
    if (destroyed) return;
    const safe: MakaoChannelMessage =
      isHost &&
      (message.type === "state-update" || message.type === "game-start")
        ? { ...message, state: filterMakaoStateForSeat(message.state, remoteSeat) }
        : message;
    sendText(JSON.stringify(safe));
  }

  function clearAiTimer() {
    if (aiTimer !== null) {
      window.clearTimeout(aiTimer);
      aiTimer = null;
    }
  }

  /** Host: AI gra po kolei, aż kolej wróci do człowieka albo gościa. */
  function scheduleAiTurn(state: MakaoGameState) {
    if (destroyed || !isHost) return;
    clearAiTimer();
    if (state.phase !== "playing") return;
    const seat = state.turn;
    // Po rozłączeniu gościa miejsce „remote" zmienia się na „ai" i rusza dalej.
    if (state.playerTypes[seat] !== "ai") return;
    const action = chooseMakaoAIAction(state, seat, aiLevel(seat));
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

  function applyHostAction(action: MakaoAction) {
    const next = applyAction(action);
    if (!next) return;
    send({ type: "state-update", state: next });
    scheduleAiTurn(next);
  }

  return {
    open() {
      if (destroyed) return;
      config.onConnected(true);
      if (!isHost) {
        send({ type: "hello", playerName: config.playerName });
        return;
      }
      const state = getState();
      const clientName = config.getClientName?.() ?? "";
      const names = state
        ? state.playerNames.map((name, index) =>
            index === remoteSeat ? clientName || name : name,
          )
        : [];
      send({ type: "player-assign", playerId: remoteSeat, playerNames: names });
      if (state) {
        send({ type: "game-start", state });
        scheduleAiTurn(state);
      }
    },
    message(raw: unknown) {
      try {
        let message: MakaoChannelMessage;
        if (typeof raw === "string") {
          try {
            message = JSON.parse(raw) as MakaoChannelMessage;
          } catch {
            return;
          }
        } else if (raw && typeof raw === "object") {
          message = raw as MakaoChannelMessage;
        } else {
          return;
        }
        if (!message || typeof message.type !== "string") return;

        if (message.type === "hello" && isHost) {
          const clientName = sanitizeName(message.playerName, "Gość");
          config.onClientName?.(clientName);
          const state = getState();
          const names = state
            ? state.playerNames.map((name, index) =>
                index === remoteSeat ? clientName : name,
              )
            : [];
          send({ type: "player-assign", playerId: remoteSeat, playerNames: names });
          if (state) send({ type: "game-start", state });
          return;
        }
        if (message.type === "player-assign") {
          assignedSeat = message.playerId;
          remoteSeat = message.playerId;
          config.onPlayerAssigned?.(message.playerId, message.playerNames);
        } else if (message.type === "game-start") {
          if (!isMakaoGameState(message.state)) {
            console.warn("Odrzucono nieprawidłowy stan startowy Makao od drugiego gracza.");
            return;
          }
          config.onGameStart?.(message.state);
        } else if (message.type === "state-update") {
          if (!isMakaoGameState(message.state)) {
            console.warn("Odrzucono nieprawidłową aktualizację stanu Makao od drugiego gracza.");
            return;
          }
          config.onRemoteState(message.state);
        } else if (message.type === "action" && isHost) {
          if (!ownsMakaoAction(message.action, message.fromPlayer)) return;
          applyHostAction(message.action);
        }
      } catch (error) {
        console.warn("Nieobsłużona wiadomość sieciowa Makao:", error);
      }
    },
    close() {
      if (destroyed) return;
      if (isHost) {
        // Partia trwa dalej (odliczanie przed przejęciem miejsca przez AI),
        // więc tury AI nie mogą się zatrzymać.
        config.onPeerLost?.();
        const state = getState();
        if (state) scheduleAiTurn(state);
        return;
      }
      clearAiTimer();
      config.onConnected(false);
    },
    send(action: MakaoAction) {
      if (destroyed) return;
      if (isHost) {
        applyHostAction(action);
      } else {
        send({ type: "action", action, fromPlayer: assignedSeat });
      }
    },
    takeover() {
      if (destroyed || !isHost) return;
      const next = config.takeoverRemote?.(remoteSeat);
      if (!next) return;
      send({ type: "state-update", state: next });
      scheduleAiTurn(next);
    },
    destroy() {
      destroyed = true;
      clearAiTimer();
    },
  };
}

export interface MakaoPeerLinkConfig extends MakaoLinkConfig {
  roomCode: string;
  onRoomReady?: (code: string) => void;
  onError: (message: string) => void;
}

export function createMakaoPeerLink(
  config: MakaoPeerLinkConfig,
): MakaoLink {
  const protocol = createMakaoProtocol(config, (text) => room?.send(text));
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
    takeover: () => protocol.takeover(),
    destroy() {
      protocol.destroy();
      room.destroy();
    },
  };
}

/** Fallback: ręczna wymiana kodów SDP (bez serwera kodów). */
export function createMakaoLink(config: MakaoLinkConfig): MakaoLink {
  let destroyed = false;
  let pc: RTCPeerConnection | null = null;
  let channel: RTCDataChannel | null = null;
  const protocol = createMakaoProtocol(config, (text) => {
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
      attachChannel(pc.createDataChannel("makao", { ordered: true }));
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
    takeover: () => protocol.takeover(),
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
  };
}

/** Własność ruchu: gracz rusza wyłącznie swoim miejscem. */
export function ownsMakaoAction(action: MakaoAction, seat: number): boolean {
  if (action.type === "NEW_GAME") return false;
  return Number.isInteger(action.player) && action.player === seat;
}
