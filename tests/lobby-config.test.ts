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

// SPEC 30: Kropki — opcjonalne boardSize/linkDistance tolerują null/undefined.
assert.equal(
  isGameConfig({
    gameId: "kropki",
    aiLevel: "medium",
    playerCount: 2,
    boardSize: null,
    linkDistance: null,
  }),
  true,
  "Kropki z null w boardSize/linkDistance przechodzą walidację",
);
assert.equal(
  isGameConfig({
    gameId: "kropki",
    aiLevel: "easy",
    playerCount: 2,
    boardSize: 15,
    linkDistance: 2,
  }),
  true,
  "Kropki z boardSize 15 i linkDistance 2 przechodzą",
);
assert.equal(
  isGameConfig({
    gameId: "kropki",
    aiLevel: "medium",
    playerCount: 2,
    boardSize: 10,
  }),
  false,
  "Kropki z nieznanym boardSize są odrzucane",
);
assert.equal(
  isGameConfig({
    gameId: "kropki",
    aiLevel: "medium",
    playerCount: 2,
    linkDistance: 3,
  }),
  false,
  "Kropki z nieznanym linkDistance są odrzucane",
);

console.log(
  "lobby-config.test.ts: OK - null/undefined w configu przechodzi walidację gościa.",
);
