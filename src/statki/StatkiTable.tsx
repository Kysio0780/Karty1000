import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ArrowRight,
  Check,
  Crosshair,
  Hand,
  RotateCcw,
  Ship,
  UsersRound,
  X,
} from "lucide-react";
import { type AIDifficulty, type Difficulty } from "../game";
import Modal from "../components/Modal";
import { TrophyIcon } from "../components/TrophyIcon";
import {
  chooseStatkiAIAction,
  createRandomFleet,
  STATKI_CELLS,
  STATKI_SIZE,
  statkiCanAddCell,
  statkiCanPlace,
  statkiFleet,
  statkiFleetCells,
  statkiHitsBy,
  statkiLabel,
  statkiReducer,
  statkiRemainingShips,
  statkiShipAt,
  statkiShipCells,
  statkiShotsBy,
  statkiSunkShips,
  statkiValidFleet,
  type StatkiAction,
  type StatkiGameState,
  type StatkiOrientation,
  type StatkiShip,
} from "./statki";
import { loadStatkiGame, saveStatkiGame } from "./storage";
import model5 from "../assets/statki/statek-5.svg";
import model5Hit from "../assets/statki/statek-5-trafiony.svg";
import model5Sunk from "../assets/statki/statek-5-zniszczony.svg";
import model4 from "../assets/statki/statek-4.svg";
import model4Hit from "../assets/statki/statek-4-trafiony.svg";
import model4Sunk from "../assets/statki/statek-4-zniszczony.svg";
import model3a from "../assets/statki/statek-3a.svg";
import model3aHit from "../assets/statki/statek-3a-trafiony.svg";
import model3aSunk from "../assets/statki/statek-3a-zniszczony.svg";
import model3b from "../assets/statki/statek-3b.svg";
import model3bHit from "../assets/statki/statek-3b-trafiony.svg";
import model3bSunk from "../assets/statki/statek-3b-zniszczony.svg";
import model2 from "../assets/statki/statek-2.svg";
import model2Hit from "../assets/statki/statek-2-trafiony.svg";
import model2Sunk from "../assets/statki/statek-2-zniszczony.svg";
import modDziob from "../assets/statki/modul-dziob.svg";
import modRufa from "../assets/statki/modul-rufa.svg";
import modSrodek from "../assets/statki/modul-srodek.svg";
import modKat from "../assets/statki/modul-kat.svg";
import modWieza from "../assets/statki/modul-srodek-wieza.svg";
import modMostek from "../assets/statki/modul-srodek-mostek.svg";
import modRadar from "../assets/statki/modul-srodek-radar.svg";
import modDzialko from "../assets/statki/modul-srodek-dzialko.svg";
import modKomin from "../assets/statki/modul-srodek-komin.svg";
import modWyrzutnia from "../assets/statki/modul-srodek-wyrzutnia.svg";
import modLadowisko from "../assets/statki/modul-srodek-ladowisko.svg";
import modKontener from "../assets/statki/modul-srodek-kontener.svg";
import modMaszt from "../assets/statki/modul-srodek-maszt.svg";
import fxDym from "../assets/statki/dym.svg";
import fxOgien from "../assets/statki/ogien.svg";
import imgKolo from "../assets/statki/kolo-ratunkowe.svg";

const speedDelay = { slow: 1300, normal: 800, fast: 380 };
const SHOT_LOCK_MS = 900;
// Koniec partii: pełna sekwencja strzału (spadek 0,35 + trafienie 0,6 +
// zatopienie 0,6 + przytrzymanie ~0,5) = ~2,4 s; przy reduced-motion 0,6 s.
const WIN_LOCK_MS = 2400;
const WIN_REDUCED_MS = 600;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/* ── Grafika Statków (assety v2): modele 5/4/3/3/2 i moduły kształtów ───── */

type StatkiModelState = "intact" | "hit" | "sunk";

const STATKI_MODELS: Record<
  string,
  Record<StatkiModelState, string>
> = {
  "statek-5": { intact: model5, hit: model5Hit, sunk: model5Sunk },
  "statek-4": { intact: model4, hit: model4Hit, sunk: model4Sunk },
  "statek-3a": { intact: model3a, hit: model3aHit, sunk: model3aSunk },
  "statek-3b": { intact: model3b, hit: model3bHit, sunk: model3bSunk },
  "statek-2": { intact: model2, hit: model2Hit, sunk: model2Sunk },
};

const STATKI_DECO_MODULES = [
  modSrodek,
  modWieza,
  modSrodek,
  modMostek,
  modRadar,
  modSrodek,
  modDzialko,
  modKomin,
  modSrodek,
  modWyrzutnia,
  modLadowisko,
  modKontener,
  modMaszt,
];

/** Klucz modelu klasycznego na podstawie id statku albo długości. */
function statkiModelKey(shipId: string, length: number): string {
  switch (shipId) {
    case "lotniskowiec":
      return "statek-5";
    case "pancernik":
      return "statek-4";
    case "krazownik":
      return "statek-3a";
    case "okret-podwodny":
      return "statek-3b";
    case "niszczyciel":
      return "statek-2";
    default:
      break;
  }
  if (length >= 5) return "statek-5";
  if (length === 4) return "statek-4";
  if (length === 3) return "statek-3a";
  return "statek-2";
}

/** Prostokątny obszar statku klasycznego (pola w jednym rzędzie lub kolumnie). */
function statkiShipSpan(cells: number[]) {
  const rows = cells.map((cell) => Math.floor(cell / STATKI_SIZE));
  const cols = cells.map((cell) => cell % STATKI_SIZE);
  const row = Math.min(...rows);
  const col = Math.min(...cols);
  const horizontal = Math.max(...rows) === Math.min(...rows);
  return {
    row,
    col,
    len: horizontal
      ? Math.max(...cols) - Math.min(...cols) + 1
      : Math.max(...rows) - Math.min(...rows) + 1,
    horizontal,
  };
}

/** Model v2 (SVG 100×N na 140): obrazek na szerokość długości × kratka,
    wyśrodkowany pionowo względem pasa kadłuba; pion = obrót 90° w prawo. */
function StatkiClassicModel({
  modelKey,
  modelState,
  cells,
}: {
  modelKey: string;
  modelState: StatkiModelState;
  cells: number[];
}) {
  const span = statkiShipSpan(cells);
  const variants = STATKI_MODELS[modelKey] ?? STATKI_MODELS["statek-3a"];
  const src = variants[modelState];
  return (
    <div
      className={`statki-ship-path ${span.horizontal ? "is-h" : "is-v"}${
        modelState === "sunk" ? " is-wreck" : ""
      }`}
      style={{
        gridColumn: `${span.col + 1} / span ${span.horizontal ? span.len : 1}`,
        gridRow: `${span.row + 1} / span ${span.horizontal ? 1 : span.len}`,
      }}
    >
      <img
        className="statki-model"
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
    </div>
  );
}

type StatkiModulePlacement = {
  cell: number;
  sprite: string;
  rot: number;
};

/** Moduły v2 dla dowolnego spójnego kształtu: końce to dziób/rufa,
    narożniki (2 prostopadłych sąsiadów) to modul-kat, środek to moduł
    środkowy (z dekoracją wybieraną deterministycznie per statek/pole). */
function statkiShapeModules(
  shipId: string,
  cells: number[],
): StatkiModulePlacement[] {
  const set = new Set(cells);
  const dirsOf = (cell: number): ("N" | "E" | "S" | "W")[] => {
    const row = Math.floor(cell / STATKI_SIZE);
    const col = cell % STATKI_SIZE;
    const dirs: ("N" | "E" | "S" | "W")[] = [];
    if (row > 0 && set.has(cell - STATKI_SIZE)) dirs.push("N");
    if (col < STATKI_SIZE - 1 && set.has(cell + 1)) dirs.push("E");
    if (row < STATKI_SIZE - 1 && set.has(cell + STATKI_SIZE)) dirs.push("S");
    if (col > 0 && set.has(cell - 1)) dirs.push("W");
    return dirs;
  };
  const leaves = cells
    .filter((cell) => dirsOf(cell).length === 1)
    .sort((a, b) => b - a);
  const bowCell = leaves[0] ?? -1;
  const seed = [...shipId].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const rotEnd: Record<string, number> = { W: 0, N: 90, E: 180, S: 270 };
  const rotRufa: Record<string, number> = { E: 0, S: 90, W: 180, N: 270 };
  const rotKat: Record<string, number> = {
    "E,S": 0,
    "S,W": 90,
    "N,W": 180,
    "E,N": 270,
  };
  return cells.map((cell) => {
    const dirs = dirsOf(cell);
    if (dirs.length === 0) {
      // Jednopolowiec: pojedynczy moduł z masztem.
      return { cell, sprite: modMaszt, rot: 0 };
    }
    if (dirs.length === 1) {
      const dir = dirs[0];
      if (cell === bowCell) {
        return { cell, sprite: modDziob, rot: rotEnd[dir] };
      }
      return { cell, sprite: modRufa, rot: rotRufa[dir] };
    }
    if (dirs.length === 2) {
      const key = dirs.join(",");
      if (key === "E,W") {
        return {
          cell,
          sprite: STATKI_DECO_MODULES[(cell * 7 + seed) % STATKI_DECO_MODULES.length],
          rot: 0,
        };
      }
      if (key === "N,S") {
        return {
          cell,
          sprite: STATKI_DECO_MODULES[(cell * 7 + seed) % STATKI_DECO_MODULES.length],
          rot: 90,
        };
      }
      return { cell, sprite: modKat, rot: rotKat[key] ?? 0 };
    }
    // Rozgałęzienie (3–4 sąsiadów): prosty moduł środkowy wzdłuż osi.
    const horizontal = dirs.includes("E") || dirs.includes("W");
    return { cell, sprite: modSrodek, rot: horizontal ? 0 : 90 };
  });
}

/** Warstwa statków kształtów: każdy moduł w swojej kratce, obrót 0/90/180/270.
    Trafiony (niezatopiony) moduł dostaje dym, zatopiony — ogień i ciemniejszy
    kadłub na każdym module. */
function StatkiShapeShip({
  shipId,
  cells,
  wreck,
  hitCells,
}: {
  shipId: string;
  cells: number[];
  wreck: boolean;
  hitCells: Set<number>;
}) {
  return (
    <>
      {statkiShapeModules(shipId, cells).map((mod) => {
        const hit = hitCells.has(mod.cell);
        return (
          <div
            key={`${shipId}-${mod.cell}`}
            className={`statki-module${wreck ? " is-wreck" : ""}`}
            style={{
              gridColumn: `${(mod.cell % STATKI_SIZE) + 1}`,
              gridRow: `${Math.floor(mod.cell / STATKI_SIZE) + 1}`,
            }}
          >
            <img
              className="statki-module-img"
              src={mod.sprite}
              alt=""
              aria-hidden="true"
              draggable={false}
              style={{ transform: `rotate(${mod.rot}deg)` }}
            />
            {wreck ? (
              <img
                className="statki-fx statki-fx-fire"
                src={fxOgien}
                alt=""
                aria-hidden="true"
                draggable={false}
              />
            ) : hit ? (
              <img
                className="statki-fx statki-fx-smoke"
                src={fxDym}
                alt=""
                aria-hidden="true"
                draggable={false}
              />
            ) : null}
          </div>
        );
      })}
    </>
  );
}

/** Pola wokół zatopionych statków (8 kierunków), bez pól zajętych przez
    statki ani trafień — tam zamiast zwykłego pudła pływa koło ratunkowe. */
function statkiBuoyCells(
  sunkShipsCells: number[][],
  occupied: Set<number>,
): Set<number> {
  const buoys = new Set<number>();
  for (const cells of sunkShipsCells) {
    for (const cell of cells) {
      const row = Math.floor(cell / STATKI_SIZE);
      const col = cell % STATKI_SIZE;
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          if (dr === 0 && dc === 0) continue;
          const r = row + dr;
          const c = col + dc;
          if (r < 0 || r >= STATKI_SIZE || c < 0 || c >= STATKI_SIZE) continue;
          const n = r * STATKI_SIZE + c;
          if (!occupied.has(n)) buoys.add(n);
        }
      }
    }
  }
  return buoys;
}

export interface StatkiSnapshotPlayer {
  name: string;
  shipsLeft: number;
  hits: number;
  isHuman: boolean;
}

export interface StatkiSnapshotEvent {
  text: string;
  kind: string;
}

export interface StatkiSnapshot {
  players: StatkiSnapshotPlayer[];
  events: StatkiSnapshotEvent[];
}

const COLUMN_LETTERS = Array.from({ length: STATKI_SIZE }, (_, index) =>
  String.fromCharCode(65 + index),
);

export default function StatkiTable({
  playerName,
  difficulty,
  speed = "normal",
  onNewGame,
  onMenu,
  onProgressChange,
  onSnapshot,
  initialState,
  initialHumanSeats,
  link,
}: {
  playerName: string;
  difficulty: Difficulty;
  speed?: "slow" | "normal" | "fast";
  onNewGame: () => void;
  onMenu?: () => void;
  onProgressChange?: (inProgress: boolean) => void;
  onSnapshot?: (snapshot: StatkiSnapshot) => void;
  initialState?: StatkiGameState;
  initialHumanSeats?: number[];
  link?: {
    state: StatkiGameState;
    localSeat: number;
    humanSeats: number[];
    connected: boolean;
    send: (action: StatkiAction) => void;
  };
}) {
  const [localState, localDispatch] = useReducer(
    (previous: StatkiGameState, action: StatkiAction) =>
      statkiReducer(previous, action),
    undefined,
    () => initialState ?? loadStatkiGame(playerName, difficulty),
  );
  const humanSeat = link ? link.localSeat : (initialHumanSeats?.[0] ?? 0);
  const isGuestLink = !!link && link.localSeat !== 0;
  const [guestShips, setGuestShips] = useState<StatkiShip[]>([]);

  const base = link ? link.state : localState;
  // Gość w saloniku układa flotę lokalnie; dopiero SETUP wysyła ją hostowi.
  // useMemo trzyma referencję stabilną między renderami (efekt snapshotu i
  // animacje zależą od tożsamości stanu).
  const state = useMemo<StatkiGameState>(
    () =>
      isGuestLink && base.phase === "setup"
        ? {
            ...base,
            fleets: [
              base.fleets[0],
              {
                ships: guestShips,
                ready: base.fleets[humanSeat]?.ready ?? false,
              },
            ],
          }
        : base,
    [base, isGuestLink, guestShips, humanSeat],
  );

  useEffect(() => {
    if (!isGuestLink) {
      setGuestShips((current) => (current.length ? [] : current));
      return;
    }
    if (link?.state.phase !== "setup") {
      setGuestShips((current) => (current.length ? [] : current));
    }
  }, [isGuestLink, link?.state.phase]);

  const online = !link || link.connected;
  const isSetup = state.phase === "setup";
  const gameOver = state.phase === "gameOver";
  const myTurn = state.phase === "playing" && state.turn === humanSeat && online;
  // Tura przeciwnika: strzela/próbuje strzelać w naszą flotę. Wtedy aktywna
  // (rozjaśniona) jest własna plansza, a plansza strzałów jest przyciemniona.
  const rivalTurn =
    state.phase === "playing" && state.turn !== humanSeat && online;
  const opponentSeat = 1 - humanSeat;
  const fleet = state.fleets[humanSeat];
  const variant = state.variant;
  const specs = statkiFleet(variant);
  const fleetCells = statkiFleetCells(variant);

  const [armed, setArmed] = useState<string | null>(specs[0]?.id ?? null);
  const [orientation, setOrientation] = useState<StatkiOrientation>("h");
  const [hoverCell, setHoverCell] = useState<number | null>(null);
  const [saved, setSaved] = useState(true);
  const [locked, setLocked] = useState(false);
  const [modalShown, setModalShown] = useState(
    () => state.phase === "gameOver",
  );
  const lockTimerRef = useRef<number | undefined>(undefined);
  const lastShotRef = useRef<StatkiGameState["lastShot"]>(state.lastShot);

  const dispatch = useCallback(
    (action: StatkiAction) => {
      if (!link) {
        localDispatch(action);
        return;
      }
      if (!isGuestLink) {
        link.send(action);
        return;
      }
      if (action.type === "SETUP" || action.type === "READY") {
        link.send(action);
        return;
      }
      // Ustawianie floty gościa zostaje lokalne do chwili „Gotowy”.
      setGuestShips((current) => {
        const draft: StatkiGameState = {
          ...link.state,
          fleets: [
            link.state.fleets[0],
            {
              ships: current,
              ready: link.state.fleets[link.localSeat]?.ready ?? false,
            },
          ],
        };
        const next = statkiReducer(draft, action);
        return next.fleets[link.localSeat].ships;
      });
    },
    [link, isGuestLink],
  );

  useEffect(() => {
    if (link) return;
    setSaved(saveStatkiGame(localState));
  }, [localState, link]);

  useEffect(() => {
    onProgressChange?.(state.phase === "playing");
  }, [state.phase, onProgressChange]);

  useEffect(() => {
    onSnapshot?.({
      players: state.playerNames.map((name, seat) => ({
        name,
        shipsLeft: statkiRemainingShips(state, seat),
        hits: statkiHitsBy(state, seat),
        isHuman: seat === humanSeat,
      })),
      events: state.log
        .slice(-6)
        .reverse()
        .map((event) => ({ text: event.text, kind: event.kind })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, humanSeat, onSnapshot]);

  // Blokada wejścia na czas animacji strzału (i pełnej sekwencji końca).
  const lastShot = state.lastShot;
  const statePhase = state.phase;
  useEffect(() => {
    if (!lastShot) {
      lastShotRef.current = null;
      return;
    }
    if (lastShotRef.current === lastShot) return;
    lastShotRef.current = lastShot;
    if (prefersReducedMotion()) {
      setLocked(false);
      return;
    }
    const delay = statePhase === "gameOver" ? WIN_LOCK_MS : SHOT_LOCK_MS;
    setLocked(true);
    if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
    lockTimerRef.current = window.setTimeout(() => {
      setLocked(false);
      lockTimerRef.current = undefined;
    }, delay);
    return () => {
      if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
    };
  }, [lastShot, statePhase]);

  useEffect(
    () => () => {
      if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
    },
    [],
  );

  // Modal końca po sekwencji strzału; odtworzenie zapisu bez animacji.
  // Efekt zależy WYŁĄCZNIE od fazy (nie od tożsamości stanu) i timer trzyma
  // ref: ponowny render albo nowa referencja stanu nie może skasować timera
  // i ustawić go od nowa (to podwajało czas 2,4 s → ~4,6 s).
  const modalTimerRef = useRef<number | undefined>(undefined);
  const overHandledRef = useRef(state.phase === "gameOver");
  useEffect(() => {
    if (statePhase !== "gameOver") {
      if (modalTimerRef.current) {
        window.clearTimeout(modalTimerRef.current);
        modalTimerRef.current = undefined;
      }
      overHandledRef.current = false;
      setModalShown(false);
      return;
    }
    if (overHandledRef.current) return;
    overHandledRef.current = true;
    if (modalTimerRef.current) window.clearTimeout(modalTimerRef.current);
    modalTimerRef.current = window.setTimeout(
      () => {
        modalTimerRef.current = undefined;
        setModalShown(true);
      },
      prefersReducedMotion() ? WIN_REDUCED_MS : WIN_LOCK_MS,
    );
  }, [statePhase]);

  useEffect(
    () => () => {
      if (modalTimerRef.current) {
        window.clearTimeout(modalTimerRef.current);
        modalTimerRef.current = undefined;
      }
    },
    [],
  );

  // Offline: AI strzela po zakończeniu animacji poprzedniego strzału.
  // Trafienie zostawia kolejkę przy AI, więc efekt odpala kolejny strzał.
  useEffect(() => {
    if (link) return;
    if (state.phase !== "playing" || state.turn === humanSeat) return;
    if (locked) return;
    const seat = state.turn;
    const level = (state.aiLevels?.[Math.max(0, seat - 1)] ??
      (state.aiDifficulty === "random" ? "hard" : state.aiDifficulty) ??
      "hard") as AIDifficulty;
    const action = chooseStatkiAIAction(state, seat, level);
    if (!action) return;
    const timer = window.setTimeout(
      () => localDispatch(action),
      Math.max(480, speedDelay[speed]),
    );
    return () => window.clearTimeout(timer);
  }, [state, speed, link, humanSeat, locked]);

  const allPlaced = statkiValidFleet(fleet.ships, variant);
  const waitingForOpponent =
    isSetup && fleet.ready && !state.fleets[opponentSeat].ready;
  const armedSpec = specs.find((ship) => ship.id === armed) ?? null;
  const armedShip = fleet.ships.find((ship) => ship.id === armed) ?? null;
  const previewCells =
    isSetup && armedSpec && hoverCell !== null && variant === "classic"
      ? (statkiShipCells(hoverCell, orientation, armedSpec.length) ?? [])
      : [];
  const previewValid =
    isSetup && armedSpec && hoverCell !== null
      ? variant === "classic"
        ? statkiCanPlace(
            fleet.ships,
            hoverCell,
            orientation,
            armedSpec.length,
            armedSpec.id,
          )
        : armedShip
          ? statkiCanAddCell(fleet.ships, armedShip, hoverCell)
          : statkiCanAddCell(fleet.ships, {
              id: armedSpec.id,
              name: armedSpec.name,
              length: armedSpec.length,
              cells: [],
              sunk: false,
            }, hoverCell)
      : false;

  function armNextShip(ships: StatkiShip[], skipId?: string) {
    const next = specs.find(
      (spec) =>
        spec.id !== skipId &&
        !ships.some((ship) => ship.id === spec.id && ship.cells.length >= spec.length),
    );
    setArmed(next?.id ?? null);
  }

  function selectShip(shipId: string) {
    setArmed(shipId);
  }

  function handleSetupCell(index: number) {
    if (!isSetup || fleet.ready || !online) return;
    const placed = statkiShipAt(fleet, index);
    if (variant === "classic") {
      if (placed) {
        dispatch({ type: "ROTATE", seat: humanSeat, shipId: placed.id });
        return;
      }
      if (!armedSpec) return;
      dispatch({
        type: "PLACE",
        seat: humanSeat,
        shipId: armedSpec.id,
        start: index,
        orientation,
      });
      const nextShips = [
        ...fleet.ships.filter((ship) => ship.id !== armedSpec.id),
        {
          id: armedSpec.id,
          name: armedSpec.name,
          length: armedSpec.length,
          cells: statkiShipCells(index, orientation, armedSpec.length) ?? [],
          sunk: false,
        },
      ];
      armNextShip(nextShips, armedSpec.id);
      return;
    }
    // Wariant kształtów: klik dodaje pole do uzbrojonego statku, klik w jego
    // pole usuwa; klik w cudzy statek tylko go uzbraja.
    if (placed) {
      if (placed.id === armed) {
        dispatch({
          type: "REMOVE_CELL",
          seat: humanSeat,
          shipId: placed.id,
          cell: index,
        });
      } else {
        setArmed(placed.id);
      }
      return;
    }
    if (!armedSpec) return;
    const current = armedShip;
    if (current && current.cells.length >= current.length) {
      armNextShip(fleet.ships, current.id);
      return;
    }
    dispatch({
      type: "ADD_CELL",
      seat: humanSeat,
      shipId: armedSpec.id,
      cell: index,
    });
    if (current && current.cells.length + 1 >= armedSpec.length) {
      armNextShip(fleet.ships, armedSpec.id);
    }
  }

  function placeRandom() {
    if (!isSetup || fleet.ready || !online) return;
    if (isGuestLink) {
      setGuestShips(createRandomFleet(Math.random, variant));
      setArmed(null);
      return;
    }
    dispatch({ type: "RANDOMIZE", seat: humanSeat });
    setArmed(null);
  }

  function confirmReady() {
    if (!isSetup || fleet.ready || !allPlaced) return;
    if (isGuestLink) {
      dispatch({ type: "SETUP", seat: humanSeat, ships: fleet.ships });
    } else {
      dispatch({ type: "READY", seat: humanSeat });
    }
  }

  /**
   * Usuwa umieszczony statek z planszy (w obu wariantach floty i u gościa
   * w saloniku). Arming innego statku zostaje nietknięty; jeśli usunięty
   * statek był uzbrojony, arming jest czyszczony.
   */
  function removePlacedShip(shipId: string) {
    if (!isSetup || fleet.ready || !online) return;
    const target = fleet.ships.find((ship) => ship.id === shipId);
    if (!target || target.cells.length === 0) return;
    dispatch({ type: "UNPLACE", seat: humanSeat, shipId });
    setHoverCell(null);
    setArmed((current) => (current === shipId ? null : current));
  }

  /** Klik w wiersz listy: umieszczony statek zdejmuje z planszy, wolny uzbraja. */
  function handleFleetRowClick(shipId: string) {
    if (!isSetup || fleet.ready || !online) return;
    const target = fleet.ships.find((ship) => ship.id === shipId);
    if (target && target.cells.length > 0) {
      removePlacedShip(shipId);
      return;
    }
    selectShip(shipId);
  }

  function handleShot(index: number) {
    if (!myTurn || locked || !online) return;
    // Blokujemy tylko powtórkę własnego strzału — strzał przeciwnika w to
    // samo pole (na jego planszy) nie może odbierać nam tego pola.
    if (
      state.shots.some(
        (shot) => shot.seat === humanSeat && shot.index === index,
      )
    ) {
      return;
    }
    dispatch({ type: "SHOT", seat: humanSeat, index });
  }

  const humanStatus = gameOver
    ? "Koniec gry"
    : isSetup
      ? fleet.ready
        ? "Flota gotowa"
        : "Układasz flotę"
      : myTurn
        ? "Twój strzał"
        : `Strzela: ${state.playerNames[state.turn]}`;

  const resultTitle = gameOver
    ? `Wygrana: ${state.playerNames[state.winner ?? 0]}`
    : "";
  const resultSubtitle = gameOver ? "Cała flota przeciwnika zatopiona." : "";
  const rowOrder =
    state.winner !== null ? [state.winner, 1 - state.winner] : [0, 1];

  function renderOwnBoard(active: boolean) {
    // Na własnej flocie rysujemy wyłącznie strzały przeciwnika (seat !== humanSeat).
    const rivalShots = state.shots.filter((entry) => entry.seat !== humanSeat);
    const rivalHitSet = new Set(
      rivalShots.filter((entry) => entry.hit).map((entry) => entry.index),
    );
    const ownOccupied = new Set<number>();
    fleet.ships.forEach((ship) =>
      ship.cells.forEach((cell) => ownOccupied.add(cell)),
    );
    rivalHitSet.forEach((cell) => ownOccupied.add(cell));
    const ownBuoys = statkiBuoyCells(
      fleet.ships.filter((ship) => ship.sunk).map((ship) => ship.cells),
      ownOccupied,
    );
    const ownShipOverlays =
      variant === "classic"
        ? fleet.ships.map((ship) => {
            if (ship.cells.length === 0) return null;
            const modelState: StatkiModelState = ship.sunk
              ? "sunk"
              : ship.cells.some((cell) => rivalHitSet.has(cell))
                ? "hit"
                : "intact";
            return (
              <StatkiClassicModel
                key={`own-${ship.id}`}
                modelKey={statkiModelKey(ship.id, ship.cells.length)}
                modelState={modelState}
                cells={ship.cells}
              />
            );
          })
        : fleet.ships.map((ship) =>
            ship.cells.length === 0 ? null : (
              <StatkiShapeShip
                key={`own-${ship.id}`}
                shipId={ship.id}
                cells={ship.cells}
                wreck={ship.sunk}
                hitCells={rivalHitSet}
              />
            ),
          );
    return (
      <div
        className={`statki-board statki-board-own ${
          active ? "is-active" : "is-idle"
        }`}
        aria-label="Twoja flota"
      >
        <div className="statki-board-columns" aria-hidden="true">
          <span />
          {COLUMN_LETTERS.map((letter) => (
            <span key={letter}>{letter}</span>
          ))}
        </div>
        <div className="statki-board-main">
          <div className="statki-board-rows" aria-hidden="true">
            {Array.from({ length: STATKI_SIZE }, (_, row) => (
              <span key={row}>{row + 1}</span>
            ))}
          </div>
          <div
            className="statki-grid"
            role="grid"
            aria-label="Twoja plansza 10 na 10"
          >
            <div className="statki-ships" aria-hidden="true">
              {ownShipOverlays}
            </div>
            {Array.from({ length: STATKI_CELLS }, (_, index) => {
              const ship = statkiShipAt(fleet, index);
              const shot = rivalShots.find((entry) => entry.index === index);
              const showBuoy = ownBuoys.has(index) && !shot?.hit;
              const isPreview = previewCells.includes(index);
              const classes = [
                "statki-cell",
                ship ? "has-ship" : "",
                shot?.hit ? "is-hit" : "",
                shot && !shot.hit ? "is-miss" : "",
                ship?.sunk ? "is-sunk" : "",
                isPreview ? "is-preview" : "",
                isPreview && !previewValid ? "is-preview-invalid" : "",
                variant === "shapes" &&
                isSetup &&
                hoverCell === index &&
                !ship
                  ? previewValid
                    ? "is-preview"
                    : "is-preview-invalid"
                  : "",
                state.lastShot &&
                state.lastShot.seat !== humanSeat &&
                state.lastShot.index === index
                  ? "is-last-shot is-rival-shot"
                  : "",
              ]
                .filter(Boolean)
                .join(" ");
              const label = statkiLabel(index);
              const content = showBuoy ? (
                <img
                  className="statki-buoy"
                  src={imgKolo}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                />
              ) : shot?.hit ? (
                <span className="statki-mark statki-mark-hit" aria-hidden="true" />
              ) : shot ? (
                <span className="statki-mark statki-mark-miss" aria-hidden="true" />
              ) : null;
              if (isSetup && !fleet.ready) {
                return (
                  <button
                    key={index}
                    type="button"
                    className={classes}
                    role="gridcell"
                    aria-label={
                      ship
                        ? variant === "classic"
                          ? `${label}: obróć ${ship.name}`
                          : `${label}: ${ship.name}`
                        : `${label}: ustaw statek`
                    }
                    onClick={() => handleSetupCell(index)}
                    onMouseEnter={() => setHoverCell(index)}
                    onMouseLeave={() =>
                      setHoverCell((current) =>
                        current === index ? null : current,
                      )
                    }
                    onFocus={() => setHoverCell(index)}
                    onBlur={() => setHoverCell(null)}
                  >
                    {content}
                  </button>
                );
              }
              return (
                <div
                  key={index}
                  className={classes}
                  role="gridcell"
                  aria-label={
                    shot
                      ? `${label}: ${shot.hit ? "trafienie" : "pudło"}`
                      : ship
                        ? `${label}: ${ship.name}`
                        : label
                  }
                >
                  {content}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  function renderTrackingBoard(active: boolean) {
    // Plansza „Strzały” pokazuje wyłącznie strzały gracza (seat === humanSeat).
    const myShots = statkiShotsBy(state, humanSeat);
    // Statek zatopiony: wszystkie jego pola są trafione, a ostatni strzał ma
    // flagę `sunk`. Zatopienie rozpoznajemy po shipId, bez ujawniania pól,
    // w które nie strzelono.
    const sunkShipIds = new Set(
      myShots
        .filter((entry) => entry.sunk && entry.shipId)
        .map((entry) => entry.shipId as string),
    );
    // Zatopione okręty przeciwnika: komplet trafień z danym shipId to cała
    // flota tego statku (zatopienie = wszystkie pola trafione). Rysujemy je
    // jako zniszczone modele/moduły z ogniem; nietknięte i żywe pozostają
    // ukryte pod wodą.
    const sunkEnemyShips = [...sunkShipIds]
      .map((shipId) => ({
        id: shipId,
        cells: myShots
          .filter((entry) => entry.hit && entry.shipId === shipId)
          .map((entry) => entry.index),
      }))
      .filter((ship) => ship.cells.length > 0);
    const trackingHitSet = new Set(
      myShots.filter((entry) => entry.hit).map((entry) => entry.index),
    );
    const trackingBuoys = statkiBuoyCells(
      sunkEnemyShips.map((ship) => ship.cells),
      trackingHitSet,
    );
    const noHits = new Set<number>();
    const trackingShipOverlays =
      state.variant === "classic"
        ? sunkEnemyShips.map((ship) => (
            <StatkiClassicModel
              key={`foe-${ship.id}`}
              modelKey={statkiModelKey(ship.id, ship.cells.length)}
              modelState="sunk"
              cells={ship.cells}
            />
          ))
        : sunkEnemyShips.map((ship) => (
            <StatkiShapeShip
              key={`foe-${ship.id}`}
              shipId={ship.id}
              cells={ship.cells}
              wreck
              hitCells={noHits}
            />
          ));
    return (
      <div
        className={`statki-board statki-board-tracking ${
          active ? "is-active" : "is-idle"
        }`}
        aria-label="Plansza strzałów"
      >
        <div className="statki-board-columns" aria-hidden="true">
          <span />
          {COLUMN_LETTERS.map((letter) => (
            <span key={letter}>{letter}</span>
          ))}
        </div>
        <div className="statki-board-main">
          <div className="statki-board-rows" aria-hidden="true">
            {Array.from({ length: STATKI_SIZE }, (_, row) => (
              <span key={row}>{row + 1}</span>
            ))}
          </div>
          <div
            className="statki-grid"
            role="grid"
            aria-label="Plansza przeciwnika 10 na 10"
          >
            <div className="statki-ships" aria-hidden="true">
              {trackingShipOverlays}
            </div>
            {Array.from({ length: STATKI_CELLS }, (_, index) => {
              const shot = myShots.find((entry) => entry.index === index);
              const showBuoy = trackingBuoys.has(index) && !shot?.hit;
              const sunkHere =
                !!shot?.hit &&
                !!shot.shipId &&
                sunkShipIds.has(shot.shipId);
              const classes = [
                "statki-cell",
                "statki-cell-target",
                shot?.hit ? "is-hit" : "",
                shot && !shot.hit ? "is-miss" : "",
                shot?.sunk ? "is-just-sunk" : "",
                sunkHere ? "is-sunk" : "",
                !shot && myTurn && !locked && online ? "is-aim" : "",
                state.lastShot &&
                state.lastShot.seat === humanSeat &&
                state.lastShot.index === index
                  ? "is-last-shot"
                  : "",
              ]
                .filter(Boolean)
                .join(" ");
              const label = statkiLabel(index);
              return (
                <button
                  key={index}
                  type="button"
                  className={classes}
                  role="gridcell"
                  aria-label={
                    shot
                      ? `${label}: ${
                          sunkHere
                            ? "zatopiony statek"
                            : shot.hit
                              ? "trafienie"
                              : "pudło"
                        }`
                      : `${label}: strzał`
                  }
                  aria-disabled={shot ? "true" : undefined}
                  disabled={!myTurn || locked || !!shot || !online}
                  onClick={() => handleShot(index)}
                >
                  {showBuoy ? (
                    <img
                      className="statki-buoy"
                      src={imgKolo}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                    />
                  ) : shot?.hit ? (
                    <span
                      className="statki-mark statki-mark-hit"
                      aria-hidden="true"
                    />
                  ) : shot ? (
                    <span
                      className="statki-mark statki-mark-miss"
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // Panel układania floty: lista statków, przełącznik orientacji i przyciski
  // „Losuj rozmieszczenie”/„Gotowy”. Musi leżeć w .play-column (globalna
  // reguła ukrywa .game-aside), więc renderujemy go w .statki-setup-stage.
  const setupPanel = (
    <section className="statki-setup-panel" aria-label="Układanie floty">
      <div className="statki-setup-panel-head">
        <h2>Twoja flota</h2>
        <Ship size={16} aria-hidden="true" />
      </div>
      <div className="statki-fleet-list">
        {specs.map((spec) => {
          const ship = fleet.ships.find((entry) => entry.id === spec.id);
          const built = ship?.cells.length ?? 0;
          const isArmed = armed === spec.id;
          const placedOnBoard = built > 0;
          return (
            <div
              key={spec.id}
              className={`statki-fleet-row${placedOnBoard ? " is-placed" : ""}${
                ship?.sunk ? " is-sunk" : ""
              }${isArmed ? " is-armed" : ""}`}
            >
              <button
                type="button"
                className="statki-fleet-main"
                onClick={() => handleFleetRowClick(spec.id)}
                disabled={fleet.ready || !online}
                aria-pressed={placedOnBoard ? undefined : isArmed}
                aria-label={
                  placedOnBoard
                    ? `Zdejmij statek z planszy: ${spec.name}`
                    : undefined
                }
              >
                <span
                  className="statki-fleet-bar"
                  style={{ "--ship-len": spec.length } as CSSProperties}
                  aria-hidden="true"
                />
                <span className="statki-fleet-name">
                  {spec.name}
                  <span className="statki-fleet-meta">
                    {spec.length} pól ·{" "}
                    {placedOnBoard
                      ? `${built}/${spec.length} pól`
                      : "do ułożenia"}
                  </span>
                </span>
                <span className="statki-fleet-status" aria-hidden="true">
                  {built >= spec.length ? "✓" : "—"}
                </span>
              </button>
              {placedOnBoard && (
                <button
                  type="button"
                  className="statki-fleet-remove"
                  onClick={() => removePlacedShip(spec.id)}
                  disabled={fleet.ready || !online}
                  aria-label={`Usuń statek z planszy: ${spec.name}`}
                  title="Usuń z planszy"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="statki-setup-controls">
        {variant === "classic" && (
          <div
            className="statki-orientation"
            role="group"
            aria-label="Ustawienie statku"
          >
            <button
              type="button"
              className={orientation === "h" ? "is-active" : ""}
              onClick={() => setOrientation("h")}
              disabled={fleet.ready}
              aria-pressed={orientation === "h"}
            >
              Poziomo
            </button>
            <button
              type="button"
              className={orientation === "v" ? "is-active" : ""}
              onClick={() => setOrientation("v")}
              disabled={fleet.ready}
              aria-pressed={orientation === "v"}
            >
              Pionowo
            </button>
          </div>
        )}
        <div className="statki-setup-actions">
          <button
            type="button"
            className="button button-outline"
            onClick={placeRandom}
            disabled={fleet.ready || !online}
          >
            Losuj rozmieszczenie
          </button>
          <button
            type="button"
            className="button button-gold"
            onClick={confirmReady}
            disabled={!allPlaced || fleet.ready || !online}
            aria-disabled={!allPlaced || fleet.ready || !online}
          >
            Gotowy <Check size={15} />
          </button>
        </div>
        <p className="statki-hint">
          {fleet.ready
            ? waitingForOpponent
              ? "Czekam na drugiego gracza…"
              : "Flota gotowa."
            : variant === "classic"
              ? "Kliknij statek z listy, potem pole na planszy. Kliknięcie ustawionego statku na planszy obraca go, a „×” przy nazwie usuwa go z planszy."
              : "Klikaj pola, żeby budować statek — każde kolejne pole musi dotykać poprzednich bokiem. Kliknięcie pola statku usuwa je, a „×” przy nazwie usuwa cały statek z planszy."}
        </p>
      </div>
    </section>
  );

  return (
    <div className={`game-layout statki-layout statki-phase-${state.phase}`}>
      <section className="play-column" aria-label="Stół do gry w Statki">
        <div className="section-heading">
          <h2>
            Twój stolik<span className="table-mode">Statki</span>
          </h2>
          <span className="round-number">
            {isSetup ? "Układanie floty" : `Strzały ${state.moveCount}`}
          </span>
        </div>

        {/* W fazie układania chowamy plakietkę przeciwnika — wraca w playing. */}
        {!isSetup && (
          <div className="statki-opponent-strip">
            <span className="avatar avatar-1 avatar-small" aria-hidden="true">
              <Ship size={17} strokeWidth={1.5} />
            </span>
            <div>
              <strong>{state.playerNames[opponentSeat]}</strong>
              <span>
                {statkiRemainingShips(state, opponentSeat)} z{" "}
                {state.fleets[opponentSeat].ships.length || specs.length}{" "}
                statków · {statkiHitsBy(state, opponentSeat)} trafień
              </span>
            </div>
            <span
              className={`statki-turn-chip${myTurn ? " is-mine" : ""}${
                rivalTurn ? " is-rival" : ""
              }`}
            >
              <Crosshair size={13} aria-hidden="true" />
              {gameOver
                ? "Koniec"
                : myTurn
                  ? "Twój strzał"
                  : `Strzela ${state.playerNames[state.turn]}`}
            </span>
          </div>
        )}

        {isSetup ? (
          <div className="statki-setup-stage">
            {renderOwnBoard(true)}
            {setupPanel}
            <div className="statki-setup-help">
              <span className="eyebrow">ROZMIESZCZENIE</span>
              <h3>Ułóż całą flotę.</h3>
              <p>
                {allPlaced
                  ? "Cała flota jest na planszy. Kliknij „Gotowy”, żeby zacząć strzelać."
                  : `Ustawionych statków: ${fleet.ships.filter((ship) => ship.cells.length >= ship.length).length} z ${specs.length}. Statki nie mogą się stykać, także narożnikami.`}
              </p>
              <ul className="statki-setup-legend">
                <li>
                  <span className="statki-legend-swatch is-hull" /> Kadłub statku
                </li>
                <li>
                  <span className="statki-legend-swatch is-water" /> Puste pole
                </li>
              </ul>
            </div>
          </div>
        ) : (
          // Obie plansze pionowo, bez opisów „Strzały”/„Twoja flota” (oszczędność
          // wysokości); czytelne są litery A–J, numery 1–10 i podświetlenie.
          <div className="statki-boards">
            <div className="statki-board-wrap statki-board-wrap-tracking">
              {renderTrackingBoard(myTurn)}
            </div>
            <div className="statki-board-wrap statki-board-wrap-own">
              {renderOwnBoard(rivalTurn)}
            </div>
          </div>
        )}

        <div className="statki-status-line" role="status">
          <span className="avatar avatar-0 avatar-small">
            <Hand size={17} strokeWidth={1.5} />
          </span>
          <strong>{state.playerNames[humanSeat]}</strong>
          <span>{humanStatus}</span>
          <span className="statki-status-sep" />
          <span>
            Flota: {statkiRemainingShips(state, humanSeat)}/{specs.length} ·{" "}
            {statkiHitsBy(state, humanSeat)} trafień
          </span>
        </div>

        <footer className="table-footer">
          <span>
            <Check size={13} />
            {link
              ? link.connected
                ? "Gra przez Wi-Fi — partia nie zapisuje się lokalnie"
                : "Łączenie przez Wi-Fi…"
              : saved
                ? "Twoja partia zapisuje się automatycznie"
                : "Zapis niedostępny w tej przeglądarce"}
          </span>
          <span>
            {variant === "shapes" ? "Kształty" : "Klasyczna"} · 10×10, flota{" "}
            {fleetCells} pól.
          </span>
        </footer>
      </section>

      <aside className="game-aside" aria-label="Przebieg partii Statki">
        <section className="score-section">
          <div className="aside-heading">
            <h2>Przy stoliku</h2>
            <UsersRound size={16} />
          </div>
          <div className="score-caption">
            <span>GRACZ</span>
            <span>STATKI</span>
          </div>
          <div className="score-list">
            {state.playerNames.map((name, seat) => (
              <div
                className={`score-row ${seat === humanSeat ? "your-score" : ""}`}
                key={seat}
              >
                <span className="score-position">
                  {String(seat + 1).padStart(2, "0")}
                </span>
                <div className="score-name">
                  <strong>
                    {name}
                    {seat === humanSeat && <span> to Ty</span>}
                  </strong>
                  <span>{statkiHitsBy(state, seat)} trafień</span>
                </div>
                <strong className="score-value">
                  {statkiSunkShips(state, seat)}
                </strong>
              </div>
            ))}
          </div>
        </section>

        <section className="activity-section activity-open">
          <div className="aside-heading">
            <h2>Przebieg partii</h2>
          </div>
          <div className="activity-list" aria-live="polite">
            {[...state.log]
              .slice(-8)
              .reverse()
              .map((event, index) => (
                <div
                  className={`activity-item event-${
                    event.kind === "win" || event.kind === "sunk"
                      ? "meld"
                      : "info"
                  } ${index === 0 ? "latest-event" : ""}`}
                  key={event.id}
                >
                  <span className="activity-bullet" />
                  <p>{event.text}</p>
                </div>
              ))}
          </div>
        </section>

        <section className="table-tip statki-tip">
          <span className="eyebrow">JAK GRAĆ</span>
          <h3>Zatop całą flotę przeciwnika.</h3>
          <p>
            Trafienie daje kolejny strzał, pudło oddaje kolejkę. Statki nie
            mogą się stykać, także po przekątnej.
          </p>
        </section>
      </aside>

      {gameOver && modalShown && (
        <Modal title={resultTitle} subtitle={resultSubtitle} onClose={onNewGame}>
          <div className="pan-result statki-result">
            {rowOrder.map((seat, index) => {
              const isWinner = state.winner === seat;
              return (
                <div
                  className={`pan-result-row statki-result-row${
                    isWinner ? " is-winner" : ""
                  }`}
                  key={seat}
                >
                  <span className="trophy-row-lead">
                    <span
                      className={`trophy-slot ${isWinner ? "has-trophy" : ""}`}
                    >
                      {isWinner ? (
                        <TrophyIcon rank={1} />
                      ) : (
                        <span className="trophy-rank">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      )}
                    </span>
                    <span className="trophy-row-name">
                      {state.playerNames[seat]}
                    </span>
                  </span>
                  <span className="statki-result-detail">
                    <span>
                      zatopione u przeciwnika:{" "}
                      {statkiSunkShips(state, 1 - seat)}/
                      {state.fleets[1 - seat].ships.length || specs.length}
                    </span>
                    <span>
                      stracone: {statkiSunkShips(state, seat)}/
                      {state.fleets[seat].ships.length || specs.length}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
          <div className="statki-modal-actions">
            <button
              type="button"
              className="button button-green modal-primary"
              onClick={onNewGame}
            >
              Nowa partia <RotateCcw size={15} />
            </button>
            {onMenu && (
              <button
                type="button"
                className="button button-outline modal-primary"
                onClick={onMenu}
              >
                Menu <ArrowRight size={15} />
              </button>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
