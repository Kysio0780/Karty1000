/**
 * Silnik gry „Statki" (Battleship, statki.table.v1): plansza 10×10,
 * 2 graczy, dwa warianty floty:
 *
 * - `classic` (domyślny): 5 statków 5/4/3/3/2 = 17 pól, każdy prosty
 *   (poziomo albo pionowo), nazwy: Lotniskowiec, Pancernik, Krążownik,
 *   Okręt podwodny, Niszczyciel;
 * - `shapes`: 10 statków 4/3/3/2/2/2/1/1/1/1 = 20 pól, dowolne kształty,
 *   byle każdy statek był spójny krawędziowo (sąsiedztwo bokiem).
 *
 * W obu wariantach statki nie mogą się stykać — żaden element jednego statku
 * nie może dotykać elementu innego w żadnym z 8 kierunków.
 *
 * Kolejka (decyzja użytkownika 2026-12-16): trafienie = ten sam gracz strzela
 * ponownie, pudło = kolejka przechodzi dalej. Strzał w pole już wystrzelone
 * jest odrzucany i nie zmienia kolejki.
 *
 * Faza `setup` jest lokalna: każdy układa własną flotę i potwierdza „Gotowy".
 * Po potwierdzeniu obu graczy startuje `playing`. W saloniku stan obu flot
 * trzyma host, a gość dostaje własną flotę i publiczne strzały.
 */
import {
  AI_DIFFICULTY_LEVELS,
  AI_NAMES,
  NAMES,
  type AIDifficulty,
  type Difficulty,
} from "../game";

export const STATKI_SIZE = 10;
export const STATKI_CELLS = STATKI_SIZE * STATKI_SIZE;
export const STATKI_PLAYERS = 2;
export const STATKI_CELL = 44;

export type StatkiPhase = "setup" | "playing" | "gameOver";
export type StatkiOrientation = "h" | "v";
export type StatkiFleetVariant = "classic" | "shapes";

export interface StatkiShipSpec {
  id: string;
  name: string;
  length: number;
}

/** Klasyczna flota (SPEC 22): 5 statków, 17 pól. */
export const STATKI_CLASSIC_FLEET: StatkiShipSpec[] = [
  { id: "lotniskowiec", name: "Lotniskowiec", length: 5 },
  { id: "pancernik", name: "Pancernik", length: 4 },
  { id: "krazownik", name: "Krążownik", length: 3 },
  { id: "okret-podwodny", name: "Okręt podwodny", length: 3 },
  { id: "niszczyciel", name: "Niszczyciel", length: 2 },
];

/** Wariant kształtów: 10 statków, 20 pól, dowolne spójne kształty. */
export const STATKI_SHAPES_FLEET: StatkiShipSpec[] = [
  { id: "czworka", name: "Czwórka", length: 4 },
  { id: "trojka-1", name: "Trójka", length: 3 },
  { id: "trojka-2", name: "Trójka", length: 3 },
  { id: "dwojka-1", name: "Dwójka", length: 2 },
  { id: "dwojka-2", name: "Dwójka", length: 2 },
  { id: "dwojka-3", name: "Dwójka", length: 2 },
  { id: "jednopolowiec-1", name: "Jednopolowiec", length: 1 },
  { id: "jednopolowiec-2", name: "Jednopolowiec", length: 1 },
  { id: "jednopolowiec-3", name: "Jednopolowiec", length: 1 },
  { id: "jednopolowiec-4", name: "Jednopolowiec", length: 1 },
];

export const STATKI_FLEET_VARIANTS: {
  id: StatkiFleetVariant;
  name: string;
  hint: string;
}[] = [
  {
    id: "classic",
    name: "Klasyczna",
    hint: "5 statków 5/4/3/3/2 — proste, 17 pól.",
  },
  {
    id: "shapes",
    name: "Kształty",
    hint: "10 statków 4/3/3/2/2/2/1/1/1/1 — dowolne kształty, 20 pól.",
  },
];

/** Domyślny wariant floty — decyzja użytkownika: klasyczna z SPEC 22. */
export const STATKI_DEFAULT_VARIANT: StatkiFleetVariant = "classic";

export function statkiFleet(variant: StatkiFleetVariant): StatkiShipSpec[] {
  return variant === "shapes" ? STATKI_SHAPES_FLEET : STATKI_CLASSIC_FLEET;
}

export function statkiFleetCells(variant: StatkiFleetVariant): number {
  return statkiFleet(variant).reduce((sum, ship) => sum + ship.length, 0);
}

export interface StatkiShip {
  id: string;
  name: string;
  length: number;
  /** Wszystkie pola statku (0–99); źródło prawdy dla obu wariantów. */
  cells: number[];
  sunk: boolean;
}

export interface StatkiFleet {
  ships: StatkiShip[];
  ready: boolean;
}

export interface StatkiShot {
  /** Pole planszy przeciwnika (0–99). */
  index: number;
  /** Miejsce, które strzelało. */
  seat: number;
  hit: boolean;
  shipId: string | null;
  shipName: string | null;
  /** Czy ten strzał zatopił statek. */
  sunk: boolean;
}

export interface StatkiEvent {
  id: number;
  text: string;
  kind: "info" | "shot" | "sunk" | "ready" | "win";
  move: number;
}

export interface StatkiGameState {
  version: 1;
  gameId: "statki";
  playerCount: 2;
  boardSize: number;
  playerNames: string[];
  phase: StatkiPhase;
  variant: StatkiFleetVariant;
  /** Flota każdego miejsca (0 = gospodarz/człowiek, 1 = gość/AI). */
  fleets: [StatkiFleet, StatkiFleet];
  starter: number;
  turn: number;
  winner: number | null;
  shots: StatkiShot[];
  moveCount: number;
  lastShot: StatkiShot | null;
  log: StatkiEvent[];
  eventId: number;
  aiLevels?: AIDifficulty[];
  aiDifficulty?: Difficulty;
}

export type StatkiAction =
  | {
      type: "PLACE";
      seat: number;
      shipId: string;
      start: number;
      orientation: StatkiOrientation;
    }
  | { type: "ADD_CELL"; seat: number; shipId: string; cell: number }
  | { type: "REMOVE_CELL"; seat: number; shipId: string; cell: number }
  | { type: "ROTATE"; seat: number; shipId: string }
  | { type: "RANDOMIZE"; seat: number }
  | { type: "SETUP"; seat: number; ships: StatkiShip[] }
  /** Zdejmuje umieszczony statek z planszy w fazie setup (można go ułożyć ponownie). */
  | { type: "UNPLACE"; seat: number; shipId: string }
  | { type: "READY"; seat: number }
  | { type: "SHOT"; seat: number; index: number };

export type StatkiAIAction = { type: "SHOT"; seat: number; index: number };

const STATKI_LOG_LIMIT = 80;

export function statkiRow(index: number): number {
  return Math.floor(index / STATKI_SIZE);
}

export function statkiCol(index: number): number {
  return index % STATKI_SIZE;
}

export function statkiIndex(row: number, col: number): number {
  return row * STATKI_SIZE + col;
}

/** Nazwa pola w stylu A1…J10 (kolumna literą, wiersz liczbą). */
export function statkiLabel(index: number): string {
  if (!Number.isInteger(index) || index < 0 || index >= STATKI_CELLS) return "";
  const col = String.fromCharCode(65 + statkiCol(index));
  return `${col}${statkiRow(index) + 1}`;
}

export function statkiShipCells(
  start: number,
  orientation: StatkiOrientation,
  length: number,
): number[] | null {
  if (!Number.isInteger(start) || start < 0 || start >= STATKI_CELLS) return null;
  if (!Number.isInteger(length) || length < 1) return null;
  const row = statkiRow(start);
  const col = statkiCol(start);
  if (orientation === "h") {
    if (col + length > STATKI_SIZE) return null;
    return Array.from({ length }, (_, offset) => statkiIndex(row, col + offset));
  }
  if (row + length > STATKI_SIZE) return null;
  return Array.from({ length }, (_, offset) => statkiIndex(row + offset, col));
}

/** Sąsiedzi krawędziowi (4 kierunki) — spójność kształtu statku. */
export function statkiEdgeNeighbors(index: number): number[] {
  const row = statkiRow(index);
  const col = statkiCol(index);
  const result: number[] = [];
  if (row > 0) result.push(statkiIndex(row - 1, col));
  if (row < STATKI_SIZE - 1) result.push(statkiIndex(row + 1, col));
  if (col > 0) result.push(statkiIndex(row, col - 1));
  if (col < STATKI_SIZE - 1) result.push(statkiIndex(row, col + 1));
  return result;
}

function cellsTouch(a: number, b: number): boolean {
  return (
    Math.abs(statkiRow(a) - statkiRow(b)) <= 1 &&
    Math.abs(statkiCol(a) - statkiCol(b)) <= 1
  );
}

/** Statek spójny krawędziowo: każdy element osiągalny przez sąsiadów bokiem. */
export function statkiCellsConnected(cells: number[]): boolean {
  if (cells.length <= 1) return true;
  const set = new Set(cells);
  if (set.size !== cells.length) return false;
  const seen = new Set<number>([cells[0]]);
  const queue = [cells[0]];
  while (queue.length > 0) {
    const current = queue.shift() as number;
    for (const next of statkiEdgeNeighbors(current)) {
      if (set.has(next) && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen.size === cells.length;
}

/**
 * Czy pola `cells` nie kolidują z innymi statkami? Zakaz stykania w 8
 * kierunkach (także po przekątnej) i wspólnych pól.
 */
export function statkiCellsClear(
  ships: StatkiShip[],
  cells: number[],
  ignoreShipId?: string,
): boolean {
  for (const cell of cells) {
    if (!Number.isInteger(cell) || cell < 0 || cell >= STATKI_CELLS) return false;
  }
  for (const ship of ships) {
    if (ship.id === ignoreShipId) continue;
    for (const other of ship.cells) {
      for (const cell of cells) {
        if (cellsTouch(cell, other)) return false;
      }
    }
  }
  return true;
}

/** Czy prosty statek długości `length` można postawić na `start`? */
export function statkiCanPlace(
  ships: StatkiShip[],
  start: number,
  orientation: StatkiOrientation,
  length: number,
  ignoreShipId?: string,
): boolean {
  const cells = statkiShipCells(start, orientation, length);
  if (!cells) return false;
  return statkiCellsClear(ships, cells, ignoreShipId);
}

/**
 * Czy można dołożyć `cell` do statku w wariancie kształtów? Pierwsze pole
 * startuje statek, kolejne muszą sąsiadować bokiem z którymś z jego pól.
 */
export function statkiCanAddCell(
  ships: StatkiShip[],
  ship: StatkiShip,
  cell: number,
): boolean {
  if (!Number.isInteger(cell) || cell < 0 || cell >= STATKI_CELLS) return false;
  if (ship.cells.includes(cell)) return false;
  if (!statkiCellsClear(ships, [cell], ship.id)) return false;
  if (ship.cells.length === 0) return true;
  return ship.cells.some((own) => statkiEdgeNeighbors(own).includes(cell));
}

/** Pełna, poprawna flota wybranego wariantu. */
export function statkiValidFleet(
  ships: StatkiShip[],
  variant: StatkiFleetVariant = STATKI_DEFAULT_VARIANT,
): boolean {
  const specs = statkiFleet(variant);
  if (ships.length !== specs.length) return false;
  const ids = new Set<string>();
  for (const ship of ships) {
    const spec = specs.find((entry) => entry.id === ship.id);
    if (!spec || ids.has(ship.id)) return false;
    ids.add(ship.id);
    if (ship.length !== spec.length) return false;
    if (ship.cells.length !== spec.length) return false;
    if (!statkiCellsConnected(ship.cells)) return false;
    if (!statkiCellsClear(ships, ship.cells, ship.id)) return false;
    if (variant === "classic") {
      // Klasyczna flota: dodatkowo tylko proste statki w jednej linii.
      const rows = new Set(ship.cells.map(statkiRow));
      const cols = new Set(ship.cells.map(statkiCol));
      if (rows.size !== 1 && cols.size !== 1) return false;
    }
  }
  return true;
}

function makeShip(
  spec: StatkiShipSpec,
  cells: number[],
): StatkiShip {
  return {
    id: spec.id,
    name: spec.name,
    length: spec.length,
    cells: [...cells],
    sunk: false,
  };
}

function shipFromStart(
  spec: StatkiShipSpec,
  start: number,
  orientation: StatkiOrientation,
): StatkiShip | null {
  const cells = statkiShipCells(start, orientation, spec.length);
  if (!cells) return null;
  return makeShip(spec, cells);
}

function pick<T>(items: T[], random: () => number): T {
  const index = Math.min(
    items.length - 1,
    Math.max(0, Math.floor(random() * items.length)),
  );
  return items[index];
}

function randomCell(random: () => number): number {
  return Math.min(
    STATKI_CELLS - 1,
    Math.floor(random() * STATKI_CELLS),
  );
}

function createRandomClassicFleet(
  random: () => number,
  specs: StatkiShipSpec[],
): StatkiShip[] {
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const ships: StatkiShip[] = [];
    let ok = true;
    for (const spec of specs) {
      let placed: StatkiShip | null = null;
      for (let tries = 0; tries < 500; tries += 1) {
        const start = randomCell(random);
        const orientation: StatkiOrientation = random() < 0.5 ? "h" : "v";
        if (!statkiCanPlace(ships, start, orientation, spec.length)) continue;
        placed = shipFromStart(spec, start, orientation);
        if (placed) break;
      }
      if (!placed) {
        ok = false;
        break;
      }
      ships.push(placed);
    }
    if (ok && statkiValidFleet(ships, "classic")) return ships;
  }
  return [];
}

/**
 * Losowanie wariantu kształtów: rośnie każdy statek od losowego pola,
 * dokładając sąsiadów bokiem, z zachowaniem odstępu od innych statków.
 */
function createRandomShapesFleet(
  random: () => number,
  specs: StatkiShipSpec[],
): StatkiShip[] {
  for (let attempt = 0; attempt < 600; attempt += 1) {
    const ships: StatkiShip[] = [];
    let ok = true;
    for (const spec of specs) {
      let placed: StatkiShip | null = null;
      for (let tries = 0; tries < 300 && !placed; tries += 1) {
        const start = randomCell(random);
        if (!statkiCellsClear(ships, [start])) continue;
        const cells = [start];
        while (cells.length < spec.length) {
          const candidates: number[] = [];
          for (const cell of cells) {
            for (const neighbor of statkiEdgeNeighbors(cell)) {
              if (cells.includes(neighbor)) continue;
              if (!statkiCellsClear(ships, [neighbor])) continue;
              if (!cells.some((own) => statkiEdgeNeighbors(own).includes(neighbor))) {
                continue;
              }
              if (!candidates.includes(neighbor)) candidates.push(neighbor);
            }
          }
          if (candidates.length === 0) break;
          cells.push(pick(candidates, random));
        }
        if (cells.length === spec.length) placed = makeShip(spec, cells);
      }
      if (!placed) {
        ok = false;
        break;
      }
      ships.push(placed);
    }
    if (ok && statkiValidFleet(ships, "shapes")) return ships;
  }
  // Awaryjny, poprawny układ kształtów (rzędy 1, 3, 5, 7, 9).
  return [
    makeShip(specs[0], [0, 1, 2, 3]),
    makeShip(specs[1], [20, 21, 22]),
    makeShip(specs[2], [40, 41, 42]),
    makeShip(specs[3], [60, 61]),
    makeShip(specs[4], [63, 64]),
    makeShip(specs[5], [66, 67]),
    makeShip(specs[6], [80]),
    makeShip(specs[7], [82]),
    makeShip(specs[8], [84]),
    makeShip(specs[9], [86]),
  ];
}

/** Poprawne losowe rozmieszczenie floty wybranego wariantu. */
export function createRandomFleet(
  random: () => number = Math.random,
  variant: StatkiFleetVariant = STATKI_DEFAULT_VARIANT,
): StatkiShip[] {
  const specs = statkiFleet(variant);
  const ships =
    variant === "shapes"
      ? createRandomShapesFleet(random, specs)
      : createRandomClassicFleet(random, specs);
  if (ships.length === specs.length) return ships;
  if (variant === "shapes") {
    return [
      makeShip(specs[0], [0, 1, 2, 3]),
      makeShip(specs[1], [20, 21, 22]),
      makeShip(specs[2], [40, 41, 42]),
      makeShip(specs[3], [60, 61]),
      makeShip(specs[4], [63, 64]),
      makeShip(specs[5], [66, 67]),
      makeShip(specs[6], [80]),
      makeShip(specs[7], [82]),
      makeShip(specs[8], [84]),
      makeShip(specs[9], [86]),
    ];
  }
  return [
    makeShip(specs[0], [0, 1, 2, 3, 4]),
    makeShip(specs[1], [20, 21, 22, 23]),
    makeShip(specs[2], [40, 41, 42]),
    makeShip(specs[3], [60, 61, 62]),
    makeShip(specs[4], [80, 81]),
  ];
}

function emptyFleet(): StatkiFleet {
  return { ships: [], ready: false };
}

function addEvent(
  state: StatkiGameState,
  text: string,
  kind: StatkiEvent["kind"],
) {
  state.eventId += 1;
  state.log = [
    ...state.log,
    { id: state.eventId, text, kind, move: state.moveCount },
  ].slice(-STATKI_LOG_LIMIT);
}

function createStatkiPlayerNames(
  playerName: string,
  random: () => number,
): string[] {
  const human = playerName.trim().slice(0, 24) || NAMES[0];
  const normalize = (name: string) => name.trim().toLocaleLowerCase("pl");
  const pool = AI_NAMES.filter((name) => normalize(name) !== normalize(human));
  const ai =
    pool.length > 0
      ? pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
      : "AI";
  return [human, ai];
}

function resolveStatkiAiLevels(
  difficulty: Difficulty,
  random: () => number,
  configured: (Difficulty | undefined)[] = [],
): AIDifficulty[] {
  const level = configured[0];
  if (level && level !== "random") return [level];
  if (level === "random" || difficulty === "random") {
    return [pick(AI_DIFFICULTY_LEVELS, random)];
  }
  return [difficulty];
}

/**
 * Nowa partia Statków.
 * - offline (domyślnie): flota AI gotowa od razu, człowiek układa własną;
 * - `pvp`: obie floty puste, każdy układa własną i potwierdza gotowość.
 */
export function createStatkiGame(
  random: () => number = Math.random,
  playerName: string = NAMES[0],
  difficulty: Difficulty = "hard",
  aiLevels?: (Difficulty | undefined)[],
  options: { pvp?: boolean; variant?: StatkiFleetVariant } = {},
): StatkiGameState {
  const playerNames = createStatkiPlayerNames(playerName, random);
  const starter = Math.floor(Math.abs(random()) * STATKI_PLAYERS) % STATKI_PLAYERS;
  const pvp = options.pvp === true;
  const variant = options.variant ?? STATKI_DEFAULT_VARIANT;
  const state: StatkiGameState = {
    version: 1,
    gameId: "statki",
    playerCount: 2,
    boardSize: STATKI_SIZE,
    playerNames,
    phase: "setup",
    variant,
    fleets: [
      emptyFleet(),
      pvp ? emptyFleet() : { ships: createRandomFleet(random, variant), ready: true },
    ],
    starter,
    turn: starter,
    winner: null,
    shots: [],
    moveCount: 0,
    lastShot: null,
    log: [],
    eventId: 0,
    aiLevels: resolveStatkiAiLevels(difficulty, random, aiLevels),
    aiDifficulty: difficulty,
  };
  addEvent(
    state,
    pvp
      ? "Statki: ułóżcie flotę i potwierdźcie gotowość. Gra startuje, gdy obaj będą gotowi."
      : "Statki: ułóż flotę, a potem kliknij „Gotowy”. Plansza 10×10.",
    "info",
  );
  return state;
}

/* ── Pomocnicze zapytania ───────────────────────────────────────────── */

export function statkiShipAt(
  fleet: StatkiFleet,
  index: number,
): StatkiShip | undefined {
  return fleet.ships.find((ship) => ship.cells.includes(index));
}

/** Trafienia w statek broniącego się miejsca (strzały przeciwnika). */
export function statkiShipHits(
  state: StatkiGameState,
  defenderSeat: number,
  ship: StatkiShip,
): number {
  return state.shots.reduce(
    (count, shot) =>
      count +
      (shot.seat !== defenderSeat && ship.cells.includes(shot.index) && shot.hit
        ? 1
        : 0),
    0,
  );
}

export function statkiSunkShips(state: StatkiGameState, seat: number): number {
  return state.fleets[seat].ships.filter((ship) => ship.sunk).length;
}

export function statkiRemainingShips(
  state: StatkiGameState,
  seat: number,
): number {
  return state.fleets[seat].ships.filter((ship) => !ship.sunk).length;
}

export function statkiShotsBy(state: StatkiGameState, seat: number): StatkiShot[] {
  return state.shots.filter((shot) => shot.seat === seat);
}

export function statkiHitsBy(state: StatkiGameState, seat: number): number {
  return statkiShotsBy(state, seat).filter((shot) => shot.hit).length;
}

export function statkiFleetReady(state: StatkiGameState, seat: number): boolean {
  return state.fleets[seat]?.ready === true;
}

/** Czy faza `playing` może się rozpocząć (obie floty gotowe). */
export function statkiBothReady(state: StatkiGameState): boolean {
  return (
    statkiValidFleet(state.fleets[0].ships, state.variant) &&
    statkiValidFleet(state.fleets[1].ships, state.variant) &&
    state.fleets[0].ready &&
    state.fleets[1].ready
  );
}

function startPlaying(state: StatkiGameState) {
  state.phase = "playing";
  state.turn = state.starter;
  state.moveCount = 0;
  addEvent(
    state,
    `Floty gotowe. Pierwszy strzał: ${state.playerNames[state.starter]}.`,
    "info",
  );
}

/* ── Reducer ────────────────────────────────────────────────────────── */

export function statkiReducer(
  previous: StatkiGameState,
  action: StatkiAction,
): StatkiGameState {
  if (!action || typeof action !== "object") return previous;
  const seat = (action as { seat?: unknown }).seat;
  if (!Number.isInteger(seat) || (seat !== 0 && seat !== 1)) return previous;

  if (action.type === "SHOT") {
    if (previous.phase !== "playing" || previous.turn !== seat) return previous;
    const index = action.index;
    if (!Number.isInteger(index) || index < 0 || index >= STATKI_CELLS) {
      return previous;
    }
    // Powtórzony strzał TEGO gracza w to samo pole nie zmienia kolejki.
    // Strzały drugiego gracza idą na jego własną planszę, więc nie blokują
    // strzału w to samo pole na planszy przeciwnika (współrzędna pola).
    if (
      previous.shots.some(
        (shot) => shot.seat === seat && shot.index === index,
      )
    ) {
      return previous;
    }

    const state: StatkiGameState = structuredClone(previous);
    const targetSeat = 1 - seat;
    const target = state.fleets[targetSeat];
    const ship = target.ships.find((entry) => entry.cells.includes(index));
    const shot: StatkiShot = {
      index,
      seat,
      hit: !!ship,
      shipId: ship?.id ?? null,
      shipName: ship?.name ?? null,
      sunk: false,
    };
    state.shots = [...state.shots, shot];
    state.moveCount += 1;
    state.lastShot = shot;

    if (ship) {
      const hits = statkiShipHits(state, targetSeat, ship);
      if (hits >= ship.length) {
        ship.sunk = true;
        shot.sunk = true;
        state.lastShot = shot;
        addEvent(
          state,
          `${state.playerNames[seat]}: ${statkiLabel(index)} — trafienie. Zatopiony ${ship.name}! Strzelasz dalej.`,
          "sunk",
        );
      } else {
        addEvent(
          state,
          `${state.playerNames[seat]}: ${statkiLabel(index)} — trafienie w ${ship.name}. Strzelasz dalej.`,
          "shot",
        );
      }
      if (target.ships.every((entry) => entry.sunk)) {
        state.phase = "gameOver";
        state.winner = seat;
        state.turn = seat;
        addEvent(
          state,
          `${state.playerNames[seat]} zatapia całą flotę przeciwnika i wygrywa!`,
          "win",
        );
        return state;
      }
      // Trafienie: ten sam gracz strzela ponownie.
      state.turn = seat;
      return state;
    }

    addEvent(
      state,
      `${state.playerNames[seat]}: ${statkiLabel(index)} — pudło.`,
      "shot",
    );
    state.turn = targetSeat;
    return state;
  }

  if (previous.phase !== "setup") return previous;
  const fleet = previous.fleets[seat];
  if (!fleet || fleet.ready) return previous;

  if (action.type === "UNPLACE") {
    // Usuwamy cały statek (w obu wariantach floty). Brak statku na planszy
    // to stan bez zmian — podwójne wywołanie niczego nie psuje.
    const placed = fleet.ships.some(
      (entry) => entry.id === action.shipId && entry.cells.length > 0,
    );
    if (!placed) return previous;
    const state: StatkiGameState = structuredClone(previous);
    state.fleets[seat].ships = state.fleets[seat].ships.filter(
      (entry) => entry.id !== action.shipId,
    );
    return state;
  }

  if (action.type === "READY") {
    if (!statkiValidFleet(fleet.ships, previous.variant)) return previous;
    const state: StatkiGameState = structuredClone(previous);
    state.fleets[seat].ready = true;
    addEvent(state, `${state.playerNames[seat]} potwierdza gotowość.`, "ready");
    if (statkiBothReady(state)) startPlaying(state);
    return state;
  }

  if (action.type === "RANDOMIZE") {
    const state: StatkiGameState = structuredClone(previous);
    state.fleets[seat].ships = createRandomFleet(Math.random, state.variant);
    addEvent(
      state,
      `${state.playerNames[seat]} losuje rozmieszczenie floty.`,
      "info",
    );
    return state;
  }

  if (action.type === "SETUP") {
    if (!statkiValidFleet(action.ships, previous.variant)) return previous;
    const state: StatkiGameState = structuredClone(previous);
    state.fleets[seat].ships = action.ships.map((ship) => ({
      ...ship,
      sunk: false,
    }));
    addEvent(
      state,
      `${state.playerNames[seat]} potwierdza rozmieszczenie floty.`,
      "ready",
    );
    state.fleets[seat].ready = true;
    if (statkiBothReady(state)) startPlaying(state);
    return state;
  }

  if (action.type === "PLACE") {
    if (previous.variant !== "classic") return previous;
    const spec = statkiFleet("classic").find((ship) => ship.id === action.shipId);
    if (!spec) return previous;
    if (
      !statkiCanPlace(
        fleet.ships,
        action.start,
        action.orientation,
        spec.length,
        action.shipId,
      )
    ) {
      return previous;
    }
    const ship = shipFromStart(spec, action.start, action.orientation);
    if (!ship) return previous;
    const state: StatkiGameState = structuredClone(previous);
    const others = state.fleets[seat].ships.filter(
      (entry) => entry.id !== spec.id,
    );
    state.fleets[seat].ships = [...others, ship].sort(
      (a, b) =>
        statkiFleet("classic").findIndex((entry) => entry.id === a.id) -
        statkiFleet("classic").findIndex((entry) => entry.id === b.id),
    );
    return state;
  }

  if (action.type === "ROTATE") {
    if (previous.variant !== "classic") return previous;
    const ship = fleet.ships.find((entry) => entry.id === action.shipId);
    if (!ship) return previous;
    const row = statkiRow(Math.min(...ship.cells));
    const col = statkiCol(Math.min(...ship.cells));
    const current: StatkiOrientation =
      new Set(ship.cells.map(statkiRow)).size === 1 ? "h" : "v";
    const orientation: StatkiOrientation = current === "h" ? "v" : "h";
    const start = statkiIndex(row, col);
    if (
      !statkiCanPlace(
        fleet.ships,
        start,
        orientation,
        ship.length,
        ship.id,
      )
    ) {
      return previous;
    }
    const rotated = shipFromStart(
      { id: ship.id, name: ship.name, length: ship.length },
      start,
      orientation,
    );
    if (!rotated) return previous;
    const state: StatkiGameState = structuredClone(previous);
    state.fleets[seat].ships = state.fleets[seat].ships.map((entry) =>
      entry.id === ship.id ? rotated : entry,
    );
    return state;
  }

  if (action.type === "ADD_CELL" || action.type === "REMOVE_CELL") {
    if (previous.variant !== "shapes") return previous;
    const spec = statkiFleet("shapes").find((entry) => entry.id === action.shipId);
    if (!spec) return previous;
    const existing = fleet.ships.find((entry) => entry.id === action.shipId) ?? {
      id: spec.id,
      name: spec.name,
      length: spec.length,
      cells: [],
      sunk: false,
    };
    if (existing.cells.length >= spec.length) return previous;
    const state: StatkiGameState = structuredClone(previous);
    const current =
      state.fleets[seat].ships.find((entry) => entry.id === action.shipId) ??
      existing;
    let cells: number[];
    if (action.type === "ADD_CELL") {
      if (!statkiCanAddCell(fleet.ships, current, action.cell)) return previous;
      cells = [...current.cells, action.cell];
    } else {
      if (!current.cells.includes(action.cell)) return previous;
      cells = current.cells.filter((cell) => cell !== action.cell);
      if (!statkiCellsConnected(cells)) return previous;
    }
    const updated: StatkiShip = { ...current, cells };
    const others = state.fleets[seat].ships.filter(
      (entry) => entry.id !== action.shipId,
    );
    state.fleets[seat].ships = [...others, updated].sort(
      (a, b) =>
        statkiFleet("shapes").findIndex((entry) => entry.id === a.id) -
        statkiFleet("shapes").findIndex((entry) => entry.id === b.id),
    );
    return state;
  }

  return previous;
}

/* ── AI ─────────────────────────────────────────────────────────────── */

function unshotCells(state: StatkiGameState, seat: number): number[] {
  const shotSet = new Set(statkiShotsBy(state, seat).map((shot) => shot.index));
  const cells: number[] = [];
  for (let index = 0; index < STATKI_CELLS; index += 1) {
    if (!shotSet.has(index)) cells.push(index);
  }
  return cells;
}

/**
 * AI Statków (miejsce seat). Poziomy:
 * - easy: losowe pole,
 * - medium: po trafieniu strzela w sąsiednie pola, inaczej losowo,
 * - hard: jak medium + parzystość planszy (szachownica) w polowaniu,
 * - master: priorytet linii po trafieniach, parzystość i środek planszy.
 * AI nie zna położenia floty: korzysta wyłącznie ze swoich strzałów.
 */
export function chooseStatkiAIAction(
  state: StatkiGameState,
  seat: number,
  level: AIDifficulty = "hard",
  random: () => number = Math.random,
): StatkiAIAction | null {
  if (state.phase !== "playing" || state.turn !== seat) return null;
  if (seat !== 0 && seat !== 1) return null;
  const available = unshotCells(state, seat);
  if (!available.length) return null;
  const availableSet = new Set(available);
  const make = (index: number): StatkiAIAction => ({
    type: "SHOT",
    seat,
    index,
  });

  if (level === "easy") {
    return make(pick(available, random));
  }

  const targetSeat = 1 - seat;
  const myShots = statkiShotsBy(state, seat);
  const sunkCells = new Set<number>();
  for (const ship of state.fleets[targetSeat].ships) {
    if (ship.sunk) ship.cells.forEach((cell) => sunkCells.add(cell));
  }
  const openHits = myShots
    .filter((shot) => shot.hit && !sunkCells.has(shot.index))
    .map((shot) => shot.index);

  if (openHits.length > 0) {
    const candidates = new Set<number>();
    for (const hit of openHits) {
      for (const cell of statkiEdgeNeighbors(hit)) {
        if (availableSet.has(cell)) candidates.add(cell);
      }
    }
    if (candidates.size > 0) {
      const list = [...candidates];
      if (level === "master") {
        list.sort((a, b) => {
          const score = (cell: number) =>
            openHits.reduce((sum, hit) => {
              const distance =
                Math.abs(statkiRow(hit) - statkiRow(cell)) +
                Math.abs(statkiCol(hit) - statkiCol(cell));
              return sum + (distance === 1 ? 10 : 0);
            }, 0);
          const diff = score(b) - score(a);
          return diff !== 0 ? diff : random() - 0.5;
        });
        return make(list[0]);
      }
      return make(pick(list, random));
    }
  }

  // Polowanie: parzystość (hard/master) i środek planszy.
  let pool = available;
  if (level === "hard" || level === "master") {
    const parity = available.filter(
      (cell) => (statkiRow(cell) + statkiCol(cell)) % 2 === 0,
    );
    if (parity.length > 0) pool = parity;
  }
  if (level === "master") {
    const scored = [...pool].sort((a, b) => {
      const score = (cell: number) =>
        -(
          Math.abs(statkiRow(cell) - 4.5) + Math.abs(statkiCol(cell) - 4.5)
        );
      return score(b) - score(a) || random() - 0.5;
    });
    return make(scored[0]);
  }
  return make(pick(pool, random));
}

export function isStatkiGameOver(state: StatkiGameState): boolean {
  return state.phase === "gameOver";
}
