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

// SPEC 31: Chińczyk — playerCount 2–4, aiLevel easy/medium/hard, endMode
// toleruje null/undefined po serializacji PeerJS.
for (const playerCount of [2, 3, 4]) {
  assert.equal(
    isGameConfig({ gameId: "chinczyk", aiLevel: "medium", playerCount }),
    true,
    `Chińczyk z playerCount ${playerCount} przechodzi walidację`,
  );
}
assert.equal(
  isGameConfig({
    gameId: "chinczyk",
    aiLevel: "easy",
    playerCount: 4,
    endMode: "full",
    targetWins: null,
    hostRole: null,
    boardSize: null,
    linkDistance: null,
    fleetVariant: null,
  }),
  true,
  "Chińczyk z endMode i null w polach innych gier przechodzi",
);
assert.equal(
  isGameConfig({
    gameId: "chinczyk",
    aiLevel: "medium",
    playerCount: 4,
    endMode: null,
  }),
  true,
  "Chińczyk z endMode null po serializacji przechodzi",
);
assert.equal(
  isGameConfig({ gameId: "chinczyk", aiLevel: "medium", playerCount: 1 }),
  false,
  "Chińczyk z playerCount 1 jest odrzucany",
);
assert.equal(
  isGameConfig({ gameId: "chinczyk", aiLevel: "medium", playerCount: 5 }),
  false,
  "Chińczyk z playerCount 5 jest odrzucany",
);
assert.equal(
  isGameConfig({ gameId: "chinczyk", aiLevel: "master", playerCount: 2 }),
  false,
  "Chińczyk z aiLevel master jest odrzucany",
);
assert.equal(
  isGameConfig({ gameId: "chinczyk", aiLevel: "hard", playerCount: 2.5 }),
  false,
  "Chińczyk z ułamkowym playerCount jest odrzucany",
);
assert.equal(
  isGameConfig({
    gameId: "chinczyk",
    aiLevel: "medium",
    playerCount: 2,
    endMode: "sometimes",
  }),
  false,
  "Chińczyk z nieznanym endMode jest odrzucany",
);

// Kapitan: opcjonalne rounds (całkowite 1–10) toleruje null/undefined (PeerJS),
// a poprawne wartości 1–10 przechodzą; złe są odrzucane.
{
  const kapitanBase = { gameId: "kapitan", aiLevel: "medium", playerCount: 2 };
  assert.equal(
    isGameConfig(kapitanBase),
    true,
    "Kapitan bez rounds (undefined) przechodzi walidację",
  );
  assert.equal(
    isGameConfig({ ...kapitanBase, rounds: null }),
    true,
    "Kapitan z rounds null po serializacji PeerJS przechodzi walidację",
  );
  assert.equal(
    isGameConfig({ ...kapitanBase, rounds: undefined }),
    true,
    "Kapitan z rounds undefined przechodzi walidację",
  );
  for (const rounds of [1, 5, 10]) {
    assert.equal(
      isGameConfig({ ...kapitanBase, rounds }),
      true,
      `Kapitan z rounds ${rounds} przechodzi walidację`,
    );
  }
  for (const rounds of [0, 11, -1, 2.5, "5", Number.NaN, true]) {
    assert.equal(
      isGameConfig({ ...kapitanBase, rounds }),
      false,
      `Kapitan z niepoprawnym rounds (${String(rounds)}) jest odrzucany`,
    );
  }
  assert.equal(
    isGameConfig({
      gameId: "kapitan",
      aiLevel: "hard",
      playerCount: 4,
      rounds: 7,
      fleetVariant: null,
      targetWins: null,
      hostRole: null,
      boardSize: null,
      linkDistance: null,
      endMode: null,
    }),
    true,
    "Kapitan z rounds 7 i null w polach innych gier przechodzi walidację",
  );
}

console.log(
  "lobby-config.test.ts: OK - null/undefined w configu przechodzi walidację gościa.",
);
