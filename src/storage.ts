import {
  createGame,
  isGameState,
  NAMES,
  type Difficulty,
  type GameState,
} from "./game";
import {
  DEFAULT_GAME_ID,
  isGameCategory,
  isGameId,
  type GameCategory,
  type GameId,
} from "./games/registry";
import { sanitizeName } from "./utils/names";
import { normalizeLanguage, type Language } from "./i18n/language";
import {
  DEFAULT_CARD_BACK_PATTERN_ID,
  DEFAULT_CARD_BACK_THEME_ID,
  DEFAULT_MOTYW,
  DEFAULT_TABLE_THEME_ID,
  DEFAULT_UI_THEME,
  LEGACY_CARD_BACK_THEME_IDS,
  LEGACY_TABLE_THEME_IDS,
  isCardBackPatternId,
  isCardBackThemeId,
  isTableThemeId,
  normalizeMotyw,
  normalizeUiTheme,
  type MotywId,
  type UiTheme,
} from "./themes";

const GAME_KEY = "tysiac.table.v1";
export const PLAYER_NAME_KEY = "tysiac.player-name.v1";
export const SETTINGS_KEY = "tysiac.settings.v1";
export const STATS_KEY = "tysiac.stats.v1";

export interface Settings {
  sound: boolean;
  speed: "slow" | "normal" | "fast";
  cardScale: number;
  difficulty: Difficulty;
  /** Ostatnia wybrana gra — start aplikacji wraca do jej stolika. */
  lastGame: GameId;
  /** Wybrana kategoria w menu głównym (SPEC 20) — pamiętana między powrotami. */
  menuCategory: GameCategory;
  tableTheme: string;
  cardBackTheme: string;
  /** Wzór rewersu (SPEC 11): romb, pasy, krata, kola, szewron. */
  cardBackPattern: string;
  /** Wybrany motyw (SPEC 34): zielony, granat, bordo, jasny. */
  motyw: MotywId;
  /** Motyw interfejsu (SPEC 12): jasny albo ciemny. */
  uiTheme: UiTheme;
  /** Język interfejsu (PL/EN); brak pola w starym zapisie = polski. */
  language: Language;
}

export const DIFFICULTIES: Difficulty[] = [
  "easy",
  "medium",
  "hard",
  "master",
  "random",
];

function isDifficulty(value: unknown): value is Difficulty {
  return DIFFICULTIES.includes(value as Difficulty);
}

export interface Stats {
  games: number;
  wins: number;
  rounds: number;
  best: number;
  lastRound: string;
  lastGame: string;
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  speed: "normal",
  cardScale: 1,
  difficulty: "hard",
  lastGame: DEFAULT_GAME_ID,
  menuCategory: "karty",
  tableTheme: DEFAULT_TABLE_THEME_ID,
  cardBackTheme: DEFAULT_CARD_BACK_THEME_ID,
  cardBackPattern: DEFAULT_CARD_BACK_PATTERN_ID,
  motyw: DEFAULT_MOTYW,
  uiTheme: DEFAULT_UI_THEME,
  language: "pl",
};
export const DEFAULT_STATS: Stats = {
  games: 0,
  wins: 0,
  rounds: 0,
  best: 0,
  lastRound: "",
  lastGame: "",
};

export function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

export function writeStored(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function readPlayerName(): string {
  try {
    const name: unknown = JSON.parse(
      localStorage.getItem(PLAYER_NAME_KEY) ?? '""',
    );
    return typeof name === "string" ? sanitizeName(name, "") : "";
  } catch {
    return "";
  }
}

export function savePlayerName(name: string): boolean {
  return writeStored(PLAYER_NAME_KEY, sanitizeName(name, ""));
}

/** SPEC 28: stara kategoria „Kości" (kosci) znaczy dziś „Planszówki". */
function migrateMenuCategory(value: unknown): unknown {
  return value === "kosci" ? "planszowki" : value;
}

export function readSettings(): Settings {
  const stored = readStored(SETTINGS_KEY, DEFAULT_SETTINGS);
  // Dawny „Własny” (SPEC 13) nie istnieje — wracamy do presetu domyślnego.
  const LEGACY_CUSTOM_ID = "custom";
  const mappedTable =
    stored.tableTheme === LEGACY_CUSTOM_ID
      ? DEFAULT_TABLE_THEME_ID
      : (LEGACY_TABLE_THEME_IDS[stored.tableTheme] ?? stored.tableTheme);
  const mappedBack =
    stored.cardBackTheme === LEGACY_CUSTOM_ID
      ? DEFAULT_CARD_BACK_THEME_ID
      : (LEGACY_CARD_BACK_THEME_IDS[stored.cardBackTheme] ??
        stored.cardBackTheme);
  const tableTheme = isTableThemeId(mappedTable)
    ? mappedTable
    : DEFAULT_SETTINGS.tableTheme;
  const cardBackTheme = isCardBackThemeId(mappedBack)
    ? mappedBack
    : DEFAULT_SETTINGS.cardBackTheme;
  // Usunięte w SPEC 13 pola „Własny" nie mogą wracać do zapisu (K9c).
  const {
    tableCustomColor: _legacyTableCustomColor,
    cardBackCustomColor: _legacyCardBackCustomColor,
    ...knownStored
  } = stored as Settings & {
    tableCustomColor?: unknown;
    cardBackCustomColor?: unknown;
  };
  // SPEC 28: migracja kategorii „Kości" (kosci) → „Planszówki" (planszowki);
  // nieznane wartości (także uszkodzone) wracają do domyślnej „Karty".
  const menuCategory = migrateMenuCategory(stored.menuCategory);
  return {
    ...DEFAULT_SETTINGS,
    ...knownStored,
    difficulty: isDifficulty(stored.difficulty)
      ? stored.difficulty
      : DEFAULT_SETTINGS.difficulty,
    lastGame: isGameId(stored.lastGame)
      ? stored.lastGame
      : DEFAULT_SETTINGS.lastGame,
    menuCategory: isGameCategory(menuCategory)
      ? menuCategory
      : DEFAULT_SETTINGS.menuCategory,
    tableTheme,
    cardBackTheme,
    cardBackPattern: isCardBackPatternId(stored.cardBackPattern)
      ? stored.cardBackPattern
      : DEFAULT_SETTINGS.cardBackPattern,
    motyw: normalizeMotyw(stored.motyw),
    uiTheme: normalizeUiTheme(stored.uiTheme),
    language: normalizeLanguage(stored.language),
  };
}

export function loadGame(): GameState {
  try {
    const raw = localStorage.getItem(GAME_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<GameState>;
      const trumpPlayer = Number.isInteger(saved.trumpPlayer)
        ? (saved.trumpPlayer as number)
        : null;
      const game = {
        ...saved,
        playerNames: Array.isArray(saved.playerNames)
          ? saved.playerNames
          : [readPlayerName() || NAMES[0], NAMES[1], NAMES[2]],
        trumpPlayer:
          trumpPlayer !== null && trumpPlayer >= 0 && trumpPlayer <= 2
            ? trumpPlayer
            : null,
        bombsUsed:
          typeof saved.bombsUsed === "number" &&
          Number.isFinite(saved.bombsUsed)
            ? saved.bombsUsed
            : 0,
      };
      if (isGameState(game)) return game;
    }
  } catch {
    /* An unavailable or old save should never prevent a new game. */
  }
  return createGame(
    Math.random,
    readPlayerName() || NAMES[0],
    readSettings().difficulty,
  );
}

export function saveGame(game: GameState): boolean {
  return writeStored(GAME_KEY, game);
}

/** Drop the local table save (e.g. when joining a multiplayer session, whose state comes from the host). */
export function clearSavedGame(): void {
  try {
    localStorage.removeItem(GAME_KEY);
  } catch {
    /* storage unavailable — nothing to clear */
  }
}
