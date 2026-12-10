/**
 * Jedna sanitizacja imienia dla ścieżki lokalnej i zdalnej.
 * Usuwa znaki sterujące, przycina do 24 znaków i podstawia fallback,
 * gdy po przycięciu nic nie zostaje. React i tak escapuje tekst —
 * chodzi o rozmiar wpisu, layout i spójność zapisu.
 */
export const MAX_NAME_LENGTH = 24;

export function sanitizeName(value: unknown, fallback = "Gracz"): string {
  if (typeof value !== "string") return fallback;
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME_LENGTH);
  return cleaned || fallback;
}
