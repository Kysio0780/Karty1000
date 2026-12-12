import type { GameAction, GameState, AIDifficulty } from "../game";
import { chooseAIAction, filterStateForClient, isGameState, isHiddenCard } from "../game";
import { sanitizeName } from "../utils/names";
import * as pako from "pako";

/** Cache for compressed signaling messages (key: JSON string, value: compressed base64). */
const compressSignalCache = new Map<string, string>();

/** Cache nie może rosnąć przez całą sesję — trzymamy ostatnie 50 wpisów (LRU). */
export const MAX_COMPRESS_CACHE = 50;

/** Limity ręcznych kodów SDP / QR: wejście base64 i wyjście po inflacie. */
export const MAX_SIGNAL_INPUT = 200_000;
export const MAX_SIGNAL_OUTPUT = 100_000;

/** Najdłuższy akceptowany SDP z wklejonego kodu. */
export const MAX_SDP_LENGTH = 50_000;

const signalDecoder = new TextDecoder();

/** Compress a signaling message for QR code (deflate + base64). */
export function compressSignal(message: SignalingMessage): string {
  const json = JSON.stringify(message);
  // Check cache first
  const cached = compressSignalCache.get(json);
  if (cached !== undefined) {
    // LRU: odśwież wpis, żeby wypadały naprawdę najstarsze.
    compressSignalCache.delete(json);
    compressSignalCache.set(json, cached);
    return cached;
  }
  const compressed = pako.deflate(json, { level: 9 });
  // Convert Uint8Array to base64
  let binary = "";
  for (let i = 0; i < compressed.length; i++) {
    binary += String.fromCharCode(compressed[i]);
  }
  const result = btoa(binary);
  if (compressSignalCache.size >= MAX_COMPRESS_CACHE) {
    const oldest = compressSignalCache.keys().next().value;
    if (oldest !== undefined) compressSignalCache.delete(oldest);
  }
  compressSignalCache.set(json, result);
  return result;
}

/** Ile wpisów jest w cache (diagnostyka/testy). */
export function signalCacheSize(): number {
  return compressSignalCache.size;
}

/**
 * Decompress a signaling message from QR code (base64 + inflate) with limits.
 * Wejście ponad 200 kB base64 i wyjście ponad 100 kB są odrzucane, żeby
 * spreparowany kod nie wyczerpał pamięci karty.
 */
export function decompressSignalSafe<T = unknown>(payload: unknown): T | null {
  if (typeof payload !== "string") return null;
  const trimmed = payload.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_SIGNAL_INPUT) return null;
  try {
    const compressed = Uint8Array.from(atob(trimmed), (c) => c.charCodeAt(0));
    const inflator = new pako.Inflate({ chunkSize: 16 * 1024 });
    const chunks: Uint8Array[] = [];
    let total = 0;
    let overflow = false;
    inflator.onData = (chunk: Uint8Array) => {
      if (overflow) return;
      total += chunk.length;
      if (total > MAX_SIGNAL_OUTPUT) {
        overflow = true;
        return;
      }
      chunks.push(chunk);
    };
    inflator.push(compressed, true);
    if (overflow || inflator.err) return null;
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return JSON.parse(signalDecoder.decode(bytes)) as T;
  } catch {
    return null;
  }
}

/** Decompress a signaling message from QR code (base64 + inflate). */
export function decompressSignal(payload: string): SignalingMessage | null {
  return decompressSignalSafe<SignalingMessage>(payload);
}

/** SDP z wklejonego kodu: niepusty tekst o rozsądnej długości. */
export function isSdpPayload(value: unknown, maxLength = MAX_SDP_LENGTH): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength;
}

/**
 * Transport interface for game actions.
 * In Phase 1 (offline), this uses a synchronous loopback implementation.
 * In Phase 2, this can be swapped for WebRTC DataChannel without UI changes.
 */

export type PlayerId = 0 | 1 | 2;

export interface Transport {
  /** Initialize the transport. Called once at game start. */
  init(hostPlayerId: PlayerId): void;

  /** Send an action from the local player to the host. */
  send(action: GameAction): void;

  /** Subscribe to state updates from the host. */
  onState(callback: (state: GameState) => void): () => void;

  /** Subscribe to actions from other players (for AI simulation). */
  onAction(callback: (action: GameAction) => void): () => void;

  /** Clean up resources. */
  destroy(): void;

  /**
   * Host: potwierdź dołączenie gościa (wywołane po hello, zanim partia startuje).
   * Opzionalne — transporty bez hello (SDP fallback) ich nie mają.
   */
  confirmGuestJoin?(): void;

  /** Host: odrzuć dołączenie gościa (gość dostaje „join-declined"). */
  rejectGuestJoin?(): void;

  /** Internal signaling handlers for WebRTC (Phase 2). */
  _signaling?: {
    createOffer: () => Promise<void>;
    handleOffer: (offerSdp: string) => Promise<void>;
    handleAnswer: (answerSdp: string) => Promise<void>;
    handleIceCandidate: (candidate: RTCIceCandidateInit) => Promise<void>;
  };
}

/** Configuration for creating a transport. */
export interface TransportConfig {
  /** Player ID of the local human player (always 0 in current offline mode). */
  localPlayerId: PlayerId;
  /** AI difficulty levels for opponents (index 1 and 2). */
  aiLevels: AIDifficulty[];
  /** Random number generator for AI decisions. */
  random: () => number;
  /** Callback to get the current full game state (host only). */
  getState: () => GameState;
  /** Callback to apply an action to the game state (host only). */
  applyAction: (action: GameAction) => GameState;
  /** Callback to get current animation speed setting. */
  getSpeed: () => "slow" | "normal" | "fast";
}

/** Signaling message types for WebRTC connection setup. */
export type SignalingMessage =
  | { type: "offer"; sdp: string; playerName: string }
  | { type: "answer"; sdp: string; playerName: string }
  | { type: "ice-candidate"; candidate: RTCIceCandidateInit }
  | { type: "player-assign"; playerId: PlayerId; playerNames: string[] }
  | { type: "game-start"; state: GameState }
  | { type: "action"; action: GameAction; fromPlayer: PlayerId }
  | { type: "state-update"; state: GameState }
  | { type: "error"; message: string };

/** WebRTC transport configuration (extends base config). */
export interface WebRtcTransportConfig extends TransportConfig {
  /** Whether this peer is the host. */
  isHost: boolean;
  /** Local player name for signaling. */
  playerName: string;
  /** Callback when signaling message needs to be sent (manual copy-paste). */
  onSignal: (message: SignalingMessage) => void;
  /** Called when connection state changes. */
  onConnectionChange?: (connected: boolean) => void;
  /** Called when player is assigned (client only). */
  onPlayerAssigned?: (playerId: PlayerId, playerNames: string[]) => void;
  /** Called when game starts (client only). */
  onGameStart?: (state: GameState) => void;
}

/**
 * Creates a WebRTC transport for P2P multiplayer.
 * Host-authoritative: host runs game logic, clients send actions via DataChannel.
 * Uses manual SDP signaling (copy-paste) for Phase 2.
 */
export function createWebRtcTransport(config: WebRtcTransportConfig): Transport {
  const {
    localPlayerId,
    aiLevels,
    random,
    getState,
    applyAction,
    getSpeed,
    isHost,
    playerName,
    onSignal,
    onConnectionChange,
    onPlayerAssigned,
    onGameStart,
  } = config;

  let stateCallback: ((state: GameState) => void) | null = null;
  let actionCallback: ((action: GameAction) => void) | null = null;
  let destroyed = false;

  let peerConnection: RTCPeerConnection | null = null;
  let dataChannel: RTCDataChannel | null = null;
  let assignedPlayerId: PlayerId = localPlayerId;
  let isConnected = false;
  // Track which player IDs are human (not AI)
  let humanPlayerIds: Set<PlayerId> = new Set();
  // Store client's name from answer for player-assign
  let clientPlayerName: string | null = null;
  if (isHost) {
    humanPlayerIds.add(0); // Host is always player 0
  } else {
    humanPlayerIds.add(localPlayerId); // Client's initial ID (will be updated on player-assign)
  }

  const speedDelay = { slow: 1700, normal: 950, fast: 300 };

  function notifyState() {
    if (stateCallback && !destroyed) {
      stateCallback(getState());
    }
  }

  function notifyAction(action: GameAction) {
    if (actionCallback && !destroyed) {
      actionCallback(action);
    }
  }

  function sendSignal(message: SignalingMessage) {
    onSignal(message);
  }

  function setupDataChannel(channel: RTCDataChannel) {
    dataChannel = channel;

    channel.onopen = () => {
      isConnected = true;
      onConnectionChange?.(true);

      if (isHost) {
        // Host assigns player IDs and sends initial state via DataChannel
        // (not sendSignal) so they go through handleMessage and trigger callbacks
        const state = getState();
        // Use client's name from answer if available, otherwise fall back to state.playerNames
        const playerNames = clientPlayerName
          ? [state.playerNames[0], clientPlayerName, state.playerNames[2]]
          : state.playerNames;
        // First client gets player 1
        dataChannel?.send(
          JSON.stringify({
            type: "player-assign",
            playerId: 1,
            playerNames,
          })
        );
        // Send current game state
        const filteredState = filterStateForClient(state, 1);
        dataChannel?.send(
          JSON.stringify({ type: "game-start", state: filteredState })
        );
      }
    };

    channel.onclose = () => {
      isConnected = false;
      onConnectionChange?.(false);
    };

    channel.onerror = (error) => {
      console.error("DataChannel error:", error);
    };

    channel.onmessage = (event) => {
      try {
        const message: SignalingMessage = JSON.parse(event.data);
        handleMessage(message);
      } catch (error) {
        console.error("Failed to parse signaling message:", error);
      }
    };
  }

  function handleMessage(message: SignalingMessage) {
    switch (message.type) {
      case "player-assign":
        assignedPlayerId = message.playerId;
        humanPlayerIds.add(message.playerId);
        onPlayerAssigned?.(message.playerId, message.playerNames);
        break;

      case "game-start":
        // Client receives initial filtered state — tylko poprawny stan.
        if (!isGameState(message.state)) {
          console.warn("Odrzucono nieprawidłowy stan startowy od gospodarza.");
          return;
        }
        onGameStart?.(message.state);
        break;

      case "action":
        if (isHost) {
          // Host validates ownership and applies action from client
          if (!ownsTysiacAction(message.action, message.fromPlayer)) return;
          const newState = applyAction(message.action);
          notifyAction(message.action);
          notifyState();

          // Broadcast updated state to all clients
          broadcastState(newState);

          // Schedule AI if needed
          if (newState.turn !== 0 && newState.turn !== assignedPlayerId) {
            scheduleAITurn(newState);
          }
        }
        break;

      case "state-update":
        // Client receives state updates from host — tylko poprawny stan.
        if (!isGameState(message.state)) {
          console.warn("Odrzucono nieprawidłową aktualizację stanu od gospodarza.");
          return;
        }
        if (stateCallback) {
          stateCallback(message.state);
        }
        break;

      case "error":
        console.error("Signaling error:", message.message);
        break;
    }
  }

  function broadcastState(state: GameState) {
    if (!dataChannel || dataChannel.readyState !== "open") return;

    // Host sends to its single client. Hide hands from THAT client's point of view
    // (player 1), not the host's (assignedPlayerId = 0). Otherwise the client
    // receives its own hand masked as hidden on the first state update.
    const filteredState = filterStateForClient(state, 1);
    try {
      dataChannel.send(JSON.stringify({ type: "state-update", state: filteredState }));
    } catch (error) {
      // Silently ignore harmless RTCErrorEvent on send (e.g., during disconnect)
      if (error instanceof RTCErrorEvent || (error as any)?.name === "RTCError") {
        // Expected during connection teardown
      } else {
        console.error("DataChannel send error:", error);
      }
    }
  }

  function scheduleAITurn(state: GameState) {
    if (destroyed || !isHost) return;
    // Only process AI turns for non-human players
    const turn = state.turn as PlayerId;
    if (!humanPlayerIds.has(turn)) {
      const level = aiLevels[turn - 1];
      const action = chooseAIAction(state, { level, random });
      if (action) {
        const baseDelay = state.phase === "talon" ? 1400 : 950;
        const delay = Math.max(baseDelay, speedDelay[getSpeed()]);
        setTimeout(() => {
          if (destroyed) return;
          const newState = applyAction(action);
          notifyAction(action);
          notifyState();
          broadcastState(newState);
          const newTurn = newState.turn as PlayerId;
          if (!humanPlayerIds.has(newTurn)) {
            scheduleAITurn(newState);
          }
        }, delay);
      }
    }
  }

  async function createPeerConnection() {
    peerConnection = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });

    peerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal({ type: "ice-candidate", candidate: event.candidate.toJSON() });
      }
    };

    peerConnection.onconnectionstatechange = () => {
      const connected = peerConnection?.connectionState === "connected";
      if (connected !== isConnected) {
        isConnected = connected;
        onConnectionChange?.(connected);
      }
    };

    if (isHost) {
      // Host creates data channel
      dataChannel = peerConnection.createDataChannel("game", { ordered: true });
      setupDataChannel(dataChannel);
    } else {
      // Client receives data channel
      peerConnection.ondatachannel = (event) => {
        setupDataChannel(event.channel);
      };
    }

    return peerConnection;
  }

  async function createOffer() {
    const pc = await createPeerConnection();
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    // Wait for ICE gathering to complete so the offer includes candidates
    await new Promise<void>((resolve) => {
      if (pc.iceGatheringState === "complete") {
        resolve();
      } else {
        const checkState = () => {
          if (pc.iceGatheringState === "complete") {
            pc.onicegatheringstatechange = null;
            resolve();
          }
        };
        pc.onicegatheringstatechange = checkState;
        // Fallback timeout in case gathering takes too long
        setTimeout(() => {
          pc.onicegatheringstatechange = null;
          resolve();
        }, 3000);
      }
    });
    const finalOffer = pc.localDescription!;
    sendSignal({ type: "offer", sdp: finalOffer.sdp!, playerName });
  }

  async function handleOffer(offerSdp: string) {
    const pc = await createPeerConnection();
    await pc.setRemoteDescription({ type: "offer", sdp: offerSdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    // Wait for ICE gathering to complete so the answer includes candidates
    await new Promise<void>((resolve) => {
      if (pc.iceGatheringState === "complete") {
        resolve();
      } else {
        const checkState = () => {
          if (pc.iceGatheringState === "complete") {
            pc.onicegatheringstatechange = null;
            resolve();
          }
        };
        pc.onicegatheringstatechange = checkState;
        setTimeout(() => {
          pc.onicegatheringstatechange = null;
          resolve();
        }, 3000);
      }
    });
    const finalAnswer = pc.localDescription!;
    sendSignal({ type: "answer", sdp: finalAnswer.sdp!, playerName });
  }

  async function handleAnswer(answerSdp: string, answerPlayerName?: string) {
    if (peerConnection) {
      await peerConnection.setRemoteDescription({ type: "answer", sdp: answerSdp });
    }
    // Store client's name from answer for use in player-assign
    if (answerPlayerName) {
      clientPlayerName = sanitizeName(answerPlayerName, "Gość");
    }
  }

  async function handleIceCandidate(candidate: RTCIceCandidateInit) {
    // Candidates are embedded in the SDP; ignore stray trickle candidates that
    // arrive before a remote description exists (would throw "remote description was null").
    if (peerConnection?.remoteDescription) {
      await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
    }
  }

  return {
    init(_hostPlayerId: PlayerId) {
      // For WebRTC, hostPlayerId tells us if we're host (0) or client
      // Connection is established manually via signaling
    },

    send(action: GameAction) {
      if (destroyed || !dataChannel || dataChannel.readyState !== "open") return;

      if (isHost) {
        // Host applies locally
        const newState = applyAction(action);
        notifyAction(action);
        notifyState();
        broadcastState(newState);

        const newTurn = newState.turn as PlayerId;
        if (!humanPlayerIds.has(newTurn)) {
          scheduleAITurn(newState);
        }
      } else {
        // Client sends to host
        try {
          dataChannel.send(JSON.stringify({ type: "action", action, fromPlayer: assignedPlayerId }));
        } catch (error) {
          // Silently ignore harmless RTCErrorEvent on send (e.g., during disconnect)
          if (error instanceof RTCErrorEvent || (error as any)?.name === "RTCError") {
            // Expected during connection teardown
          } else {
            console.error("DataChannel send error:", error);
          }
        }
      }
    },

    onState(callback: (state: GameState) => void) {
      stateCallback = callback;
      // For host, immediately notify with current state
      if (isHost) {
        callback(getState());
      }
      return () => {
        stateCallback = null;
      };
    },

    onAction(callback: (action: GameAction) => void) {
      actionCallback = callback;
      return () => {
        actionCallback = null;
      };
    },

    destroy() {
      destroyed = true;
      stateCallback = null;
      actionCallback = null;
      if (dataChannel) {
        dataChannel.close();
        dataChannel = null;
      }
      if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
      }
    },

    // Expose signaling handlers for manual connection
    _signaling: {
      createOffer,
      handleOffer,
      handleAnswer,
      handleIceCandidate,
    },
  };
}

/**
 * Creates a loopback transport for offline play.
 * Actions are dispatched synchronously through the reducer.
 * AI actions are generated locally and fed back through the same pipeline.
 */
export function createLoopbackTransport(config: TransportConfig): Transport {
  const { localPlayerId, aiLevels, random, getState, applyAction, getSpeed } = config;

  let stateCallback: ((state: GameState) => void) | null = null;
  let actionCallback: ((action: GameAction) => void) | null = null;
  let destroyed = false;

  const speedDelay = { slow: 1700, normal: 950, fast: 300 };

  function notifyState() {
    if (stateCallback && !destroyed) {
      stateCallback(getState());
    }
  }

  function notifyAction(action: GameAction) {
    if (actionCallback && !destroyed) {
      actionCallback(action);
    }
  }

  function scheduleAITurn(state?: GameState) {
    if (destroyed) return;
    const currentState = state ?? getState();
    // Only process AI turns for non-human players
    if (currentState.turn !== localPlayerId) {
      const level = aiLevels[currentState.turn - 1];
      const action = chooseAIAction(currentState, { level, random });
      if (action) {
        // Small delay to simulate thinking, matching existing behavior
        const baseDelay = currentState.phase === "talon" ? 1400 : 950;
        const delay = Math.max(baseDelay, speedDelay[getSpeed()]);
        setTimeout(() => {
          if (destroyed) return;
          const newState = applyAction(action);
          notifyAction(action);
          notifyState();
          // Check if next turn is also AI
          if (newState.turn !== localPlayerId && newState.phase !== "roundEnd" && newState.phase !== "gameOver") {
            scheduleAITurn(newState);
          }
        }, delay);
      }
    }
  }

  return {
    init(_hostPlayerId: PlayerId) {
      // In loopback mode, host is always the local player
      // Initial state notification
      notifyState();
      // If first turn is AI, schedule it (use current state from getState)
      scheduleAITurn();
    },

    send(action: GameAction) {
      if (destroyed) return;
      const newState = applyAction(action);
      notifyAction(action);
      notifyState();
      // If next turn is AI, schedule it (pass newState to avoid stale getState)
      if (newState.turn !== localPlayerId && newState.phase !== "roundEnd" && newState.phase !== "gameOver") {
        scheduleAITurn(newState);
      }
    },

    onState(callback: (state: GameState) => void) {
      stateCallback = callback;
      // Immediately notify with current state
      callback(getState());
      return () => {
        stateCallback = null;
      };
    },

    onAction(callback: (action: GameAction) => void) {
      actionCallback = callback;
      return () => {
        actionCallback = null;
      };
    },

    destroy() {
      destroyed = true;
      stateCallback = null;
      actionCallback = null;
    },
  };
}

/**
 * Własność ruchu w Tysiącu: gracz rusza wyłącznie swoim miejscem.
 * Nowe rozdanie i zebranie lewy nie mają autora (pilnuje ich reducer),
 * więc gość może je zgłosić.
 */
export function ownsTysiacAction(action: GameAction, seat: PlayerId): boolean {
  if (action.type === "NEXT_ROUND" || action.type === "COLLECT") return true;
  const player = (action as { player?: unknown }).player;
  return Number.isInteger(player) && player === seat;
}

/**
 * Filter game state for a specific client, hiding other players' private cards.
 * Re-exported from game.ts for convenience.
 */
export { filterStateForClient, isHiddenCard };
