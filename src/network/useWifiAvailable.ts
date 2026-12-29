/**
 * SPEC 26: dostępność trybu Wi-Fi w menu gry.
 *
 * Warunek aktywności = navigator.onLine oraz krótka próba otwarcia gniazda
 * WebSocket do brokera PeerJS używanego przez salonik (ten sam adres co
 * `new Peer()`). Próba nie tworzy obiektu Peer ani nie nasłuchuje połączeń:
 * sukces = gniazdo się otworzyło, po czym od razu je zamykamy.
 *
 * Sprawdzanie: wejście na ekran startowy, otwarcie konfiguracji gry, co 20 s
 * przy otwartej konfiguracji (poza ukrytą kartą), natychmiast na zdarzenia
 * online/offline, visibilitychange (powrót do karty) i zmianę stanu saloniku.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { PEER_BROKER } from "./peerRoom";

export type WifiAvailability = "checking" | "available" | "unavailable";

export const WIFI_RECHECK_MS = 20_000;
export const WIFI_PROBE_TIMEOUT_MS = 4_000;
export const WIFI_CHECKING_MESSAGE = "Sprawdzam połączenie Wi-Fi…" as const;
export const WIFI_UNAVAILABLE_MESSAGE =
  "Wi-Fi niedostępne — brak połączenia z internetem. Graj na tym urządzeniu: Komputer albo Lokalnie." as const;

function browserOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

/** Próba handshake'u z brokerem PeerJS; zwraca funkcję anulującą próbę. */
function startBrokerProbe(onResult: (ok: boolean) => void): () => void {
  if (!browserOnline() || typeof WebSocket === "undefined") {
    onResult(false);
    return () => {};
  }
  let settled = false;
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cleanupSocket = () => {
    const current = socket;
    socket = null;
    if (!current) return;
    current.onopen = null;
    current.onerror = null;
    current.onclose = null;
    try {
      current.close();
    } catch {
      /* gniazdo mogło już być zamknięte */
    }
  };

  const finish = (ok: boolean) => {
    if (settled) return;
    settled = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    cleanupSocket();
    onResult(ok);
  };

  timer = setTimeout(() => finish(false), WIFI_PROBE_TIMEOUT_MS);

  try {
    const randomToken = () =>
      Math.floor(Math.random() * 0xffffffff).toString(36);
    const id = `karty-probe-${Date.now().toString(36)}-${randomToken()}`;
    const token = randomToken();
    const { host, port, path, secure, key } = PEER_BROKER;
    const url = `${secure ? "wss" : "ws"}://${host}:${port}${path}peerjs?key=${encodeURIComponent(
      key,
    )}&id=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(url);
    socket = ws;
    ws.onopen = () => finish(true);
    ws.onerror = () => finish(false);
    ws.onclose = () => finish(false);
  } catch {
    finish(false);
  }

  return () => {
    if (settled) return;
    settled = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    cleanupSocket();
  };
}

export interface UseWifiAvailableOptions {
  /** Cykliczne sprawdzanie co 20 s (gdy konfiguracja gry jest otwarta). */
  poll?: boolean;
  /** Trwający salonik (gospodarz lub połączony gość) = Wi-Fi aktywne od razu. */
  keepAlive?: boolean;
  /** Zmiana wartości wymusza natychmiastową próbę (otwarcie konfiguracji, błąd saloniku). */
  recheckKey?: string | number | null;
}

export function useWifiAvailable(
  enabled: boolean,
  options: UseWifiAvailableOptions = {},
): WifiAvailability {
  const { poll = false, keepAlive = false, recheckKey = null } = options;
  const [state, setState] = useState<WifiAvailability>(() => {
    if (!enabled) return "unavailable";
    return browserOnline() ? "checking" : "unavailable";
  });
  const cancelRef = useRef<(() => void) | null>(null);
  const ticketRef = useRef(0);

  const check = useCallback(() => {
    const ticket = ++ticketRef.current;
    cancelRef.current?.();
    cancelRef.current = null;
    if (!browserOnline()) {
      setState("unavailable");
      return;
    }
    setState("checking");
    const cancel = startBrokerProbe((ok) => {
      if (ticket !== ticketRef.current) return;
      cancelRef.current = null;
      setState(ok && browserOnline() ? "available" : "unavailable");
    });
    cancelRef.current = cancel;
  }, []);

  const checkRef = useRef(check);
  checkRef.current = check;

  useEffect(() => {
    if (!enabled) {
      ticketRef.current += 1;
      cancelRef.current?.();
      cancelRef.current = null;
      setState("unavailable");
      return;
    }
    checkRef.current();
    const handleOnline = () => checkRef.current();
    const handleOffline = () => {
      ticketRef.current += 1;
      cancelRef.current?.();
      cancelRef.current = null;
      setState("unavailable");
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") checkRef.current();
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibility);
      ticketRef.current += 1;
      cancelRef.current?.();
      cancelRef.current = null;
    };
  }, [enabled, recheckKey]);

  useEffect(() => {
    if (!enabled || !poll) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      checkRef.current();
    }, WIFI_RECHECK_MS);
    return () => window.clearInterval(timer);
  }, [enabled, poll]);

  if (!enabled) return "unavailable";
  if (keepAlive) return "available";
  return state;
}
