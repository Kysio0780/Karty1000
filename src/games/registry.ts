/**
 * Rejestr gier dostępnych w menu. Menu startowe renderuje się z tej tablicy —
 * dodanie gry to nowy wpis, nie zmiana ekranu.
 */
export type GameId = "tysiac" | "pan" | "kierki" | "wojna";
export type GameStatus = "gotowa" | "wkrotce";

export interface GameEntry {
  id: GameId;
  name: string;
  tagline: string;
  status: GameStatus;
  /** Klucz zapisu tej gry w localStorage (każda gra ma własny). */
  storageKey: string;
  eyebrow: string;
  headline: string;
}

export const GAMES: GameEntry[] = [
  {
    id: "tysiac",
    name: "Tysiąc",
    tagline:
      "Klasyczna gra na 1000 punktów. Licytacja, meldunki i Ty kontra dwóch przeciwników.",
    status: "gotowa",
    storageKey: "tysiac.table.v1",
    eyebrow: "TWOJA CHWILA PRZY STOLIKU",
    headline: "Wszystkie karty na stół.",
  },
  {
    id: "pan",
    name: "Pan",
    tagline:
      "Pozbądź się kart szybciej niż rywale. Kto zostanie z kartami, zbiera litery P-A-N.",
    status: "gotowa",
    storageKey: "pan.table.v1",
    eyebrow: "POZBĄDŹ SIĘ KART",
    headline: "Kto ostatni, ten zbiera litery.",
  },
  {
    id: "kierki",
    name: "Kierki",
    tagline:
      "Klasyczny Hearts: unikaj kierów i damy pik. Kto zbierze wszystkie punktowane karty, dostaje zero.",
    status: "gotowa",
    storageKey: "kierki.table.v1",
    eyebrow: "UNIKAJ KIERÓW I DAMY PIK",
    headline: "Kto najmniej zbierze, ten wygrywa.",
  },
  {
    id: "wojna",
    name: "Wojna",
    tagline:
      "Bij wyższą kartą i zgarniaj stos. Wojna przy remisie, limit 500 bitew. Wersja mini 24 albo standard 52 karty.",
    status: "gotowa",
    storageKey: "wojna.table.v1",
    eyebrow: "KTO MA WIĘCEJ KART, TEN WYGRYWA",
    headline: "Wojna: bij wyższą kartą.",
  },
];

export const DEFAULT_GAME_ID: GameId = "tysiac";

export function isGameId(value: unknown): value is GameId {
  return GAMES.some((game) => game.id === value);
}

export function getGame(id: GameId): GameEntry {
  return GAMES.find((game) => game.id === id) ?? GAMES[0];
}

/** Gry, w które można teraz zagrać (status „gotowa"). */
export function playableGames(): GameEntry[] {
  return GAMES.filter((game) => game.status === "gotowa");
}
