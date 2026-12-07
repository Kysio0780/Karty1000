/**
 * Tysiąc przez kod pokoju (PeerJS). Ten sam protokół co ręczny WebRTC
 * w `transport.ts`: player-assign → game-start → action/state-update,
 * host jest źródłem prawdy i prowadzi AI.
 *
 * Protokół jest tu powtórzony (transport.ts zostaje nietknięty jako
 * sprawdzony fallback) — przy zmianie protokołu trzeba ruszyć oba miejsca.
 */
import { chooseAIAction, filterStateForClient, type AIDifficulty, type GameAction, type GameState } from "../game";
import type { PlayerId, Transport } from "./transport";
import { createHostRoom, joinHostRoom, type PeerRoom } from "./peerRoom";

type Message =
  | { type: "hello"; playerName: string }
  | { type: "player-assign"; playerId: PlayerId; playerNames: string[] }
  | { type: "game-start"; state: GameState }
  | { type: "action"; action: GameAction; fromPlayer: PlayerId }
  | { type: "state-update"; state: GameState };

export interface PeerTransportConfig {
  isHost: boolean;
  /** Kod pokoju: host — nadany, gość — wpisany. */
  roomCode: string;
  localPlayerId: PlayerId;
  playerName: string;
  aiLevels: AIDifficulty[];
  random: () => number;
  getState: () => GameState;
  applyAction: (action: GameAction) => GameState;
  getSpeed: () => "slow" | "normal" | "fast";
  onConnectionChange?: (connected: boolean) => void;
  onPlayerAssigned?: (playerId: PlayerId, playerNames: string[]) => void;
  onGameStart?: (state: GameState) => void;
  onRoomReady?: (code: string) => void;
  /** Gość podał imię po połączeniu (host wpisuje je do stanu gry). */
  onClientName?: (name: string) => void;
  onError: (message: string) => void;
}

const speedDelay = { slow: 1700, normal: 950, fast: 300 };

export function createPeerTransport(config: PeerTransportConfig): Transport {
  const {
    isHost,
    roomCode,
    localPlayerId,
    playerName,
    aiLevels,
    random,
    getState,
    applyAction,
    getSpeed,
  } = config;

  let stateCallback: ((state: GameState) => void) | null = null;
  let actionCallback: ((action: GameAction) => void) | null = null;
  let destroyed = false;
  let assignedPlayerId: PlayerId = localPlayerId;
  const humanPlayerIds = new Set<PlayerId>();
  if (isHost) humanPlayerIds.add(0);

  function send(message: Message) {
    if (destroyed) return;
    room.send(JSON.stringify(message));
  }

  function notifyState() {
    if (stateCallback && !destroyed) stateCallback(getState());
  }

  function notifyAction(action: GameAction) {
    if (actionCallback && !destroyed) actionCallback(action);
  }

  function broadcastState(state: GameState) {
    send({ type: "state-update", state: filterStateForClient(state, 1) });
  }

  function scheduleAITurn(state: GameState) {
    if (destroyed || !isHost) return;
    const turn = state.turn as PlayerId;
    if (humanPlayerIds.has(turn)) return;
    const level = aiLevels[turn - 1];
    const action = chooseAIAction(state, { level, random });
    if (!action) return;
    const baseDelay = state.phase === "talon" ? 1400 : 950;
    const delay = Math.max(baseDelay, speedDelay[getSpeed()]);
    window.setTimeout(() => {
      if (destroyed) return;
      const newState = applyAction(action);
      notifyAction(action);
      notifyState();
      broadcastState(newState);
      if (!humanPlayerIds.has(newState.turn as PlayerId)) {
        scheduleAITurn(newState);
      }
    }, delay);
  }

  function handleMessage(raw: unknown) {
    let message: Message;
    if (typeof raw === "string") {
      try {
        message = JSON.parse(raw) as Message;
      } catch {
        return;
      }
    } else if (raw && typeof raw === "object") {
      message = raw as Message;
    } else {
      return;
    }

    if (message.type === "hello" && isHost) {
      config.onClientName?.(message.playerName);
      const state = getState();
      send({
        type: "player-assign",
        playerId: 1,
        playerNames: [state.playerNames[0], message.playerName, state.playerNames[2]],
      });
      send({ type: "game-start", state: filterStateForClient(state, 1) });
      return;
    }
    if (message.type === "player-assign") {
      assignedPlayerId = message.playerId;
      humanPlayerIds.add(message.playerId);
      config.onPlayerAssigned?.(message.playerId, message.playerNames);
    } else if (message.type === "game-start") {
      config.onGameStart?.(message.state);
    } else if (message.type === "state-update") {
      stateCallback?.(message.state);
    } else if (message.type === "action" && isHost) {
      const newState = applyAction(message.action);
      notifyAction(message.action);
      notifyState();
      broadcastState(newState);
      if (!humanPlayerIds.has(newState.turn as PlayerId)) {
        scheduleAITurn(newState);
      }
    }
  }

  const room: PeerRoom = isHost
    ? createHostRoom({
        onReady: (code) => config.onRoomReady?.(code),
        onOpen: () => {
          config.onConnectionChange?.(true);
          const state = getState();
          send({
            type: "player-assign",
            playerId: 1,
            playerNames: [state.playerNames[0], playerName, state.playerNames[2]],
          });
          send({ type: "game-start", state: filterStateForClient(state, 1) });
        },
        onData: handleMessage,
        onClose: () => config.onConnectionChange?.(false),
        onError: config.onError,
      })
    : joinHostRoom(roomCode, {
        onOpen: () => {
          config.onConnectionChange?.(true);
          send({ type: "hello", playerName });
        },
        onData: handleMessage,
        onClose: () => config.onConnectionChange?.(false),
        onError: config.onError,
      });

  return {
    init() {
      /* Połączenie ustawia kod pokoju — nic do zrobienia. */
    },
    send(action: GameAction) {
      if (destroyed) return;
      if (isHost) {
        const newState = applyAction(action);
        notifyAction(action);
        notifyState();
        broadcastState(newState);
        if (!humanPlayerIds.has(newState.turn as PlayerId)) {
          scheduleAITurn(newState);
        }
      } else {
        send({ type: "action", action, fromPlayer: assignedPlayerId });
      }
    },
    onState(callback) {
      stateCallback = callback;
      if (isHost) callback(getState());
      return () => {
        stateCallback = null;
      };
    },
    onAction(callback) {
      actionCallback = callback;
      return () => {
        actionCallback = null;
      };
    },
    destroy() {
      destroyed = true;
      stateCallback = null;
      actionCallback = null;
      room.destroy();
    },
  };
}
