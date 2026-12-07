/**
 * Bootstrap strony startowej: pierwsze uruchomienie, powrót do zapisu ostatniej
 * gry, „Kontynuuj" bez zapisu i default `lastGame`. Logika czysta (src/games/boot.ts),
 * localStorage podstawiony jak w tests/pan.test.ts.
 */
import assert from "node:assert/strict";
import {
  hasSavedGame,
  resolveBoot,
  resolveContinue,
} from "../src/games/boot";
import { DEFAULT_GAME_ID, GAMES, getGame } from "../src/games/registry";
import { DEFAULT_SETTINGS, SETTINGS_KEY, readSettings } from "../src/storage";

// ── localStorage w pamięci (jak w przeglądarce, bez migracji kluczy) ─────
const memory = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, value);
  },
  removeItem: (key: string) => {
    memory.delete(key);
  },
  clear: () => memory.clear(),
  key: (index: number) => [...memory.keys()][index] ?? null,
  get length() {
    return memory.size;
  },
} as Storage;

const hasSave = hasSavedGame;

// ── Default ostatniej gry ────────────────────────────────────────────────
assert.equal(DEFAULT_GAME_ID, "tysiac");
assert.equal(DEFAULT_SETTINGS.lastGame, "tysiac");
assert.equal(readSettings().lastGame, "tysiac");
assert.equal(getGame("tysiac").storageKey, "tysiac.table.v1");
assert.equal(getGame("pan").storageKey, "pan.table.v1");
assert.ok(GAMES.length >= 2);

// ── Brak zapisów: pierwsze uruchomienie → strona startowa ────────────────
assert.equal(hasSavedGame("tysiac"), false);
assert.equal(hasSavedGame("pan"), false);
assert.deepEqual(
  resolveBoot({ playerName: "", lastGame: "tysiac", hasSave }),
  { game: "tysiac", screen: "start" },
);
// Gracz z imieniem, ale bez zapisu → też strona startowa (nie ma czego wznowić).
assert.deepEqual(
  resolveBoot({ playerName: "Ala", lastGame: "tysiac", hasSave }),
  { game: "tysiac", screen: "start" },
);

// ── Gracz z zapisem → przywrócenie ostatniej gry ─────────────────────────
memory.set("tysiac.table.v1", JSON.stringify({ version: 1, round: 3 }));
assert.equal(hasSavedGame("tysiac"), true);
assert.deepEqual(
  resolveBoot({ playerName: "Ala", lastGame: "tysiac", hasSave }),
  { game: "tysiac", screen: "table" },
);
// Zapis Pana nie przywraca stolika Tysiąca — klucze są osobne.
memory.delete("tysiac.table.v1");
memory.set("pan.table.v1", JSON.stringify({ version: 1, round: 2 }));
assert.equal(hasSavedGame("tysiac"), false);
assert.equal(hasSavedGame("pan"), true);
assert.deepEqual(
  resolveBoot({ playerName: "Ala", lastGame: "pan", hasSave }),
  { game: "pan", screen: "table" },
);
assert.deepEqual(
  resolveBoot({ playerName: "Ala", lastGame: "tysiac", hasSave }),
  { game: "tysiac", screen: "start" },
);

// ── „Kontynuuj" ──────────────────────────────────────────────────────────
assert.deepEqual(
  resolveContinue({ lastGame: "pan", hasSave }),
  { ok: true, game: "pan" },
);
memory.delete("pan.table.v1");
assert.deepEqual(
  resolveContinue({ lastGame: "pan", hasSave }),
  { ok: false, reason: "no-save" },
);

// ── Uszkodzony zapis i nieznany lastGame (stary klucz ustawień) ──────────
memory.set("tysiac.table.v1", "{broken");
assert.equal(hasSavedGame("tysiac"), false);
memory.delete("tysiac.table.v1");
assert.deepEqual(
  resolveBoot({
    playerName: "Ala",
    lastGame: "warcaby" as unknown as "tysiac",
    hasSave,
  }),
  { game: DEFAULT_GAME_ID, screen: "start" },
);
assert.deepEqual(
  resolveContinue({
    lastGame: "warcaby" as unknown as "tysiac",
    hasSave,
  }),
  { ok: false, reason: "no-save" },
);

// ── Klucz ustawień zostaje ten sam (kompatybilność wsteczna) ─────────────
assert.equal(SETTINGS_KEY, "tysiac.settings.v1");
memory.set(SETTINGS_KEY, JSON.stringify({ sound: false, speed: "fast" }));
assert.equal(readSettings().lastGame, "tysiac");
memory.set(SETTINGS_KEY, JSON.stringify({ lastGame: "pan" }));
assert.equal(readSettings().lastGame, "pan");

console.log("boot.test.ts: OK — bootstrap strony startowej i kontynuacja zapisu.");
