/**
 * Rejestr gier dostępnych w menu. Menu startowe renderuje się z tej tablicy —
 * dodanie gry to nowy wpis, nie zmiana ekranu.
 */
export type GameId = "tysiac" | "pan" | "makao";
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
    id: "makao",
    name: "Makao",
    tagline:
      "Szybka gra pozbądź się kart. Kto pierwszy pozbędzie się wszystkich kart, wygrywa.",
    status: "gotowa",
    storageKey: "makao.table.v1",
    eyebrow: "POZBĄDŹ SIĘ KART",
    headline: "Bądź szybki!",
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
