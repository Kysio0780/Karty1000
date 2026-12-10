/**
 * Testy bezpieczeństwa sieci (SECURITY-REVIEW-2026-12-09, punkty 1-6 i 9).
 * Czysta logika, bez PeerJS i bez przeglądarki:
 * - własność ruchu w Tysiącu (ownsTysiacAction),
 * - limit połączeń w pokoju (isRoomBusy),
 * - sanitizacja imienia (sanitizeName),
 * - limity dekompresji sygnalizacji (decompressSignalSafe),
 * - walidacja SDP (isSdpPayload),
 * - cache kompresji (LRU, max 50).
 */
import assert from "node:assert/strict";
import { isGameState } from "../src/game";
import {
  compressSignal,
  decompressSignalSafe,
  isSdpPayload,
  MAX_COMPRESS_CACHE,
  MAX_SIGNAL_INPUT,
  MAX_SIGNAL_OUTPUT,
  ownsTysiacAction,
  signalCacheSize,
} from "../src/network/transport";
import { isRoomBusy } from "../src/network/sessionGuard";
import { sanitizeName } from "../src/utils/names";

// ── [1] Właściciel ruchu w Tysiącu ───────────────────────────────────────
assert.equal(
  ownsTysiacAction({ type: "PLAY", player: 0, cardId: "s-A" }, 1),
  false,
  "gość nie może zagrać karty miejsca 0",
);
assert.equal(
  ownsTysiacAction({ type: "BID", player: 0, amount: 110 }, 1),
  false,
  "gość nie może licytować za miejsce 0",
);
assert.equal(
  ownsTysiacAction({ type: "PLAY", player: 1, cardId: "s-A" }, 1),
  true,
  "gość gra własną kartę",
);
assert.equal(
  ownsTysiacAction({ type: "NEXT_ROUND" }, 1),
  true,
  "nowe rozdanie może zgłosić każdy",
);
assert.equal(
  ownsTysiacAction({ type: "COLLECT" }, 1),
  true,
  "zbieranie lewy nie ma autora, pilnuje go reducer",
);

// ── [2] Pokój zajęty: nie przejmuj aktywnej sesji ────────────────────────
assert.equal(isRoomBusy(false, true), false, "pusty pokój przyjmuje gracza");
assert.equal(isRoomBusy(true, true), true, "trwająca partia blokuje drugie wejście");
assert.equal(
  isRoomBusy(true, false),
  false,
  "przed startem partii nowe połączenie może zastąpić stare",
);

// ── [3] Fałszywy stan od zdalnego peera ──────────────────────────────────
assert.equal(isGameState({}), false, "pusty obiekt nie jest stanem gry");
assert.equal(isGameState(null), false);
assert.equal(isGameState("state"), false);

// ── [4] Sanitizacja imienia ──────────────────────────────────────────────
assert.equal(sanitizeName("  Anna  "), "Anna");
assert.equal(sanitizeName("A\u0000n\u001fn\u007fa"), "Anna", "znaki sterujące odrzucone");
assert.equal(sanitizeName("x".repeat(200)).length, 24, "max 24 znaki");
assert.equal(sanitizeName("", "Gość"), "Gość", "puste imię dostaje fallback");
assert.equal(sanitizeName(42, "Gość"), "Gość", "nie-string dostaje fallback");

// ── [5] Limity dekompresji sygnalizacji ──────────────────────────────────
const offer = { type: "offer" as const, sdp: "v=0\r\no=- 1 1 IN IP4 0.0.0.0\r\n", playerName: "Anna" };
const code = compressSignal(offer);
const roundTrip = decompressSignalSafe<typeof offer>(code);
assert.deepEqual(roundTrip, offer, "poprawny kod nadal się dekompresuje");

assert.equal(
  decompressSignalSafe("A".repeat(MAX_SIGNAL_INPUT + 1)),
  null,
  "wejście ponad limit odrzucone bez alokacji",
);
const bombCode = compressSignal({
  type: "offer",
  sdp: "A".repeat(MAX_SIGNAL_OUTPUT + 20_000),
  playerName: "Bomb",
});
assert.equal(
  decompressSignalSafe(bombCode),
  null,
  "bomba dekompresyjna (wyjście ponad limit) odrzucona",
);
assert.equal(decompressSignalSafe("not-base64!!"), null);

// ── [6] Walidacja SDP z wklejonego kodu ──────────────────────────────────
assert.equal(isSdpPayload("v=0\r\n..."), true);
assert.equal(isSdpPayload(""), false);
assert.equal(isSdpPayload(123), false);
assert.equal(isSdpPayload("A".repeat(50_001)), false, "SDP ponad 50 000 znaków odrzucone");

// ── [9] Cache kompresji: ograniczony (LRU) ───────────────────────────────
assert.equal(MAX_COMPRESS_CACHE, 50);
for (let i = 0; i < MAX_COMPRESS_CACHE + 10; i++) {
  compressSignal({ type: "offer", sdp: `offer-${i}`, playerName: "Test" });
}
assert.ok(
  signalCacheSize() <= MAX_COMPRESS_CACHE,
  `cache nie rośnie ponad limit (jest ${signalCacheSize()})`,
);

console.log("security-network.test.ts: OK — bezpieczeństwo sieci i limity wejścia.");
