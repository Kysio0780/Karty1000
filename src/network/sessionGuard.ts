/**
 * Decyzja „czy pokój jest zajęty" wydzielona z peerRoom.ts, żeby dała się
 * sprawdzić bez PeerJS i przeglądarki.
 *
 * Zasada: drugie połączenie nie może przejąć miejsca gracza w trakcie partii.
 * Gdy żadna sesja nie jest podłączona, nowe połączenie jest przyjmowane;
 * przed startem partii wolno podmienić nieaktywne połączenie.
 */
export function isRoomBusy(hasActiveConnection: boolean, sessionBusy: boolean): boolean {
  if (!hasActiveConnection) return false;
  return sessionBusy;
}
