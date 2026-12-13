import {
  createGame,
  isGameState,
  NAMES,
  type Difficulty,
  type GameState,
} from "./game";
import {
  DEFAULT_GAME_ID,
  isGameId,
  type GameId,
} from "./games/registry";
import { sanitizeName } from "./utils/names";
import {
  DEFAULT_CARD_BACK_PATTERN_ID,
  DEFAULT_CARD_BACK_THEME_ID,
  DEFAULT_TABLE_THEME_ID,
  isCardBackPatternId,
  isCardBackThemeId,
  isTableThemeId,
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
  tableTheme: string;
  cardBackTheme: string;
  /** Wzór rewersu (SPEC 11): romb, pasy, krata, kola, szewron. */
  cardBackPattern: string;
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
  tableTheme: DEFAULT_TABLE_THEME_ID,
  cardBackTheme: DEFAULT_CARD_BACK_THEME_ID,
  cardBackPattern: DEFAULT_CARD_BACK_PATTERN_ID,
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

export function readSettings(): Settings {
  const stored = readStored(SETTINGS_KEY, DEFAULT_SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    difficulty: isDifficulty(stored.difficulty)
      ? stored.difficulty
      : DEFAULT_SETTINGS.difficulty,
    lastGame: isGameId(stored.lastGame)
      ? stored.lastGame
      : DEFAULT_SETTINGS.lastGame,
    tableTheme: isTableThemeId(stored.tableTheme)
      ? stored.tableTheme
      : DEFAULT_SETTINGS.tableTheme,
    cardBackTheme: isCardBackThemeId(stored.cardBackTheme)
      ? stored.cardBackTheme
      : DEFAULT_SETTINGS.cardBackTheme,
    cardBackPattern: isCardBackPatternId(stored.cardBackPattern)
      ? stored.cardBackPattern
      : DEFAULT_SETTINGS.cardBackPattern,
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
