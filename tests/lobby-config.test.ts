/**
 * Regresja Wi-Fi: konfiguracja gry bez opcjonalnych pól (albo z null po
 * serializacji PeerJS) musi przechodzić walidację gościa. Wcześniej
 * `targetWins: undefined` po transmisji stawało się `null` i blokowało
 * ekran „Gotowy" we wszystkich grach poza Kółkiem i Krzyżykiem.
 */
import assert from "node:assert/strict";
import { isGameConfig } from "../src/network/lobbySession";

const base = { gameId: "tysiac", aiLevel: "hard", playerCount: 3 };

assert.equal(
  isGameConfig(base),
  true,
  "config bez targetWins/hostRole przechodzi walidację",
);
assert.equal(
  isGameConfig({ ...base, targetWins: undefined, hostRole: undefined }),
  true,
  "undefined w opcjonalnych polach przechodzi walidację",
);
assert.equal(
  isGameConfig({
    gameId: "warcaby",
    aiLevel: "hard",
    playerCount: 2,
    targetWins: null,
    hostRole: null,
  }),
  true,
  "null po serializacji w targetWins/hostRole przechodzi walidację",
);
assert.equal(
  isGameConfig({
    gameId: "kolko",
    aiLevel: "medium",
    playerCount: 2,
    targetWins: 3,
  }),
  true,
  "Kółko z liczbowym targetWins nadal przechodzi",
);
assert.equal(
  isGameConfig({
    gameId: "wilki",
    aiLevel: "master",
    playerCount: 2,
    hostRole: "random",
  }),
  true,
  "Wilki z hostRole nadal przechodzą",
);
assert.equal(
  isGameConfig({ ...base, targetWins: "3" }),
  false,
  "tekstowy targetWins jest odrzucany",
);
assert.equal(
  isGameConfig({ ...base, hostRole: "X" }),
  false,
  "nieznana rola hosta jest odrzucana",
);
assert.equal(isGameConfig(null), false, "null nie jest configiem");

console.log(
  "lobby-config.test.ts: OK - null/undefined w configu przechodzi walidację gościa.",
);
