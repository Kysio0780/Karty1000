/**
 * Kod pokoju (bez importu PeerJS — da się testować w node).
 */

/** Bez znaków mylących: 0/O i 1/I. */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 6;
/** Prefiks identyfikatora peera — oddziela nasze pokoje od innych w PeerJS. */
export const ROOM_PEER_PREFIX = "karty-";

export function createRoomCode(random: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const index = Math.min(
      ROOM_CODE_ALPHABET.length - 1,
      Math.floor(random() * ROOM_CODE_ALPHABET.length),
    );
    code += ROOM_CODE_ALPHABET[index];
  }
  return code;
}

/** Wpisany przez gracza kod → wielkie litery bez spacji i myślników. */
export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(input: string): boolean {
  const code = normalizeRoomCode(input);
  return (
    code.length === ROOM_CODE_LENGTH &&
    [...code].every((char) => ROOM_CODE_ALPHABET.includes(char))
  );
}

/** Błędy PeerJS → zdania dla gracza (bez żargonu). */
export function describePeerError(type: string): string {
  switch (type) {
    case "peer-unavailable":
      return "Nie ma pokoju o tym kodzie — sprawdź kod albo host jest offline.";
    case "unavailable-id":
      return "Kod pokoju jest właśnie zajęty — spróbuj jeszcze raz.";
    case "network":
    case "server-error":
    case "socket-error":
    case "socket-closed":
      return "Serwer kodów nie odpowiada. Użyj ręcznego połączenia.";
    case "browser-incompatible":
      return "Ta przeglądarka nie obsługuje połączeń w czasie rzeczywistym.";
    case "webrtc":
      return "Nie udało się zestawić połączenia. Sprawdź sieć i spróbuj ponownie.";
    default:
      return "Połączenie nie udało się. Spróbuj ponownie albo użyj ręcznego kodu.";
  }
}
