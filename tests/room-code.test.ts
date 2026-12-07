/**
 * Kod pokoju („Przez Wi-Fi"): format, normalizacja wpisywanego kodu i
 * komunikaty błędów. Czysta logika z src/network/roomCode.ts (bez PeerJS).
 */
import assert from "node:assert/strict";
import {
  createRoomCode,
  describePeerError,
  isValidRoomCode,
  normalizeRoomCode,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_PEER_PREFIX,
} from "../src/network/roomCode";

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// ── Format kodu ──────────────────────────────────────────────────────────
assert.equal(ROOM_CODE_LENGTH, 6);
assert.equal(ROOM_PEER_PREFIX, "karty-");
for (const ambiguous of ["0", "O", "1", "I"]) {
  assert.equal(
    ROOM_CODE_ALPHABET.includes(ambiguous),
    false,
    `alfabet nie zawiera mylącego znaku ${ambiguous}`,
  );
}
for (let seed = 1; seed <= 40; seed++) {
  const code = createRoomCode(seededRandom(seed));
  assert.equal(code.length, ROOM_CODE_LENGTH);
  assert.ok([...code].every((char) => ROOM_CODE_ALPHABET.includes(char)));
  assert.equal(isValidRoomCode(code), true);
}
assert.equal(createRoomCode(seededRandom(7)), createRoomCode(seededRandom(7)));
assert.notEqual(createRoomCode(seededRandom(7)), createRoomCode(seededRandom(8)));

// ── Wpisany kod gracza ───────────────────────────────────────────────────
assert.equal(normalizeRoomCode(" k7qw 3p "), "K7QW3P");
assert.equal(normalizeRoomCode("k7qw-3p"), "K7QW3P");
assert.equal(normalizeRoomCode("k7qw3pxyz"), "K7QW3P");
assert.equal(isValidRoomCode("k7qw3p"), true);
assert.equal(isValidRoomCode("K7QW3"), false, "za krótki");
assert.equal(isValidRoomCode("K7QW30"), false, "0 jest spoza alfabetu");
assert.equal(isValidRoomCode("OOOOOO"), false, "O jest spoza alfabetu");
assert.equal(isValidRoomCode(""), false);

// ── Komunikaty błędów: po ludzku, bez żargonu ────────────────────────────
const unavailable = describePeerError("peer-unavailable");
assert.ok(unavailable.includes("Nie ma pokoju"));
const serverDown = describePeerError("server-error");
assert.ok(serverDown.toLowerCase().includes("ręcznego"));
for (const type of ["network", "socket-error", "unavailable-id", "webrtc", "cokolwiek"]) {
  const message = describePeerError(type);
  assert.ok(message.length > 20, `komunikat dla ${type} jest zdaniem`);
  assert.ok(
    !/sdp|peerjs|webrtc-?error/i.test(message),
    `komunikat dla ${type} bez żargonu: ${message}`,
  );
}

console.log("room-code.test.ts: OK — kod pokoju i komunikaty połączenia.");
