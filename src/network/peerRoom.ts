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
import { isRoomBusy } from "./sessionGuard";

/**
 * SPEC 26: domyślny chmurny broker PeerJS, z którego korzysta `new Peer()`
 * w saloniku. Wspólny adres dla saloniku i próby dostępności Wi-Fi w menu.
 */
export const PEER_BROKER = {
  host: "0.peerjs.com",
  port: 443,
  path: "/",
  secure: true,
  key: "peerjs",
} as const;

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
  /** Czy trwa partia (blokuje wejście drugiego gracza do zajętego pokoju). */
  isSessionBusy?: () => boolean;
  /** Ktoś próbował wejść do zajętego pokoju. */
  onBusy?: () => void;
}

/** Znacznik odmowy dla nowego połączenia — gość pokazuje „pokój zajęty". */
const ROOM_BUSY_FLAG = "__roomBusy";

function isRoomBusyMessage(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { [ROOM_BUSY_FLAG]?: unknown })[ROOM_BUSY_FLAG] === true
  );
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
      // Trwającej partii nie przejmuje nowe połączenie: gość dostaje tylko
      // informację „pokój zajęty", a oryginalny gracz zostaje przy stole.
      if (isRoomBusy(wiring !== null, handlers.isSessionBusy?.() ?? true)) {
        let notified = false;
        conn.on("error", () => {
          /* odmowa jest oczekiwana — nie pokazuj błędu drugiej stronie */
        });
        const reject = () => {
          if (notified) return;
          notified = true;
          try {
            conn.send({ [ROOM_BUSY_FLAG]: true });
          } catch {
            /* kanał mógł się już zamknąć */
          }
          window.setTimeout(() => {
            try {
              conn.close();
            } catch {
              /* już zamknięte */
            }
          }, 100);
        };
        if (conn.open) reject();
        else conn.on("open", reject);
        handlers.onBusy?.();
        return;
      }
      wiring?.stop();
      const current = wireConnection(conn, {
        onOpen: () => {
          if (!destroyed) handlers.onOpen();
        },
        onData: (data) => {
          if (!destroyed) handlers.onData(data);
        },
        onClose: () => {
          // Zwolnij miejsce, żeby prawdziwy gracz mógł wrócić po rozłączeniu.
          if (wiring === current) wiring = null;
          if (!destroyed) handlers.onClose();
        },
      });
      wiring = current;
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

/* ── Hub wielo-graczowy (SPEC 14): wiele połączeń gości po jednym kodzie ── */

export interface RoomHubHandlers {
  /** Host: kod pokoju gotowy. */
  onReady?: (code: string) => void;
  /** Host: nowe połączenie otwarte; gość: połączono z hostem. */
  onGuestOpen?: (guestId: string) => void;
  onGuestData?: (guestId: string, data: unknown) => void;
  onGuestClose?: (guestId: string) => void;
  onOpen?: () => void;
  onData?: (data: unknown) => void;
  onClose?: () => void;
  /** Gość: stół był pełny (odmowa na poziomie połączenia). */
  onRoomFull?: () => void;
  onError: (message: string) => void;
}

export interface RoomHub {
  code: string;
  isHost: boolean;
  /** Host: wyślij do jednego gościa; gość: wyślij do hosta. */
  sendTo: (guestId: string, data: unknown) => void;
  /** Host: wyślij do wszystkich gości; gość: wyślij do hosta. */
  send: (data: unknown) => void;
  /** Host: zamknij połączenie z gościem. */
  closeGuest: (guestId: string) => void;
  guestCount: () => number;
  destroy: () => void;
}

/** Znacznik odmowy „stół pełny" dla nowego połączenia. */
const ROOM_FULL_FLAG = "__roomFull";

function isRoomFullMessage(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { [ROOM_FULL_FLAG]?: unknown })[ROOM_FULL_FLAG] === true
  );
}

/**
 * Host z wieloma gośćmi. Każde połączenie ma własny puls i własny identyfikator
 * (`conn.peer`), więc wyjście jednego gościa nie zrywa pozostałych.
 */
export function createHostRoomHub(
  handlers: RoomHubHandlers,
  random: () => number = Math.random,
  attemptsLeft = 3,
  maxGuests = 3,
  code?: string,
): RoomHub {
  const initialCode = code && code.length > 0 ? code : createRoomCode(random);
  let peer: Peer | null = null;
  let destroyed = false;
  const guests = new Map<
    string,
    { wiring: ReturnType<typeof wireConnection> }
  >();

  function open(candidate: string, left: number) {
    peer = new Peer(peerIdFor(candidate));
    peer.on("open", () => {
      if (!destroyed) handlers.onReady?.(candidate);
    });
    peer.on("connection", (conn) => {
      const guestId = conn.peer;
      // Limit miejsc: nadmiarowy gość dostaje „Stół pełny" i wraca do menu.
      if (guests.size >= maxGuests) {
        let notified = false;
        conn.on("error", () => {
          /* odmowa jest oczekiwana */
        });
        const reject = () => {
          if (notified) return;
          notified = true;
          try {
            conn.send({ [ROOM_FULL_FLAG]: true });
          } catch {
            /* kanał mógł się zamknąć */
          }
          window.setTimeout(() => {
            try {
              conn.close();
            } catch {
              /* już zamknięte */
            }
          }, 100);
        };
        if (conn.open) reject();
        else conn.on("open", reject);
        return;
      }
      const current = wireConnection(conn, {
        onOpen: () => {
          if (!destroyed) handlers.onGuestOpen?.(guestId);
        },
        onData: (data) => {
          if (!destroyed) handlers.onGuestData?.(guestId, data);
        },
        onClose: () => {
          if (guests.get(guestId)?.wiring === current) guests.delete(guestId);
          if (!destroyed) handlers.onGuestClose?.(guestId);
        },
      });
      guests.set(guestId, { wiring: current });
    });
    peer.on("error", (error) => {
      if (destroyed) return;
      if (error.type === "unavailable-id" && left > 1) {
        peer?.destroy();
        open(createRoomCode(random), left - 1);
        return;
      }
      handlers.onError(describePeerError(error.type));
    });
  }

  open(initialCode, attemptsLeft);

  return {
    code: initialCode,
    isHost: true,
    sendTo(guestId, data) {
      guests.get(guestId)?.wiring.send(data);
    },
    send(data) {
      for (const guest of guests.values()) guest.wiring.send(data);
    },
    closeGuest(guestId) {
      const guest = guests.get(guestId);
      if (!guest) return;
      guest.wiring.stop();
      guests.delete(guestId);
    },
    guestCount: () => guests.size,
    destroy() {
      destroyed = true;
      for (const guest of guests.values()) guest.wiring.stop();
      guests.clear();
      peer?.destroy();
      peer = null;
    },
  };
}

/** Gość w hubie wielo-graczowym: jedno połączenie do hosta. */
export function joinHostRoomHub(
  code: string,
  handlers: RoomHubHandlers,
): RoomHub {
  const peer: Peer = new Peer();
  let wiring: ReturnType<typeof wireConnection> | null = null;
  let destroyed = false;
  const normalized = normalizeRoomCode(code);

  peer.on("open", () => {
    if (destroyed) return;
    wiring = wireConnection(peer.connect(peerIdFor(normalized), { reliable: true }), {
      onOpen: () => {
        if (!destroyed) handlers.onGuestOpen?.("");
      },
      onData: (data) => {
        if (destroyed) return;
        if (isRoomFullMessage(data)) {
          destroyed = true;
          if (handlers.onRoomFull) handlers.onRoomFull();
          else handlers.onError("Stół pełny — brak wolnych miejsc. Spróbuj później.");
          wiring?.stop();
          peer.destroy();
          return;
        }
        handlers.onData?.(data);
      },
      onClose: () => {
        if (!destroyed) handlers.onClose?.();
      },
    });
  });

  peer.on("error", (error) => {
    if (!destroyed) handlers.onError(describePeerError(error.type));
  });

  return {
    code: normalized,
    isHost: false,
    sendTo(_guestId, data) {
      wiring?.send(data);
    },
    send(data) {
      wiring?.send(data);
    },
    closeGuest() {
      /* gość nie zarządza innymi połączeniami */
    },
    guestCount: () => 1,
    destroy() {
      destroyed = true;
      wiring?.stop();
      wiring = null;
      peer.destroy();
    },
  };
}

/** Gość: łączy się z pokojem po kodzie. */
export function joinHostRoom(code: string, handlers: PeerRoomHandlers): PeerRoom {
  const peer: Peer = new Peer();
  let wiring: ReturnType<typeof wireConnection> | null = null;
  let destroyed = false;
  let rejected = false;
  const normalized = normalizeRoomCode(code);

  peer.on("open", () => {
    if (destroyed) return;
    wiring = wireConnection(peer.connect(peerIdFor(normalized), { reliable: true }), {
      onOpen: () => {
        if (!destroyed) handlers.onOpen();
      },
      onData: (data) => {
        if (destroyed) return;
        if (isRoomBusyMessage(data)) {
          // Host ma już gracza — nie udawaj utraty połączenia.
          rejected = true;
          destroyed = true;
          handlers.onError(
            "Pokój zajęty — trwa partia. Spróbuj ponownie, gdy gospodarz zwolni miejsce.",
          );
          wiring?.stop();
          peer.destroy();
          return;
        }
        handlers.onData(data);
      },
      onClose: () => {
        if (rejected) return;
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
