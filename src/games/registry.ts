/**
 * Rejestr gier dostępnych w menu. Menu startowe renderuje się z tej tablicy —
 * dodanie gry to nowy wpis, nie zmiana ekranu.
 */
export type GameId =
  | "tysiac"
  | "pan"
  | "kierki"
  | "memory"
  | "connect"
  | "statki"
  | "kolko"
  | "warcaby"
  | "wilki"
  | "kropki"
  | "chinczyk";
export type GameStatus = "gotowa" | "wkrotce";
/** Kategoria menu głównego (SPEC 20): wybór z logo filtruje listę gier. */
export type GameCategory = "karty" | "planszowki" | "inne";

export const GAME_CATEGORIES: { id: GameCategory; name: string }[] = [
  { id: "karty", name: "Karty" },
  { id: "planszowki", name: "Planszówki" },
  { id: "inne", name: "Inne" },
];

export function isGameCategory(value: unknown): value is GameCategory {
  return GAME_CATEGORIES.some((category) => category.id === value);
}

export interface GameEntry {
  id: GameId;
  name: string;
  tagline: string;
  status: GameStatus;
  category: GameCategory;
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
    category: "karty",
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
    category: "karty",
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
    category: "karty",
    storageKey: "kierki.table.v1",
    eyebrow: "UNIKAJ KIERÓW I DAMY PIK",
    headline: "Kto najmniej zbierze, ten wygrywa.",
  },
  {
    id: "memory",
    name: "Memory",
    tagline:
      "Odkrywaj po dwie karty i znajdź wszystkie 12 par. Zagraj sam albo z przyjaciółmi i AI.",
    status: "gotowa",
    category: "karty",
    storageKey: "memory.table.v1",
    eyebrow: "ZNAJDŹ WSZYSTKIE PARY",
    headline: "Pamięć to połowa sukcesu.",
  },
  {
    id: "connect",
    name: "Connect",
    tagline:
      "Wrzucaj żetony i ułóż cztery w linii. Klasyczna plansza 7×6.",
    status: "gotowa",
    category: "inne",
    storageKey: "connect.table.v1",
    eyebrow: "CZTERY W LINII",
    headline: "Cztery żetony, jedna wygrana.",
  },
  {
    id: "statki",
    name: "Statki",
    tagline:
      "Ułóż flotę na planszy 10×10 i zatop wszystkie statki przeciwnika. Jeden strzał na turę, bez litości.",
    status: "gotowa",
    category: "inne",
    storageKey: "statki.table.v1",
    eyebrow: "ZATOP CAŁĄ FLOTĘ",
    headline: "Jeden strzał, jedna odpowiedź.",
  },
  {
    id: "kolko",
    name: "Kółko i Krzyżyk",
    tagline:
      "Trzy znaki w linii na planszy 3×3. Graj z komputerem albo w salonie przez Wi-Fi — seria do pięciu wygranych rund.",
    status: "gotowa",
    category: "inne",
    storageKey: "kolko.table.v1",
    eyebrow: "TRZY W LINII",
    headline: "X albo O. Trzy w rzędzie.",
  },
  {
    id: "warcaby",
    name: "Warcaby",
    tagline:
      "Klasyczne warcaby na 8×8. Bicie obowiązkowe, lotne damki i pojedynek dwóch graczy.",
    status: "gotowa",
    category: "planszowki",
    storageKey: "warcaby.table.v1",
    eyebrow: "KLASYCZNE WARCABY 8 × 8",
    headline: "Bicie obowiązkowe, lotne damki.",
  },
  {
    id: "wilki",
    name: "Wilki i owca",
    tagline:
      "Cztery Wilki kontra jedna Owca na ciemnych polach szachownicy 8×8. Owca ucieka za linię, Wilki zamykają przejścia.",
    status: "gotowa",
    category: "planszowki",
    storageKey: "wilki.table.v1",
    eyebrow: "PLANSZÓWKI · 4 WILKI KONTRA OWCA",
    headline: "Owca ucieka w górę, Wilki zamykają linię.",
  },
  {
    id: "kropki",
    name: "Kropki",
    tagline:
      "Otaczaj kropki przeciwnika zamkniętą pętlą własnych kropek na siatce 20×20 (albo 15×15). Graj z komputerem, lokalnie albo przez Wi-Fi.",
    status: "gotowa",
    category: "inne",
    storageKey: "kropki.table.v1",
    eyebrow: "INNE · OTACZAJ KROPKI",
    headline: "Zamknij pętlę, otocz przeciwnika.",
  },
  {
    id: "chinczyk",
    name: "Chińczyk",
    tagline:
      "Klasyczny wyścig 4 pionków wokół toru 52 pól. Rzuć szóstką, wybij przeciwników i wróć do domu jako pierwszy. Graj z komputerem, lokalnie albo przez Wi-Fi.",
    status: "gotowa",
    category: "planszowki",
    storageKey: "chinczyk.table.v2",
    eyebrow: "PLANSZÓWKI · WYŚCIG DO DOMU",
    headline: "Rzuć szóstkę, obejdź planszę, wróć do domu pierwszy.",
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