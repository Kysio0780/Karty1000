/**
 * Tysiąc przez kod pokoju (PeerJS). Ten sam protokół co ręczny WebRTC
 * w `transport.ts`: player-assign → game-start → action/state-update,
 * host jest źródłem prawdy i prowadzi AI.
 *
 * Protokół jest tu powtórzony (transport.ts zostaje nietknięty jako
 * sprawdzony fallback) — przy zmianie protokołu trzeba ruszyć oba miejsca.
 */
import { chooseAIAction, filterStateForClient, isGameState, type AIDifficulty, type GameAction, type GameState } from "../game";
import { sanitizeName } from "../utils/names";
import type { PlayerId, Transport } from "./transport";
import { ownsTysiacAction } from "./transport";
import { createHostRoom, joinHostRoom, type PeerRoom } from "./peerRoom";

type Message =
  | { type: "hello"; playerName: string; gameId?: string }
  | { type: "player-assign"; playerId: PlayerId; playerNames: string[] }
  | { type: "game-start"; state: GameState }
  | { type: "action"; action: GameAction; fromPlayer: PlayerId }
  | { type: "state-update"; state: GameState }
  | { type: "join-declined"; reason?: string };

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
  /** Host dostaje prośbę o wpuszczenie gościa (po hello) — trzeba potwierdzić. */
  onGuestJoinRequest?: (name: string) => void;
  /** Gość odrzucony przez hosta (odmowa albo inna gra) — trwały komunikat. */
  onJoinDeclined?: (reason: string) => void;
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
  /** Po rozłączeniu partia sieciowa jest zakończona — żadnych kolejnych akcji/AI. */
  let connectionEnded = false;
  /** Imię gościa z prośby o wpuszczenie (do momentu potwierdzenia przez hosta). */
  let pendingHelloName: string | null = null;
  /** Host: gość potwierdzony przy stole (rozłączenie obcego gościa go nie rusza). */
  let guestConfirmed = false;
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

  /** Host: odmowa gościa (host nie wpuszcza albo gość wybrał inną grę). */
  function rejectGuest(reason: string, showToHost: boolean) {
    pendingHelloName = null;
    if (showToHost) config.onError(reason);
    send({ type: "join-declined", reason });
  }

  function broadcastState(state: GameState) {
    send({ type: "state-update", state: filterStateForClient(state, 1) });
  }

  function scheduleAITurn(state: GameState) {
    if (destroyed || connectionEnded || !isHost) return;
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
    try {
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
      if (!message || typeof message.type !== "string") return;
      if (message.type === "join-declined") {
        // Host odmówił wpuszczenia gościa — koniec sesji, bez game-start.
        connectionEnded = true;
        const reason =
          typeof message.reason === "string" && message.reason
            ? message.reason
            : "Gospodarz nie wpuścił Cię do stołu";
        config.onJoinDeclined?.(reason);
        config.onError(reason);
        // Gość sam wraca do menu (host nie zrywa pokoju przy niezgodności gier).
        config.onConnectionChange?.(false);
        return;
      }

      if (message.type === "hello" && isHost) {
        // Gość zaproponował wejście — najpierw zgadza się gra, potem host
        // potwierdza („Wpuść / Odrzuć").
        const clientName = sanitizeName(message.playerName, "Gość");
        if (message.gameId === undefined) {
          // Stara wersja u gościa (cache): lepiej odrzucić niż zgadywać grę.
          const reason = "Druga osoba ma starą wersję. Odśwież stronę.";
          rejectGuest(reason, true);
          return;
        }
        if (message.gameId !== "tysiac") {
          rejectGuest("Ten stół gra w Tysiąc, nie w Pan", false);
          return;
        }
        pendingHelloName = clientName;
        config.onGuestJoinRequest?.(clientName);
        return;
      }
      if (message.type === "player-assign") {
        if (
          (message.playerId !== 0 && message.playerId !== 1 && message.playerId !== 2) ||
          !Array.isArray(message.playerNames)
        ) {
          return;
        }
        assignedPlayerId = message.playerId;
        humanPlayerIds.add(message.playerId);
        config.onPlayerAssigned?.(
          message.playerId,
          message.playerNames.map((name) => sanitizeName(name, "Gracz")),
        );
      } else if (message.type === "game-start") {
        // Stan od zdalnego peera musi przejść walidator zapisu.
        if (!isGameState(message.state)) {
          console.warn("Odrzucono nieprawidłowy stan startowy od drugiego gracza.");
          return;
        }
        config.onGameStart?.(message.state);
      } else if (message.type === "state-update") {
        if (!isGameState(message.state)) {
          console.warn("Odrzucono nieprawidłową aktualizację stanu od drugiego gracza.");
          return;
        }
        stateCallback?.(message.state);
      } else if (message.type === "action" && isHost) {
        // Gość rusza wyłącznie swoim miejscem — nie cudzą ręką ani AI.
        // Jawna weryfikacja: action.player musi zgadzać się z fromPlayer (miejscem nadawcy).
        const playerFromAction = (message.action as { player?: unknown }).player;
        if (!Number.isInteger(playerFromAction) || playerFromAction !== message.fromPlayer) {
          return;
        }
        if (!ownsTysiacAction(message.action, message.fromPlayer)) return;
        const newState = applyAction(message.action);
        notifyAction(message.action);
        notifyState();
        broadcastState(newState);
        if (!humanPlayerIds.has(newState.turn as PlayerId)) {
          scheduleAITurn(newState);
        }
      }
    } catch (error) {
      console.warn("Nieobsłużona wiadomość sieciowa:", error);
    }
  }

  const room: PeerRoom = isHost
    ? createHostRoom({
        onReady: (code) => config.onRoomReady?.(code),
        onOpen: () => {
          config.onConnectionChange?.(true);
          // Początek partii czeka na potwierdzenie gościa (hello → Wpuść/Odrzuć).
        },
        onData: handleMessage,
        onClose: () => {
          // Obcy gość (np. z innej gry) rozłączył się przed wejściem —
          // gospodarz zostaje przy swoim stole.
          if (!guestConfirmed) return;
          connectionEnded = true;
          config.onConnectionChange?.(false);
        },
        onError: config.onError,
        isSessionBusy: () => {
          const state = getState();
          return state.phase !== "roundEnd" && state.phase !== "gameOver";
        },
      })
    : joinHostRoom(roomCode, {
        onOpen: () => {
          config.onConnectionChange?.(true);
          send({ type: "hello", playerName, gameId: "tysiac" });
        },
        onData: handleMessage,
        onClose: () => {
          connectionEnded = true;
          config.onConnectionChange?.(false);
        },
        onError: config.onError,
      });

  return {
    init() {
      /* Połączenie ustawia kod pokoju — nic do zrobienia. */
    },
    send(action: GameAction) {
      if (destroyed || connectionEnded) return;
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
    confirmGuestJoin() {
      if (pendingHelloName === null || destroyed) return;
      const clientName = pendingHelloName;
      pendingHelloName = null;
      // Gość jest człowiekiem — AI nigdy nie przejmuje jego miejsca (także po rozłączeniu).
      guestConfirmed = true;
      humanPlayerIds.add(1);
      config.onClientName?.(clientName);
      const state = getState();
      send({
        type: "player-assign",
        playerId: 1,
        playerNames: [state.playerNames[0], clientName, state.playerNames[2]],
      });
      send({ type: "game-start", state: filterStateForClient(state, 1) });
    },
    rejectGuestJoin() {
      if (pendingHelloName === null || destroyed) return;
      pendingHelloName = null;
      connectionEnded = true;
      send({ type: "join-declined" });
      // Daj DataChannelowi chwilę na wysłanie odmowy, zanim zamkniemy pokój —
      // natychmiastowe destroy gubiło komunikat (QA F1-7).
      window.setTimeout(() => room.destroy(), 700);
    },
    destroy() {
      destroyed = true;
      stateCallback = null;
      actionCallback = null;
      room.destroy();
    },
  };
}
