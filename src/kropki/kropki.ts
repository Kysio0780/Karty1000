/**
 * Silnik gry „Kropki" (SPEC 30, kropki.table.v1): gracze na zmianę stawiają
 * kropki na skrzyżowaniach siatki (15×15 albo 20×20). Baza powstaje, gdy
 * własne kropki gracza (łącznie sąsiadujące w odległości 1 kratki — pion,
 * poziom, ukos — albo do 2 kratek przy `linkDistance: 2`) utworzą zamkniętą
 * pętlę wokół co najmniej jednej kropki przeciwnika.
 *
 * Wykrywanie baz: rasteryzujemy połączenia własnych, aktywnych kropek na
 * gęstej siatce (4×4 podziałki na kratkę) i zalewamy obszar z zewnątrz
 * planszy (flood fill). Składowa nieosiągalna z zewnątrz to wnętrze bazy;
 * kropki przeciwnika w takiej składowej zostają otoczone (nie są usuwane,
 * ale są zamrożone — nie biorą udziału w dalszych bazach). Krawędź planszy
 * nigdy nie domyka pętli, bo ściany tworzą wyłącznie połączenia kropek.
 *
 * Punktacja: +1 za każdą otoczoną kropkę przeciwnika. Partia kończy się,
 * gdy nie ma już wolnych skrzyżowań poza bazami (wygrywa wyższy wynik),
 * przez poddanie/opuszczenie gry albo dwa kolejne pasy (uzgodniony koniec).
 */
import {
  AI_NAMES,
  NAMES,
  type AIDifficulty,
  type Difficulty,
} from "../game";
import {
  normalizeHumanSeats,
  resolveHumanSeatNames,
} from "../games/humanSeats";

export type KropkiColor = "red" | "blue";
export type KropkiSeat = 0 | 1;
export type KropkiBoardSize = 15 | 20;
export type KropkiLinkDistance = 1 | 2;
export type KropkiPhase = "playing" | "gameOver";
export type KropkiWinReason = "score" | "resigned" | "abandoned" | "agreed";
export type KropkiEventKind =
  | "info"
  | "move"
  | "capture"
  | "win"
  | "draw"
  | "resign";

export const KROPKI_PLAYERS = 2;
export const KROPKI_DEFAULT_BOARD_SIZE: KropkiBoardSize = 20;
export const KROPKI_DEFAULT_LINK_DISTANCE: KropkiLinkDistance = 1;
export const KROPKI_AI_LEVELS: AIDifficulty[] = ["easy", "medium"];
export const KROPKI_MODAL_DELAY_MS = 800;
export const KROPKI_REDUCED_MODAL_DELAY_MS = 300;
export const KROPKI_AI_DELAY = { slow: 900, normal: 550, fast: 250 } as const;

export type KropkiPoint = [number, number];

export interface KropkiTerritory {
  owner: KropkiColor;
  /** Punkty pętli (własne kropki obwodu) w kolejności obiegu. */
  path: KropkiPoint[];
  /** Klucze „x,y" otoczonych kropek przeciwnika. */
  capturedDots: string[];
}

export interface KropkiMove {
  x: number;
  y: number;
  color: KropkiColor;
  /** Ile kropek przeciwnika otoczył ten ruch. */
  captured: number;
  /** Pas (x = y = -1). */
  pass?: boolean;
}

export interface KropkiEvent {
  id: number;
  text: string;
  kind: KropkiEventKind;
}

export interface KropkiGameState {
  version: "kropki.table.v1";
  gameId: "kropki";
  playerCount: 2;
  playerNames: [string, string];
  phase: KropkiPhase;
  boardSize: KropkiBoardSize;
  linkDistance: KropkiLinkDistance;
  /** Kropki na planszy (także otoczone — zostają na planszy). Klucz „x,y". */
  dots: Record<string, KropkiColor>;
  territories: KropkiTerritory[];
  /** Kolor, który wykonuje ruch. Czerwony (miejsce 0) zaczyna. */
  turn: KropkiColor;
  humanSeats: number[];
  aiLevels?: AIDifficulty[];
  aiDifficulty?: AIDifficulty;
  score: { red: number; blue: number };
  winner: KropkiSeat | null;
  winReason: KropkiWinReason | null;
  lastMove: KropkiMove | null;
  moveHistory: KropkiMove[];
  consecutivePasses: number;
  gameNumber: number;
  log: KropkiEvent[];
  eventId: number;
  updatedAt: number;
}

export type KropkiAction =
  | { type: "PLACE"; seat: number; x: number; y: number }
  | { type: "PASS"; seat: number }
  | { type: "RESIGN"; seat: number }
  | { type: "ABANDON"; seat: number };

const LOG_LIMIT = 80;

/* ── Podstawowe helpery ─────────────────────────────────────────────── */

/** Ustawienia (easy/medium/hard/master/random) → poziom AI Kropek. */
export function normalizeKropkiDifficulty(
  level: Difficulty | string | undefined | null,
): AIDifficulty {
  return level === "easy" ? "easy" : "medium";
}

export function isKropkiAiLevel(value: unknown): value is AIDifficulty {
  return (
    typeof value === "string" &&
    KROPKI_AI_LEVELS.includes(value as AIDifficulty)
  );
}

export function normalizeKropkiBoardSize(value: unknown): KropkiBoardSize {
  return value === 15 || value === "15" ? 15 : 20;
}

export function normalizeKropkiLinkDistance(value: unknown): KropkiLinkDistance {
  return value === 2 || value === "2" ? 2 : 1;
}

export function kropkiColorForSeat(seat: number): KropkiColor {
  return seat === 1 ? "blue" : "red";
}

export function kropkiSeatForColor(color: KropkiColor): KropkiSeat {
  return color === "blue" ? 1 : 0;
}

export function otherKropkiColor(color: KropkiColor): KropkiColor {
  return color === "red" ? "blue" : "red";
}

export function kropkiColorLabel(color: KropkiColor): string {
  return color === "red" ? "Czerwony" : "Niebieski";
}

export function kropkiSeatToMove(
  state: Pick<KropkiGameState, "turn">,
): KropkiSeat {
  return kropkiSeatForColor(state.turn);
}

export function kropkiKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function parseKropkiKey(key: string): KropkiPoint | null {
  const parts = key.split(",");
  if (parts.length !== 2) return null;
  const x = Number(parts[0]);
  const y = Number(parts[1]);
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  return [x, y];
}

export function kropkiAILevel(
  state: Pick<KropkiGameState, "aiLevels" | "aiDifficulty">,
  seat: number,
): AIDifficulty {
  const index = Math.max(0, seat - 1);
  const configured = state.aiLevels?.[index] ?? state.aiDifficulty;
  return normalizeKropkiDifficulty(configured);
}

function inBoard(boardSize: number, x: number, y: number): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    y >= 0 &&
    x < boardSize &&
    y < boardSize
  );
}

export function kropkiCapturedSet(
  state: Pick<KropkiGameState, "territories">,
): Set<string> {
  const set = new Set<string>();
  for (const territory of state.territories) {
    for (const key of territory.capturedDots) set.add(key);
  }
  return set;
}

export function kropkiScoresFromTerritories(
  territories: KropkiTerritory[],
): { red: number; blue: number } {
  let red = 0;
  let blue = 0;
  for (const territory of territories) {
    if (territory.owner === "red") red += territory.capturedDots.length;
    else blue += territory.capturedDots.length;
  }
  return { red, blue };
}

/* ── Raster i wykrywanie zamkniętych obszarów ───────────────────────── */

const RASTER = 4;
const PAD = 4;

interface FieldEdge {
  a: KropkiPoint;
  b: KropkiPoint;
  cells: number[];
}

interface ColorField {
  n: number;
  walls: Uint8Array;
  /** 0 = zewnętrze lub ściana; >0 = id zamkniętej składowej. */
  labels: Int32Array;
  edges: FieldEdge[];
}

interface ActiveDot {
  x: number;
  y: number;
  index: number;
}

function rasterDim(boardSize: number): number {
  return boardSize * RASTER + PAD * 2;
}

function rasterX(x: number): number {
  return PAD + x * RASTER;
}

function componentNeighbors(n: number, idx: number, out: number[]): number[] {
  out.length = 0;
  const x = idx % n;
  const y = (idx - x) / n;
  if (x > 0) out.push(idx - 1);
  if (x < n - 1) out.push(idx + 1);
  if (y > 0) out.push(idx - n);
  if (y < n - 1) out.push(idx + n);
  return out;
}

/**
 * Rasteryzuje połączenia podanych kropek (jeden kolor, tylko aktywne —
 * bez otoczonych) i wyznacza zamknięte składowe (labels > 0).
 */
function buildColorField(
  boardSize: number,
  linkDistance: KropkiLinkDistance,
  active: ActiveDot[],
  occupied?: Set<string>,
): ColorField {
  const n = rasterDim(boardSize);
  const total = n * n;
  const walls = new Uint8Array(total);
  const labels = new Int32Array(total);
  const edges: FieldEdge[] = [];

  const byKey = new Map<string, ActiveDot>();
  for (const dot of active) byKey.set(kropkiKey(dot.x, dot.y), dot);
  const midBlocked = occupied ?? new Set<string>(byKey.keys());
  // Kierunki „w linii": pion, poziom i oba ukosy, o 1 albo 2 kratki.
  const offsets: Array<[number, number]> = [];
  for (const [ux, uy] of [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ] as Array<[number, number]>) {
    for (let step = 1; step <= linkDistance; step += 1) {
      offsets.push([ux * step, uy * step], [-ux * step, -uy * step]);
    }
  }

  const markEdge = (a: KropkiPoint, b: KropkiPoint) => {
    const ax = rasterX(a[0]);
    const ay = rasterX(a[1]);
    const bx = rasterX(b[0]);
    const by = rasterX(b[1]);
    const dist = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(dist * 2));
    const cells: number[] = [];
    let last = -1;
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      const px = Math.round(ax + (bx - ax) * t);
      const py = Math.round(ay + (by - ay) * t);
      const idx = py * n + px;
      walls[idx] = 1;
      if (idx !== last) {
        cells.push(idx);
        last = idx;
      }
    }
    edges.push({ a, b, cells });
  };

  const seenPairs = new Set<string>();
  for (const dot of active) {
    for (const [dx, dy] of offsets) {
      const bx = dot.x + dx;
      const by = dot.y + dy;
      if (!inBoard(boardSize, bx, by)) continue;
      const other = byKey.get(kropkiKey(bx, by));
      if (!other) continue;
      const lo = Math.min(dot.index, other.index);
      const hi = Math.max(dot.index, other.index);
      const pairKey = `${lo}:${hi}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      if (dx % 2 === 0 && dy % 2 === 0) {
        // Długie połączenie (2 kratki) nie przeskakuje żadnej kropki:
        // własna kropka na środku już łączy krócej, a kropka przeciwnika
        // (także otoczona) blokuje linię.
        const midKey = kropkiKey(dot.x + dx / 2, dot.y + dy / 2);
        if (midBlocked.has(midKey)) continue;
      }
      markEdge([dot.x, dot.y], [other.x, other.y]);
    }
  }

  // Zalewanie z zewnątrz (4-sąsiedztwo); ściany blokują przejście.
  const reach = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  reach[0] = 1;
  queue[tail++] = 0;
  while (head < tail) {
    const idx = queue[head++];
    const x = idx % n;
    const y = (idx - x) / n;
    if (x > 0) {
      const next = idx - 1;
      if (!reach[next] && !walls[next]) {
        reach[next] = 1;
        queue[tail++] = next;
      }
    }
    if (x < n - 1) {
      const next = idx + 1;
      if (!reach[next] && !walls[next]) {
        reach[next] = 1;
        queue[tail++] = next;
      }
    }
    if (y > 0) {
      const next = idx - n;
      if (!reach[next] && !walls[next]) {
        reach[next] = 1;
        queue[tail++] = next;
      }
    }
    if (y < n - 1) {
      const next = idx + n;
      if (!reach[next] && !walls[next]) {
        reach[next] = 1;
        queue[tail++] = next;
      }
    }
  }

  // Etykiety zamkniętych składowych (nieosiągalnych z zewnątrz, nie-ścian).
  let nextLabel = 0;
  const local: number[] = [];
  for (let start = 0; start < total; start += 1) {
    if (walls[start] || reach[start] || labels[start] !== 0) continue;
    nextLabel += 1;
    labels[start] = nextLabel;
    let qh = 0;
    let qt = 0;
    queue[qt++] = start;
    while (qh < qt) {
      const idx = queue[qh++];
      componentNeighbors(n, idx, local);
      for (const next of local) {
        if (walls[next] || reach[next] || labels[next] !== 0) continue;
        labels[next] = nextLabel;
        queue[qt++] = next;
      }
    }
  }
  return { n, walls, labels, edges };
}

function activeDotsOf(
  state: Pick<KropkiGameState, "dots" | "territories">,
  color: KropkiColor,
): ActiveDot[] {
  const captured = kropkiCapturedSet(state);
  const active: ActiveDot[] = [];
  let index = 0;
  for (const [key, dotColor] of Object.entries(state.dots)) {
    if (dotColor !== color || captured.has(key)) continue;
    const point = parseKropkiKey(key);
    if (!point) continue;
    active.push({ x: point[0], y: point[1], index });
    index += 1;
  }
  return active;
}

function fieldForColor(
  state: Pick<
    KropkiGameState,
    "dots" | "territories" | "boardSize" | "linkDistance"
  >,
  color: KropkiColor,
): ColorField {
  return buildColorField(
    state.boardSize,
    state.linkDistance,
    activeDotsOf(state, color),
    new Set(Object.keys(state.dots)),
  );
}

function labelAt(field: ColorField, x: number, y: number): number {
  return field.labels[rasterX(y) * field.n + rasterX(x)];
}

function pointInPolygon(
  x: number,
  y: number,
  polygon: KropkiPoint[],
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0];
    const yi = polygon[i][1];
    const xj = polygon[j][0];
    const yj = polygon[j][1];
    const intersects =
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Składowe zamknięte, w których leżą już otoczone kropki danego właściciela. */
function blockedComponents(
  state: Pick<
    KropkiGameState,
    "territories" | "dots" | "boardSize" | "linkDistance"
  >,
  owner: KropkiColor,
  field: ColorField,
): Set<number> {
  const blocked = new Set<number>();
  for (const territory of state.territories) {
    if (territory.owner !== owner) continue;
    for (const key of territory.capturedDots) {
      const point = parseKropkiKey(key);
      if (!point) continue;
      const label = labelAt(field, point[0], point[1]);
      if (label > 0) blocked.add(label);
    }
  }
  return blocked;
}

/** Czy skrzyżowanie leży wewnątrz istniejącej bazy (własnej albo przeciwnika). */
export function kropkiIsForbiddenPoint(
  state: Pick<
    KropkiGameState,
    "dots" | "territories" | "boardSize" | "linkDistance"
  >,
  x: number,
  y: number,
): boolean {
  if (!inBoard(state.boardSize, x, y)) return true;
  if (state.dots[kropkiKey(x, y)]) return true;
  for (const territory of state.territories) {
    if (pointInPolygon(x, y, territory.path)) return true;
  }
  for (const color of ["red", "blue"] as KropkiColor[]) {
    const field = fieldForColor(state, color);
    const label = labelAt(field, x, y);
    if (label <= 0) continue;
    if (blockedComponents(state, color, field).has(label)) return true;
  }
  return false;
}

export interface KropkiPlacement {
  x: number;
  y: number;
}

/** Wszystkie legalne skrzyżowania dla gracza wykonującego ruch. */
export function kropkiLegalPlacements(
  state: Pick<
    KropkiGameState,
    "dots" | "territories" | "boardSize" | "linkDistance"
  >,
): KropkiPlacement[] {
  const size = state.boardSize;
  const redField = fieldForColor(state, "red");
  const blueField = fieldForColor(state, "blue");
  const redBlocked = blockedComponents(state, "red", redField);
  const blueBlocked = blockedComponents(state, "blue", blueField);
  const result: KropkiPlacement[] = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (state.dots[kropkiKey(x, y)]) continue;
      const redLabel = labelAt(redField, x, y);
      if (redLabel > 0 && redBlocked.has(redLabel)) continue;
      const blueLabel = labelAt(blueField, x, y);
      if (blueLabel > 0 && blueBlocked.has(blueLabel)) continue;
      let inTerritory = false;
      for (const territory of state.territories) {
        if (pointInPolygon(x, y, territory.path)) {
          inTerritory = true;
          break;
        }
      }
      if (inTerritory) continue;
      result.push({ x, y });
    }
  }
  return result;
}

/* ── Zdarzenia, koniec partii, tworzenie partii ─────────────────────── */

function addEvent(
  state: KropkiGameState,
  text: string,
  kind: KropkiEventKind,
): void {
  state.eventId += 1;
  state.log = [...state.log, { id: state.eventId, text, kind }].slice(
    -LOG_LIMIT,
  );
}

function finishGame(
  state: KropkiGameState,
  winner: KropkiSeat | null,
  reason: KropkiWinReason,
  text: string,
): void {
  state.phase = "gameOver";
  state.winner = winner;
  state.winReason = reason;
  addEvent(state, text, winner === null ? "draw" : "win");
}

function winnerByScore(score: {
  red: number;
  blue: number;
}): KropkiSeat | null {
  if (score.red > score.blue) return 0;
  if (score.blue > score.red) return 1;
  return null;
}

function scoreLine(score: { red: number; blue: number }): string {
  return `${score.red}:${score.blue}`;
}

function createKropkiPlayerNames(
  playerName: string,
  random: () => number,
): [string, string] {
  const human = playerName.trim().slice(0, 24) || NAMES[0];
  const normalize = (name: string) => name.trim().toLocaleLowerCase("pl");
  const pool = AI_NAMES.filter((name) => normalize(name) !== normalize(human));
  const ai =
    pool.length > 0
      ? pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
      : "AI";
  return [human, ai];
}

export function createKropkiGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  difficulty: Difficulty = "medium",
  aiLevels?: (Difficulty | undefined)[],
  options: {
    humanSeats?: number[];
    playerNames?: string[];
    boardSize?: KropkiBoardSize | number;
    linkDistance?: KropkiLinkDistance | number;
    gameNumber?: number;
  } = {},
): KropkiGameState {
  const fallback = createKropkiPlayerNames(playerName, random);
  const names = resolveHumanSeatNames(
    options.playerNames,
    KROPKI_PLAYERS,
    fallback,
  ) as [string, string];
  const boardSize = normalizeKropkiBoardSize(options.boardSize);
  const linkDistance = normalizeKropkiLinkDistance(options.linkDistance);
  const gameNumber =
    Number.isInteger(options.gameNumber) && (options.gameNumber ?? 0) >= 1
      ? (options.gameNumber as number)
      : 1;
  const resolvedLevel = normalizeKropkiDifficulty(
    aiLevels?.[0] ?? difficulty,
  );
  const state: KropkiGameState = {
    version: "kropki.table.v1",
    gameId: "kropki",
    playerCount: 2,
    playerNames: names,
    phase: "playing",
    boardSize,
    linkDistance,
    dots: {},
    territories: [],
    turn: "red",
    humanSeats: normalizeHumanSeats(options.humanSeats, KROPKI_PLAYERS),
    aiLevels: [resolvedLevel],
    aiDifficulty: resolvedLevel,
    score: { red: 0, blue: 0 },
    winner: null,
    winReason: null,
    lastMove: null,
    moveHistory: [],
    consecutivePasses: 0,
    gameNumber,
    log: [],
    eventId: 0,
    updatedAt: Date.now(),
  };
  addEvent(
    state,
    `${
      gameNumber > 1 ? `Rewanż nr ${gameNumber}` : "Kropki"
    }: plansza ${boardSize}×${boardSize}, łączenie na ${
      linkDistance === 2 ? "dwie kratki" : "jedną kratkę"
    }. ${names[0]} gra Czerwonymi, ${names[1]} Niebieskimi. Czerwony zaczyna.`,
    "info",
  );
  return state;
}

/* ── Wykrywanie nowych baz po postawieniu kropki ────────────────────── */

function boundaryPathForComponent(
  field: ColorField,
  component: number,
  active: ActiveDot[],
): KropkiPoint[] {
  const found = new Map<string, KropkiPoint>();
  const neighbors: number[] = [];
  for (const edge of field.edges) {
    let touches = false;
    for (const cell of edge.cells) {
      componentNeighbors(field.n, cell, neighbors);
      for (const next of neighbors) {
        if (field.labels[next] === component) {
          touches = true;
          break;
        }
      }
      if (touches) break;
    }
    if (!touches) continue;
    found.set(kropkiKey(edge.a[0], edge.a[1]), [edge.a[0], edge.a[1]]);
    found.set(kropkiKey(edge.b[0], edge.b[1]), [edge.b[0], edge.b[1]]);
  }
  let points = [...found.values()];
  if (points.length < 3) {
    // Awaryjnie: wszystkie aktywne kropki właściciela (czytelny obrys).
    points = active.map((dot) => [dot.x, dot.y] as KropkiPoint);
  }
  if (points.length < 3) return points;
  let cx = 0;
  let cy = 0;
  for (const [x, y] of points) {
    cx += x;
    cy += y;
  }
  cx /= points.length;
  cy /= points.length;
  return points
    .slice()
    .sort(
      (a, b) =>
        Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx),
    );
}

/**
 * Nakłada postawienie kropki na kopię stanu (zakłada, że punkt jest wolny
 * i legalny — sprawdza to reducer / kropkiLegalPlacements). Wykrywa nowe
 * bazy gracza, które właśnie zamknął, aktualizuje wynik i turę.
 */
export function kropkiApplyPlacement(
  previous: KropkiGameState,
  x: number,
  y: number,
): KropkiGameState {
  const state: KropkiGameState = structuredClone(previous);
  const color = previous.turn;
  const seat = kropkiSeatForColor(color);
  const key = kropkiKey(x, y);
  state.dots[key] = color;
  state.consecutivePasses = 0;

  // Nowe bazy: sami aktywni gracze (bez otoczonych), tylko kolor ruchu.
  const active = activeDotsOf(state, color);
  const field = buildColorField(
    state.boardSize,
    state.linkDistance,
    active,
    new Set(Object.keys(state.dots)),
  );
  const alreadyCaptured = kropkiCapturedSet(previous);
  const opponent = otherKropkiColor(color);
  const groups = new Map<number, string[]>();
  for (const [dotKey, dotColor] of Object.entries(state.dots)) {
    if (dotColor !== opponent || alreadyCaptured.has(dotKey)) continue;
    const point = parseKropkiKey(dotKey);
    if (!point) continue;
    const label = labelAt(field, point[0], point[1]);
    if (label <= 0) continue;
    const list = groups.get(label) ?? [];
    list.push(dotKey);
    groups.set(label, list);
  }
  const newTerritories: KropkiTerritory[] = [];
  let capturedNow = 0;
  for (const [component, keys] of groups) {
    keys.sort();
    capturedNow += keys.length;
    newTerritories.push({
      owner: color,
      path: boundaryPathForComponent(field, component, active),
      capturedDots: keys,
    });
  }
  if (newTerritories.length > 0) {
    state.territories = [...state.territories, ...newTerritories];
    state.score = kropkiScoresFromTerritories(state.territories);
  }

  const move: KropkiMove = { x, y, color, captured: capturedNow };
  state.lastMove = move;
  state.moveHistory = [...previous.moveHistory, move];

  const mover = previous.playerNames[seat];
  let moveText = `${mover} (${kropkiColorLabel(color)}): (${x}, ${y}).`;
  if (capturedNow > 0) {
    moveText += ` Otoczone kropki: +${capturedNow} (wynik ${scoreLine(
      state.score,
    )}).`;
  }
  addEvent(state, moveText, capturedNow > 0 ? "capture" : "move");

  state.turn = opponent;
  state.updatedAt = Date.now();

  // Brak wolnych skrzyżowań poza bazami → koniec partii i wynik punktowy.
  if (kropkiLegalPlacements(state).length === 0) {
    const winner = winnerByScore(state.score);
    if (winner === null) {
      finishGame(
        state,
        null,
        "score",
        `Koniec gry — brak wolnych skrzyżowań. Remis ${scoreLine(state.score)}.`,
      );
    } else {
      finishGame(
        state,
        winner,
        "score",
        `Koniec gry — brak wolnych skrzyżowań. Wygrywa ${
          state.playerNames[winner]
        } (${kropkiColorLabel(kropkiColorForSeat(winner))}) ${scoreLine(
          state.score,
        )}.`,
      );
    }
  }
  return state;
}

/* ── Opisy i reducer ────────────────────────────────────────────────── */

export function kropkiWinReasonText(reason: KropkiWinReason | null): string {
  switch (reason) {
    case "score":
      return "brak wolnych skrzyżowań — wyższy wynik otoczonych kropek";
    case "agreed":
      return "uzgodniony koniec partii";
    case "resigned":
      return "przeciwnik poddał partię";
    case "abandoned":
      return "przeciwnik opuścił grę";
    default:
      return "";
  }
}

export function kropkiReducer(
  previous: KropkiGameState,
  action: KropkiAction,
): KropkiGameState {
  if (!action || typeof action !== "object") return previous;

  if (action.type === "RESIGN" || action.type === "ABANDON") {
    if (previous.phase !== "playing") return previous;
    if (action.seat !== 0 && action.seat !== 1) return previous;
    const seat = action.seat as KropkiSeat;
    const winner = (1 - seat) as KropkiSeat;
    const state: KropkiGameState = structuredClone(previous);
    const loserColor = kropkiColorForSeat(seat);
    const winnerColor = kropkiColorForSeat(winner);
    const verb = action.type === "RESIGN" ? "poddaje partię" : "opuszcza grę";
    finishGame(
      state,
      winner,
      action.type === "RESIGN" ? "resigned" : "abandoned",
      `${previous.playerNames[seat]} (${kropkiColorLabel(
        loserColor,
      )}) ${verb} — wygrywa ${previous.playerNames[winner]} (${kropkiColorLabel(
        winnerColor,
      )}).`,
    );
    state.updatedAt = Date.now();
    return state;
  }

  if (action.type === "PASS") {
    if (previous.phase !== "playing") return previous;
    if (
      !Number.isInteger(action.seat) ||
      action.seat !== kropkiSeatToMove(previous)
    ) {
      return previous;
    }
    const state: KropkiGameState = structuredClone(previous);
    const seat = action.seat as KropkiSeat;
    const color = previous.turn;
    const passes = previous.consecutivePasses + 1;
    const move: KropkiMove = {
      x: -1,
      y: -1,
      color,
      captured: 0,
      pass: true,
    };
    state.consecutivePasses = passes;
    state.lastMove = move;
    state.moveHistory = [...previous.moveHistory, move];
    addEvent(
      state,
      `${previous.playerNames[seat]} (${kropkiColorLabel(color)}): pas.`,
      "info",
    );
    state.turn = otherKropkiColor(color);
    state.updatedAt = Date.now();
    if (passes >= 2) {
      const winner = winnerByScore(state.score);
      if (winner === null) {
        finishGame(
          state,
          null,
          "agreed",
          `Uzgodniony koniec partii — remis ${scoreLine(state.score)}.`,
        );
      } else {
        finishGame(
          state,
          winner,
          "agreed",
          `Uzgodniony koniec partii — wygrywa ${state.playerNames[winner]} (${
            kropkiColorLabel(kropkiColorForSeat(winner))
          }) ${scoreLine(state.score)}.`,
        );
      }
    }
    return state;
  }

  if (action.type !== "PLACE") return previous;
  if (previous.phase !== "playing") return previous;
  if (
    !Number.isInteger(action.seat) ||
    action.seat !== kropkiSeatToMove(previous)
  ) {
    return previous;
  }
  if (!inBoard(previous.boardSize, action.x, action.y)) return previous;
  if (kropkiIsForbiddenPoint(previous, action.x, action.y)) return previous;
  return kropkiApplyPlacement(previous, action.x, action.y);
}
