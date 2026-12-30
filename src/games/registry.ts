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
  | "chinczyk"
  | "kapitan";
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
  /** Krótki opis zasad (klucz i18n); pokazywany w info, zasadach i konfiguracji. */
  rulesSummary: string;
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
    rulesSummary:
      "Trzech graczy ściga się do pierwszego wyniku co najmniej 1000 punktów. Po licytacji grający bierze trzy karty musika, oddaje po jednej przeciwnikom i deklaruje kontrakt, a w lewach zbiera punkty oraz melduje króla z damą (meldunek wyznacza atut). Kontrakt trzeba zrealizować; gdy ktoś przekroczy 1000 punktów, pierwszeństwo ma grający, a potem najwyższy wynik.",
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
    rulesSummary:
      "Gracze po kolei wykładają kartę równą lub wyższą od wierzchu stosu i starają się pozbyć wszystkich kart z ręki. Kto zostanie z kartami po wyjściu pozostałych, dostaje kolejną literę P, A lub N. Komplet P-A-N przegrywa partię, a wygrywa gracz z najmniejszą liczbą liter.",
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
      "Klasyczny Hearts: unikaj kierów i damy pik. Kto zbierze wszystkie punktowane karty, dostaje 0 punktów, a pozostali po 26.",
    rulesSummary:
      "Czterech graczy gra po 13 lew, a w większości rozdziałów każdy przekazuje wcześniej 3 karty w ustalonym kierunku (co czwarte rozdanie bez przekazywania). Punkty dają kiery (1 pkt) i dama pik (13 pkt); kto zbierze wszystkie 26 punktów w rozdaniu, dostaje 0, a pozostali po 26. Partia kończy się, gdy ktoś osiągnie co najmniej 100 punktów, i wygrywa gracz z najniższym wynikiem.",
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
    rulesSummary:
      "Na stole leży 24 zakrytych kart, tworzących 12 par: w parze są dwie karty tej samej rangi i tego samego koloru (czerwone albo czarne). Gracze odkrywają po dwie karty; za znalezioną parę gracz zdobywa punkt i odkrywa dalej, a po pudle kolej przechodzi dalej. Gdy wszystkie pary zostaną zebrane, wygrywa gracz z największą ich liczbą (w solo liczy się też liczba prób).",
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
    rulesSummary:
      "Dwóch graczy na zmianę wrzuca żetony do kolumn planszy 7×6, gdzie spadają na najniższe wolne pole. Wygrywa pierwszy gracz, który ułoży cztery własne żetony poziomo, pionowo albo po przekątnej. Jeśli cała plansza się zapełni bez takiej linii, partia kończy się remisem.",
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
      "Ułóż flotę na planszy 10×10 i zatop wszystkie statki przeciwnika. Trafienie daje kolejny strzał, pudło oddaje kolejkę.",
    rulesSummary:
      "Każdy gracz ukrywa na planszy 10×10 flotę: klasyczną (5 statków, 17 pól) albo wariant kształtów (10 statków, 20 pól). Gracze strzelają na zmianę, a trafienie daje kolejny strzał; pudło oddaje kolejkę. Wygrywa pierwszy gracz, który zatopi wszystkie statki przeciwnika.",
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
      "Trzy znaki w linii na planszy 3×3. Graj z komputerem, lokalnie albo przez Wi-Fi w saloniku - seria do wybranej liczby wygranych rund (1-5).",
    rulesSummary:
      "Dwóch graczy na zmianę stawia X albo O na planszy 3×3. Kto pierwszy ustawi trzy własne znaki w rzędzie, kolumnie lub po przekątnej, zdobywa punkt rundy; pełna plansza bez trójki to remis. Mecz trwa do wybranej liczby wygranych rund (1-5, domyślnie 3), a po każdej rundzie gracze zamieniają się znakami i zaczynającym.",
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
    rulesSummary:
      "Na planszy 8×8 białe (na dole) grają przeciw czarnym (na górze) i zaczynają partię. Piony idą po skosie do przodu, biją też do tyłu, a bicie jest obowiązkowe i trzeba wybrać to, które zbija najwięcej bierek (przy remisie pierwszeństwo ma damka). Pion, który kończy ruch na ostatnim rzędzie, zostaje damką chodzącą i bijącą na dowolną odległość. Wygrywasz, zbijając wszystkie bierki przeciwnika albo blokując mu wszystkie ruchy.",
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
    rulesSummary:
      "Na ciemnych polach szachownicy 8×8 cztery Wilki (na górze) polują na jedną Owcę (na dole). Owca zaczyna i chodzi o jedno pole po skosie w dowolnym kierunku, a każdy Wilk tylko o jedno pole po skosie w dół; bić nie można. Owca wygrywa, gdy dotrze do górnego rzędu albo gdy Wilki nie mają ruchu, a Wilki wygrywają, gdy zablokują Owcę.",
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
    rulesSummary:
      "Dwóch graczy na zmianę stawia kropki na skrzyżowaniach siatki 20×20 lub 15×15: Czerwony zaczyna, Niebieski odpowiada. Własne kropki łączą się w linie (domyślnie na odległość jednej kratki, opcjonalnie dwóch), a zamknięta pętla z co najmniej jedną kropką przeciwnika w środku tworzy bazę i daje punkt za każdą otoczoną kropkę. Otoczone kropki są zamrożone, a wnętrza baz nie można już zajmować. Gdy zabraknie wolnych skrzyżowań poza bazami, wygrywa gracz z większą liczbą otoczonych kropek (przy równym wyniku remis).",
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
    rulesSummary:
      "Od dwóch do czterech graczy ściga się czterema pionkami po torze 52 pól; ruch idzie zgodnie ze wskazówkami zegara, od Czerwonego przez Zielonego, Żółtego i Niebieskiego (bez kolorów nieobecnych w partii). Pionek wychodzi z bazy tylko po szóstce, a rzut szóstką daje dodatkowy rzut; lądując na polu przeciwnika, zbijasz go do bazy. Do domu wchodzi się dokładnym rzutem na jedno z czterech wolnych miejsc, a wygrywa pierwszy gracz, który wprowadzi tam wszystkie cztery pionki.",
    status: "gotowa",
    category: "planszowki",
    storageKey: "chinczyk.table.v2",
    eyebrow: "PLANSZÓWKI · WYŚCIG DO DOMU",
    headline: "Rzuć szóstkę, obejdź planszę, wróć do domu pierwszy.",
  },
  {
    id: "kapitan",
    name: "Kapitan",
    tagline:
      "Gra w kości dla 2–4 graczy: zdobądź Kapitan (6), Statek (5) i Załogę (4), a potem ustaw jak najlepszy ładunek. Graj z komputerem, lokalnie albo przez Wi-Fi.",
    rulesSummary:
      "Kapitan (Gra w kości): Rzuć 5 kośćmi i zdobądź kolejno Kapitan (6), Statek (5) oraz Załogę (4) w maksymalnie 3 rzutach. Pozostałe 2 kości tworzą Ładunek (punkty od 2 do 12). Partia trwa od 1 do 10 rund (domyślnie 5); wygrywa gracz z największą sumą punktów Ładunku.",
    status: "gotowa",
    category: "inne",
    storageKey: "kapitan.table.v1",
    eyebrow: "INNE · GRA W KOŚCI",
    headline: "Kapitan, Statek, Załoga — i pełny ładunek.",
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