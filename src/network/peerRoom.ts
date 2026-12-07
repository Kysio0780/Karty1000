/**
 * Krótki kod pokoju + połączenie przez publiczny serwer PeerJS.
 *
 * Kod pokoju (6 znaków, bez 0/O i 1/I) jest identyfikatorem peera hosta,
 * więc użytkownik nie wkleja już SDP. SDP wymienia PeerJS w tle, a gra
 * korzysta z DataChannel jak dotąd. Ręczne kody (SDP) zostają jako
 * fallback awaryjny, gdy serwer kodów nie odpowiada.
 */
import Peer, { type DataConnection } from "peerjs";
import {
  createRoomCode,
  describePeerError,
  normalizeRoomCode,
  ROOM_PEER_PREFIX,
} from "./roomCode";

/** Kanał w formie niezależnej od tego, czy to PeerJS, czy ręczny WebRTC. */
export interface PeerRoom {
  /** Wyślij dane przez DataChannel. */
  send: (data: unknown) => void;
  /** Zamknij połączenie i zwolnij peera. */
  destroy: () => void;
  /** Kod pokoju (host: nadany, gość: dołączony). */
  code: string;
}

export interface PeerRoomHandlers {
  onReady?: (code: string) => void;
  onOpen: () => void;
  onData: (data: unknown) => void;
  onClose: () => void;
  onError: (message: string) => void;
}

/** Puls połączenia: PeerJS nie zauważa nagłego zerwania łącza. */
const HEARTBEAT_INTERVAL_MS = 1500;
const HEARTBEAT_TIMEOUT_MS = 5000;

function isHeartbeat(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    typeof (data as { __hb?: unknown }).__hb === "number"
  );
}

/**
 * Podłącza kanał do protokołu gry i pilnuje, czy drugi gracz jeszcze jest.
 * Nagłe zamknięcie okna/utrata sieci nie daje zdarzenia „close" w PeerJS,
 * więc brak pulsów przez kilka sekund traktujemy jak rozłączenie.
 */
function wireConnection(
  connection: DataConnection,
  handlers: Pick<PeerRoomHandlers, "onOpen" | "onData" | "onClose">,
): { stop: () => void; send: (data: unknown) => void } {
  let stopped = false;
  let lastSeen = Date.now();

  const timer = window.setInterval(() => {
    if (stopped) return;
    try {
      connection.send({ __hb: Date.now() });
    } catch {
      /* kanał już zamknięty — sprawdzi to timeout */
    }
    if (Date.now() - lastSeen > HEARTBEAT_TIMEOUT_MS) {
      stop();
      handlers.onClose();
    }
  }, HEARTBEAT_INTERVAL_MS);

  function stop() {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timer);
  }

  connection.on("open", () => {
    lastSeen = Date.now();
    handlers.onOpen();
  });
  connection.on("data", (data) => {
    if (stopped) return;
    lastSeen = Date.now();
    if (isHeartbeat(data)) return;
    handlers.onData(data);
  });
  connection.on("close", () => {
    if (stopped) return;
    stop();
    handlers.onClose();
  });
  connection.on("error", () => {
    if (stopped) return;
    stop();
    handlers.onClose();
  });

  return {
    stop,
    send(data: unknown) {
      if (stopped || !connection.open) return;
      try {
        connection.send(data);
      } catch {
        stop();
        handlers.onClose();
      }
    },
  };
}

function peerIdFor(code: string): string {
  return `${ROOM_PEER_PREFIX}${normalizeRoomCode(code)}`;
}

/** Host: tworzy pokój pod kodem (z ponowieniem, gdy kod zajęty). */
export function createHostRoom(
  handlers: PeerRoomHandlers,
  random: () => number = Math.random,
  attemptsLeft = 3,
  code: string = createRoomCode(random),
): PeerRoom {
  let peer: Peer | null = null;
  let wiring: ReturnType<typeof wireConnection> | null = null;
  let destroyed = false;

  function open(candidate: string, left: number) {
    peer = new Peer(peerIdFor(candidate));
    peer.on("open", () => {
      if (destroyed) return;
      handlers.onReady?.(candidate);
    });
    peer.on("connection", (conn) => {
      wiring?.stop();
      wiring = wireConnection(conn, {
        onOpen: () => {
          if (!destroyed) handlers.onOpen();
        },
        onData: (data) => {
          if (!destroyed) handlers.onData(data);
        },
        onClose: () => {
          if (!destroyed) handlers.onClose();
        },
      });
    });
    peer.on("error", (error) => {
      if (destroyed) return;
      if (error.type === "unavailable-id" && left > 1) {
        // Kod zajął ktoś inny — losujemy nowy i próbujemy jeszcze raz.
        peer?.destroy();
        open(createRoomCode(random), left - 1);
        return;
      }
      handlers.onError(describePeerError(error.type));
    });
  }

  open(code, attemptsLeft);

  return {
    code,
    send(data: unknown) {
      wiring?.send(data);
    },
    destroy() {
      destroyed = true;
      wiring?.stop();
      wiring = null;
      peer?.destroy();
      peer = null;
    },
  };
}

/** Gość: łączy się z pokojem po kodzie. */
export function joinHostRoom(code: string, handlers: PeerRoomHandlers): PeerRoom {
  const peer: Peer = new Peer();
  let wiring: ReturnType<typeof wireConnection> | null = null;
  let destroyed = false;
  const normalized = normalizeRoomCode(code);

  peer.on("open", () => {
    if (destroyed) return;
    wiring = wireConnection(peer.connect(peerIdFor(normalized), { reliable: true }), {
      onOpen: () => {
        if (!destroyed) handlers.onOpen();
      },
      onData: (data) => {
        if (!destroyed) handlers.onData(data);
      },
      onClose: () => {
        if (!destroyed) handlers.onClose();
      },
    });
  });

  peer.on("error", (error) => {
    if (!destroyed) handlers.onError(describePeerError(error.type));
  });

  return {
    code: normalized,
    send(data: unknown) {
      wiring?.send(data);
    },
    destroy() {
      destroyed = true;
      wiring?.stop();
      wiring = null;
      peer.destroy();
    },
  };
}
