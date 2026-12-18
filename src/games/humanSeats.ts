/**
 * SPEC 25 (Hot Seat): wspólna walidacja i normalizacja listy miejsc ludzkich
 * w zapisach gier Connect, Memory i Kółko i Krzyżyk. Brak pola => [0]
 * (stary zapis = jeden człowiek przy stole, pozostałe miejsca należą do AI).
 */
export function isValidHumanSeats(value: unknown, playerCount: number): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value) || value.length === 0) return false;
  const seen = new Set<number>();
  for (const entry of value) {
    if (
      typeof entry !== "number" ||
      !Number.isInteger(entry) ||
      entry < 0 ||
      entry >= playerCount ||
      seen.has(entry)
    ) {
      return false;
    }
    seen.add(entry);
  }
  return true;
}

/** Tolerancyjna normalizacja: brak/uszkodzona lista => [0], duplikaty i złe miejsca pomijane. */
export function normalizeHumanSeats(value: unknown, playerCount: number): number[] {
  if (!Array.isArray(value) || value.length === 0) return [0];
  const seats: number[] = [];
  for (const entry of value) {
    if (
      typeof entry === "number" &&
      Number.isInteger(entry) &&
      entry >= 0 &&
      entry < playerCount &&
      !seats.includes(entry)
    ) {
      seats.push(entry);
    }
  }
  return seats.length > 0 ? seats : [0];
}

/** Lista imion z konfiguracji (Hot Seat) albo domyślne imiona z silnika. */
export function resolveHumanSeatNames(
  value: string[] | undefined,
  count: number,
  fallback: string[],
): string[] {
  if (!Array.isArray(value) || value.length !== count) return fallback;
  const names = value.map((name) => name.trim().slice(0, 24));
  if (names.some((name) => name.length === 0)) return fallback;
  return names;
}
