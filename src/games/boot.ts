/**
 * Bootstrap aplikacji: czy pokazać stronę startową, czy od razu stolik ostatniej gry.
 * Logika wyciągnięta z App.tsx, aby dała się sprawdzić testem bez DOM.
 */
import { DEFAULT_GAME_ID, getGame, isGameId, type GameId } from "./registry";

/** Czy pod kluczem zapisu tej gry leży czytelny zapis (każda gra ma własny klucz). */
export function hasSavedGame(id: GameId): boolean {
  try {
    const raw = localStorage.getItem(getGame(id).storageKey);
    if (!raw) return false;
    JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}

/** Tryby nowej gry: gra z komputerem albo stolik przez Wi-Fi. */
export type NewGameMode = "ai" | "wifi";

export const NEW_GAME_MODES: {
  id: NewGameMode;
  label: string;
  hint: string;
}[] = [
  { id: "ai", label: "AI", hint: "Gra z komputerem — wybierz stopień" },
  {
    id: "wifi",
    label: "Przez Wi-Fi",
    hint: "Stolik z drugim graczem — kodem pokoju",
  },
];

export interface BootInput {
  playerName: string;
  /** `settings.lastGame` — gra, do której wracamy. */
  lastGame: GameId;
  hasSave: (id: GameId) => boolean;
}

export interface BootState {
  /** Gra do przywrócenia (ostatnia albo domyślna). */
  game: GameId;
  /** "table" = od razu stolik, "start" = strona startowa. */
  screen: "table" | "start";
}

/**
 * Pierwsze uruchomienie (brak imienia) albo brak zapisu ostatniej gry → strona
 * startowa. Gracz z imieniem i zapisem wraca prosto do stolika ostatniej gry.
 */
export function resolveBoot(input: BootInput): BootState {
  const game = isGameId(input.lastGame) ? input.lastGame : DEFAULT_GAME_ID;
  if (!input.playerName.trim()) return { game, screen: "start" };
  return { game, screen: input.hasSave(game) ? "table" : "start" };
}

export type ContinueResult =
  | { ok: true; game: GameId }
  | { ok: false; reason: "no-save" };

/** „Kontynuuj": wróć do zapisu ostatniej gry albo zgłoś brak zapisu. */
export function resolveContinue(input: {
  lastGame: GameId;
  hasSave: (id: GameId) => boolean;
}): ContinueResult {
  const game = isGameId(input.lastGame) ? input.lastGame : DEFAULT_GAME_ID;
  return input.hasSave(game) ? { ok: true, game } : { ok: false, reason: "no-save" };
}


